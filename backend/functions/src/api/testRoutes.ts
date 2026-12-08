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
export function testRouter(store: Store, auth: Auth, service: DepositService): Router {
  const router = express.Router()

  async function seed() {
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

  router.post('/seed', async (_req, res, next) => {
    try {
      res.json({ seeded: await seed() })
    } catch (e) {
      next(e)
    }
  })

  router.post('/reset', async (_req, res, next) => {
    try {
      await store.reset()
      res.json({ reset: true, seeded: await seed() })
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
