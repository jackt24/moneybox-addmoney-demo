import type { Account, User } from '../domain/types'

/** Password for every seeded customer (emulator / test environments only). */
export const SEED_PASSWORD = 'Passw0rd!'

export interface SeedCustomer {
  user: User
  accounts: Account[]
  note: string
}

const acc = (uid: string, a: Omit<Account, 'uid'>): Account => ({ uid, ...a })

/** Stable, well-known test data. Ids never change so tests can rely on them. */
export const SEED: SeedCustomer[] = [
  {
    note: 'Eligible for IBT. Has a Lifetime ISA (£3,000 allowance left) and a Stocks & Shares ISA. Total £8,072.80.',
    user: { uid: 'user-alex', email: 'alex@mbdemo.test', firstName: 'Alex', ibtEligible: true, upcomingCollectionPence: 0 },
    accounts: [
      acc('user-alex', {
        id: 'lisa',
        type: 'LISA',
        name: 'Lifetime ISA',
        cashBalancePence: 280_000,
        investmentBalancePence: 0,
        contributedThisYearPence: 100_000,
      }),
      acc('user-alex', {
        id: 'ss-isa',
        type: 'SS_ISA',
        name: 'Stocks & Shares ISA',
        cashBalancePence: 100_000,
        investmentBalancePence: 427_280,
        contributedThisYearPence: 300_000,
      }),
    ],
  },
  {
    note: 'NOT eligible for IBT (Weekly Collection only).',
    user: { uid: 'user-sam', email: 'sam@mbdemo.test', firstName: 'Sam', ibtEligible: false, upcomingCollectionPence: 2_500 },
    accounts: [
      acc('user-sam', {
        id: 'lisa',
        type: 'LISA',
        name: 'Lifetime ISA',
        cashBalancePence: 50_000,
        investmentBalancePence: 0,
        contributedThisYearPence: 50_000,
      }),
      acc('user-sam', {
        id: 'ss-isa',
        type: 'SS_ISA',
        name: 'Stocks & Shares ISA',
        cashBalancePence: 10_000,
        investmentBalancePence: 90_000,
        contributedThisYearPence: 100_000,
      }),
    ],
  },
  {
    note: 'Eligible, Stocks & Shares ISA only, just £100 of ISA allowance left (boundary testing).',
    user: { uid: 'user-jo', email: 'jo@mbdemo.test', firstName: 'Jo', ibtEligible: true, upcomingCollectionPence: 0 },
    accounts: [
      acc('user-jo', {
        id: 'ss-isa',
        type: 'SS_ISA',
        name: 'Stocks & Shares ISA',
        cashBalancePence: 500_000,
        investmentBalancePence: 1_490_000,
        contributedThisYearPence: 1_990_000,
      }),
    ],
  },
]
