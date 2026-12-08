# 08 · Making it available to anyone

## What we built
Anyone with an Android phone can now try MB-Demo in about two minutes, with no accounts and no setup:
- **A GitHub Release** with a signed `mbdemo-e1.apk`, its install steps and the test logins.
- **A short link**, [mbdemo-e1.web.app/download](https://mbdemo-e1.web.app/download), that always fetches
  the *latest* release's APK. It's a redirect in `firebase.json`, so each new release needs no change.
- **A "Try it" section** at the top of the README.
- **A nightly reset** (`nightlyDemoReset`, a scheduled Cloud Function, 03:00 UK time). It puts the
  shared test customers back to their starting balances.

## Why
Everyone who installs the app shares one E1 environment and the same three test customers. Without the
nightly reset, a day of people adding £200 would push `alex` to the ISA allowance and break the happy
path for the next person. The reset keeps the demo working for whoever opens it next, such as an
interviewer.

## How it works
- **Release signing.** Android only installs an *update* if it's signed with the **same key** as the app
  already on the phone. So releases are signed with a dedicated key, kept **outside the repo**
  (`%USERPROFILE%\.mbdemo\mbdemo-release.jks`), with its passwords in `~/.gradle/gradle.properties`. A
  fresh clone has no key, so release builds fall back to the debug key and still build.
  **Back up the `.jks` file**: if it's lost, people would have to uninstall before installing a new
  version.
- **The nightly reset** reuses the same `resetDemoData()` as `POST /test/reset`. It refuses to run
  anywhere test routes are off, so copying it to production does nothing.

## How to run / verify it
Publish a new version:
```bash
cd android && ./gradlew assembleE1Release
cp app/build/outputs/apk/e1/release/app-e1-release.apk mbdemo-e1.apk
gh release create v0.x.y-e1 mbdemo-e1.apk --title "MB-Demo E1 v0.x.y" --notes-file <notes>
```
Check the signature: `apksigner verify --print-certs mbdemo-e1.apk` should show `CN=MB-Demo`.

The release APK was installed on the emulator, and sign-in and Home were tested against E1 before
publishing.

## Decisions & trade-offs
- **GitHub Releases rather than the Play Store.** The Play Store needs a developer account, a review,
  and a policy check for a finance-looking app. GitHub is instant and free. The cost is the "install
  unknown apps" prompt.
- **Not Firebase App Distribution**, because it needs each tester's email invited. Good for a real QA
  team, but too much friction for "anyone with the link".
- **For someone without an Android phone:** upload `mbdemo-e1.apk` to [Appetize.io](https://appetize.io),
  free tier, to get a link that runs the app in a browser. That needs an Appetize account, so it's a
  manual step.
- **Costs are capped:** `maxInstances: 5` on the API, demo-sized data, and a nightly reset. Add a
  **budget alert** in Google Cloud Billing for peace of mind.
- **Debuggable?** No. The release APK isn't debuggable, unlike the dev builds used for Appium.

## What's next
Playwright API tests (`@smoke` / `@regression`) against Dev and E1.
