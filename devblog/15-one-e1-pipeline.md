# 15 · One E1 pipeline, and a tidy-up

## What we built
With every layer in place (unit, Pact, API, UI and performance tests), the test workflows were reorganised
into one **E1 pipeline** ([`e1-pipeline.yml`](../.github/workflows/e1-pipeline.yml)) that runs on every
merge to `main`, from the bottom of the pyramid up:

```mermaid
flowchart LR
  M["merge to main"] --> C["Contract<br/>(Pact)"] --> D["Deploy to E1<br/>(when switched on)"] --> A["API tests"] --> U["UI @smoke"] --> P["Performance<br/>p95 < 800 ms"] --> G["✅ ready to promote"]
```

Each step runs only if the one before passed. Green all the way means the build is ready to promote past E1.

## Why change what worked
Before, each suite had its own `on: push: branches: [main]`, so a merge started four workflows at once:

- **They raced.** UI, API and performance tests all reset E1's data, so they shared the `e2e-e1` concurrency
  group. GitHub keeps only **one waiting run per group**. When three queued at once, one was cancelled.
- **"What did this check test?" had no clear answer.** The deploy job was switched off, so the tests ran
  against whatever was last deployed to E1 by hand. A green check didn't mean the merged code was good.
- **Nothing tied them together.** "All four must be green to promote" was a sentence in the README, not
  something the pipeline did.

## How it fits together
- **Each suite is still its own workflow file.** They gained `on: workflow_call`, so the pipeline calls them
  (`uses: ./.github/workflows/api-tests.yml`). Each still has **Run workflow** for running it alone.
- **One concurrency group, held once.** The pipeline holds `e2e-e1`. A suite run alone takes `e2e-e1` too, so
  it waits for E1 to be free. But a suite called *by* the pipeline must not ask for the same group, or GitHub
  sees a deadlock and cancels it. So each suite picks its group like this:

  ```yaml
  group: ${{ github.workflow == 'API tests' && 'e2e-e1' || format('api-{0}', github.run_id) }}
  ```
  Inside a called workflow, `github.workflow` is the *caller's* name ("E1 pipeline"), so the suite takes a
  unique group there, and `e2e-e1` only when run alone.
- **The deploy step moved** from the contract workflow into the pipeline, between Pact and the tests on E1.
  It's still off until the repo variable `DEPLOY_E1` is `true` and its two secrets exist. The README's
  [Secrets](../README.md#secrets) table lists them.
- **Pull requests are unchanged:** Pact on every PR, and Appium `@smoke` when the app or its suite changes.

## The tidy-up
- **The perf check's first run failed** before k6 started: the Grafana stack and project ids were added as
  GitHub *secrets*, and the workflow read *variables*. They're ids, not passwords, but reading them as
  secrets is one less kind of setting to explain, so the workflow now does that.
- **One Secrets table** in the README replaces four partial lists across the suite READMEs, and maps the
  GitHub names (`MBDEMO_E1_*`) to their Grafana twins (`firebase-api-key`, ...).
- **A "How testing works" table** at the top of the README: layer, tool, what it proves, where and when it runs.
- **One test-customers table** instead of two, and `npm run test:e2e` / `test:perf` next to `test:api`.
- **Merged branches deleted.**
- **A missing post:** the Playwright + Cucumber API suite now has [its own post](14-playwright-cucumber-api-tests.md).

## What's next
- **Switch on the deploy step:** add `FIREBASE_SERVICE_ACCOUNT` and `E1_FUNCTIONS_ENV`, set `DEPLOY_E1=true`.
  Then every green pipeline has tested exactly the merged code.
- **Unit tests in CI.** The 50 backend and 49 app unit tests run locally but not in CI. They belong as step 0.
- **E2**, promoted to from a green E1 pipeline, and the k6 spike test on `POST /deposits`.
