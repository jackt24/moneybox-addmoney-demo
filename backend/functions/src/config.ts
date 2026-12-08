/** Runtime configuration. Everything has a safe default for the local emulators. */
export const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true'

const projectId = process.env.GCLOUD_PROJECT ?? 'demo-mbdemo'
const region = 'europe-west2'

const flag = (name: string) => process.env[name] === 'true'

export const config = {
  projectId,
  region,
  /** Base URL our own functions use to call the webhook (server to server). */
  internalApiBase:
    process.env.INTERNAL_API_BASE ??
    (isEmulator
      ? `http://127.0.0.1:5001/${projectId}/${region}/api`
      : `https://${region}-${projectId}.cloudfunctions.net/api`),
  /**
   * Path of the API function on its host. Express only sees the path *after* it, so we can't read it
   * from the request: emulator URLs are /<project>/<region>/api/..., cloudfunctions.net URLs are /api/...
   */
  publicApiPath: process.env.PUBLIC_API_PATH ?? (isEmulator ? `/${projectId}/${region}/api` : '/api'),
  /**
   * Web pages allowed to call the API from a browser (CORS): the Swagger UI docs on Hosting.
   * Apps, Postman and server-to-server calls don't need this.
   */
  docsOrigins: (
    process.env.DOCS_ORIGINS ??
    `https://${projectId}.web.app,https://${projectId}.firebaseapp.com,http://127.0.0.1:5002,http://localhost:5002`
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  /** Overrides the mock bank URL (otherwise derived from the request host). */
  mockBankUrl: process.env.MOCK_BANK_URL,
  webhookSecret: process.env.MOCK_PLAID_WEBHOOK_SECRET ?? (isEmulator ? 'dev-webhook-secret' : ''),
  /**
   * Test routes (/test/seed, /test/reset...) are always on in the emulator. In a real project (E1)
   * they need ENABLE_TEST_ROUTES=true *and* a TEST_ROUTES_TOKEN that every call must send as
   * x-test-token, because the deployed API is on the public internet.
   */
  testRoutesToken: isEmulator ? '' : (process.env.TEST_ROUTES_TOKEN ?? ''),
  enableTestRoutes: isEmulator || (flag('ENABLE_TEST_ROUTES') && !!process.env.TEST_ROUTES_TOKEN),
  /** PROCESSING deposits clear automatically after this many seconds. */
  autoSettleSeconds: Number(process.env.AUTO_SETTLE_SECONDS ?? 20),
  /** AWAITING_AUTH deposits are abandoned after this many minutes. */
  abandonAfterMinutes: Number(process.env.ABANDON_AFTER_MINUTES ?? 15),
  /** Fault injection, to show tests catching real failures. Never enable in production. */
  faults: {
    webhookDelayMs: Number(process.env.FAULT_WEBHOOK_DELAY_MS ?? 0),
    duplicateWebhook: flag('FAULT_DUPLICATE_WEBHOOK'),
    dropLedgerWrite: flag('FAULT_DROP_LEDGER_WRITE'),
    providerDown: flag('FAULT_PROVIDER_DOWN'),
  },
}

export type Config = typeof config
