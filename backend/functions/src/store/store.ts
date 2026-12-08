import type { Account, Deposit, DepositStatus, LedgerEntry, User } from '../domain/types'

/**
 * Persistence boundary. The service layer only talks to this interface, so the business
 * rules can be unit tested against MemoryStore and run for real against FirestoreStore.
 * Every method that changes more than one record is atomic.
 */
export interface Store {
  getUser(uid: string): Promise<User | null>
  listAccounts(uid: string): Promise<Account[]>
  getAccount(uid: string, accountId: string): Promise<Account | null>
  getDeposit(id: string): Promise<Deposit | null>
  findDepositByProviderPaymentId(providerPaymentId: string): Promise<Deposit | null>
  listDeposits(uid: string, statuses?: DepositStatus[]): Promise<Deposit[]>

  /** Inserts the deposit unless one with the same id already exists (idempotency). */
  createDeposit(deposit: Deposit): Promise<{ deposit: Deposit; created: boolean }>

  /**
   * Atomic compare-and-set: moves the deposit to `to` only if it is currently in one of `from`.
   * Returns the updated deposit, or null if the status did not match.
   */
  transitionDeposit(
    id: string,
    from: DepositStatus[],
    to: DepositStatus,
    at: string,
    patch?: Partial<Deposit>,
    reason?: string,
  ): Promise<Deposit | null>

  /**
   * Atomic: PROCESSING -> CLEARED, credits the right balance and writes a ledger entry.
   * `credit: false` is a fault-injection hook that "loses" the ledger write (test plan risk #1).
   */
  settleDeposit(id: string, at: string, options?: { credit?: boolean }): Promise<Deposit | null>

  addUpcomingCollection(uid: string, amountPence: number): Promise<void>

  /** Records a webhook event id. Returns false if it was already recorded (duplicate). */
  recordWebhookEvent(eventId: string, at: string): Promise<boolean>

  listLedger(uid: string): Promise<LedgerEntry[]>

  // Seeding / test support
  reset(): Promise<void>
  putUser(user: User): Promise<void>
  putAccount(account: Account): Promise<void>
}
