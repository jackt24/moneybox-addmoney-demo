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

The background is in [devblog 14](../../devblog/14-playwright-cucumber-api-tests.md).

## CI
[`.github/workflows/api-tests.yml`](../../.github/workflows/api-tests.yml) is step 3 of the
[E1 pipeline](../../README.md#the-e1-pipeline) on every merge to `main`, and can be run on its own from the
Actions tab. It doesn't run on pull requests: it tests what's deployed on E1, not the PR's code. The run page
shows a summary of passes and failures, and the `api-test-report` artifact holds the reports.

Secrets: `MBDEMO_E1_API_KEY`, `MBDEMO_E1_TEST_ROUTES_TOKEN` and `MBDEMO_E1_TEST_PASSWORD` (see
[Secrets](../../README.md#secrets)). Like the UI and performance tests it resets E1's data, so all three share
the `e2e-e1` concurrency group and never run at the same time.
