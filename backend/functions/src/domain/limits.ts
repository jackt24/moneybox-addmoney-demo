import { ApiError } from './errors'
import type { AccountType, Pence } from './types'

export const LIMITS = {
  /** Smallest deposit: £1. */
  MIN_DEPOSIT_PENCE: 100,
  /** Lifetime ISA annual allowance: £4,000. */
  LISA_ANNUAL_PENCE: 400_000,
  /** Overall ISA annual allowance (all ISAs combined, LISA included): £20,000. */
  ISA_ANNUAL_PENCE: 2_000_000,
} as const

export interface LimitContext {
  accountType: AccountType
  /** Cleared + pending contributions into this account this tax year. */
  accountContributedPence: Pence
  /** Cleared + pending contributions into all of the customer's ISAs this tax year. */
  allIsasContributedPence: Pence
}

/** Throws an ApiError if the amount breaks any rule. */
export function validateAmount(amountPence: unknown, ctx: LimitContext): asserts amountPence is Pence {
  if (typeof amountPence !== 'number' || !Number.isInteger(amountPence)) {
    throw new ApiError('AMOUNT_INVALID', 'amountPence must be a whole number of pence')
  }
  if (amountPence < LIMITS.MIN_DEPOSIT_PENCE) {
    throw new ApiError('AMOUNT_TOO_LOW', 'The minimum deposit is £1.00', { minPence: LIMITS.MIN_DEPOSIT_PENCE })
  }
  if (ctx.accountType === 'LISA') {
    const remaining = LIMITS.LISA_ANNUAL_PENCE - ctx.accountContributedPence
    if (amountPence > remaining) {
      throw new ApiError('LISA_LIMIT_EXCEEDED', 'This would take you over your £4,000 Lifetime ISA allowance', {
        remainingPence: Math.max(0, remaining),
      })
    }
  }
  const isaRemaining = LIMITS.ISA_ANNUAL_PENCE - ctx.allIsasContributedPence
  if (amountPence > isaRemaining) {
    throw new ApiError('ISA_LIMIT_EXCEEDED', 'This would take you over your £20,000 ISA allowance', {
      remainingPence: Math.max(0, isaRemaining),
    })
  }
}
