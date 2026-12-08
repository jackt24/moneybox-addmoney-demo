/**
 * Provider verification: does our API keep the promises in the app's contract?
 *
 * Reads the pact file the Android app's consumer test wrote
 * (<repo>/pacts/mbdemo-app-mbdemo-api.json), starts the real Express app on a
 * random port, and replays every interaction in the file against it. Each
 * response is compared with what the app said it needs. Any difference fails.
 *
 * Run it with: npm run test:pact (after the consumer test has written the pact file)
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { Verifier } from '@pact-foundation/pact'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { createApp } from '../../src/api/app'
import { config } from '../../src/config'
import type { PaymentProvider } from '../../src/payments/paymentProvider'
import { DepositService, systemClock } from '../../src/service/depositService'
import { SEED } from '../../src/service/seed'
import { MemoryStore } from '../../src/store/memoryStore'

const PACT_FILE = resolve(__dirname, '../../../../pacts/mbdemo-app-mbdemo-api.json')

// ---------------------------------------------------------------- the app under test

// The real app, with in-memory storage instead of Firestore and a fake login check.
const store = new MemoryStore()

const notUsed: PaymentProvider = {
  createPayment: async () => {
    throw new Error('Not needed for GET /accounts')
  },
}

const service = new DepositService(store, notUsed, systemClock, {
  autoSettleSeconds: 20,
  abandonAfterMinutes: 15,
})

const app = createApp({
  config,
  service,
  // Only our own test token is accepted; requestFilter below swaps it in.
  verifyIdToken: async (token) => {
    if (token === 'test-token-alex') return 'user-alex'
    throw new Error('bad token')
  },
})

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
        'alex has a Lifetime ISA and a Stocks & Shares ISA': async () => {
          await store.reset()
          for (const customer of SEED) {
            await store.putUser(customer.user)
            for (const account of customer.accounts) await store.putAccount(account)
          }
        },
      },

      // The contract has an example token ("Bearer test-token").
      // Swap in one that our fake login accepts.
      requestFilter: (req, _res, next) => {
        req.headers.authorization = 'Bearer test-token-alex'
        next()
      },

      logLevel: 'warn',
    }).verifyProvider()
  }, 60_000)
})
