# moneybox-addmoney-demo

A small but realistic **Add Money via Instant Bank Transfer (IBT)** product: an Android app, a Firebase
backend and a mock open-banking provider. It exists to **demonstrate the QA tech stack from my Moneybox
test plan** on something real, rather than on slides.

> The app is called **MB-Demo**. It follows the *flow* in the brief's mock-ups with its own look
> (no real logos or brand assets). No real money, banks or Plaid APIs are involved.

📓 **[Development blog](devblog/README.md)**: what was built at each stage, why, and what testing found.

## 📱 Try it on your Android phone (2 minutes, nothing else to install)

1. On the phone, open **[mbdemo-e1.web.app/download](https://mbdemo-e1.web.app/download)**. It downloads
   `mbdemo-e1.apk` from the [latest release](https://github.com/jackt24/moneybox-addmoney-demo/releases/latest).
2. Open the downloaded file. If Android asks, allow your browser to **install unknown apps**.
3. Open **MB-Demo E1** and sign in with a test customer (password **`Passw0rd!`** for all):

   | Email | Who they are | Try |
   | --- | --- | --- |
   | `alex@mbdemo.test` | Eligible for IBT. Lifetime ISA (£3,000 allowance left) + Stocks & Shares ISA. Total £8,072.80 | The happy path: **Add money** → £200 → Stocks & Shares ISA → Investment → **Deposit instantly** → **Approve** at the mock bank. You land back on Home with "£200.00 processing", and it shows **Completed** about 20 seconds later |
   | `sam@mbdemo.test` | **Not** eligible for IBT: Weekly Collection only | Only "Add to my next collection" is available |
   | `jo@mbdemo.test` | Stocks & Shares ISA only, **£100** of ISA allowance left | Try £200 and see the limit message |

   At the bank you can also **Reject** or **Cancel**, or close the tab, to see the failure paths.

The demo runs against the live **E1** environment, which everyone shares. The data **resets every night at
03:00 UK time**. No real money is involved. Needs Android 8.0 or later. The app sends usage data (screens,
taps, crashes and timings, with no names or email addresses) to Datadog, to show how monitoring works.

## What's in here

| Path | What | Test plan link |
| --- | --- | --- |
| `android/` | Kotlin + Jetpack Compose app. Flavors `dev` / `e1` / `e2` / `prod` map to the plan's **Dev / E1 / E2 / E3** environments | Mobile UI (Appium-ready), unit tests |
| `backend/functions/` | Cloud Functions (TypeScript) REST API: accounts, deposits, signed provider webhook, settlement | API tests (Playwright), k6 |
| `backend/contracts/` | JSON Schemas for everything crossing the provider boundary | Plaid contract tests |
| `pacts/` | Pact contract between the app and the API, written by the app's contract tests (see below) | API and contract layer |
| `mock-bank/` | The "customer's bank" page, served by Firebase Hosting | Third-party testability |
| `scripts/` | Seed data, API smoke test, adb port forwarding | Test data |
| `tests/e2e/` | Appium + WebdriverIO + Cucumber suite with page objects, run in GitHub Actions against E1/E2 | Mobile E2E, BDD scenarios |
| `tests/api/` | Playwright + Cucumber API suite (BDD scenarios), run in GitHub Actions against E1 on every merge to main | API tests, BDD scenarios |
| `tests/perf/` | k6 load test of every customer API endpoint (reads + the Add Money journey), run in Grafana Cloud against E1 on every merge to main; fails if p95 > 800 ms | Performance (k6) |
| `devblog/` | Stage-by-stage write-up | |

## How testing works

Five layers, from the bottom of the test pyramid up. Each has its own folder, README and devblog post.

| Layer | Tool | What it proves | Runs against | When |
| --- | --- | --- | --- | --- |
| Unit | Vitest (backend), JUnit + Turbine (app) | The rules: limits, state machine, view models | Code only | Locally: `npm run test:backend`, `./gradlew testDevDebugUnitTest` |
| Contract | [Pact](#contract-tests-pact) | The app and the API agree on every request and response the app uses | Code only, in CI | Every PR, and step 1 of the E1 pipeline |
| API | [Playwright + Cucumber](tests/api/README.md) | Every endpoint and business rule, on a real deployment | E1 | E1 pipeline, or on demand |
| UI | [Appium + WebdriverIO + Cucumber](tests/e2e/README.md) | The customer's journey on Android emulators: a Pixel 6, or a [four-device matrix](tests/e2e/README.md#device-matrix) for `@regression` | E1 (or E2) | PRs that touch the app (`@smoke`), E1 pipeline, each release (`@regression`), or on demand with any tags |
| Performance | [k6 + Grafana Cloud](tests/perf/README.md) | Fast enough under load: p95 under **800 ms**, under 1% errors | E1 | E1 pipeline, or on demand |

### The E1 pipeline
Every merge to `main` runs [`e1-pipeline.yml`](.github/workflows/e1-pipeline.yml): one step after another, each
only if the one before passed. A build is ready to promote past E1 (to E2/E3, once they exist) only when the
whole pipeline is green.

```mermaid
flowchart LR
  M["merge to main"] --> C["Contract<br/>(Pact)"] --> D["Deploy to E1<br/>(when switched on)"] --> A["API tests"] --> U["UI @smoke"] --> P["Performance<br/>p95 < 800 ms"] --> G["✅ ready to promote"]
```

- **The deploy step is off** until the repo variable `DEPLOY_E1` is `true` and its two secrets exist (see
  [Secrets](#secrets)). Until then, the tests run against whatever was last deployed to E1 by hand
  (`npx firebase deploy --project mbdemo-e1`).
- **API, UI and performance tests reset E1's test data**, so only one of them uses E1 at a time. The pipeline
  and each suite's own workflow share the `e2e-e1` concurrency group.
- **API tests don't run on pull requests**: they test what's deployed on E1, not the PR's code. Pact checks
  the PR's code instead.
- Each step is its own workflow, so you can run any suite alone: Actions → pick the workflow → **Run workflow**.

```mermaid
flowchart LR
  subgraph Device["Android device / emulator"]
    App["MB-Demo app<br/>Kotlin + Compose"]
    Tab["Chrome Custom Tab<br/>mock bank page"]
  end
  subgraph Firebase["Firebase Emulator Suite (or E1/E2 project)"]
    Auth["Auth"]
    API["Cloud Function: api<br/>/accounts /deposits /webhooks"]
    MP["/mock-plaid<br/>(stand-in for Plaid)"]
    FS[("Firestore")]
    Host["Hosting: mock-bank/"]
  end
  App -- "sign in" --> Auth
  App -- "REST + ID token" --> API
  App -- "open authUrl" --> Tab
  Tab -- "loads" --> Host
  Tab -- "approve / reject" --> MP
  MP -- "signed webhook" --> API
  API --> FS
  Tab -- "mbdemo-dev://payment-return" --> App
```

## Quick start (Windows, macOS or Linux)

**You need:** Node 22+, **JDK 21+** (the Firebase emulators refuse older Java; Android Studio's bundled
JBR works), Android Studio with an emulator image (API 37 used here).

```bash
# 1. Backend: install, then start Auth + Functions + Firestore + Hosting emulators
npm install
npm --prefix backend/functions install
npm run emulators                 # Emulator UI: http://127.0.0.1:4000

# 2. In a second terminal: load the test customers, then check the API end to end
npm run seed
bash scripts/smoke.sh

# 3. Start an Android emulator, then forward its ports to the PC and install the Dev app
npm run android:reverse           # once per device boot
cd android && ./gradlew installDevDebug
```

On Windows, if `java -version` is older than 21, point the emulators at Android Studio's JDK first:
`$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"` (PowerShell).

Open **MB-Demo Dev**, tap a test account chip (the [test customers](#-try-it-on-your-android-phone-2-minutes-nothing-else-to-install)
above, same password), then **Add money**.

## Environments

| Plan env | Flavor | Backend | Status |
| --- | --- | --- | --- |
| Dev | `dev` | Firebase emulators on your PC | ✅ |
| E1 | `e1` | Firebase project `mbdemo-e1`: [API](https://europe-west2-mbdemo-e1.cloudfunctions.net/api/health), [mock bank](https://mbdemo-e1.web.app) | ✅ live |
| E2 / E3 | `e2` / `prod` | `mbdemo-e2` / `mbdemo-prod` | not created yet |

Working with E1 (needs `firebase login` with access to the project, plus two gitignored files:
`backend/functions/.env.mbdemo-e1`, see `.env.example`, and `android/app/src/e1/google-services.json`
from the Firebase console):

```bash
npx firebase deploy --project mbdemo-e1
npm run seed -- e1
bash scripts/smoke.sh e1
cd android && ./gradlew installE1Debug
```
Test routes on E1 need the `x-test-token` header (`TEST_ROUTES_TOKEN`). See [devblog 07](devblog/07-deploying-e1.md).

## Running the tests

```bash
npm run test:backend                                   # 50 backend tests (Vitest), incl. OpenAPI conformance
cd android && ./gradlew testDevDebugUnitTest           # 49 Android unit tests (JUnit + Turbine), incl. 9 Pact
npm --prefix backend/functions run test:pact           # Pact provider verification (run the Android tests first)
cd android && ./gradlew connectedDevDebugAndroidTest   # 11 instrumented tests (needs a device)
bash scripts/smoke.sh                                  # API smoke check against the emulators
npm run test:api                                       # API tests on E1 (needs tests/api/.env)
npm run test:e2e                                       # Appium tests (needs a device and Appium; usually run in CI)
npm run test:perf                                      # k6 on E1 from your PC (needs tests/perf/secrets.txt and k6)
```
Each suite's README says what its `.env` or `secrets.txt` holds; the values are in [Secrets](#secrets).

### Test reports from CI
Every run in GitHub Actions uploads its reports, including failed runs. Open the run (Actions tab: the
**E1 pipeline** run for a merge, or the suite's own run), scroll to **Artifacts**, download the zip, and open
the HTML file in a browser.

| Tests | Artifact | Open this |
| --- | --- | --- |
| UI (Appium + Cucumber) | `ui-test-report-e1-<device>`, one per device | `allure-report/index.html`: Allure report with steps, failure screenshots, device and environment; JUnit XML and `wdio-appium.log` alongside. A table per device is also on the run's summary page |
| API (Playwright + Cucumber) | `api-test-report` | `cucumber.html` (also `junit.xml`, `cucumber.json`, `summary.txt`) |
| Contract: consumer (Android app) | `contract-consumer-report` | `reports/tests/testDevDebugUnitTest/index.html` |
| Contract: provider (backend) | `contract-provider-report` | `contract-provider-report.html`; `contract-provider-verification.txt` lists every interaction checked, next to the pact file |
| Performance (k6) | `perf-test-report` | `perf-report.html`: thresholds and p50/p95/p99, requests and errors per endpoint, from Grafana Cloud's API (also as a table on the run's summary page). Graphs over time: the Grafana Cloud link in the report |

Reports are kept for GitHub's default 90 days (14 for the API and performance tests).

## Contract tests (Pact)

The app (`mbdemo-app`) and the API (`mbdemo-api`) share a consumer-driven contract,
`pacts/mbdemo-app-mbdemo-api.json`. It covers every endpoint the app calls.

| Interaction | Response | Written by |
| --- | --- | --- |
| `GET /accounts`: alex's accounts | 200 | **jackt24, by hand**, following [the Pact guide](docs/guides/pact-get-accounts.pdf) |
| `POST /deposits`: bank transfer | 201 `AWAITING_AUTH` with `authUrl` | Claude Code, using that test as the pattern |
| `POST /deposits`: weekly collection | 201 `SCHEDULED` | Claude Code |
| `POST /deposits`: over the LISA allowance | 422 `LISA_LIMIT_EXCEEDED` | Claude Code |
| `POST /deposits`: customer not eligible | 403 `USER_NOT_ELIGIBLE` | Claude Code |
| `POST /deposits`: bank connection down | 502 `PROVIDER_UNAVAILABLE` | Claude Code |
| `GET /deposits/{id}` | 200 | Claude Code |
| `GET /deposits/{id}`: unknown id | 404 `DEPOSIT_NOT_FOUND` | Claude Code |
| `POST /deposits/{id}/cancel` | 200 `ABANDONED` | Claude Code |

- Consumer tests: `android/app/src/test/java/com/mbdemo/app/contract/` (`AccountsPactTest.kt` is the hand-written one;
  `DepositsPactTest.kt` covers the rest).
- Provider verification: `backend/functions/test/contract/accounts.provider.pact.ts`.
- CI: `.github/workflows/contract-tests.yml` runs both on every pull request, and as step 1 of the E1 pipeline on every merge to `main`.
  The [Pact guide](docs/guides/pact-get-accounts.pdf) shows this workflow as it was when written, with the
  `deploy-e1` job inside it. That job has since moved to the [E1 pipeline](#the-e1-pipeline).

Endpoints the app doesn't call aren't in this contract. The webhook and Plaid boundary are covered by the schemas in
`backend/contracts/`, and test-support routes by the OpenAPI conformance test.

## Secrets

Everything CI needs, in one place. **GitHub**: Settings → Secrets and variables → Actions. **Grafana Cloud**:
Testing & synthetics → Performance → Settings (Grafana's names can't contain underscores, hence the dashes).

| Name | Where | Used by | Value |
| --- | --- | --- | --- |
| `MBDEMO_E1_API_KEY` | GitHub secret | UI, API | `android/app/src/e1/google-services.json`: the `com.mbdemo.app.e1` client's `api_key[0].current_key` |
| `MBDEMO_E1_APP_ID` | GitHub secret | UI | The same client's `client_info.mobilesdk_app_id` |
| `MBDEMO_E1_TEST_ROUTES_TOKEN` | GitHub secret | UI, API | `TEST_ROUTES_TOKEN` in `backend/functions/.env.mbdemo-e1` |
| `MBDEMO_E1_TEST_PASSWORD` | GitHub secret | UI, API | The test customers' password (`SEED_PASSWORD` in `backend/functions/src/service/seed.ts`) |
| `MBDEMO_E1_DD_CLIENT_TOKEN`, `MBDEMO_E1_DD_RUM_APP_ID` | GitHub secret | UI | Optional. The Datadog RUM application's client token and application id (Datadog → Digital Experience → Manage Applications). Without them, CI's app has no RUM |
| `MBDEMO_E2_…` (same four, plus the two RUM ones) | GitHub secret | UI on E2 | The same, from E2's files, once `mbdemo-e2` exists |
| `K6_CLOUD_TOKEN` | GitHub secret | Perf | A Grafana Cloud k6 token (Performance → Settings → Access) |
| `K6_CLOUD_STACK_ID`, `K6_CLOUD_PROJECT_ID` | GitHub secret | Perf | Your Grafana Cloud stack id and k6 project id |
| `firebase-api-key` | Grafana Cloud secret | Perf | Same value as `MBDEMO_E1_API_KEY` |
| `test-email` | Grafana Cloud secret | Perf | `alex@mbdemo.test` |
| `test-password` | Grafana Cloud secret | Perf | Same value as `MBDEMO_E1_TEST_PASSWORD` |
| `test-routes-token` | Grafana Cloud secret | Perf | Same value as `MBDEMO_E1_TEST_ROUTES_TOKEN` |
| `DEPLOY_E1` | GitHub **variable** | Deploy | `true` to switch on the pipeline's deploy step |
| `FIREBASE_SERVICE_ACCOUNT` | GitHub secret | Deploy | A Google Cloud service account key (JSON) with permission to deploy `mbdemo-e1` |
| `E1_FUNCTIONS_ENV` | GitHub secret | Deploy | The contents of `backend/functions/.env.mbdemo-e1` |
| `DD_API_KEY` | GitHub secret | Deploy | A Datadog API key from our org on **UK1** (`uk1.datadoghq.com`: Organization Settings → API Keys). Used by the API and UI tests for [Test Optimization](#monitoring-datadog), and by the deploy step to switch on Datadog APM + logs for the E1 API |

For local runs, the suites read the same values from gitignored files: `tests/api/.env`,
`tests/perf/secrets.txt` and `backend/functions/.env.mbdemo-e1`.

## Monitoring (Datadog)

**The app** sends **Real User Monitoring (RUM)** data: one session per app visit, a view per screen
(`login`, `home`, `add-money`), every tap outside the bottom sheets (named after its automation id, e.g. `home_add_money`), crashes,
ANRs, slow frames and every API call. A tap's API call links to the backend trace behind it. Sessions carry
the Firebase uid (never the email) and `@mbdemo.traffic`: `user` (the release APK), `internal` (debug
builds) or `test` (CI's Appium runs), so `@mbdemo.traffic:user` shows real people only. The Add Money funnel
events are RUM actions too. See [devblog 17](devblog/17-datadog-rum.md).

The E1 API sends **traces and logs to Datadog** (service `mbdemo-api`, env `e1`, site UK1: `uk1.datadoghq.com`). Each request is
one trace: the express route and its Firestore calls. The signed webhook the mock bank sends back should
join the trace of the approval that caused it (dd-trace propagates trace headers on `fetch`). Failed requests carry the API's error code as `@mbdemo.error_code`
(for example `LISA_LIMIT_EXCEEDED`). Logs are JSON, linked to their trace.

- **How it gets there**: `dd-trace` starts inside the API ([`observability/tracer.ts`](backend/functions/src/observability/tracer.ts))
  and sends to a Datadog **sidecar** container on the API's Cloud Run service. The sidecar also tails the
  log file written by [`observability/logger.ts`](backend/functions/src/observability/logger.ts).
- **The sidecar is added after each deploy**, by the E1 pipeline when the `DD_API_KEY` secret exists, or by hand:
  `DD_API_KEY=<key> npm run datadog:instrument` (needs `gcloud auth application-default login`).
- **Off everywhere else.** The emulators, the tests and a deploy without the sidecar start no tracer, and
  nothing is sent.

**Test results** also go to Datadog **Test Optimization** (flaky-test detection, per-test durations over time):
- **API tests**: [`api-tests.yml`](.github/workflows/api-tests.yml) runs the Cucumber suite with Datadog's test-visibility action.
- **UI tests**: every BDD scenario from each device, uploaded from the JUnit XML by [`e2e.yml`](.github/workflows/e2e.yml)
  (service `mbdemo-app`), with its Cucumber tags (filter with `@cucumber.tag.regression:true`) and the device as
  `@os.version` (Android API level) and `@device`.

See them under [CI → Tests](https://app.uk1.datadoghq.com/ci/test/runs?query=%40git.repository.id_v2%3A%22github.com%2Fjackt24%2Fmoneybox-addmoney-demo%22).

See [devblog 16](devblog/16-datadog-apm-and-logs.md) for the details and the one-time Datadog setup.

## Useful knobs for testing

- **Settlement**: deposits clear `AUTO_SETTLE_SECONDS` (20s) after approval, or immediately with
  `POST /test/settle/{depositId}`.
- **Fault injection** (late webhook, duplicate webhook, lost ledger write, provider down): see
  [`backend/functions/.env.example`](backend/functions/.env.example).
- **Analytics funnel**: `adb logcat -s MbDemoTelemetry` shows every funnel event and performance trace.
  In builds with Datadog RUM, `adb logcat -s Datadog` shows the SDK's messages (debug builds), e.g. failed uploads.
- **Automation locators**: every element has a stable id in
  [`TestTags.kt`](android/app/src/main/java/com/mbdemo/app/ui/TestTags.kt), exposed to UiAutomator/Appium as
  `resource-id`. The ids are bare (`login_email`, no `com.mbdemo.app.e1:id/` prefix), so Appium's plain `id`
  strategy, which adds the package, finds nothing. Use
  `$('android=new UiSelector().resourceId("login_email")')` (WebdriverIO) or
  `AppiumBy.androidUIAutomator("new UiSelector().resourceId(\"login_email\")")` (Java).
- **Chrome first-run screen** on a fresh emulator blocks the bank page. Skip it with:
  `adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"`
  then `adb shell am set-debug-app --persistent com.android.chrome`.

## API

📖 **Interactive docs (Swagger UI): https://mbdemo-e1.web.app/docs/** (locally: http://127.0.0.1:5002/docs/).
The full description is [`backend/openapi.yaml`](backend/openapi.yaml): import it into Postman
(Import → `https://mbdemo-e1.web.app/docs/openapi.yaml`). `npm run docs:lint` validates it, and
`backend/functions/test/openapi.test.ts` checks the real API matches it. See [devblog 09](devblog/09-openapi-swagger-and-postman.md).

All under `http://127.0.0.1:5001/demo-mbdemo/europe-west2/api` locally. Customer routes need
`Authorization: Bearer <Firebase ID token>`.

| Method | Route | Notes |
| --- | --- | --- |
| GET | `/accounts` | Balances, Processing total, upcoming collection, allowance left per account |
| POST | `/deposits` | Needs an `Idempotency-Key` header. Body `{accountId, amountPence, method: IBT\|COLLECTION, destination?, returnUrl?}` |
| GET | `/deposits/{id}` | Status: `AWAITING_AUTH → PROCESSING → CLEARED`, or `REJECTED` / `ABANDONED` |
| POST | `/deposits/{id}/cancel` | Customer gave up |
| POST | `/webhooks/payment-provider` | Provider only, HMAC-signed (`x-mock-plaid-signature`) |
| POST | `/test/reset`, `/test/seed`, `/test/settle/{id}`; GET `/test/ledger/{uid}` | Emulator / E1 only (E1 needs `x-test-token`) |
| GET / POST | `/mock-plaid/payments/{id}`, `/mock-plaid/payments/{id}/decision` | The mock bank page's calls |

Errors always look like `{"error": {"code": "LISA_LIMIT_EXCEEDED", "message": "..."}}`.

## Roadmap

Done: every layer of the plan's pyramid (unit, Pact, Playwright API, Appium E2E, k6) and one E1 pipeline running
them in order on every merge. Next (see the blog): switch on the E1 deploy step, run the unit tests in CI, deploy
E2 and promote to it from a green E1 pipeline, a k6 spike test on `POST /deposits`, then an iOS app and a device
cloud (Sauce Labs or BrowserStack) for `@regression` on real iOS and Android devices.
