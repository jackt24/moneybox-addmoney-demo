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
The Firebase sign-in details are **Grafana Cloud secrets** (Testing & synthetics → Performance → Settings),
read with `k6/secrets`. Grafana's secret names don't allow underscores, hence the dashes:

| Grafana Cloud secret | Value |
| --- | --- |
| `firebase-api-key` | E1 web API key |
| `test-email` | `alex@mbdemo.test` |
| `test-password` | the test customers' password |
| `test-routes-token` | E1's test routes token (`TEST_ROUTES_TOKEN`), for the reset at the end |

## Run it
In Grafana Cloud (as CI does; needs `k6 cloud login` once):
```
k6 cloud run tests/perf/api-load.js
```
Locally, with no Grafana Cloud quota used: create `tests/perf/secrets.txt` (gitignored) with the four
`name=value` lines above, then:
```
k6 run --secret-source=file=tests/perf/secrets.txt tests/perf/api-load.js
```

## CI
[`.github/workflows/perf-tests.yml`](../../.github/workflows/perf-tests.yml) runs the test in Grafana Cloud on every merge
to `main`, and on demand. The run page shows k6's result and a link to the full results in Grafana Cloud; the
`perf-test-report` artifact holds k6's output. It shares the `e2e-e1` concurrency group with the API and
Appium suites, because all three reset E1's data. It needs, in the repo's Settings → Secrets and variables → Actions:

| Name | Kind | Value |
| --- | --- | --- |
| `K6_CLOUD_TOKEN` | secret | A Grafana Cloud k6 token (Performance → Settings → Access) |
| `K6_CLOUD_STACK_ID` | variable | Your Grafana Cloud stack id |
| `K6_CLOUD_PROJECT_ID` | variable | The k6 project to run in |
