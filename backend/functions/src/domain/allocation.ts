import { ApiError } from './errors'
import type { AccountType, Destination } from './types'

/**
 * Decides which balance a deposit lands in (test plan risk #3).
 * - Investment products (Stocks & Shares ISA) let the customer choose; if they don't, Cash is used.
 * - Every other product is Cash only.
 */
export function resolveDestination(accountType: AccountType, requested?: Destination | null): Destination {
  if (accountType === 'SS_ISA') return requested ?? 'CASH'
  if (requested && requested !== 'CASH') {
    throw new ApiError('DESTINATION_NOT_ALLOWED', `${accountType} only accepts CASH deposits`)
  }
  return 'CASH'
}
