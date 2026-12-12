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

   | Email | Try |
   | --- | --- |
   | `alex@mbdemo.test` | The happy path: **Add money** → £200 → Stocks & Shares ISA → Investment → **Deposit instantly** → **Approve** at the mock bank. You land back on Home with "£200.00 processing", and it shows **Completed** about 20 seconds later |
   | `sam@mbdemo.test` | Not eligible for instant transfer: only "Add to my next collection" is available |
   | `jo@mbdemo.test` | Almost at the £20,000 ISA allowance: try £200 and see the limit message |

   At the bank you can also **Reject** or **Cancel**, or close the tab, to see the failure paths.

The demo runs against the live **E1** environment, which everyone shares. The data **resets every night at
03:00 UK time**. No real money is involved. Needs Android 8.0 or later.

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

Open **MB-Demo Dev**, tap a test account chip, then **Add money**.

### Test customers (password `Passw0rd!`)

| Email | Notes |
| --- | --- |
| `alex@mbdemo.test` | Eligible for IBT. Lifetime ISA (£3,000 allowance left) + Stocks & Shares ISA. Total £8,072.80 |
| `sam@mbdemo.test` | **Not** eligible for IBT: Weekly Collection only |
| `jo@mbdemo.test` | Stocks & Shares ISA only, **£100** of ISA allowance left (boundary testing) |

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
k6 cloud run tests/perf/api-load.js                    # k6 load test on E1, in Grafana Cloud (see tests/perf/README.md)
```

### E1 checks
Every merge to `main` runs four kinds of test against the code on E1. All four must be green before a build is
promoted past E1 (to E2/E3, once those exist):

| Check | Workflow | Fails when |
| --- | --- | --- |
| UI | e2e | An Appium `@smoke` scenario fails |
| API | API tests | A Cucumber API scenario fails |
| Pact | Contract tests | The API no longer honours the app's contract |
| Perf | Performance tests | `p95` response time over **800 ms**, more than 1% errors, or a failed check ([why 800 ms](tests/perf/README.md#thresholds-the-e1-check)) |

### Test reports from CI
Every run in GitHub Actions uploads its reports, including failed runs. Open the run (Actions tab), scroll to
**Artifacts**, download the zip, and open the HTML file in a browser.

| Tests | Workflow | Artifact | Open this |
| --- | --- | --- | --- |
| UI (Appium + Cucumber) | e2e | `ui-test-report-e1` | `reports/ui-test-report.html`; failure screenshots and `wdio-appium.log` alongside |
| API (Playwright + Cucumber) | API tests | `api-test-report` | `cucumber.html` (also `junit.xml`, `cucumber.json`, `summary.txt`) |
| Contract: consumer (Android app) | Contract tests | `contract-consumer-report` | `reports/tests/testDevDebugUnitTest/index.html` |
| Contract: provider (backend) | Contract tests | `contract-provider-report` | `contract-provider-report.html`; `contract-provider-verification.txt` lists every interaction checked, next to the pact file |
| Performance (k6) | Performance tests | `perf-test-report` | `k6-output.txt`. The full results, with graphs per endpoint, are in Grafana Cloud: the link is on the run's summary page |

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
- CI: `.github/workflows/contract-tests.yml` runs both on every pull request and merge to `main`.

Endpoints the app doesn't call aren't in this contract. The webhook and Plaid boundary are covered by the schemas in
`backend/contracts/`, and test-support routes by the OpenAPI conformance test.

## Useful knobs for testing

- **Settlement**: deposits clear `AUTO_SETTLE_SECONDS` (20s) after approval, or immediately with
  `POST /test/settle/{depositId}`.
- **Fault injection** (late webhook, duplicate webhook, lost ledger write, provider down): see
  [`backend/functions/.env.example`](backend/functions/.env.example).
- **Analytics funnel**: `adb logcat -s MbDemoTelemetry` shows every funnel event and performance trace.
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

Done: OpenAPI docs, Pact contract tests for every app endpoint, Playwright API tests, Appium + Cucumber E2E using the
plan's BDD scenarios, and a k6 load test as an E1 check. Next (see the blog): deploy E2, k6 spike tests on `POST /deposits`
and the webhook, then one pipeline promoting builds through each environment.
