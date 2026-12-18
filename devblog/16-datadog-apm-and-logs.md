# 16 · Datadog APM and logs

## What we built
The E1 API now sends **traces** and **logs** to Datadog (site **UK1**, `uk1.datadoghq.com`), tagged
`service:mbdemo-api`, `env:e1` and `version:<short commit SHA>`.

- **Traces**: each request to the API becomes one trace. It contains the express route (`POST /deposits`,
  `GET /accounts`, ...), every Firestore call it makes, and the outgoing `fetch` calls. Health checks are left out.
- **Business outcome on the span**: when the API answers with one of its error codes, the request span gets
  `mbdemo.error_code`. In APM → Traces, `@mbdemo.error_code:LISA_LIMIT_EXCEEDED` shows every over-allowance
  attempt, and `@mbdemo.error_code:PROVIDER_UNAVAILABLE` shows the provider-down fault when it's switched on.
- **Logs**: one JSON line per event, with `dd.trace_id` and `dd.span_id`, so Datadog links a log line to its
  trace and back. The same lines still go to Cloud Logging, which reads their `severity`.

## How it fits together
```mermaid
flowchart LR
  subgraph CR["Cloud Run service: api (E1)"]
    App["API container<br/>dd-trace + JSON logger"]
    Side["datadog-sidecar<br/>serverless-init"]
    Vol[("/shared-volume<br/>logs/app.log")]
  end
  App -- "traces (localhost:8126)" --> Side
  App -- "writes" --> Vol
  Side -- "tails" --> Vol
  Side -- "HTTPS + DD_API_KEY" --> DD["Datadog (US1)"]
  App -- "stdout" --> CL["Cloud Logging"]
```

Firebase 2nd gen functions run on **Cloud Run**. For Node on Cloud Run, Datadog's documented setup has two parts:

1. **The tracer goes in the app.** [`observability/tracer.ts`](../backend/functions/src/observability/tracer.ts)
   is the first import in `index.ts`. That order matters, because dd-trace patches express, http and the
   Firestore client as they load.
2. **A sidecar container does the sending.** Datadog's `serverless-init` runs next to the API and receives
   traces on localhost. It tails `/shared-volume/logs/*.log` and forwards both to Datadog. It's added with
   `datadog-ci cloud-run instrument`, wrapped as `npm run datadog:instrument`
   ([script](../scripts/datadog-instrument.mjs)).

### Off unless everything is in place
The tracer starts only when **all** of these are true:

| Check | Why |
| --- | --- |
| Not the emulator, and `K_SERVICE` is set | Only on Cloud Run. The Firebase CLI loads `index.js` on your PC at deploy time to find the functions, and must not start a tracer there |
| `DD_SERVICE` is set | Datadog is switched on for this project (the pipeline adds it when the `DD_API_KEY` secret exists) |
| `DD_TRACE_ENABLED` isn't `false` | A kill switch that doesn't need a redeploy of the sidecar |
| `/shared-volume` exists | The sidecar is attached. Without it, dd-trace would keep trying to reach an agent that isn't there |

So the unit tests, Pact, the emulators and `nightlyDemoReset` (no sidecar) behave exactly as before.

## Switching it on for E1
One-time setup:

1. **Datadog API key**: Datadog → Organization Settings → API Keys. Add it as the GitHub secret `DD_API_KEY`.
2. **Permission to change the Cloud Run service**: the deploy service account (`FIREBASE_SERVICE_ACCOUNT`)
   needs to update Cloud Run services in `mbdemo-e1`, for example the **Cloud Run Admin** role. Firebase
   deploys often have it already.
3. Optional, for Cloud Run's own metrics (instances, CPU, request counts) in Datadog: the
   **Datadog Google Cloud integration** (Datadog → Integrations → Google Cloud Platform).

After that, every E1 pipeline deploy:

1. adds `DD_SERVICE=mbdemo-api`, `DD_ENV=e1` and `DD_VERSION=<short SHA>` to the function's config,
2. runs `firebase deploy`,
3. runs `npm run datadog:instrument -- e1` to add the sidecar back.

Deploying by hand works the same way. Add `DD_SERVICE=mbdemo-api` and `DD_ENV=e1` to
`backend/functions/.env.mbdemo-e1`, deploy, then run:

```bash
gcloud auth application-default login            # once
DD_API_KEY=<key> npm run datadog:instrument      # add -- e1 --dry-run to preview the change
```

## Things to watch on the first deploy
These aren't covered by Datadog's docs, so check them the first time it runs:

- **Does `firebase deploy` keep the sidecar?** The pipeline assumes it doesn't and re-adds it every time.
  Re-running `instrument` on a service that already has the sidecar should just update it. If a deploy
  ever **fails** because the service has two containers, run `npx @datadog/datadog-ci cloud-run uninstrument`
  before the deploy as well.
- **Cost and resources**: the sidecar's defaults are 1 CPU and 512 MiB, on top of the function's own
  resources, and the instance is billed for both. For a demo that's fine. If it isn't, lower them with
  `--sidecar-cpus` / `--sidecar-memory`.
- **The API key lives on the Cloud Run service** as an environment variable of the sidecar (datadog-ci
  puts it there). Anyone who can view the service's config in Google Cloud can read it.
- **Webhook traces**: the mock bank's webhook goes back to the API over HTTPS. dd-trace adds trace headers
  to that `fetch`, so the webhook request should show up inside the approval's trace. Check this in APM.

## Test results too: Test Optimization
Datadog's own setup tool (`npx @datadog/pup setup --site uk1.datadoghq.com`) suggested **Test Optimization**
for the test suites, and added it to the API tests. In [`api-tests.yml`](../.github/workflows/api-tests.yml),
`datadog/test-visibility-github-action` installs Datadog's test tracer. The Cucumber run then loads it via
`NODE_OPTIONS`, and each scenario is reported with its result, duration, branch and commit. Datadog then
flags flaky scenarios and shows how each one's duration changes over time. Results are under CI → Tests
in Datadog. Only the API tests use it so far. The UI (WebdriverIO) and Pact suites could follow the same way.

**The site matters.** Our org is on UK1, and an API key works only on its own site. Everything here sets
`uk1.datadoghq.com`: the pipeline's `DD_SITE`, the instrument script's default (datadog-ci itself defaults
to US1) and the test action's `site`.

## How to check it
1. Run the happy path on the E1 app (or `bash scripts/smoke.sh e1`).
2. Datadog → APM → Services → `mbdemo-api`: requests, p95 latency and errors per endpoint, for `env:e1`.
3. Open a `POST /deposits` trace. Firestore spans sit under the express span, and **Logs** shows its log lines.
4. Try £200 as `jo@mbdemo.test` and filter traces by `@mbdemo.error_code:ISA_LIMIT_EXCEEDED`.
