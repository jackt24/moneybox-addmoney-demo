# 12 · Appium + Cucumber end-to-end tests

## What we built
The top of the test pyramid: the real app on an Android emulator, driven by **Appium**, running the test
plan's scenarios written in **Gherkin**. It lives in [`tests/e2e`](../tests/e2e/README.md).

- **3 feature files, 8 scenarios, 48 steps:**
  - [`add-money-ibt.feature`](../tests/e2e/features/add-money-ibt.feature): the plan's four BDD scenarios.
    Scenario 1 is `@smoke`; scenarios 2–4 are one *Scenario Outline* (`@regression`).
  - [`bank-outcomes.feature`](../tests/e2e/features/bank-outcomes.feature): the bank declines, or the
    customer cancels. No money moves.
  - [`eligibility-and-limits.feature`](../tests/e2e/features/eligibility-and-limits.feature): an ineligible
    customer can't pay instantly but **Weekly Collection still works** (the plan's regression target), and
    the ISA allowance stops an over-limit deposit.
- **Page objects**, one per screen, holding every locator.
- **A GitHub Actions workflow** ([`e2e.yml`](../.github/workflows/e2e.yml)) that builds the app for E1 or E2,
  boots an emulator, and runs the suite.
- **Automation ids on every element** in the app, and a fix for how tests find them (below).

## First, what went wrong: `id=login_email` found nothing
While practising with a WebdriverIO suite, this failed even though the login screen was on the device:

```js
const email = $('id=login_email')   // never found
```

**What I checked.** A UiAutomator dump of the screen (`adb shell uiautomator dump`) showed the ids were
there:

```
resource-id="login_email"
```

**Why it still failed.** Look closely: the id is *bare*. A classic Android view's id looks like
`com.mbdemo.app.e1:id/login_email`. Compose has no XML ids. Our app sets `testTagsAsResourceId = true`,
which copies each Compose **test tag** into the resource-id field *exactly as written*. When Appium's `id`
strategy gets a value without a package, it helpfully adds the app's package, then looks for
`com.mbdemo.app.e1:id/login_email`. Nothing has that id, so nothing is found.

**The fix.** Ask UiAutomator to match the resource-id exactly:

```js
const byId = (id) => $(`android=new UiSelector().resourceId("${id}")`)
```

Every page object uses this through `Page.byId()`. The earlier advice in [post 04](04-android-app-skeleton.md)
(`AppiumBy.id(...)`) was wrong, and is corrected there and in `TestTags.kt`.

**Then: ids for everything.** Interactive elements already had tags. These were added to
[`TestTags.kt`](../android/app/src/main/java/com/mbdemo/app/ui/TestTags.kt):
- screen roots (`login_screen`, `home_screen`, `add_money_screen`), so a test can tell which screen it's on
- titles, labels, section headers and loading spinners
- each account's name, and each activity row's description, method and status
- sheet titles, the method summary, and the text on the waiting and failed screens
- one button that had no id: **"Try again"** when Add Money fails to load (`add_money_load_retry`)

Two Compose details worth knowing:
- **Clickable things merge their children.** A button, a clickable card or a list row becomes *one*
  node for accessibility, with its children's text joined into it. An id on a child never reaches
  UiAutomator, so only the clickable element gets an id: read its label from its text.
- **The chosen option now says so.** The account and destination options were plain `clickable` rows.
  They're now `selectable`, so the chosen row reports `selected="true"` to Appium.

## Why
- **The plan's top layer is Appium,** against the app as a customer uses it. The lower layers
  (posts 06 and 09) prove the logic and the API; only this layer proves the screens, the switch to the
  bank in Chrome, and the deep link back into the app work together.
- **Gherkin** keeps the scenarios readable by anyone on the team, and the feature files are the plan's
  BDD scenarios almost word for word.
- **Page objects** keep locators in one place. When a screen changes, one file changes, not every test.

## How it works

### From a Gherkin line to a tap on the screen
Every line in a `.feature` file is matched to one **step definition**. The step calls a **page object**.
The page object knows the **locator** and does the tapping.

```mermaid
flowchart LR
  F["add-money-ibt.feature<br/>When they add £200 to their<br/>&quot;Lifetime ISA&quot; by instant bank transfer"]
  S["add-money.steps.js<br/>When('they add £{int} to their<br/>{string} by instant bank transfer')"]
  P["AddMoneyPage.enterAmount('200')<br/>AddMoneyPage.chooseAccount('lisa')<br/>DepositMethodSheet.depositInstantly()"]
  L["Page.byId('keypad_2')<br/>UiSelector().resourceId(&quot;keypad_2&quot;)"]
  A["Appium → UiAutomator2 → the app"]
  F --> S --> P --> L --> A
```

- `£{int}` and `{string}` are **Cucumber expressions**: they capture `200` and `"Lifetime ISA"` and pass
  them to the step as arguments.
- `testData.js` turns the customer's words into ids: "Lifetime ISA" → `lisa`, "alex" → `alex@mbdemo.test`.
- The steps hold no locators. If you're looking for one, it's in `pageobjects/`.

### Scenario 1, step by step

```gherkin
Background:
  Given alex has signed in
Scenario: Scenario 1 - £200 to a Lifetime ISA lands in its cash
  When they add £200 to their "Lifetime ISA" by instant bank transfer
  And they approve the payment at their bank
  Then they are back on Home with £200.00 processing on their "Lifetime ISA"
  And once the payment clears, the "Lifetime ISA" shows cash of £3,000.00
  And their latest activity shows "Completed"
```

| Step | What happens |
| --- | --- |
| *(Before hook)* | `scripts/seed.mjs e1` calls `POST /test/reset`, so alex's LISA holds exactly £2,800.00. Then `mobile: clearApp` wipes the app's data, so it opens signed out |
| `Given alex has signed in` | `LoginPage.signIn()` types the email and password, taps Sign in, then waits for Home |
| `When they add £200…` | Home → Add money → keypad `2`,`0`,`0` → Choose account → `lisa` → Continue → **Deposit instantly** |
| `And they approve…` | The app opens the mock bank in a Chrome Custom Tab. `BankPage` taps **Approve payment** by its text, then waits until the app is back in front (tapping "Return to MB-Demo" if Chrome blocked the automatic return) |
| `Then … £200.00 processing` | Home shows the processing pill on the LISA card |
| `And once the payment clears…` | E1 settles the deposit after about 20 seconds. Home keeps checking, so the step waits (up to 90s) for the card to read `Cash £3,000.00` |
| `And their latest activity…` | The newest activity row's status chip reads **Completed** |

### In CI
```mermaid
flowchart LR
  T["PR / merge to main / Run workflow"] --> B["Build the e1 (or e2) app<br/>with secrets as -P properties"]
  B --> E["Boot an Android emulator<br/>(GitHub runner with KVM)"]
  E --> W["npm test in tests/e2e:<br/>WDIO starts Appium, installs the APK"]
  W --> R["Each scenario: reset E1 data → clear app → run"]
  R --> U["Upload screenshots + Appium log"]
```

| Plan says | Workflow does |
| --- | --- |
| Smoke on each merge to `main` | `@smoke` on E1 on every push to `main`, and on PRs that touch the app or the suite |
| Regression before a release | **Run workflow** with `@smoke or @regression`, on E1 or the E2 release candidate |
| Environments Dev / E1 / E2 / E3 | `MBDEMO_ENV` picks the app flavor, app id and API; E3 (production) is never reset by tests |

`concurrency: e2e-<env>` makes a second run on the same environment wait. Two runs resetting the same
data at the same time would fail each other.

## How to run / verify it
- **In GitHub:** Actions → **e2e** → **Run workflow** → choose `e1` and the tags. A PR touching `android/`
  or `tests/e2e/` runs `@smoke` by itself.
- **Before the first run,** add the secrets listed in [`tests/e2e/README.md`](../tests/e2e/README.md).
- **Without a device**, check that every Gherkin line has a step:
  ```bash
  cd tests/e2e && npm ci && npm run test:dry-run
  ```
  `8 scenarios (8 skipped)` is the good answer. Any `undefined` step means a line with no definition.

## Decisions & trade-offs
- **The bank page is matched by text, not by switching to Chrome's web context.** Chrome doesn't expose
  HTML ids to UiAutomator (post 06). Switching context would need a chromedriver matching the emulator's
  Chrome version. Matching "Approve payment" by text is simpler, and the page is ours, so the text is
  stable.
- **Data is reset before every scenario.** The checks use exact balances (£2,800.00 → £3,000.00), so
  each scenario must start from the seed. This resets E1's shared demo data, which the nightly reset
  already does, so anyone trying the demo at the same moment may see their balances jump back.
- **CI builds a debug-signed APK.** The release key isn't needed on a fresh emulator. The app's code and
  settings are identical to the release build's.
- **CI only, no local runs.** The suite targets E1 and E2, the environments the plan tests against.
  Running it against the local Dev emulators would need the Dev flavor and Firebase emulators.
- **E2 is wired up but not deployed.** The workflow and the suite accept `e2`. It will work once the
  `mbdemo-e2` project exists and its three secrets are added.
- **Not covered here, on purpose:** duplicate webhooks, late webhooks and idempotency. They're decided on
  the server, and the backend unit tests and Pact contracts cover them faster and more reliably than a
  UI test could.

## What's next
- The first green CI run on E1, then a full `@regression` run.
- Deploy E2, add its secrets, and run `@regression` against the release candidate.
- k6 load and spike tests, then one pipeline running unit → contract → API → Appium smoke.
