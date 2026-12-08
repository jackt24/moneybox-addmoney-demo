/**
 * Keeps backend/openapi.yaml honest.
 *
 * Runs the real Express app (createApp + mock Plaid + test routes) on a local port, with in-memory
 * storage, and calls it over HTTP like any client would. Every response must:
 *   - have a status the spec documents for that operation, and
 *   - match the JSON Schema the spec gives for that status.
 * At the end, every operation in the spec must have been called, and every route in the app must be
 * in the spec. If someone changes the API without the spec (or the other way round), this fails.
 *
 * It also tests the HTTP layer itself (auth middleware, status codes, headers), which the service
 * tests in depositService.test.ts never touch.
 */
import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'
import type { Router } from 'express'
import type { Auth } from 'firebase-admin/auth'
import type { Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { createApp } from '../src/api/app'
import { testRouter } from '../src/api/testRoutes'
import { config } from '../src/config'
import { MockPlaidProvider, mockPlaidRouter } from '../src/mockPlaid/mockPlaid'
import { sign } from '../src/payments/signature'
import { DepositService, systemClock } from '../src/service/depositService'
import { MemoryStore } from '../src/store/memoryStore'

// ---------------------------------------------------------------- the spec

type Method = 'get' | 'post'
interface Spec {
  paths: Record<string, Partial<Record<Method, { responses: Record<string, ResponseObj> }>>>
  components: { responses: Record<string, ResponseObj> }
}
interface ResponseObj {
  $ref?: string
  content?: { 'application/json'?: { schema?: { $ref?: string } } }
}

const spec = parse(readFileSync(join(__dirname, '../../openapi.yaml'), 'utf8')) as Spec
const ajv = new Ajv2020({ strict: false, allErrors: true })
addFormats(ajv)
ajv.addSchema({ $id: 'spec', components: spec.components }, 'spec')

/** "/deposits/{id}" style template for every operation in the spec. */
const documented = new Set(
  Object.entries(spec.paths).flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${path}`)),
)
const called = new Set<string>()

function expectMatchesSpec(method: Method, template: string, status: number, body: unknown) {
  const op = spec.paths[template]?.[method]
  expect(op, `${method.toUpperCase()} ${template} is not in openapi.yaml`).toBeDefined()
  let response = op!.responses[String(status)]
  expect(response, `${method.toUpperCase()} ${template} returned ${status}, which the spec does not document`).toBeDefined()
  if (response.$ref) response = spec.components.responses[response.$ref.split('/').pop()!]
  const ref = response.content?.['application/json']?.schema?.$ref
  expect(ref, `no schema for ${method.toUpperCase()} ${template} ${status}`).toBeDefined()
  const validate = ajv.getSchema(`spec${ref}`)!
  const ok = validate(body)
  expect(ok, `${method.toUpperCase()} ${template} ${status} body does not match ${ref}:\n` +
    `${ajv.errorsText(validate.errors, { separator: '\n' })}\n${JSON.stringify(body, null, 2)}`).toBe(true)
  called.add(`${method.toUpperCase()} ${template}`)
}

// ---------------------------------------------------------------- the app under test

/** Just enough of Firestore for the mock Plaid provider: collection(name).doc(id).get/set/update. */
function fakeFirestore(): Firestore {
  const docs = new Map<string, Record<string, unknown>>()
  return {
    collection: (name: string) => ({
      doc: (id: string) => {
        const key = `${name}/${id}`
        return {
          get: async () => ({ exists: docs.has(key), data: () => structuredClone(docs.get(key)) }),
          set: async (v: Record<string, unknown>) => void docs.set(key, structuredClone(v)),
          update: async (v: Record<string, unknown>) => void docs.set(key, { ...docs.get(key), ...v }),
        }
      },
    }),
  } as unknown as Firestore
}

/** The test routes only need these two Auth calls. */
const fakeAuth = {
  getUser: async () => {
    throw new Error('not found')
  },
  createUser: async () => ({}),
} as unknown as Auth

const TOKENS: Record<string, string> = { 'token-alex': 'user-alex', 'token-sam': 'user-sam' }
const WEBHOOK_SECRET = 'test-webhook-secret'

const cfg = {
  ...config,
  webhookSecret: WEBHOOK_SECRET,
  internalApiBase: '', // set once the server has a port
  faults: { webhookDelayMs: 0, duplicateWebhook: false, dropLedgerWrite: false, providerDown: false },
}
const store = new MemoryStore()
const db = fakeFirestore()
const service = new DepositService(store, new MockPlaidProvider(db, cfg), systemClock, {
  autoSettleSeconds: 3600, // settle explicitly with /test/settle
  abandonAfterMinutes: 60,
})
const extraRoutes: Array<[string, Router]> = [
  ['/mock-plaid', mockPlaidRouter(db, cfg)],
  ['/test', testRouter(store, fakeAuth, service)],
]
const app = createApp({
  config: cfg,
  service,
  verifyIdToken: async (token) => {
    if (!TOKENS[token]) throw new Error('bad token')
    return TOKENS[token]
  },
  extraRoutes,
})

let server: Server
let base = ''

beforeAll(async () => {
  server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  cfg.internalApiBase = base // the mock provider sends its webhook here
})
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

interface CallOptions {
  token?: string
  body?: unknown
  rawBody?: string
  headers?: Record<string, string>
  params?: Record<string, string>
}

/**
 * Call an operation by its spec path template, check the response against the spec, and return the
 * status and body for the test's own assertions.
 */
async function call(method: Method, template: string, opts: CallOptions = {}) {
  const path = template.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(opts.params![name]))
  const headers: Record<string, string> = { ...opts.headers }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  const body = opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body))
  if (body !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(base + path, { method: method.toUpperCase(), headers, body })
  const json = (await res.json()) as any // eslint-disable-line @typescript-eslint/no-explicit-any
  expectMatchesSpec(method, template, res.status, json)
  return { status: res.status, body: json }
}

const ibt = (accountId: string, amountPence: number, destination?: string) => ({
  accountId,
  amountPence,
  method: 'IBT',
  ...(destination ? { destination } : {}),
  returnUrl: 'mbdemo-dev://payment-return',
})
const key = (k: string) => ({ 'idempotency-key': k })
const signed = (event: object) => {
  const raw = JSON.stringify(event)
  return { rawBody: raw, headers: { 'x-mock-plaid-signature': sign(raw, WEBHOOK_SECRET) } }
}

// ---------------------------------------------------------------- the tests (run in order)

describe('API matches backend/openapi.yaml', () => {
  it('test routes: reset and seed', async () => {
    expect((await call('post', '/test/reset')).body.reset).toBe(true)
    expect((await call('post', '/test/seed')).body.seeded).toHaveLength(3)
  })

  it('health and accounts', async () => {
    expect((await call('get', '/health')).status).toBe(200)
    expect((await call('get', '/accounts')).status).toBe(401)
    expect((await call('get', '/accounts', { token: 'not-a-token' })).body.error.code).toBe('UNAUTHENTICATED')
    const { body } = await call('get', '/accounts', { token: 'token-alex' })
    expect(body.totalValuePence).toBe(807_280)
  })

  let depositId = ''
  let paymentId = ''

  it('POST /deposits: created, replay and the error cases', async () => {
    const created = await call('post', '/deposits', { token: 'token-alex', headers: key('k1'), body: ibt('ss-isa', 20_000, 'INVESTMENT') })
    expect(created.status).toBe(201)
    expect(created.body.deposit.status).toBe('AWAITING_AUTH')
    depositId = created.body.deposit.id
    paymentId = created.body.deposit.providerPaymentId

    const replay = await call('post', '/deposits', { token: 'token-alex', headers: key('k1'), body: ibt('ss-isa', 20_000, 'INVESTMENT') })
    expect(replay.status).toBe(200)
    expect(replay.body.deposit.id).toBe(depositId)

    const errors: Array<[CallOptions, number, string]> = [
      [{ token: 'token-alex', body: ibt('lisa', 20_000) }, 400, 'IDEMPOTENCY_KEY_REQUIRED'],
      [{ token: 'token-alex', headers: key('k1'), body: ibt('lisa', 30_000) }, 422, 'IDEMPOTENCY_KEY_REUSED'],
      [{ token: 'token-alex', headers: key('k2'), body: ibt('lisa', 50) }, 422, 'AMOUNT_TOO_LOW'],
      [{ token: 'token-alex', headers: key('k3'), body: ibt('lisa', 20_000, 'INVESTMENT') }, 422, 'DESTINATION_NOT_ALLOWED'],
      [{ token: 'token-alex', headers: key('k4'), body: ibt('lisa', 500_000) }, 422, 'LISA_LIMIT_EXCEEDED'],
      [{ token: 'token-alex', headers: key('k5'), body: ibt('nope', 20_000) }, 404, 'ACCOUNT_NOT_FOUND'],
      [{ token: 'token-alex', headers: key('k6'), body: { ...ibt('lisa', 20_000), method: 'CHEQUE' } }, 400, 'VALIDATION_FAILED'],
      [{ token: 'token-sam', headers: key('k7'), body: ibt('lisa', 20_000) }, 403, 'USER_NOT_ELIGIBLE'],
      [{ headers: key('k8'), body: ibt('lisa', 20_000) }, 401, 'UNAUTHENTICATED'],
    ]
    for (const [opts, status, code] of errors) {
      const res = await call('post', '/deposits', opts)
      expect([res.status, res.body.error.code]).toEqual([status, code])
    }

    const collection = await call('post', '/deposits', {
      token: 'token-alex',
      headers: key('k9'),
      body: { accountId: 'lisa', amountPence: 2_500, method: 'COLLECTION' },
    })
    expect([collection.status, collection.body.deposit.status]).toEqual([201, 'SCHEDULED'])
  })

  it('mock Plaid: read the payment, then approve (which sends the signed webhook)', async () => {
    const payment = await call('get', '/mock-plaid/payments/{id}', { params: { id: paymentId } })
    expect(payment.body).toMatchObject({ status: 'PENDING', amountPence: 20_000 })
    expect((await call('get', '/mock-plaid/payments/{id}', { params: { id: 'mockpay_nope' } })).status).toBe(404)

    const bad = await call('post', '/mock-plaid/payments/{id}/decision', { params: { id: paymentId }, body: { decision: 'MAYBE' } })
    expect(bad.status).toBe(400)
    const approved = await call('post', '/mock-plaid/payments/{id}/decision', { params: { id: paymentId }, body: { decision: 'APPROVE' } })
    expect(approved.body.returnUrl).toBe(`mbdemo-dev://payment-return?depositId=${depositId}&result=approved`)
  })

  it('GET /deposits/{id}: the webhook moved it to PROCESSING; other ids are 404', async () => {
    const res = await call('get', '/deposits/{id}', { token: 'token-alex', params: { id: depositId } })
    expect(res.body.deposit.status).toBe('PROCESSING')
    const other = await call('get', '/deposits/{id}', { token: 'token-sam', params: { id: depositId } })
    expect([other.status, other.body.error.code]).toEqual([404, 'DEPOSIT_NOT_FOUND'])
  })

  it('test routes: settle and the ledger', async () => {
    const settled = await call('post', '/test/settle/{id}', { params: { id: depositId } })
    expect(settled.body.deposit.status).toBe('CLEARED')
    expect((await call('post', '/test/settle/{id}', { params: { id: 'dep_000000000000000000000000' } })).status).toBe(404)
    const ledger = await call('get', '/test/ledger/{uid}', { params: { uid: 'user-alex' } })
    expect(ledger.body.ledger).toEqual([expect.objectContaining({ depositId, amountPence: 20_000, destination: 'INVESTMENT' })])
  })

  it('webhook: signature, contract, duplicates and unknown payments', async () => {
    const d = (await call('post', '/deposits', { token: 'token-alex', headers: key('w1'), body: ibt('lisa', 10_000) })).body.deposit
    const event = { eventId: 'evt_w1', providerPaymentId: d.providerPaymentId, status: 'AUTHORISED' }

    const forged = await call('post', '/webhooks/payment-provider', { rawBody: JSON.stringify(event), headers: { 'x-mock-plaid-signature': 'ab'.repeat(32) } })
    expect([forged.status, forged.body.error.code]).toEqual([401, 'INVALID_SIGNATURE'])
    const badShape = await call('post', '/webhooks/payment-provider', signed({ ...event, status: 'MAYBE' }))
    expect([badShape.status, badShape.body.error.code]).toEqual([400, 'VALIDATION_FAILED'])

    expect((await call('post', '/webhooks/payment-provider', signed(event))).body).toEqual({ received: true, status: 'PROCESSING' })
    expect((await call('post', '/webhooks/payment-provider', signed(event))).body).toEqual({ received: true, duplicate: true })

    const unknown = await call('post', '/webhooks/payment-provider', signed({ ...event, eventId: 'evt_w2', providerPaymentId: 'nope' }))
    expect([unknown.status, unknown.body.error.code]).toEqual([404, 'DEPOSIT_NOT_FOUND'])

    // A PROCESSING deposit can't be cancelled or settled twice over
    const cancel = await call('post', '/deposits/{id}/cancel', { token: 'token-alex', params: { id: d.id } })
    expect([cancel.status, cancel.body.error.code]).toEqual([409, 'INVALID_TRANSITION'])
  })

  it('POST /deposits/{id}/cancel', async () => {
    const d = (await call('post', '/deposits', { token: 'token-alex', headers: key('c1'), body: ibt('lisa', 10_000) })).body.deposit
    const res = await call('post', '/deposits/{id}/cancel', { token: 'token-alex', params: { id: d.id } })
    expect(res.body.deposit.status).toBe('ABANDONED')
    expect(res.body.deposit.history.at(-1).reason).toBe('cancelled_by_customer')
    expect((await call('post', '/test/settle/{id}', { params: { id: d.id } })).status).toBe(409)
    expect((await call('post', '/deposits/{id}/cancel', { token: 'token-alex', params: { id: 'dep_000000000000000000000000' } })).status).toBe(404)
  })

  it('every operation in the spec was called', () => {
    expect([...documented].filter((op) => !called.has(op))).toEqual([])
  })

  it('every route in the app is in the spec', () => {
    type Layer = { route?: { path: string; methods: Record<string, boolean> } }
    const routes = (stack: Layer[], prefix = '') =>
      stack
        .filter((l) => l.route)
        .flatMap((l) =>
          Object.keys(l.route!.methods)
            .filter((m) => m !== 'options' && m !== '_all')
            .map((m) => `${m.toUpperCase()} ${prefix}${l.route!.path.replace(/:(\w+)/g, '{$1}')}`),
        )
    const appRoutes = [
      ...routes((app as unknown as { router: { stack: Layer[] } }).router.stack),
      ...extraRoutes.flatMap(([prefix, router]) => routes((router as unknown as { stack: Layer[] }).stack, prefix)),
    ]
    expect(appRoutes.filter((r) => !documented.has(r))).toEqual([])
    expect(appRoutes.length).toBe(documented.size)
  })
})

describe('CORS for the docs page', () => {
  it('allows the configured docs origin, including the preflight', async () => {
    const origin = cfg.docsOrigins[0]
    const pre = await fetch(`${base}/deposits`, {
      method: 'OPTIONS',
      headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,idempotency-key' },
    })
    expect(pre.status).toBe(204)
    expect(pre.headers.get('access-control-allow-origin')).toBe(origin)
    expect(pre.headers.get('access-control-allow-headers')).toContain('idempotency-key')
  })

  it('does not allow other origins', async () => {
    const res = await fetch(`${base}/health`, { headers: { origin: 'https://evil.example' } })
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
})
