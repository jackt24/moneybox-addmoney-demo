import { randomUUID } from 'node:crypto'
import express, { type Router } from 'express'
import type { Firestore } from 'firebase-admin/firestore'
import type { Config } from '../config'
import { ApiError } from '../domain/errors'
import { logger } from '../observability/logger'
import type { Pence } from '../domain/types'
import {
  WEBHOOK_SIGNATURE_HEADER,
  type CreatePaymentRequest,
  type CreatePaymentResponse,
  type PaymentProvider,
  type ProviderContext,
  type ProviderWebhookEvent,
} from '../payments/paymentProvider'
import { sign } from '../payments/signature'

/**
 * A stand-in for Plaid's payment initiation service.
 *
 * Two halves:
 *  - MockPlaidProvider: what our backend calls to start a payment (the "client").
 *  - mockPlaidRouter:   what the mock bank page calls when the customer approves/rejects,
 *                       which then sends us a signed webhook, just like the real provider.
 *
 * In real life the provider is a separate company's API. Here it lives in the same function
 * (under /mock-plaid) and keeps its own data in the mockPlaidPayments collection.
 */

interface MockPayment {
  id: string
  reference: string // our deposit id
  amountPence: Pence
  payee: string
  returnUrl?: string
  status: 'PENDING' | 'AUTHORISED' | 'REJECTED' | 'CANCELLED'
  createdAt: string
}

const collection = (db: Firestore) => db.collection('mockPlaidPayments')

export class MockPlaidProvider implements PaymentProvider {
  constructor(
    private readonly db: Firestore,
    private readonly config: Config,
  ) {}

  async createPayment(req: CreatePaymentRequest, ctx: ProviderContext): Promise<CreatePaymentResponse> {
    if (this.config.faults.providerDown) throw new Error('FAULT_PROVIDER_DOWN: provider unavailable')
    const payment: MockPayment = {
      id: `mockpay_${randomUUID()}`,
      reference: req.depositId,
      amountPence: req.amountPence,
      payee: 'MB-Demo',
      ...(req.returnUrl ? { returnUrl: req.returnUrl } : {}),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    }
    await collection(this.db).doc(payment.id).set(payment)
    const authUrl =
      `${ctx.bankBaseUrl}/?payment_id=${encodeURIComponent(payment.id)}` +
      `&api=${encodeURIComponent(`${ctx.publicApiBase}/mock-plaid`)}`
    return { providerPaymentId: payment.id, authUrl }
  }
}

const DECISIONS = { APPROVE: 'AUTHORISED', REJECT: 'REJECTED', CANCEL: 'CANCELLED' } as const
type Decision = keyof typeof DECISIONS

const RESULT_PARAM: Record<MockPayment['status'], string> = {
  PENDING: 'pending',
  AUTHORISED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function sendWebhook(config: Config, event: ProviderWebhookEvent) {
  const body = JSON.stringify(event)
  const res = await fetch(`${config.internalApiBase}/webhooks/payment-provider`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [WEBHOOK_SIGNATURE_HEADER]: sign(body, config.webhookSecret) },
    body,
  })
  if (!res.ok) {
    logger.error('mock-plaid webhook failed', undefined, {
      status: res.status,
      body: await res.text(),
      providerPaymentId: event.providerPaymentId,
    })
  }
}

export function mockPlaidRouter(db: Firestore, config: Config): Router {
  const router = express.Router()

  // The mock bank page is served from a different origin (Hosting), so allow CORS here only.
  router.use((req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*')
    res.set('Access-Control-Allow-Headers', 'content-type')
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  })

  router.get('/payments/:id', async (req, res) => {
    const snap = await collection(db).doc(req.params.id).get()
    if (!snap.exists) throw new ApiError('NOT_FOUND', 'Unknown payment')
    const p = snap.data() as MockPayment
    res.json({ id: p.id, amountPence: p.amountPence, payee: p.payee, status: p.status })
  })

  router.post('/payments/:id/decision', async (req, res) => {
    const decision = req.body?.decision as Decision
    if (!(decision in DECISIONS)) throw new ApiError('VALIDATION_FAILED', 'decision must be APPROVE, REJECT or CANCEL')
    const ref = collection(db).doc(req.params.id)
    const snap = await ref.get()
    if (!snap.exists) throw new ApiError('NOT_FOUND', 'Unknown payment')
    const payment = snap.data() as MockPayment

    let status = payment.status
    if (status === 'PENDING') {
      status = DECISIONS[decision]
      await ref.update({ status })
      const event: ProviderWebhookEvent = { eventId: `evt_${randomUUID()}`, providerPaymentId: payment.id, status }
      const deliver = async () => {
        if (config.faults.webhookDelayMs > 0) await sleep(config.faults.webhookDelayMs)
        await sendWebhook(config, event)
        if (config.faults.duplicateWebhook) await sendWebhook(config, event)
      }
      // A delayed webhook arrives after the customer is already back in the app.
      if (config.faults.webhookDelayMs > 0) void deliver()
      else await deliver()
    }

    const query = `depositId=${encodeURIComponent(payment.reference)}&result=${RESULT_PARAM[status]}`
    const returnUrl = payment.returnUrl ? `${payment.returnUrl}?${query}` : undefined
    res.json({ status, returnUrl })
  })

  return router
}
