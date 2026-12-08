/** All money is held as integer pence to avoid floating point rounding errors. */
export type Pence = number

export type AccountType = 'LISA' | 'SS_ISA'
export type Destination = 'CASH' | 'INVESTMENT'
export type Method = 'IBT' | 'COLLECTION'

export type DepositStatus =
  | 'CREATED' // saved, provider not contacted yet
  | 'AWAITING_AUTH' // customer sent to their bank
  | 'PROCESSING' // bank approved, funds not cleared yet ("Processing" pill)
  | 'CLEARED' // funds cleared and credited to the balance
  | 'REJECTED' // bank declined
  | 'ABANDONED' // customer cancelled / never came back
  | 'SCHEDULED' // Weekly Collection: added to the next collection

export interface User {
  uid: string
  email: string
  firstName: string
  /** Whether the customer can use Instant Bank Transfer. */
  ibtEligible: boolean
  upcomingCollectionPence: Pence
}

export interface Account {
  id: string
  uid: string
  type: AccountType
  name: string
  cashBalancePence: Pence
  investmentBalancePence: Pence
  /** Cleared contributions this tax year (used for allowance limits). */
  contributedThisYearPence: Pence
}

export interface StatusChange {
  status: DepositStatus
  at: string
  reason?: string
}

export interface Deposit {
  id: string
  uid: string
  accountId: string
  accountType: AccountType
  amountPence: Pence
  destination: Destination
  method: Method
  status: DepositStatus
  idempotencyKey: string
  returnUrl?: string
  providerPaymentId?: string
  authUrl?: string
  createdAt: string
  updatedAt: string
  history: StatusChange[]
}

export interface LedgerEntry {
  id: string
  depositId: string
  uid: string
  accountId: string
  destination: Destination
  amountPence: Pence
  createdAt: string
}

export const accountBalancePence = (a: Account): Pence => a.cashBalancePence + a.investmentBalancePence
