import { createHash } from 'node:crypto'
import { resolveDestination } from '../domain/allocation'
import { ApiError } from '../domain/errors'
import { LIMITS, validateAmount } from '../domain/limits'
import { nextStatus, PENDING_STATUSES, TRANSITIONS, type DepositEvent } from '../domain/stateMachine'
import {
  accountBalancePence,
  type Account,
  type Deposit,
  type Destination,
  type Method,
  type Pence,
} from '../domain/types'
import type { PaymentProvider, ProviderContext, ProviderWebhookEvent } from '../payments/paymentProvider'
import type { Store } from '../store/store'

export interface Clock {
  now(): Date
}
export const systemClock: Clock = { now: () => new Date() }

export interface DepositServiceOptions {
  autoSettleSeconds: number
  abandonAfterMinutes: number
  dropLedgerWrite?: boolean
}

export interface CreateDepositInput {
  accountId: string
  amountPence: unknown
  destination?: Destination | null
  method: Method
  returnUrl?: string
}

const PROVIDER_EVENTS: Record<ProviderWebhookEvent['status'], DepositEvent> = {
  AUTHORISED: 'APPROVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'ABANDONED',
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export class DepositService {
  constructor(
    private readonly store: Store,
    private readonly provider: PaymentProvider,
    private readonly clock: Clock,
    private readonly options: DepositServiceOptions,
  ) {}

  private nowIso = () => this.clock.now().toISOString()

  /** Deterministic id from customer + Idempotency-Key, so a retried request finds the same deposit. */
  static depositId(uid: string, idempotencyKey: string): string {
    return 'dep_' + createHash('sha256').update(`${uid}:${idempotencyKey}`).digest('hex').slice(0, 24)
  }

  /** Home screen data: balances, Processing pill, upcoming collection, allowance left. */
  async overview(uid: string) {
    await this.housekeeping(uid)
    const user = await this.store.getUser(uid)
    if (!user) throw new ApiError('NOT_FOUND', 'Customer not found')
    const accounts = await this.store.listAccounts(uid)
    const deposits = await this.store.listDeposits(uid)
    const pending = deposits.filter((d) => PENDING_STATUSES.includes(d.status))
    const processing = deposits.filter((d) => d.status === 'PROCESSING')
    const isaRemaining = this.isaRemaining(accounts, pending)

    return {
      user: { uid: user.uid, email: user.email, firstName: user.firstName, ibtEligible: user.ibtEligible },
      totalValuePence: sum(accounts.map(accountBalancePence)),
      processingTotalPence: sum(processing.map((d) => d.amountPence)),
      upcomingCollectionPence: user.upcomingCollectionPence,
      accounts: accounts.map((a) => ({
        id: a.id,
        type: a.type,
        name: a.name,
        cashBalancePence: a.cashBalancePence,
        investmentBalancePence: a.investmentBalancePence,
        balancePence: accountBalancePence(a),
        processingPence: sum(processing.filter((d) => d.accountId === a.id).map((d) => d.amountPence)),
        maxDepositPence: this.maxDeposit(a, pending, isaRemaining),
      })),
      recentDeposits: deposits.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10),
    }
  }

  async createDeposit(uid: string, idempotencyKey: string, input: CreateDepositInput, ctx: ProviderContext) {
    const id = DepositService.depositId(uid, idempotencyKey)

    const existing = await this.store.getDeposit(id)
    if (existing) return { deposit: this.checkReplay(existing, input), created: false }

    const user = await this.store.getUser(uid)
    if (!user) throw new ApiError('NOT_FOUND', 'Customer not found')
    if (typeof input.accountId !== 'string') throw new ApiError('VALIDATION_FAILED', 'accountId is required')
    if (input.method !== 'IBT' && input.method !== 'COLLECTION') {
      throw new ApiError('VALIDATION_FAILED', 'method must be IBT or COLLECTION')
    }
    const account = await this.store.getAccount(uid, input.accountId)
    if (!account) throw new ApiError('ACCOUNT_NOT_FOUND', `No account ${input.accountId}`)
    if (input.method === 'IBT' && !user.ibtEligible) {
      throw new ApiError('USER_NOT_ELIGIBLE', 'Instant bank transfer is not available for this account')
    }
    if (input.returnUrl !== undefined && !/^mbdemo(-[a-z0-9]+)?:\/\//.test(input.returnUrl)) {
      throw new ApiError('VALIDATION_FAILED', 'returnUrl must be a mbdemo:// deep link')
    }

    const destination = resolveDestination(account.type, input.destination)
    const accounts = await this.store.listAccounts(uid)
    const pending = await this.store.listDeposits(uid, PENDING_STATUSES)
    validateAmount(input.amountPence, {
      accountType: account.type,
      accountContributedPence:
        account.contributedThisYearPence + sum(pending.filter((d) => d.accountId === account.id).map((d) => d.amountPence)),
      allIsasContributedPence: sum(accounts.map((a) => a.contributedThisYearPence)) + sum(pending.map((d) => d.amountPence)),
    })

    const now = this.nowIso()
    const status = input.method === 'COLLECTION' ? 'SCHEDULED' : 'CREATED'
    const deposit: Deposit = {
      id,
      uid,
      accountId: account.id,
      accountType: account.type,
      amountPence: input.amountPence,
      destination,
      method: input.method,
      status,
      idempotencyKey,
      ...(input.returnUrl ? { returnUrl: input.returnUrl } : {}),
      createdAt: now,
      updatedAt: now,
      history: [{ status, at: now }],
    }
    const result = await this.store.createDeposit(deposit)
    if (!result.created) return { deposit: this.checkReplay(result.deposit, input), created: false }

    if (input.method === 'COLLECTION') {
      await this.store.addUpcomingCollection(uid, deposit.amountPence)
      return { deposit, created: true }
    }

    let payment
    try {
      payment = await this.provider.createPayment(
        { depositId: id, amountPence: deposit.amountPence, returnUrl: input.returnUrl },
        ctx,
      )
    } catch (e) {
      await this.store.transitionDeposit(id, ['CREATED'], 'ABANDONED', this.nowIso(), {}, 'provider_error')
      throw new ApiError('PROVIDER_UNAVAILABLE', 'Instant bank transfer is unavailable, please try again later', {
        cause: String(e),
      })
    }
    const updated = await this.store.transitionDeposit(id, ['CREATED'], 'AWAITING_AUTH', this.nowIso(), {
      providerPaymentId: payment.providerPaymentId,
      authUrl: payment.authUrl,
    })
    return { deposit: updated ?? deposit, created: true }
  }

  async getDeposit(uid: string, id: string) {
    await this.housekeeping(uid)
    const d = await this.store.getDeposit(id)
    // Same 404 for "not yours" as for "doesn't exist", so ids can't be probed.
    if (!d || d.uid !== uid) throw new ApiError('DEPOSIT_NOT_FOUND', `No deposit ${id}`)
    return d
  }

  /** Customer gave up in the app (closed the bank screen and chose Cancel). */
  async cancelDeposit(uid: string, id: string) {
    const d = await this.getDeposit(uid, id)
    return this.apply(d, 'ABANDONED', 'cancelled_by_customer')
  }

  /** Provider webhook. Safe to receive more than once. */
  async handleProviderEvent(event: ProviderWebhookEvent) {
    const fresh = await this.store.recordWebhookEvent(event.eventId, this.nowIso())
    if (!fresh) return { duplicate: true as const }
    const d = await this.store.findDepositByProviderPaymentId(event.providerPaymentId)
    if (!d) throw new ApiError('DEPOSIT_NOT_FOUND', `No deposit for payment ${event.providerPaymentId}`)
    const reason = event.status === 'AUTHORISED' && d.status === 'ABANDONED' ? 'late_approval' : undefined
    return { duplicate: false as const, deposit: await this.apply(d, PROVIDER_EVENTS[event.status], reason) }
  }

  /** Funds have cleared: credit the balance (the backend "settlement" step). */
  async settle(id: string) {
    const settled = await this.store.settleDeposit(id, this.nowIso(), { credit: !this.options.dropLedgerWrite })
    if (settled) return settled
    const d = await this.store.getDeposit(id)
    if (!d) throw new ApiError('DEPOSIT_NOT_FOUND', `No deposit ${id}`)
    if (d.status === 'CLEARED') return d // already settled: idempotent
    throw new ApiError('INVALID_TRANSITION', `Cannot settle a deposit that is ${d.status}`)
  }

  /**
   * Lazy background work, run whenever a customer's data is read:
   * clears PROCESSING deposits after autoSettleSeconds and abandons stale AWAITING_AUTH ones.
   */
  async housekeeping(uid: string) {
    const now = this.clock.now().getTime()
    const open = await this.store.listDeposits(uid, ['AWAITING_AUTH', 'PROCESSING'])
    for (const d of open) {
      const ageMs = now - Date.parse(d.updatedAt)
      if (d.status === 'PROCESSING' && ageMs >= this.options.autoSettleSeconds * 1000) {
        await this.store.settleDeposit(d.id, this.nowIso(), { credit: !this.options.dropLedgerWrite })
      }
      if (d.status === 'AWAITING_AUTH' && ageMs >= this.options.abandonAfterMinutes * 60_000) {
        await this.store.transitionDeposit(d.id, ['AWAITING_AUTH'], 'ABANDONED', this.nowIso(), {}, 'timeout')
      }
    }
  }

  private async apply(d: Deposit, event: DepositEvent, reason?: string): Promise<Deposit> {
    const result = nextStatus(d.status, event)
    if (result.kind === 'noop') return d
    const updated = await this.store.transitionDeposit(d.id, TRANSITIONS[event].from, result.to, this.nowIso(), {}, reason)
    if (updated) return updated
    // Lost a race with another update: re-read and re-apply once.
    const latest = (await this.store.getDeposit(d.id))!
    if (nextStatus(latest.status, event).kind === 'noop') return latest
    throw new ApiError('INVALID_TRANSITION', `Deposit ${d.id} changed while updating`)
  }

  /** Same Idempotency-Key must mean the same request. */
  private checkReplay(existing: Deposit, input: CreateDepositInput): Deposit {
    const same =
      existing.accountId === input.accountId &&
      existing.amountPence === input.amountPence &&
      existing.method === input.method &&
      (input.destination == null || existing.destination === input.destination)
    if (!same) {
      throw new ApiError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different deposit')
    }
    return existing
  }

  private isaRemaining(accounts: Account[], pending: Deposit[]): Pence {
    const used = sum(accounts.map((a) => a.contributedThisYearPence)) + sum(pending.map((d) => d.amountPence))
    return Math.max(0, LIMITS.ISA_ANNUAL_PENCE - used)
  }

  private maxDeposit(a: Account, pending: Deposit[], isaRemaining: Pence): Pence {
    if (a.type !== 'LISA') return isaRemaining
    const lisaUsed = a.contributedThisYearPence + sum(pending.filter((d) => d.accountId === a.id).map((d) => d.amountPence))
    return Math.min(isaRemaining, Math.max(0, LIMITS.LISA_ANNUAL_PENCE - lisaUsed))
  }
}
