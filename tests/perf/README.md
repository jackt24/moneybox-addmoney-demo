# Performance tests: k6 + Grafana Cloud

A small load test of the MB-Demo API on **E1**, written for [k6](https://grafana.com/docs/k6/) and run in
**Grafana Cloud k6** from its London load zone, next to E1 (`europe-west2`).

| Path | What |
| --- | --- |
| `api-load.js` | The test: options (load shape, thresholds), a one-off sign-in, and the calls each virtual user makes |

## What it does
- **Sign in once** (`setup()`), as the test customer, and share the ID token with every virtual user.
- **`browse` scenario:** 2 virtual users (ramp up 10s, hold 40s, ramp down 10s). Each iteration calls
  `GET /health` and `GET /accounts`, then waits 1 second.
- **`deposit` scenario:** 1 virtual user for 50s, going through Add Money each iteration:
  1. `POST /deposits` (£1 instant bank transfer to the Stocks & Shares ISA), then `POST /deposits/{id}/cancel`
  2. `POST /deposits` again, `GET /mock-plaid/payments/{id}` (the bank page loads it),
     `POST /mock-plaid/payments/{id}/decision` with `APPROVE`, then `GET /deposits/{id}` (now `PROCESSING`)
- **Reset E1 at the end** (`teardown()`, `POST /test/reset`), like the API suite, so no deposits are left behind.

About 250 API calls a run, kept small because E1 runs on a Firebase trial.

### Endpoint coverage
| Endpoint | Covered by |
| --- | --- |
| `GET /health`, `GET /accounts` | `browse` |
| `POST /deposits`, `GET /deposits/{id}`, `POST /deposits/{id}/cancel` | `deposit` |
| `GET /mock-plaid/payments/{id}`, `POST /mock-plaid/payments/{id}/decision` | `deposit` |
| `POST /webhooks/payment-provider` | `deposit`: the mock bank sends the signed webhook while handling `APPROVE`, so its time is inside the decision call's |
| `/test/*` | Not measured: test tools, not customer endpoints |

## Thresholds: the E1 check
| Threshold | Limit | Why |
| --- | --- | --- |
| `http_req_duration{api:mbdemo}` | p95 < **800 ms** | Measured on E1, the API's p95 is ~400 ms (`GET /accounts` ~150–300 ms, the bank approval with its webhook the slowest at ~450 ms). 800 ms allows for the odd Cloud Functions cold start and still catches a real slowdown |
| `http_req_failed{api:mbdemo}` | < **1%** errors | Any error rate above noise is a failure |
| `checks` | > **99%** pass | Every response must be a 200 |

Only the API's calls are measured (they carry the tag `api:mbdemo`); the Firebase Auth sign-in and the reset are not. If
any threshold is broken, k6 exits non-zero, the **Performance tests** check fails, and the build isn't
promoted past E1, like a failing UI, API or contract test.

## Secrets
The sign-in details and E1's test routes token are **Grafana Cloud secrets**, read with `k6/secrets`:
`firebase-api-key`, `test-email`, `test-password` and `test-routes-token`. Grafana's secret names can't contain
underscores, hence the dashes. Values: [Secrets](../../README.md#secrets).

## Run it
In Grafana Cloud (as CI does; needs `k6 cloud login` once):
```
k6 cloud run tests/perf/api-load.js
```
Locally, with no Grafana Cloud quota used: create `tests/perf/secrets.txt` (gitignored) with the four
secrets as `name=value` lines, then:
```
npm run test:perf
```

## CI
[`.github/workflows/perf-tests.yml`](../../.github/workflows/perf-tests.yml) runs the test in Grafana Cloud as the
last step of the [E1 pipeline](../../README.md#the-e1-pipeline) on every merge to `main`, and can be run on its own
from the Actions tab.

A cloud run prints only a progress bar, so after the run [`report.mjs`](report.mjs) reads the results from the
Grafana Cloud k6 REST API (the run, then p50/p95/p99, requests and errors per endpoint) and writes:
- a **results table on the run's summary page**: pass or fail per threshold, and one row per endpoint
- **`perf-report.html`** in the `perf-test-report` artifact: the same, with threshold cards and a response-time bar
  per endpoint against the 800 ms limit. Also `perf-results.json` (the numbers) and `k6-log.txt` (k6's log)

The report never fails the job; k6's exit code does that. GitHub needs the secrets `K6_CLOUD_TOKEN`, `K6_CLOUD_STACK_ID` and
`K6_CLOUD_PROJECT_ID`. Like the API and UI tests it resets E1's data, so all three share the `e2e-e1` concurrency
group.
