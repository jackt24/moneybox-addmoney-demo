/**
 * Provider verification: does our API keep the promises in the app's contract?
 *
 * Reads the pact file the Android app's consumer test wrote
 * (<repo>/pacts/mbdemo-app-mbdemo-api.json), starts the real Express app on a
 * random port, and replays every interaction in the file against it. Each
 * response is compared with what the app said it needs. Any difference fails.
 *
 * Run it with: npm run test:pact (after the consumer test has written the pact file)
 *
 * The GET /accounts part (the first state handler and the token swap) was
 * written by hand by the repo owner (jackt24), following
 * docs/guides/pact-get-accounts.pdf. The deposit states, the fake bank
 * connection and per-customer sign-in were added afterwards with Claude Code
 * for the app's other endpoints (see android/.../contract/DepositsPactTest.kt).
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { Verifier } from '@pact-foundation/pact'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { createApp } from '../../src/api/app'
import { config } from '../../src/config'
import type { Deposit } from '../../src/domain/types'
import type { PaymentProvider } from '../../src/payments/paymentProvider'
import { DepositService, systemClock } from '../../src/service/depositService'
import { SEED } from '../../src/service/seed'
import { MemoryStore } from '../../src/store/memoryStore'

const PACT_FILE = resolve(__dirname, '../../../../pacts/mbdemo-app-mbdemo-api.json')

// ---------------------------------------------------------------- the app under test

// The real app, with in-memory storage instead of Firestore and a fake login check.
const store = new MemoryStore()

// A stand-in for the bank connection (Plaid). A provider state can take it down.
const bank = { down: false }
const fakeBank: PaymentProvider = {
  createPayment: async () => {
    if (bank.down) throw new Error('bank connection down')
    return {
      providerPaymentId: 'pay_contract_1',
      authUrl: 'https://bank.example/authorise/pay_contract_1',
    }
  },
}

const service = new DepositService(store, fakeBank, systemClock, {
  autoSettleSeconds: 20,
  abandonAfterMinutes: 15,
})

const app = createApp({
  config,
  service,
  // Only our own test tokens are accepted; requestFilter below swaps one in.
  verifyIdToken: async (token) => {
    if (token === 'test-token-alex') return 'user-alex'
    if (token === 'test-token-sam') return 'user-sam'
    throw new Error('bad token')
  },
})

// Who the request is sent as. Each state handler chooses.
let signedInAs: 'alex' | 'sam' = 'alex'

/** Fresh seed data, a working bank connection, signed in as `who`. */
async function seed(who: 'alex' | 'sam') {
  await store.reset()
  for (const customer of SEED) {
    await store.putUser(customer.user)
    for (const account of customer.accounts) await store.putAccount(account)
  }
  bank.down = false
  signedInAs = who
}

// ---------------------------------------------------------------- server lifecycle

let server: Server
let baseUrl = ''

beforeAll(async () => {
  server = createServer(app)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => new Promise<void>((done) => server.close(() => done())))

// ---------------------------------------------------------------- verification

describe('Pact verification: mbdemo-api against the mbdemo-app contract', () => {
  it('honours every interaction in the contract', async () => {
    await new Verifier({
      provider: 'mbdemo-api',
      providerBaseUrl: baseUrl,
      pactUrls: [PACT_FILE],

      // Provider states: put the data in place that each interaction assumes ("given ...").
      stateHandlers: {
        // GET /accounts (written by hand, see the top of this file). Also used by
        // several deposit interactions.
        'alex has a Lifetime ISA and a Stocks & Shares ISA': async () => {
          await seed('alex')
        },

        // Deposit endpoints (added afterwards).
        'sam is not eligible for instant bank transfer': async () => {
          await seed('sam')
        },
        'alex is signed in and the bank connection is down': async () => {
          await seed('alex')
          bank.down = true
        },
        'alex has deposit dep_contract_1 waiting for bank approval': async () => {
          await seed('alex')
          const now = new Date().toISOString()
          const deposit: Deposit = {
            id: 'dep_contract_1',
            uid: 'user-alex',
            accountId: 'lisa',
            accountType: 'LISA',
            amountPence: 5_000,
            destination: 'CASH',
            method: 'IBT',
            status: 'AWAITING_AUTH',
            idempotencyKey: 'contract-1',
            providerPaymentId: 'pay_contract_1',
            authUrl: 'https://bank.example/authorise/pay_contract_1',
            createdAt: now,
            updatedAt: now,
            history: [{ status: 'AWAITING_AUTH', at: now }],
          }
          await store.createDeposit(deposit)
        },
      },

      // The contract has an example token ("Bearer test-token").
      // Swap in one that our fake login accepts, for the state's customer.
      requestFilter: (req, _res, next) => {
        req.headers.authorization = `Bearer test-token-${signedInAs}`
        next()
      },

      logLevel: 'warn',
    }).verifyProvider()
  }, 60_000)
})
