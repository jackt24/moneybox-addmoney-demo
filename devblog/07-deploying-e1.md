# 07 · Deploying E1: a real environment on the internet

## What we built
The test plan's **E1** environment, running on a real Firebase project, `mbdemo-e1`:

| Piece | Where |
| --- | --- |
| API (Cloud Function, London) | https://europe-west2-mbdemo-e1.cloudfunctions.net/api |
| Mock bank page (Firebase Hosting) | https://mbdemo-e1.web.app |
| Database | Firestore, `europe-west2` (London), with the same deny-all rules |
| Sign-in | Firebase Authentication, Email/Password, with the same seeded test users |
| App | The `e1` build flavor: **MB-Demo E1**, `com.mbdemo.app.e1`, deep links `mbdemo-e1://` |

## Why
Until now everything ran on one PC. E1 is the first shared environment, and later stages need it:
- **Playwright API** suites need a real URL to run against.
- **k6** load tests need real infrastructure, so the numbers mean something.
- **CI** will deploy here on every merge. (Update: the deploy step is in the [E1 pipeline](15-one-e1-pipeline.md), switched off until its secrets are added. Until then E1 is deployed by hand.)
- **Analytics** and **Performance Monitoring** only collect data from real projects, not the emulators.
- Anyone, including an interviewer, can try the app without installing a backend.

## How it works
```mermaid
flowchart LR
  APK["MB-Demo E1 app"] -- "ID token" --> Auth["Firebase Auth"]
  APK -- "HTTPS + Bearer token" --> API["Cloud Function api<br/>europe-west2"]
  API --> FS[("Firestore<br/>europe-west2")]
  APK -- "Custom Tab" --> Bank["mbdemo-e1.web.app<br/>mock bank"]
  Bank -- "decision" --> API
  Bank -- "mbdemo-e1://payment-return" --> APK
```

- **Same code, different settings.** The backend reads its settings from
  `backend/functions/.env.mbdemo-e1`, which the Firebase CLI loads on deploy and git ignores. The file
  holds:
  - the webhook signing secret
  - the mock bank URL
  - `ENABLE_TEST_ROUTES`
  - a `TEST_ROUTES_TOKEN`
- **Test routes are locked.** `/test/reset` wipes the data, and E1 is on the public internet, so outside
  the emulator every test route needs an `x-test-token` header. Without it you get `403`.
- **The app reads `android/app/src/e1/google-services.json`** (downloaded from Firebase, gitignored)
  inside `build.gradle.kts`, picking the entry whose package matches the flavor. A `-Pmbdemo.e1.apiKey=…`
  property overrides it, which is what CI will use.

## How to run / verify it
```bash
npx firebase deploy --project mbdemo-e1     # or: npx firebase use e1 && npx firebase deploy
npm run seed -- e1                          # reset + seed alex / sam / jo
bash scripts/smoke.sh e1                    # the full API journey against the live project
cd android && ./gradlew installE1Debug      # the app, pointed at E1
```
`smoke.sh e1` passes: create → same-key replay → bank page → approve → PROCESSING → forged webhook
refused → settle → balance up £200.

**On a device:** MB-Demo E1 on the Android emulator, signed in as alex.
1. £200 to the Stocks & Shares ISA, Investment allocation, by instant transfer.
2. Approve on the live bank page at `mbdemo-e1.web.app`.
3. The app comes back by itself and shows **£200.00 processing**.
4. About 20 seconds later Investments go from £4,272.80 to **£4,472.80**, and the activity shows **Completed**.

The full analytics funnel reached Firebase this time. On a cloud connection, creating the deposit took
577 ms (`ibt_create_deposit`), and approval to Processing took 23 s (`time_to_processing`, which
includes the customer's time at the bank).

## Decisions & trade-offs
- **Database location matters.** The first `firebase deploy` created Firestore in the **US** (`nam5`) by
  default, while the API runs in London. Every read and write would have crossed the Atlantic, which
  would also have skewed the k6 results later. It was empty, so I deleted it and recreated it in
  `europe-west2`. Firestore then makes you wait about two minutes before you can reuse the
  `(default)` name. **Lesson:** create the database yourself, in the right region, before the first deploy.
- **A Firebase "app" is per package name.** The console wizard registered `com.mb.demo`, but the E1 build
  is `com.mbdemo.app.e1`. Sign-in would still have worked, but Analytics and Performance data would have
  gone to the wrong app. I registered the right one with
  `firebase apps:create ANDROID --package-name com.mbdemo.app.e1`.
- **A config-cache bug in our own build.** After the new `google-services.json` arrived, the APK still had
  the *old* app id. Gradle's configuration cache didn't know our build script read that file, because it
  was read with plain Java file APIs. Reading it through `providers.fileContents(...)` lets Gradle track
  it. I proved the fix by swapping the file and watching the build change. This is the sort of bug that
  makes CI "randomly" ship the wrong config.
- **The Blaze plan** (pay as you go) is required for Cloud Functions. At demo traffic it stays within the
  free allowance. Old build images are cleaned up automatically
  (`firebase functions:artifacts:setpolicy`) so they don't add storage costs.
- **Secrets in a gitignored `.env` file**, not Secret Manager, to keep the demo simple. For a real bank
  you'd use Secret Manager, with access audited.

## What's next
- **Share it**: attach the E1 APK to a GitHub Release, and optionally put it on Appetize.io so it runs in
  a browser.
- **Playwright API tests**, which now have a real E1 to run against as well as the emulators.
