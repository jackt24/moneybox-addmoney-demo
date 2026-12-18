# Development blog

What was built at each stage, why, and how to check it yourself. The posts are written for someone who
knows testing well but is newer to Android and Firebase, so new concepts get a short explanation the
first time they appear.

| # | Post | In one line |
| --- | --- | --- |
| 01 | [Repo and tooling](01-repo-and-tooling.md) | One repo for app, backend and tests. The versions chosen, and the Java/SDK gotchas |
| 02 | [Firebase backend and emulators](02-firebase-backend-and-emulators.md) | A real REST API whose rules map onto the test plan's risks, all running locally |
| 03 | [Mock Plaid and the bank journey](03-mock-plaid-and-the-bank-journey.md) | A controllable stand-in for the open-banking provider, with signed webhooks and a contract |
| 04 | [Android app skeleton](04-android-app-skeleton.md) | Kotlin + Compose with one build flavor per environment, built for Appium from day one |
| 05 | [The Add Money flow](05-add-money-flow.md) | The screens from the brief, and a state machine for leaving the app and coming back |
| 06 | [Testing it, and what testing found](06-testing-and-what-we-found.md) | 89 automated tests plus exploratory testing on a device, and six real bugs found |
| 07 | [Deploying E1](07-deploying-e1.md) | The first real environment: live API, bank page and database in London, test routes locked |
| 08 | [Making it available to anyone](08-making-it-available.md) | A signed APK on GitHub Releases, a short download link, and a nightly reset of the shared demo data |
| 09 | [OpenAPI, Swagger UI and Postman](09-openapi-swagger-and-postman.md) | Every endpoint described, browsable and callable at /docs, kept honest by a test; Postman exercises leading to Pact |
| 10 | [A Pact contract for GET /accounts](10-pact-contract-get-accounts.md) | Built by hand (jackt24) from a step-by-step PDF guide: Kotlin consumer, TypeScript provider, enforced in GitHub Actions |
| 11 | [Contracts for every endpoint the app calls](11-pact-all-app-endpoints.md) | Deposits added to the contract (create, poll, cancel, and the error codes the app shows), following the GET /accounts pattern |
| 12 | [Appium + Cucumber end-to-end tests](12-appium-cucumber-e2e.md) | Why `id=` found nothing, automation ids for every element, and the plan's BDD scenarios run on an emulator in GitHub Actions against E1/E2 |
| 13 | [k6 performance tests in Grafana Cloud](13-k6-performance-tests.md) | A small load test of every customer endpoint on E1 that fails the build if p95 goes over 800 ms, and why the secrets have dashes |
| 14 | [Playwright + Cucumber API tests](14-playwright-cucumber-api-tests.md) | 21 BDD scenarios against the live E1 API: accounts, deposits, the rules, bank outcomes, and test data reset before and after |
| 15 | [One E1 pipeline, and a tidy-up](15-one-e1-pipeline.md) | Contract → deploy → API → UI → perf on every merge, one step after another, and one place for every secret |
| 16 | [Datadog APM and logs](16-datadog-apm-and-logs.md) | Traces and logs from the E1 API in Datadog: dd-trace in the function, a sidecar on Cloud Run, and error codes you can filter on |
| 17 | [Datadog RUM in the app](17-datadog-rum.md) | Real users' sessions, screens, taps, crashes and API calls, linked to the backend traces and kept apart from test traffic |

**Next up:** switching on the E1 deploy step, unit tests in CI, then E2 and the k6 spike test.
