import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { setGlobalOptions } from 'firebase-functions/v2'
import { onRequest } from 'firebase-functions/v2/https'
import type express from 'express'
import { createApp } from './api/app'
import { testRouter } from './api/testRoutes'
import { config } from './config'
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
