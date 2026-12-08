import { describe, expect, it } from 'vitest'
import { resolveDestination } from '../src/domain/allocation'
import { LIMITS, validateAmount } from '../src/domain/limits'
import { nextStatus } from '../src/domain/stateMachine'

describe('resolveDestination (risk #3: wrong balance)', () => {
  it('defaults a Stocks & Shares ISA deposit to Cash when nothing is chosen', () => {
    expect(resolveDestination('SS_ISA')).toBe('CASH')
    expect(resolveDestination('SS_ISA', null)).toBe('CASH')
  })
  it('honours the chosen Stocks & Shares ISA destination', () => {
    expect(resolveDestination('SS_ISA', 'INVESTMENT')).toBe('INVESTMENT')
    expect(resolveDestination('SS_ISA', 'CASH')).toBe('CASH')
  })
  it('always uses Cash for a Lifetime ISA', () => {
    expect(resolveDestination('LISA')).toBe('CASH')
    expect(resolveDestination('LISA', 'CASH')).toBe('CASH')
  })
  it('rejects Investment for a Lifetime ISA', () => {
    expect(() => resolveDestination('LISA', 'INVESTMENT')).toThrow(/only accepts CASH/)
  })
})

describe('validateAmount', () => {
  const ss = { accountType: 'SS_ISA' as const, accountContributedPence: 0, allIsasContributedPence: 0 }
  const lisa = { accountType: 'LISA' as const, accountContributedPence: 0, allIsasContributedPence: 0 }

  it.each([100, 101, 20_000, LIMITS.ISA_ANNUAL_PENCE])('accepts %i pence', (amount) => {
    expect(() => validateAmount(amount, ss)).not.toThrow()
  })
  it.each([0, 99, -100])('rejects %i pence as too low', (amount) => {
    expect(() => validateAmount(amount, ss)).toThrow(expect.objectContaining({ code: 'AMOUNT_TOO_LOW' }))
  })
  it.each([10.5, '100', null, Number.NaN])('rejects non-integer amount %s', (amount) => {
    expect(() => validateAmount(amount, ss)).toThrow(expect.objectContaining({ code: 'AMOUNT_INVALID' }))
  })
  it('enforces the £4,000 Lifetime ISA allowance at the boundary', () => {
    const ctx = { ...lisa, accountContributedPence: 300_000, allIsasContributedPence: 300_000 }
    expect(() => validateAmount(100_000, ctx)).not.toThrow()
    expect(() => validateAmount(100_001, ctx)).toThrow(
      expect.objectContaining({ code: 'LISA_LIMIT_EXCEEDED', details: { remainingPence: 100_000 } }),
    )
  })
  it('enforces the £20,000 overall ISA allowance at the boundary', () => {
    const ctx = { ...ss, allIsasContributedPence: 1_990_000 }
    expect(() => validateAmount(10_000, ctx)).not.toThrow()
    expect(() => validateAmount(10_001, ctx)).toThrow(expect.objectContaining({ code: 'ISA_LIMIT_EXCEEDED' }))
  })
})

describe('deposit state machine', () => {
  it('follows the happy path', () => {
    expect(nextStatus('CREATED', 'AUTH_STARTED')).toEqual({ kind: 'move', to: 'AWAITING_AUTH' })
    expect(nextStatus('AWAITING_AUTH', 'APPROVED')).toEqual({ kind: 'move', to: 'PROCESSING' })
    expect(nextStatus('PROCESSING', 'SETTLED')).toEqual({ kind: 'move', to: 'CLEARED' })
  })
  it('treats a repeated event as a no-op (duplicate webhook)', () => {
    expect(nextStatus('PROCESSING', 'APPROVED')).toEqual({ kind: 'noop' })
    expect(nextStatus('CLEARED', 'SETTLED')).toEqual({ kind: 'noop' })
  })
  it('still accepts a late approval after the deposit was abandoned (risk #1)', () => {
    expect(nextStatus('ABANDONED', 'APPROVED')).toEqual({ kind: 'move', to: 'PROCESSING' })
  })
  it('refuses impossible moves', () => {
    expect(() => nextStatus('CLEARED', 'REJECTED')).toThrow(expect.objectContaining({ code: 'INVALID_TRANSITION' }))
    expect(() => nextStatus('REJECTED', 'SETTLED')).toThrow(expect.objectContaining({ code: 'INVALID_TRANSITION' }))
  })
})
