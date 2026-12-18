import express, { type NextFunction, type Request, type Response } from 'express'
import type { Config } from '../config'
import { ApiError } from '../domain/errors'
import { logger } from '../observability/logger'
import { WEBHOOK_SIGNATURE_HEADER, type ProviderContext, type ProviderWebhookEvent } from '../payments/paymentProvider'
import { verify } from '../payments/signature'
import type { DepositService } from '../service/depositService'

export interface AppDeps {
  config: Config
  service: DepositService
  /** Turns a Firebase ID token into a uid, or throws. */
  verifyIdToken(token: string): Promise<string>
  /** Optional extra routers mounted before the error handler (mock provider, test routes). */
  extraRoutes?: Array<[string, express.Router]>
}

type AuthedRequest = Request & { uid: string; rawBody?: Buffer }

const asyncRoute =
  (fn: (req: AuthedRequest, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedRequest, res).catch(next)

/** API base + mock bank URL as seen by the caller (host machine vs Android emulator differ). */
function providerContext(req: Request, config: Config): ProviderContext {
  const host = req.get('host') ?? '127.0.0.1:5001'
  const proto = req.get('x-forwarded-proto') ?? req.protocol
  const publicApiBase = `${proto}://${host}${config.publicApiPath}`
  const hostname = host.split(':')[0]
  const bankBaseUrl = config.mockBankUrl ?? `${proto}://${hostname}:5002`
  return { publicApiBase, bankBaseUrl }
}

export function createApp(deps: AppDeps) {
  const { config, service } = deps
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json())

  // CORS for the Swagger UI docs page (/docs on Hosting), so "Try it out" works from the browser.
  // Only the configured origins; the mock Plaid router sets its own, wider, CORS for the bank page.
  app.use((req, res, next) => {
    const origin = req.get('origin')
    if (origin && config.docsOrigins.includes(origin)) {
      res.set('Access-Control-Allow-Origin', origin)
      res.set('Vary', 'Origin')
      res.set('Access-Control-Allow-Headers', 'authorization, content-type, idempotency-key, x-test-token')
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      if (req.method === 'OPTIONS') {
        res.status(204).end()
        return
      }
    }
    next()
  })

  /** Middleware: Firebase ID token in "Authorization: Bearer <token>" -> req.uid */
  const authed = (req: Request, _res: Response, next: NextFunction) => {
    const header = req.get('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    if (!token) return next(new ApiError('UNAUTHENTICATED', 'Missing bearer token'))
    deps.verifyIdToken(token).then(
      (uid) => {
        ;(req as AuthedRequest).uid = uid
        next()
      },
      () => next(new ApiError('UNAUTHENTICATED', 'Invalid or expired token')),
    )
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  app.get(
    '/accounts',
    authed,
    asyncRoute(async (req, res) => {
      res.json(await service.overview(req.uid))
    }),
  )

  app.post(
    '/deposits',
    authed,
    asyncRoute(async (req, res) => {
      const key = req.get('idempotency-key')
      if (!key || key.length > 100) throw new ApiError('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required')
      const { deposit, created } = await service.createDeposit(req.uid, key, req.body ?? {}, providerContext(req, config))
      res.status(created ? 201 : 200).json({ deposit })
    }),
  )

  app.get(
    '/deposits/:id',
    authed,
    asyncRoute(async (req, res) => {
      res.json({ deposit: await service.getDeposit(req.uid, String(req.params.id)) })
    }),
  )

  app.post(
    '/deposits/:id/cancel',
    authed,
    asyncRoute(async (req, res) => {
      res.json({ deposit: await service.cancelDeposit(req.uid, String(req.params.id)) })
    }),
  )

  // Called by the payment provider, not the app: authenticated by HMAC signature instead of a user token.
  app.post(
    '/webhooks/payment-provider',
    asyncRoute(async (req, res) => {
      const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}))
      if (!verify(raw, req.get(WEBHOOK_SIGNATURE_HEADER), config.webhookSecret)) {
        throw new ApiError('INVALID_SIGNATURE', 'Webhook signature check failed')
      }
      const event = req.body as ProviderWebhookEvent
      if (
        typeof event?.eventId !== 'string' ||
        typeof event?.providerPaymentId !== 'string' ||
        !['AUTHORISED', 'REJECTED', 'CANCELLED'].includes(event?.status)
      ) {
        throw new ApiError('VALIDATION_FAILED', 'Webhook body does not match the contract')
      }
      const result = await service.handleProviderEvent(event)
      res.json(result.duplicate ? { received: true, duplicate: true } : { received: true, status: result.deposit.status })
    }),
  )

  for (const [path, router] of deps.extraRoutes ?? []) app.use(path, router)

  app.use((_req, _res, next) => next(new ApiError('NOT_FOUND', 'No such route')))

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      res.locals.errorCode = err.code // tagged on the Datadog request span (observability/tracer.ts)
      res.status(err.httpStatus).json({ error: { code: err.code, message: err.message, details: err.details } })
      return
    }
    if ((err as { type?: string })?.type === 'entity.parse.failed') {
      res.locals.errorCode = 'VALIDATION_FAILED'
      res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: 'Body is not valid JSON' } })
      return
    }
    res.locals.errorCode = 'INTERNAL'
    logger.error('Unhandled error', err, { method: _req.method, path: _req.path })
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } })
  })

  return app
}
