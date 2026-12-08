import express, { type Router } from 'express'
import type { Auth } from 'firebase-admin/auth'
import { SEED, SEED_PASSWORD } from '../service/seed'
import type { DepositService } from '../service/depositService'
import type { Store } from '../store/store'

/**
 * Test-support endpoints. Only mounted in the emulator or when ENABLE_TEST_ROUTES=true
 * (never in production). They make tests deterministic: known data, and no waiting
 * for settlement.
 */
/** Wipe all data and recreate the seed customers. Used by /test/reset and the nightly demo reset. */
export async function resetDemoData(store: Store, auth: Auth) {
  await store.reset()
  return seedDemoData(store, auth)
}

async function seedDemoData(store: Store, auth: Auth) {
  for (const c of SEED) {
    await store.putUser(c.user)
    for (const a of c.accounts) await store.putAccount(a)
    // Only create missing users: updating a password would revoke the user's sessions and log
    // out any app/test that is signed in.
    try {
      await auth.getUser(c.user.uid)
    } catch {
      await auth.createUser({ uid: c.user.uid, email: c.user.email, password: SEED_PASSWORD })
    }
  }
  return SEED.map((c) => ({ uid: c.user.uid, email: c.user.email, password: SEED_PASSWORD, note: c.note }))
}

export function testRouter(store: Store, auth: Auth, service: DepositService, token = ''): Router {
  const router = express.Router()

  // Outside the emulator the API is public, so test routes need a shared token.
  if (token) {
    router.use((req, res, next) => {
      if (req.get('x-test-token') === token) return next()
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Test routes need x-test-token' } })
    })
  }

  const seed = () => seedDemoData(store, auth)

  router.post('/seed', async (_req, res, next) => {
    try {
      res.json({ seeded: await seed() })
    } catch (e) {
      next(e)
    }
  })

  router.post('/reset', async (_req, res, next) => {
    try {
      res.json({ reset: true, seeded: await resetDemoData(store, auth) })
    } catch (e) {
      next(e)
    }
  })

  /** Clear a PROCESSING deposit now instead of waiting AUTO_SETTLE_SECONDS. */
  router.post('/settle/:id', async (req, res, next) => {
    try {
      res.json({ deposit: await service.settle(req.params.id) })
    } catch (e) {
      next(e)
    }
  })

  router.get('/ledger/:uid', async (req, res, next) => {
    try {
      res.json({ ledger: await store.listLedger(req.params.uid) })
    } catch (e) {
      next(e)
    }
  })

  return router
}
