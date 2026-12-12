# 14 · Playwright + Cucumber API tests

## What we built
The API layer of the test pyramid: the MB-Demo API on **E1**, tested through its REST endpoints, with the
scenarios written in **Gherkin**. It lives in [`tests/api`](../tests/api/README.md).

- **4 feature files, 21 scenarios, 134 steps:**
  - [`health.feature`](../tests/api/features/health.feature): the API is up.
  - [`accounts.feature`](../tests/api/features/accounts.feature): each test customer sees their own
    accounts, and nobody sees them without signing in (`401 UNAUTHENTICATED`).
  - [`deposits.feature`](../tests/api/features/deposits.feature): start a transfer or a Weekly Collection, send
    the same request twice and get one deposit (idempotency), cancel, and a table of six deposits the rules
    refuse, each with its error code.
  - [`bank-outcomes.feature`](../tests/api/features/bank-outcomes.feature): approve, reject or cancel at the mock
    bank, then check the deposit's status. Also: a webhook with a bad signature is refused.
- **Steps** in plain JavaScript, sending requests with Playwright's `request` API.
- **A GitHub Actions workflow** ([`api-tests.yml`](../.github/workflows/api-tests.yml)), now step 3 of the
  [E1 pipeline](../README.md#the-e1-pipeline).

## Why Playwright for API tests
Playwright is known for browsers, but its `request` API is a solid HTTP client: a base URL, JSON in and out,
and `expect` with good failure messages. One tool for API tests now and web tests later. Cucumber runs the
scenarios. Playwright's own test runner isn't used, so `playwright.config.js` isn't read. The hooks set the
base URL instead.

## How a scenario runs
```gherkin
Scenario: Cancel a deposit that is waiting at the bank
  Given I am logged in as "Alex"
  And I start a deposit of 20000 pence to "lisa" by "IBT"
  When I cancel the deposit
  Then the response status code should be 200
  And the deposit status should be "ABANDONED"
```
- **`Given I am logged in as "Alex"`** signs in with Firebase Auth's REST API and keeps the ID token on the
  Cucumber *World* (`this`), the object every step in a scenario shares.
- **`When ...`** sends the request and stores the response on the World.
- **`Then ...`** checks it. Errors are checked by **code** (`ABANDONED`, `LISA_LIMIT_EXCEEDED`), never by
  message wording, so rewording a message doesn't break a test.

## Test data
[`hooks.js`](../tests/api/steps/hooks.js) calls `POST /test/reset` **before** the run, so every scenario
starts from the seeded customers, and **after** it, so the run leaves nothing behind. The API has no
DELETE. On E1 the test routes need the `x-test-token` header, so a stranger can't wipe the demo data.

## Reports
Cucumber writes `cucumber.html`, `junit.xml`, `cucumber.json` and `summary.txt` to `reports/`. CI puts the
summary on the run page and uploads the rest as the `api-test-report` artifact.

## How to check it yourself
```bash
cd tests/api
npm install
npx cucumber-js --dry-run   # every Gherkin line has a step: "21 scenarios (21 skipped)"
npx cucumber-js             # the real run, against E1 (needs tests/api/.env, see its README)
```

## Decisions & trade-offs
- **Against E1, not the emulators.** The point is to test a real deployment: real Auth, real Firestore,
  real network. The backend's own Vitest tests already cover the code against an in-memory store.
- **Not run on pull requests.** These tests hit what's deployed on E1, not the PR's code, so a PR run would
  prove nothing about the PR. Pact checks the PR's code instead.
- **One `Scenario Outline` for the rules.** Six refusals in one table read like the business rules they test,
  and adding a rule is one more row.
