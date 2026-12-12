/**
 * The seeded test customers and accounts (backend/functions/src/service/seed.ts). The data is reset
 * before every scenario, so these balances are always the starting point.
 */
/** Every test customer's password: the TEST_PASSWORD environment variable (a GitHub Actions secret in CI). */
export function password() {
    const value = process.env.TEST_PASSWORD
    if (!value) throw new Error('TEST_PASSWORD is not set. See tests/e2e/README.md')
    return value
}

export const CUSTOMERS = {
    alex: 'alex@mbdemo.test', // eligible for instant bank transfer, LISA + Stocks & Shares ISA
    sam: 'sam@mbdemo.test', //   not eligible for instant bank transfer
    jo: 'jo@mbdemo.test', //     £100 of ISA allowance left
}

/** Account names as the customer sees them, to the ids used in the app's automation ids. */
export const ACCOUNTS = {
    'Lifetime ISA': 'lisa',
    'Stocks & Shares ISA': 'ss-isa',
}

/** Destination names in the "Where would you like your money to go?" sheet. */
export const DESTINATIONS = {
    'Available cash': 'cash',
    'Investment allocation': 'investment',
}

export function emailOf(customer) {
    const email = CUSTOMERS[customer]
    if (!email) throw new Error(`Unknown test customer "${customer}". Known: ${Object.keys(CUSTOMERS).join(', ')}`)
    return email
}

export function accountId(name) {
    const id = ACCOUNTS[name]
    if (!id) throw new Error(`Unknown account "${name}". Known: ${Object.keys(ACCOUNTS).join(', ')}`)
    return id
}
