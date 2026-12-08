# 06 · Testing it, and what testing found

## What we built

| Layer (test pyramid) | Tool | Count | What it covers |
| --- | --- | --- | --- |
| Unit: backend | Vitest | 38 | Allocation, limits at their boundaries, state machine, idempotency, duplicate and late webhooks, auto-settle/timeout, the fault flags. The BDD scenarios at service level |
| Unit: app | JUnit + Turbine + coroutines-test | 40 | Amount entry, validation, allocation. The Add Money view model: all 4 BDD scenarios, deep link handling, lost deep links, retries and keys, the analytics funnel order |
| UI component: app | Compose UI test (on device) | 6 | The destination picker only for S&S, hints, keypad, failure screen |
| Device: app | Instrumented JUnit | 5 | Deep link parsing (needs Android's `Uri`) |
| API smoke | `scripts/smoke.sh` | 1 journey | create → bank → webhook → settle, plus forged webhook, no token, too low |
| Exploratory | Android emulator + UiAutomator | – | The real journey: app → Chrome → bank → deep link → Home → cleared |

**89 automated tests, all passing.**

## Why
The plan's pyramid puts most checks at the **bottom**, where they're fast and cheap, with exploratory
testing at the top. This stage proves the pyramid holds on a real codebase, and it also showed what
each layer *can't* see.

## What testing found
These are real defects, each caught by a different layer. That's the strongest argument for the pyramid
I've got.

| # | Bug | Found by | Why the other layers missed it |
| --- | --- | --- | --- |
| 1 | **Every logged-in API call hung for 60s.** The auth middleware never called `next()` on success | API smoke test | The unit tests call the service directly and never go through HTTP. This is exactly the gap the **Playwright API** suite will close |
| 2 | **The bank page couldn't reach the API.** The `authUrl` lost the `/demo-mbdemo/europe-west2/api` path, because Express doesn't see the function's URL prefix | Exploratory on device | The smoke test called mock-plaid directly instead of following the link like a browser. **Fixed the test too**: it now follows the `authUrl` |
| 3 | **Sign-in hung on Android 17.** The new local-network protection silently drops connections to `10.0.2.2` | Exploratory on device | Only shows on a real API 37 device. Diagnosed by reading the device's socket table (`SYN_SENT`) |
| 4 | **The hint pill's text was unreadable to tests.** The tag was on the container and the text on a child | Compose UI test | Looks fine to a human. Appium would have read `""`. Fixed with `mergeDescendants` |
| 5 | **"Try again" after a declined payment could never succeed.** It reused the old Idempotency-Key, so the server faithfully replayed the old REJECTED deposit | Exploratory on device | The unit tests only checked retries after *errors*, not after a *declined* outcome. **Regression test added** |
| 6 | **Re-seeding logged everyone out**, and the app was stuck on "Invalid or expired token" | Exploratory on device | Seeding reset passwords, which revokes sessions. The seed now only creates missing users, and the app sends a 401 back to Login |

Bug 5 is the one I'd tell in the interview. It's the **idempotency risk from the plan's scope checklist,
seen from the other side**: the protection against duplicate deposits caused a dead end because it was
applied too broadly. It's also a good example of exploratory testing finding what the scripted cases
didn't think to ask.

## How to run / verify it
```bash
npm run test:backend
cd android && ./gradlew testDevDebugUnitTest connectedDevDebugAndroidTest
bash scripts/smoke.sh
```

## Decisions & trade-offs
- **Chrome's first-run screen** blocks the bank page on a fresh emulator. Device farms switch it off with
  a Chrome command-line flag (in the README). Appium setup will need the same.
- **Chrome doesn't expose HTML ids to UiAutomator.** For the bank page, Appium will need to switch to the
  web context, or match by visible text. Worth knowing before writing those steps.

## What's next
1. **Playwright API tests** (`tests/api`) tagged `@smoke` / `@regression`, plus **contract tests** against
   `backend/contracts`
2. **Appium + WebdriverIO + Cucumber** (`tests/e2e`), with the plan's four BDD scenarios as `.feature` files
3. **k6** load and "Nightmare Headline" spike tests on `POST /deposits` and the webhook
4. **GitHub Actions** running unit → emulator integration → API → Appium smoke on every PR
