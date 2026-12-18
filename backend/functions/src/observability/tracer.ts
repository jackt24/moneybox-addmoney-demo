/**
 * Datadog APM. Imported first in index.ts: dd-trace patches express, http and gRPC (Firestore) as they
 * load, so it has to start before anything else is required.
 *
 * It only starts on Cloud Run (K_SERVICE is set there), with DD_SERVICE configured, and with the Datadog
 * serverless-init sidecar attached (its shared volume is mounted). Traces go to that sidecar on localhost;
 * `npm run datadog:instrument` (or the E1 pipeline) adds it to the Cloud Run service after a deploy.
 * Everywhere else (the emulators, the unit tests, the Firebase CLI's deploy-time code analysis, a function
 * without the sidecar) no tracer starts and nothing tries to reach an agent. See devblog 16.
 */
import { existsSync } from 'node:fs'
import tracer from 'dd-trace'

/** Mounted into every container by the sidecar; the sidecar tails its logs/ folder. */
export const DATADOG_SHARED_VOLUME = '/shared-volume'

export const tracingEnabled =
  process.env.FUNCTIONS_EMULATOR !== 'true' &&
  !!process.env.K_SERVICE &&
  !!process.env.DD_SERVICE &&
  process.env.DD_TRACE_ENABLED !== 'false' &&
  existsSync(DATADOG_SHARED_VOLUME)

if (tracingEnabled) {
  // service / env / version come from DD_SERVICE, DD_ENV and DD_VERSION.
  tracer.init({ logInjection: true })
  tracer.use('express', {
    // The API's error code (set by the error handler in api/app.ts) on the request span, so traces can be
    // filtered by business outcome, e.g. @mbdemo.error_code:LISA_LIMIT_EXCEEDED. Health checks aren't traced.
    hooks: {
      request: (span, _req, res) => {
        const code = (res as { locals?: { errorCode?: string } } | undefined)?.locals?.errorCode
        if (span && code) span.setTag('mbdemo.error_code', code)
      },
    },
    blocklist: ['/health'],
  })
}

export { tracer }
