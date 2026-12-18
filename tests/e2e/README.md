# End-to-end tests: Appium + WebdriverIO + Cucumber

The MB-Demo Android app, driven on an emulator against a live environment (**E1**, or the **E2** release
candidate). Scenarios are written in Gherkin (`features/`), run by Cucumber, and use page objects
(`pageobjects/`) to find and use the app's screens. The background is in
[devblog 12](../../devblog/12-appium-cucumber-e2e.md).

## What's where

| Path | What |
| --- | --- |
| `features/*.feature` | The scenarios, in the customer's words. Tagged `@smoke` / `@regression` |
| `steps/*.steps.js` | One function per Gherkin line. Thin: they only call page objects |
| `pageobjects/*.js` | One class per screen. **The only place locators live** |
| `support/hooks.js` | Before every scenario: reset the environment's test data, clear the app |
| `support/testData.js` | The seeded customers and accounts (from `backend/functions/src/service/seed.ts`) |
| `wdio.conf.js` | Device, app, Appium, Cucumber options |

## Locators
The app's automation ids are in [`TestTags.kt`](../../android/app/src/main/java/com/mbdemo/app/ui/TestTags.kt).
They appear on the device as **bare** resource-ids (`login_email`, not `com.mbdemo.app.e1:id/login_email`),
so `$('id=login_email')` finds nothing. Always use `Page.byId()`, which matches
`new UiSelector().resourceId("login_email")`.

The bank page is Chrome, not the app, so `BankPage` finds its buttons by visible text.

## How it runs
In GitHub Actions ([`.github/workflows/e2e.yml`](../../.github/workflows/e2e.yml)):

| When | Environment | Tags |
| --- | --- | --- |
| A PR that touches `android/` or `tests/e2e/` | E1 | `@smoke` |
| A merge to `main` (step 4 of the [E1 pipeline](../../README.md#the-e1-pipeline)) | E1 | `@smoke` |
| A published release | E1 | `@smoke or @regression` |
| Actions → **e2e** → **Run workflow** | E1 or E2 (you choose) | you choose; default `@smoke or @regression` |

The job builds the app for the environment, starts an Android emulator, and runs `npm test`. Results:
- **On the run's summary page:** a table per device, one row per scenario, with the failure message.
- **The `ui-test-report-<env>-<device>` artifact** (for example `ui-test-report-e1-pixel6-api35`): open
  `allure-report/index.html`, a single-file [Allure](https://allurereport.org/) report with each scenario's
  Gherkin steps, a screenshot on the failed step, timings, both attempts of a retried feature, and the
  environment, device and tags. The JUnit XML (`reports/`) and the Appium log are there too.

Locally, after `npm test`: `npx allure generate artifacts/allure-results --single-file --clean -o artifacts/allure-report`
(needs Java).

**System "isn't responding" dialogs.** A freshly booted CI emulator's own apps sometimes stall, and
"Pixel Launcher isn't responding" covers the app, so sign-in fails though the app is fine. The workflow
lets the launcher settle for 15 seconds before the tests start, and
[`support/systemDialogs.js`](support/systemDialogs.js) taps **Wait** on any such dialog at the start of each
scenario and while sign-in waits for the Login screen. The log says `Dismissing system dialog: …` when it does.

### Device matrix
A run whose tags include `@regression` runs on every device below, one after another (each scenario resets the
environment's test data, so devices can't share it at once). Every other run uses the Pixel 6 only.

| Device (emulator profile) | Android | Why |
| --- | --- | --- |
| Nexus 5 | 8 (API 26) | The app's `minSdk`, and a small screen |
| Pixel 4 | 11 (API 30) | A mid-range Android version |
| Pixel 6 | 15 (API 35) | The everyday `@smoke` device |
| Pixel 7 Pro | 17 (API 37) | The app's `targetSdk`, and a large screen; sign-in once hung on Android 17 |

Not covered yet: iOS (there is no iOS app), real hardware, and real bank apps. A device cloud such as Sauce Labs
or BrowserStack would add real Android and iOS devices for `@regression`, once there is an iOS app to test.

### Secrets it needs
`MBDEMO_E1_API_KEY`, `MBDEMO_E1_APP_ID`, `MBDEMO_E1_TEST_ROUTES_TOKEN` and `MBDEMO_E1_TEST_PASSWORD` (and the
same four for E2). Where each value comes from: [Secrets](../../README.md#secrets).
Optional: `DD_API_KEY`. With it, CI also sends every scenario's result to Datadog Test Optimization.

### Results in Datadog
After each CI run, the JUnit XML goes to Datadog Test Optimization (service `mbdemo-app`). First,
[`support/datadog-tags.mjs`](support/datadog-tags.mjs) adds each scenario's Cucumber tags and feature file.
In Datadog → CI → Tests, filter with `@cucumber.tag.regression:true`, `@os.version:26` (one device) or
`@test.status:fail`. A feature that failed and passed on retry shows as flaky. Details:
[devblog 16](../../devblog/16-datadog-apm-and-logs.md#the-ui-tests-bdd-scenarios).

## Running a subset
Set `MBDEMO_ENV` (`e1`/`e2`) and `TAGS` (e.g. `@bank`, `@smoke or @regression`). To check that every
Gherkin line has a step, without a device: `npm run test:dry-run`.
