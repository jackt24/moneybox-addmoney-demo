// Must be the first import: starts Datadog APM before express, http and Firestore load.
import './observability/tracer'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { setGlobalOptions } from 'firebase-functions/v2'
import { onRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import type express from 'express'
import { createApp } from './api/app'
import { resetDemoData, testRouter } from './api/testRoutes'
import { config } from './config'
import { logger } from './observability/logger'
import { MockPlaidProvider, mockPlaidRouter } from './mockPlaid/mockPlaid'
import { DepositService, systemClock } from './service/depositService'
import { FirestoreStore } from './store/firestoreStore'

setGlobalOptions({ region: config.region, maxInstances: 5 })

initializeApp()
const db = getFirestore()
const auth = getAuth()
const store = new FirestoreStore(db)
const service = new DepositService(store, new MockPlaidProvider(db, config), systemClock, {
  autoSettleSeconds: config.autoSettleSeconds,
  abandonAfterMinutes: config.abandonAfterMinutes,
  dropLedgerWrite: config.faults.dropLedgerWrite,
})

const extraRoutes: Array<[string, express.Router]> = [['/mock-plaid', mockPlaidRouter(db, config)]]
if (config.enableTestRoutes) extraRoutes.push(['/test', testRouter(store, auth, service, config.testRoutesToken)])

const app = createApp({
  config,
  service,
  verifyIdToken: async (token) => (await auth.verifyIdToken(token)).uid,
  extraRoutes,
})

/** The whole REST API is one HTTPS function: .../api/<route> */
export const api = onRequest(app)

/**
 * The public demo (E1) shares its test customers with everyone who installs the app, so put the data
 * back to the seed every night. Does nothing where test routes are off (production).
 */
export const nightlyDemoReset = onSchedule(
  { schedule: 'every day 03:00', timeZone: 'Europe/London' },
  async () => {
    if (!config.enableTestRoutes || config.projectId.startsWith('demo-')) return
    await resetDemoData(store, auth)
    logger.info('Demo data reset to seed')
  },
)
