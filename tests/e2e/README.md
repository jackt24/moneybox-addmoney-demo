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
| A merge to `main` | E1 | `@smoke` |
| Actions → **e2e** → **Run workflow** | E1 or E2 (you choose) | you choose; default `@smoke or @regression` |

The job builds the app for the environment, starts an Android emulator, and runs `npm test`. Screenshots
of failed steps, the Appium log and the test report (`reports/ui-test-report.html`, plus JUnit XML) are uploaded as the `ui-test-report-<env>` artifact.

### Secrets it needs (Settings → Secrets and variables → Actions)

| Secret | Where the value comes from |
| --- | --- |
| `MBDEMO_E1_API_KEY` | `android/app/src/e1/google-services.json`: the `com.mbdemo.app.e1` client's `api_key[0].current_key` |
| `MBDEMO_E1_APP_ID` | the same client's `client_info.mobilesdk_app_id` |
| `MBDEMO_E1_TEST_ROUTES_TOKEN` | `TEST_ROUTES_TOKEN` in `backend/functions/.env.mbdemo-e1` |
| `MBDEMO_E1_TEST_PASSWORD` | the seeded test customers' password (`SEED_PASSWORD` in `backend/functions/src/service/seed.ts`); the suite reads it as `TEST_PASSWORD` |
| `MBDEMO_E2_…` (same four) | the same, from E2's files, once `mbdemo-e2` is deployed |

## Running a subset
Set `MBDEMO_ENV` (`e1`/`e2`) and `TAGS` (e.g. `@bank`, `@smoke or @regression`). To check that every
Gherkin line has a step, without a device: `npm run test:dry-run`.
