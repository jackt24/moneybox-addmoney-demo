# 04 · Android app skeleton

## What we built
A native Android app in **Kotlin** with **Jetpack Compose**, Android's modern UI toolkit: screens are
Kotlin functions instead of XML layouts. It is set up for testing before any feature work starts.

## Why
The plan's top UI layer is **Appium** against iOS and Android. A native Android app is the most
realistic target for Appium's UiAutomator2 driver, and it gets fast JVM unit tests.

## How it works
**Build flavors = the plan's environments.** A *flavor* is a variant of the app built from the same code
with different settings:

| Flavor | Plan env | App id | Talks to | Deep link scheme |
| --- | --- | --- | --- | --- |
| `dev` | Dev (local) | `com.mbdemo.app.dev` | Firebase emulators on your PC | `mbdemo-dev://` |
| `e1` | E1 main build | `…app.e1` | Firebase project `mbdemo-e1` | `mbdemo-e1://` |
| `e2` | E2 release candidate | `…app.e2` | `mbdemo-e2` | `mbdemo-e2://` |
| `prod` | E3 production | `com.mbdemo.app` | `mbdemo-prod` | `mbdemo://` |

Each flavor installs side by side with its own name ("MB-Demo Dev", "MB-Demo E1", …), and the Home screen
shows an environment badge, so a tester always knows which one they're holding.

**Built for automation from the start:**
- Every interactive element has a **test tag**, all listed in one file, `ui/TestTags.kt`.
- `testTagsAsResourceId = true` exposes those tags as Android **resource-ids**, which is what UiAutomator
  and Appium use to find elements. The ids are bare (`home_add_money`, no package prefix), so match them
  with `new UiSelector().resourceId("home_add_money")`: Appium's plain `id` strategy adds the app package
  and finds nothing. (An earlier version of this post said `AppiumBy.id`, which doesn't work.)
- Bottom sheets open in their own window, so they switch this on again (an easy one to miss).
- **Analytics funnel events** go to Firebase Analytics in E1/E2/E3 and to Logcat everywhere.
  `adb logcat -s MbDemoTelemetry` shows the funnel live, and tests can assert on it.
- **Performance traces** (`ibt_create_deposit`, `time_to_processing`) feed Firebase Performance
  Monitoring, which the plan names for live monitoring.

**No `google-services.json`.** Firebase is set up in code from each flavor's settings, so the Dev build
needs no Firebase project and no secrets in the repo.

**Dependency injection by hand** (`AppContainer.kt`): one class builds the shared objects (API client,
auth, telemetry). It does the job of a DI framework like Hilt in about 100 lines.

## How to run / verify it
```bash
npm run android:reverse                 # see "the Android 17 surprise" below
cd android && ./gradlew installDevDebug
adb shell uiautomator dump /sdcard/ui.xml && adb shell cat /sdcard/ui.xml | grep -o 'resource-id="[a-z_]*"'
```
The last line lists the same ids Appium will use.

## Decisions & trade-offs
- **The Android 17 surprise.** The usual way to reach the PC from the emulator is `10.0.2.2`. On API 37,
  sign-in just hung. Looking at the device's sockets showed the app's connection stuck at `SYN_SENT`,
  while the same connection from `adb shell` worked. Android 17 blocks apps from **local network**
  addresses unless they hold the new `ACCESS_LOCAL_NETWORK` permission. The fix is **`adb reverse`**: the
  app talks to its own `127.0.0.1`, and adb tunnels that to the PC. Loopback isn't "local network", so no
  permission dialog appears (which Appium would otherwise have to handle), and it works for USB phones too.
- **Hilt dropped** (the plan said Hilt) in favour of a hand-written container: fewer build plugins and
  less code generation, which matters for a demo built and changed live.
- **E1/E2/prod are wired but not pointed at real projects yet.** Their Firebase settings come from
  `-Pmbdemo.e1.apiKey=…` and similar flags, ready for CI secrets.

## What's next
The Add Money journey itself.
