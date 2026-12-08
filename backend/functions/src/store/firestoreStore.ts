import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import type { Account, Deposit, DepositStatus, LedgerEntry, User } from '../domain/types'
import type { Store } from './store'

/**
 * Firestore layout
 *   users/{uid}                      User
 *   users/{uid}/accounts/{accountId} Account
 *   deposits/{depositId}             Deposit
 *   ledger/{entryId}                 LedgerEntry
 *   webhookEvents/{eventId}          { at }
 */
export class FirestoreStore implements Store {
  constructor(private readonly db: Firestore) {}

  private users = () => this.db.collection('users')
  private accounts = (uid: string) => this.users().doc(uid).collection('accounts')
  private deposits = () => this.db.collection('deposits')
  private ledger = () => this.db.collection('ledger')

  async getUser(uid: string) {
    const snap = await this.users().doc(uid).get()
    return snap.exists ? (snap.data() as User) : null
  }
  async listAccounts(uid: string) {
    const snap = await this.accounts(uid).orderBy('type').get()
    return snap.docs.map((d) => d.data() as Account)
  }
  async getAccount(uid: string, accountId: string) {
    const snap = await this.accounts(uid).doc(accountId).get()
    return snap.exists ? (snap.data() as Account) : null
  }
  async getDeposit(id: string) {
    const snap = await this.deposits().doc(id).get()
    return snap.exists ? (snap.data() as Deposit) : null
  }
  async findDepositByProviderPaymentId(providerPaymentId: string) {
    const snap = await this.deposits().where('providerPaymentId', '==', providerPaymentId).limit(1).get()
    return snap.empty ? null : (snap.docs[0].data() as Deposit)
  }
  async listDeposits(uid: string, statuses?: DepositStatus[]) {
    let q = this.deposits().where('uid', '==', uid)
    if (statuses) q = q.where('status', 'in', statuses)
    const snap = await q.get()
    return snap.docs.map((d) => d.data() as Deposit)
  }
  async createDeposit(deposit: Deposit) {
    const ref = this.deposits().doc(deposit.id)
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      if (snap.exists) return { deposit: snap.data() as Deposit, created: false }
      tx.create(ref, deposit)
      return { deposit, created: true }
    })
  }
  async transitionDeposit(
    id: string,
    from: DepositStatus[],
    to: DepositStatus,
    at: string,
    patch: Partial<Deposit> = {},
    reason?: string,
  ) {
    const ref = this.deposits().doc(id)
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      if (!snap.exists) return null
      const d = snap.data() as Deposit
      if (!from.includes(d.status)) return null
      const change = { status: to, at, ...(reason ? { reason } : {}) }
      const updated: Deposit = { ...d, ...patch, status: to, updatedAt: at, history: [...d.history, change] }
      tx.set(ref, updated)
      return updated
    })
  }
  async settleDeposit(id: string, at: string, options: { credit?: boolean } = {}) {
    const ref = this.deposits().doc(id)
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      if (!snap.exists) return null
      const d = snap.data() as Deposit
      if (d.status !== 'PROCESSING') return null
      if (options.credit !== false) {
        const balanceField = d.destination === 'CASH' ? 'cashBalancePence' : 'investmentBalancePence'
        tx.update(this.accounts(d.uid).doc(d.accountId), {
          [balanceField]: FieldValue.increment(d.amountPence),
          contributedThisYearPence: FieldValue.increment(d.amountPence),
        })
        const entry: LedgerEntry = {
          id: `ledger_${d.id}`,
          depositId: d.id,
          uid: d.uid,
          accountId: d.accountId,
          destination: d.destination,
          amountPence: d.amountPence,
          createdAt: at,
        }
        tx.create(this.ledger().doc(entry.id), entry)
      }
      const updated: Deposit = {
        ...d,
        status: 'CLEARED',
        updatedAt: at,
        history: [...d.history, { status: 'CLEARED', at }],
      }
      tx.set(ref, updated)
      return updated
    })
  }
  async addUpcomingCollection(uid: string, amountPence: number) {
    await this.users().doc(uid).update({ upcomingCollectionPence: FieldValue.increment(amountPence) })
  }
  async recordWebhookEvent(eventId: string, at: string) {
    try {
      await this.db.collection('webhookEvents').doc(eventId).create({ at })
      return true
    } catch (e) {
      // ALREADY_EXISTS (gRPC code 6): we have processed this event before
      if ((e as { code?: number }).code === 6) return false
      throw e
    }
  }
  async listLedger(uid: string) {
    const snap = await this.ledger().where('uid', '==', uid).get()
    return snap.docs.map((d) => d.data() as LedgerEntry)
  }
  async reset() {
    for (const name of ['users', 'deposits', 'ledger', 'webhookEvents', 'mockPlaidPayments']) {
      await this.db.recursiveDelete(this.db.collection(name))
    }
  }
  async putUser(user: User) {
    await this.users().doc(user.uid).set(user)
  }
  async putAccount(account: Account) {
    await this.accounts(account.uid).doc(account.id).set(account)
  }
}
