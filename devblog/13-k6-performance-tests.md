# 13 · k6 performance tests in Grafana Cloud

## What we built
A **k6** load test of the API on E1, run in **Grafana Cloud k6**, and a GitHub Actions workflow that runs
it on every merge to `main`. It's the fourth E1 check, after UI (Appium), API (Playwright) and contract
(Pact): if the API gets too slow, the check goes red and the build isn't promoted past E1.

- [`tests/perf/api-load.js`](../tests/perf/api-load.js): the test. One sign-in, then two scenarios side by
  side for a minute: `browse` (two users reading `GET /health` and `GET /accounts`) and `deposit` (one user
  going through Add Money: start, cancel, start again, approve at the mock bank, check the status).
- [`perf-tests.yml`](../.github/workflows/perf-tests.yml): runs it in Grafana Cloud and links the results
  from the run's summary page. Now the last step of the [E1 pipeline](15-one-e1-pipeline.md).
- [`tests/perf/README.md`](../tests/perf/README.md): how to run it, the secrets, and why the thresholds are what they are.

## Keeping it small
E1 is on a Firebase trial, so every call counts. The test is shaped around that:

- **Sign in once, not once per user.** `setup()` runs a single time per test and hands the ID token to
  every virtual user. A token lasts an hour; the test lasts a minute.
- **Reads get the most users, writes get one.** `GET /accounts` is what the app calls on every Home
  screen, so `browse` has two users. The deposit journey writes to Firestore and calls the mock bank, so
  `deposit` has a single user.
- **£1 deposits, reset at the end.** `teardown()` calls `POST /test/reset`, like the API suite's
  `AfterAll`, so a run leaves nothing behind on the shared demo data.
- **About 250 API calls a run.** Enough to see p95 per endpoint and catch a slowdown, not a capacity test.

Every customer-facing endpoint is covered. The webhook is covered through the mock bank: approving a
payment makes the mock bank send the signed `POST /webhooks/payment-provider` before it answers, so the
webhook's time is inside the approval call's, just as in production. The `/test/*` routes aren't
measured: they're test tools.

## The threshold: p95 under 800 ms
Measured on E1, `GET /health` takes ~50 ms, `GET /accounts` ~150–300 ms, and the slowest call, the bank
approval with its webhook, ~450 ms. Across the API the p95 is ~400 ms. The threshold is set at **800 ms
for the 95th percentile**, with two guards alongside it:

| Threshold | Limit |
| --- | --- |
| `http_req_duration{api:mbdemo}` | p95 < 800 ms |
| `http_req_failed{api:mbdemo}` | < 1% errors |
| `checks` | > 99% pass |

Why 800 ms: Cloud Functions has **cold starts**. The first call to a new instance can take a second or
two. In a run of ~250 calls, a cold start or two sits above the 95th percentile and doesn't fail the
build. A real slowdown, like a missing Firestore index or an extra round trip in `overview()`, moves the
whole distribution and does. 800 ms is also comfortably inside what feels instant on a phone's Home screen.

The `api:mbdemo` tag keeps the Firebase Auth sign-in (Google's service, not ours) and the reset out of the numbers.

## Secrets: why `firebase-api-key` and not `FIREBASE_API_KEY`
The first version read the sign-in details from `__ENV`, like the API suite reads `process.env`. That
worked locally and failed in Grafana Cloud with a 401 on `/accounts`: a cloud run doesn't take your shell's
environment, so the API key was empty, sign-in failed, and the test sent `Bearer undefined`.

The fix is **Grafana Cloud secrets**, read with `k6/secrets`. Their names don't allow underscores, so
they're `firebase-api-key`, `test-email`, `test-password` and `test-routes-token`. GitHub then only needs a
Grafana token, not the Firebase details. Locally, the same names go in a gitignored `secrets.txt`
(`--secret-source=file=...`).

## How to check it yourself
```bash
# Locally, no Grafana Cloud needed (create tests/perf/secrets.txt first)
k6 run --secret-source=file=tests/perf/secrets.txt tests/perf/api-load.js

# The real thing, in Grafana Cloud
k6 cloud run tests/perf/api-load.js
```

## Decisions & trade-offs
- **Grafana Cloud, not the GitHub runner.** GitHub's runners are in the US; E1 is in London. Running
  from Grafana's London load zone means the numbers measure the API, not the Atlantic.
- **One user on the deposit journey.** It's the journey that matters most under load, but each pass is
  seven calls and several Firestore writes. One user is enough for a p95 per endpoint; real load on
  `POST /deposits` belongs in the spike test, run on demand.
- **Shares the `e2e-e1` concurrency group.** The test creates deposits and resets E1, like the UI and API
  suites, so it queues behind them rather than running alongside. That also keeps a perf run from measuring
  E1 mid-reset. The cost: GitHub keeps only one waiting run per group, so if all three queue at once (a merge
  touching the app), the oldest waiting one is cancelled and needs re-running by hand.

## What's next
- Deploy E2, and point the same test at it.
- The "Nightmare Headline" spike test on `POST /deposits` and the webhook, run on demand rather than on every merge.
- One pipeline promoting a build through E1 → E2 → E3, gated on the four E1 checks.
