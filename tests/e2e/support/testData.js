/**
 * The seeded test customers and accounts (backend/functions/src/service/seed.ts). The data is reset
 * before every scenario, so these balances are always the starting point.
 */
export const PASSWORD = 'Passw0rd!'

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
