import { ApiError } from './errors'
import type { DepositStatus } from './types'

export type DepositEvent = 'AUTH_STARTED' | 'APPROVED' | 'REJECTED' | 'ABANDONED' | 'SETTLED'

/** For each event: the statuses it may be applied from, and the status it moves to. */
export const TRANSITIONS: Record<DepositEvent, { from: DepositStatus[]; to: DepositStatus }> = {
  AUTH_STARTED: { from: ['CREATED'], to: 'AWAITING_AUTH' },
  // ABANDONED is allowed: if the bank approves after we stopped waiting (timeout or the customer
  // cancelled in the app) the money has still left their account, so we must still credit it (risk #1).
  APPROVED: { from: ['AWAITING_AUTH', 'ABANDONED'], to: 'PROCESSING' },
  REJECTED: { from: ['AWAITING_AUTH'], to: 'REJECTED' },
  ABANDONED: { from: ['CREATED', 'AWAITING_AUTH'], to: 'ABANDONED' },
  SETTLED: { from: ['PROCESSING'], to: 'CLEARED' },
}

export type TransitionResult =
  | { kind: 'move'; to: DepositStatus }
  /** The event was already applied (e.g. a duplicate webhook): do nothing, but don't fail. */
  | { kind: 'noop' }

export function nextStatus(current: DepositStatus, event: DepositEvent): TransitionResult {
  const rule = TRANSITIONS[event]
  if (rule.from.includes(current)) return { kind: 'move', to: rule.to }
  if (current === rule.to) return { kind: 'noop' }
  throw new ApiError('INVALID_TRANSITION', `Cannot apply ${event} to a deposit that is ${current}`, {
    current,
    event,
  })
}

/** Statuses that still count against the allowance before they clear. */
export const PENDING_STATUSES: DepositStatus[] = ['CREATED', 'AWAITING_AUTH', 'PROCESSING']
