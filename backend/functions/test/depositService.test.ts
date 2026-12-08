import { beforeEach, describe, expect, it } from 'vitest'
import type { PaymentProvider } from '../src/payments/paymentProvider'
import { DepositService, type Clock } from '../src/service/depositService'
import { SEED } from '../src/service/seed'
import { MemoryStore } from '../src/store/memoryStore'

class FakeClock implements Clock {
  t = Date.parse('2026-12-08T09:00:00Z')
  now = () => new Date(this.t)
  advance(seconds: number) {
    this.t += seconds * 1000
  }
}

class FakeProvider implements PaymentProvider {
  calls = 0
  down = false
  async createPayment(req: { depositId: string }) {
    if (this.down) throw new Error('provider down')
    this.calls++
    return { providerPaymentId: `pay_${req.depositId}`, authUrl: `https://bank.test/?p=${req.depositId}` }
  }
}

const ctx = { publicApiBase: 'http://api.test', bankBaseUrl: 'http://bank.test' }
const ALEX = 'user-alex'

let store: MemoryStore
let provider: FakeProvider
let clock: FakeClock
let service: DepositService

beforeEach(async () => {
  store = new MemoryStore()
  for (const c of SEED) {
    await store.putUser(c.user)
    for (const a of c.accounts) await store.putAccount(a)
  }
  provider = new FakeProvider()
  clock = new FakeClock()
  service = new DepositService(store, provider, clock, { autoSettleSeconds: 20, abandonAfterMinutes: 15 })
})

const ibt = (accountId: string, amountPence: number, destination?: 'CASH' | 'INVESTMENT') => ({
  accountId,
  amountPence,
  method: 'IBT' as const,
  destination,
  returnUrl: 'mbdemo-dev://payment-return',
})

async function approve(depositId: string, eventId = `evt_${depositId}`) {
  const d = (await store.getDeposit(depositId))!
  return service.handleProviderEvent({ eventId, providerPaymentId: d.providerPaymentId!, status: 'AUTHORISED' })
}

describe('BDD scenarios from the test plan (service level)', () => {
  it('Scenario 1: £200 IBT to Lifetime ISA lands in LISA cash once cleared', async () => {
    const { deposit } = await service.createDeposit(ALEX, 'k1', ibt('lisa', 20_000), ctx)
    expect(deposit.status).toBe('AWAITING_AUTH')
    expect(deposit.authUrl).toContain('bank.test')

    await approve(deposit.id)
    let overview = await service.overview(ALEX)
    expect(overview.processingTotalPence).toBe(20_000) // "Processing" pill
    expect(overview.accounts.find((a) => a.id === 'lisa')!.cashBalancePence).toBe(280_000) // not yet credited

    await service.settle(deposit.id)
    overview = await service.overview(ALEX)
    expect(overview.processingTotalPence).toBe(0)
    expect(overview.accounts.find((a) => a.id === 'lisa')!.cashBalancePence).toBe(300_000)
  })

  it.each([
    ['Scenario 2: Available Cash', 'CASH' as const, { cash: 120_000, inv: 427_280 }],
    ['Scenario 3: Investment allocation', 'INVESTMENT' as const, { cash: 100_000, inv: 447_280 }],
    ['Scenario 4: nothing chosen defaults to Cash', undefined, { cash: 120_000, inv: 427_280 }],
  ])('%s', async (_name, destination, expected) => {
    const { deposit } = await service.createDeposit(ALEX, 'k1', ibt('ss-isa', 20_000, destination), ctx)
    await approve(deposit.id)
    await service.settle(deposit.id)
    const ss = (await store.getAccount(ALEX, 'ss-isa'))!
    expect({ cash: ss.cashBalancePence, inv: ss.investmentBalancePence }).toEqual(expected)
  })
})

describe('idempotency and duplicates (risk #1)', () => {
  it('returns the same deposit when the same Idempotency-Key is retried', async () => {
    const first = await service.createDeposit(ALEX, 'same', ibt('lisa', 5_000), ctx)
    const second = await service.createDeposit(ALEX, 'same', ibt('lisa', 5_000), ctx)
    expect(first.created).toBe(true)
    expect(second.created).toBe(false)
    expect(second.deposit.id).toBe(first.deposit.id)
    expect(provider.calls).toBe(1)
  })

  it('refuses to reuse an Idempotency-Key for a different amount', async () => {
    await service.createDeposit(ALEX, 'same', ibt('lisa', 5_000), ctx)
    await expect(service.createDeposit(ALEX, 'same', ibt('lisa', 6_000), ctx)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    })
  })

  it('credits once even if the webhook arrives twice', async () => {
    const { deposit } = await service.createDeposit(ALEX, 'k', ibt('lisa', 20_000), ctx)
    await approve(deposit.id, 'evt-1')
    expect(await approve(deposit.id, 'evt-1')).toEqual({ duplicate: true })
    await approve(deposit.id, 'evt-2') // same news, different event id: state machine no-op
    await service.settle(deposit.id)
    await service.settle(deposit.id) // settling twice is also safe
    expect((await store.getAccount(ALEX, 'lisa'))!.cashBalancePence).toBe(300_000)
    expect(await store.listLedger(ALEX)).toHaveLength(1)
  })

  it('still credits a late approval after the customer cancelled', async () => {
    const { deposit } = await service.createDeposit(ALEX, 'k', ibt('lisa', 20_000), ctx)
    await service.cancelDeposit(ALEX, deposit.id)
    const result = await approve(deposit.id)
    expect(result).toMatchObject({ deposit: { status: 'PROCESSING' } })
    expect((await store.getDeposit(deposit.id))!.history.at(-1)).toMatchObject({ reason: 'late_approval' })
  })
})

describe('negative paths', () => {
  it('a rejected payment never touches the balance', async () => {
    const { deposit } = await service.createDeposit(ALEX, 'k', ibt('lisa', 20_000), ctx)
    await service.handleProviderEvent({ eventId: 'e', providerPaymentId: deposit.providerPaymentId!, status: 'REJECTED' })
    await expect(service.settle(deposit.id)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' })
    expect((await store.getAccount(ALEX, 'lisa'))!.cashBalancePence).toBe(280_000)
  })

  it('blocks IBT for an ineligible customer but allows Weekly Collection', async () => {
    await expect(service.createDeposit('user-sam', 'k', ibt('lisa', 1_000), ctx)).rejects.toMatchObject({
      code: 'USER_NOT_ELIGIBLE',
    })
    const { deposit } = await service.createDeposit(
      'user-sam',
      'k2',
      { accountId: 'lisa', amountPence: 1_000, method: 'COLLECTION' },
      ctx,
    )
    expect(deposit.status).toBe('SCHEDULED')
    expect((await store.getUser('user-sam'))!.upcomingCollectionPence).toBe(3_500)
  })

  it('counts pending deposits against the LISA allowance', async () => {
    await service.createDeposit(ALEX, 'a', ibt('lisa', 250_000), ctx) // £3,000 left before this
    await expect(service.createDeposit(ALEX, 'b', ibt('lisa', 50_001), ctx)).rejects.toMatchObject({
      code: 'LISA_LIMIT_EXCEEDED',
    })
  })

  it('marks the deposit abandoned and reports 502 when the provider is down', async () => {
    provider.down = true
    await expect(service.createDeposit(ALEX, 'k', ibt('lisa', 1_000), ctx)).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    })
    const [d] = await store.listDeposits(ALEX)
    expect(d.status).toBe('ABANDONED')
  })

  it('hides other customers deposits', async () => {
    const { deposit } = await service.createDeposit(ALEX, 'k', ibt('lisa', 1_000), ctx)
    await expect(service.getDeposit('user-jo', deposit.id)).rejects.toMatchObject({ code: 'DEPOSIT_NOT_FOUND' })
  })
})

describe('housekeeping (background settlement and timeouts)', () => {
  it('auto-clears PROCESSING deposits after autoSettleSeconds', async () => {
    const { deposit } = await service.createDeposit(ALEX, 'k', ibt('lisa', 20_000), ctx)
    await approve(deposit.id)
    clock.advance(19)
    expect((await service.getDeposit(ALEX, deposit.id)).status).toBe('PROCESSING')
    clock.advance(1)
    expect((await service.getDeposit(ALEX, deposit.id)).status).toBe('CLEARED')
  })

  it('abandons deposits stuck at the bank after abandonAfterMinutes', async () => {
    const { deposit } = await service.createDeposit(ALEX, 'k', ibt('lisa', 20_000), ctx)
    clock.advance(15 * 60)
    const d = await service.getDeposit(ALEX, deposit.id)
    expect(d.status).toBe('ABANDONED')
    expect(d.history.at(-1)!.reason).toBe('timeout')
  })

  it('FAULT_DROP_LEDGER_WRITE leaves the balance unchanged (demo of risk #1)', async () => {
    const faulty = new DepositService(store, provider, clock, {
      autoSettleSeconds: 20,
      abandonAfterMinutes: 15,
      dropLedgerWrite: true,
    })
    const { deposit } = await faulty.createDeposit(ALEX, 'k', ibt('lisa', 20_000), ctx)
    await approve(deposit.id)
    await faulty.settle(deposit.id)
    expect((await store.getDeposit(deposit.id))!.status).toBe('CLEARED')
    expect((await store.getAccount(ALEX, 'lisa'))!.cashBalancePence).toBe(280_000) // the bug!
    expect(await store.listLedger(ALEX)).toHaveLength(0)
  })
})

describe('overview', () => {
  it('reports total value £8,072.80 and allowance left for the seeded customer', async () => {
    const o = await service.overview(ALEX)
    expect(o.totalValuePence).toBe(807_280)
    expect(o.accounts.find((a) => a.id === 'lisa')!.maxDepositPence).toBe(300_000)
    expect(o.accounts.find((a) => a.id === 'ss-isa')!.maxDepositPence).toBe(1_600_000)
  })
})
