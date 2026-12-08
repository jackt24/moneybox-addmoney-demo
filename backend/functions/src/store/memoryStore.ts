import type { Account, Deposit, DepositStatus, LedgerEntry, User } from '../domain/types'
import type { Store } from './store'

const clone = <T>(x: T): T => structuredClone(x)

/** In-memory Store used by unit tests. Behaves like FirestoreStore, minus the network. */
export class MemoryStore implements Store {
  users = new Map<string, User>()
  accounts = new Map<string, Account>() // key: uid/accountId
  deposits = new Map<string, Deposit>()
  ledger: LedgerEntry[] = []
  webhookEvents = new Set<string>()

  async getUser(uid: string) {
    const u = this.users.get(uid)
    return u ? clone(u) : null
  }
  async listAccounts(uid: string) {
    return [...this.accounts.values()].filter((a) => a.uid === uid).map(clone)
  }
  async getAccount(uid: string, accountId: string) {
    const a = this.accounts.get(`${uid}/${accountId}`)
    return a ? clone(a) : null
  }
  async getDeposit(id: string) {
    const d = this.deposits.get(id)
    return d ? clone(d) : null
  }
  async findDepositByProviderPaymentId(providerPaymentId: string) {
    const d = [...this.deposits.values()].find((x) => x.providerPaymentId === providerPaymentId)
    return d ? clone(d) : null
  }
  async listDeposits(uid: string, statuses?: DepositStatus[]) {
    return [...this.deposits.values()]
      .filter((d) => d.uid === uid && (!statuses || statuses.includes(d.status)))
      .map(clone)
  }
  async createDeposit(deposit: Deposit) {
    const existing = this.deposits.get(deposit.id)
    if (existing) return { deposit: clone(existing), created: false }
    this.deposits.set(deposit.id, clone(deposit))
    return { deposit: clone(deposit), created: true }
  }
  async transitionDeposit(
    id: string,
    from: DepositStatus[],
    to: DepositStatus,
    at: string,
    patch: Partial<Deposit> = {},
    reason?: string,
  ) {
    const d = this.deposits.get(id)
    if (!d || !from.includes(d.status)) return null
    Object.assign(d, patch, { status: to, updatedAt: at })
    d.history.push({ status: to, at, ...(reason ? { reason } : {}) })
    return clone(d)
  }
  async settleDeposit(id: string, at: string, options: { credit?: boolean } = {}) {
    const d = this.deposits.get(id)
    if (!d || d.status !== 'PROCESSING') return null
    if (options.credit !== false) {
      const a = this.accounts.get(`${d.uid}/${d.accountId}`)!
      if (d.destination === 'CASH') a.cashBalancePence += d.amountPence
      else a.investmentBalancePence += d.amountPence
      a.contributedThisYearPence += d.amountPence
      this.ledger.push({
        id: `ledger_${d.id}`,
        depositId: d.id,
        uid: d.uid,
        accountId: d.accountId,
        destination: d.destination,
        amountPence: d.amountPence,
        createdAt: at,
      })
    }
    d.status = 'CLEARED'
    d.updatedAt = at
    d.history.push({ status: 'CLEARED', at })
    return clone(d)
  }
  async addUpcomingCollection(uid: string, amountPence: number) {
    this.users.get(uid)!.upcomingCollectionPence += amountPence
  }
  async recordWebhookEvent(eventId: string) {
    if (this.webhookEvents.has(eventId)) return false
    this.webhookEvents.add(eventId)
    return true
  }
  async listLedger(uid: string) {
    return this.ledger.filter((l) => l.uid === uid).map(clone)
  }
  async reset() {
    this.users.clear()
    this.accounts.clear()
    this.deposits.clear()
    this.ledger = []
    this.webhookEvents.clear()
  }
  async putUser(user: User) {
    this.users.set(user.uid, clone(user))
  }
  async putAccount(account: Account) {
    this.accounts.set(`${account.uid}/${account.id}`, clone(account))
  }
}
