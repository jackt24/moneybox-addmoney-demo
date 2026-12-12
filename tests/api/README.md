# API tests: Playwright + Cucumber (BDD)

The MB-Demo API on **E1**, tested through its REST endpoints. Scenarios are in Gherkin (`features/`),
run by Cucumber, and send their requests with Playwright's `request` API.

| Path | What |
| --- | --- |
| `features/*.feature` | The scenarios: health, accounts, deposits, bank outcomes |
| `steps/*.steps.js` | One function per Gherkin line |
| `steps/hooks.js` | Resets E1's test data before the run, and again after it to clean up (the API has no DELETE); gives each scenario a fresh request context |

## Run locally
Create `tests/api/.env`:
```
FIREBASE_API_KEY=<E1 web API key>
TEST_ROUTES_TOKEN=<E1 test routes token>
TEST_PASSWORD=<the test customers' password>
```
Then:
```
cd tests/api
npm install
npx cucumber-js
```
Reports are written to `reports/`: `cucumber.html` (open in a browser), `junit.xml`, `cucumber.json` and `summary.txt`.

## CI
[`.github/workflows/api-tests.yml`](../../.github/workflows/api-tests.yml) runs the suite on every merge to
`main`, and on demand. The run page shows a summary of passes and failures, and the `api-test-report` artifact holds the reports. It uses the same secrets as the e2e suite (`MBDEMO_E1_API_KEY`,
`MBDEMO_E1_TEST_ROUTES_TOKEN`, `MBDEMO_E1_TEST_PASSWORD`) and the same concurrency group, because both suites reset E1's data.
