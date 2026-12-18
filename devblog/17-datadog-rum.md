# 17 · Datadog RUM in the app

## Why
Devblog 16 showed what the **API** sees. That can't tell you what people do in the app. Someone who gives up
on the amount screen, a crash on start-up, a slow screen on a small phone, a tap that never reaches the API:
none of these leave a backend trace. **Real User Monitoring (RUM)** records the app side. Each visit is one
session, with its screens, taps, errors, crashes and API calls, on our Datadog org (UK1).

## What it records
| In Datadog | From the app | Example |
| --- | --- | --- |
| **Session** | One per app visit, with device, OS, app version and country | Pixel 6, Android 15, 0.1.0-e1 |
| **View** | One per Compose Navigation route | `login`, `home`, `add-money` |
| **Action** | Every tap on a tagged element, named after its automation id | `Tap on home_add_money` |
| **Custom action** | The Add Money funnel events and timings from `Telemetry` | `ibt_redirect`, `time_to_processing` (`@mbdemo.duration_ms`) |
| **Resource** | Every API call, with timing broken down (DNS, connect, TLS, first byte, download) | `POST /deposits 201 640 ms` |
| **Error** | Crashes, ANRs, failed API calls, and `deposit_failed` | `Deposit failed: PROVIDER_UNAVAILABLE` |
| **Long task / frustration** | Main-thread stalls, error taps and dead taps | |

On every event:
- `usr.id` is the **Firebase uid**: pseudonymous, never the email. It's set on sign-in and cleared on sign-out.
- `@mbdemo.traffic` says whose session it is:

| Value | Build | Who |
| --- | --- | --- |
| `user` | The release APK people download | Real users |
| `internal` | Any debug build (Android Studio, `installE1Debug`) | Us |
| `test` | CI's Appium builds (`-Pmbdemo.traffic=test`) | The UI tests |

So **`@mbdemo.traffic:user`** shows real people only, and `@mbdemo.traffic:test` shows how the UI tests
behave on each emulator (slow frames on the Nexus 5, for example).

## How it's built
- **SDK**: `dd-sdk-android-rum`, `-okhttp` and `-compose` 3.17.0 (UK1 needs 3.12+). Everything is set up in
  [`telemetry/DatadogRum.kt`](../android/app/src/main/java/com/mbdemo/app/telemetry/DatadogRum.kt), called
  by `AppContainer` before the HTTP client is built.
- **Screens**: `NavigationViewTrackingEffect` in `MbDemoNavHost` turns each route into a view. Activity
  tracking is off, because this app has one activity, so every screen would be called "MainActivity".
- **Taps**: without Datadog's Kotlin compiler plugin, the SDK only names taps on elements marked with
  `Modifier.datadog(name)`. Every element already had a `TestTags` id for Appium, so a new helper,
  [`Modifier.tagged(id)`](../android/app/src/main/java/com/mbdemo/app/ui/Tagged.kt), applies the test tag
  *and* the Datadog name, and replaces all 73 `testTag(...)` calls. A tap in Datadog has the same id as
  the Appium locator: `home_add_money` in both.
  **Except inside bottom sheets.** On Android 17, `Modifier.datadog` inside a `ModalBottomSheet` stopped
  taps from selecting an account: the sheet stayed open and nothing happened. The PR's `@smoke` run
  (Pixel 6, Android 15) chose an account without trouble, so it seems to depend on the Android version. Removing
  just that modifier fixed it, so
  everything inside the account, destination and method sheets uses plain `testTag`. Those choices still
  reach RUM as the funnel actions `account_selected`, `destination_selected` and `method_selected`. The
  UI tests now also check that the account field shows the chosen account, not just that the sheet closed.
  The compiler plugin (`composeInstrumentation = AUTO`) was left out on purpose: it would name taps after
  composable functions, it ties the build to the plugin's Kotlin version support, and the ids are clearer.
- **API calls and backend traces**: `DatadogInterceptor` is the first interceptor on the app's OkHttp
  client, with `DatadogEventListener` for the timing breakdown. Requests to our API host also carry
  `x-datadog-*` and W3C `traceparent` headers, which the API's dd-trace (devblog 16) continues. In
  Datadog, a resource has a link to the backend trace behind it. The Trace feature is enabled for this.
- **Funnel**: `AppTelemetry` still logs to Logcat and Firebase, and also sends each event to RUM as a
  custom action (its params as `@mbdemo.*`). `deposit_failed` is a RUM error too, so failures appear in
  Error Tracking.
- **Configuration**: the RUM application's **client token** and **application id** come in like the
  Firebase keys: `-Pmbdemo.<flavor>.datadogClientToken` / `datadogRumAppId`. A build without them, like
  Dev and any fresh clone, doesn't start the SDK at all. Client tokens are meant to sit inside apps and
  can only send data, but they're kept out of git like the rest.

## Setting it up
1. Datadog (UK1) → **Digital Experience → Manage Applications → New Application** → Android, named
   `mbdemo-app`. Note the **client token** and **application id**.
2. **CI** (UI tests): add the GitHub secrets `MBDEMO_E1_DD_CLIENT_TOKEN` and `MBDEMO_E1_DD_RUM_APP_ID`.
3. **The release APK** (built on your PC, devblog 08): add the same values to `~/.gradle/gradle.properties`,
   next to the signing settings:
   ```properties
   mbdemo.e1.datadogClientToken=pub...
   mbdemo.e1.datadogRumAppId=...
   ```
   Then build and publish the APK as before. From then on, people who download it show up as `@mbdemo.traffic:user`.

Debug builds log the SDK's own messages under the Logcat tag `Datadog` (`adb logcat -s Datadog`). That's
how a wrong token shows up: "failed because your token is invalid".

## Consent and privacy
- **Consent is granted up front** (`TrackingConsent.GRANTED`). That's acceptable here because everyone signs in as a shared
  test customer, no real money or personal data is involved, and the README says the app sends usage data.
  **A real app must not do this**: start `PENDING`, ask the customer, then set `GRANTED` or `NOT_GRANTED`.
- **No names or email addresses**: the user is the Firebase uid only. RUM's default masking is unchanged.
  Session Replay, which records the screen, is not switched on.
- The amounts typed in show up only as funnel action attributes, never as personal data.

## What we checked
- `./gradlew testDevDebugUnitTest`: 52 tests pass (49 before, plus 3 for the traffic label).
- An E1 debug APK with a placeholder token, on the Pixel 5 emulator (Android 17): the app starts, the SDK records
  RUM events and tries to upload them to UK1. The upload is refused only because of the placeholder token. All the login screen's resource-ids
  (`login_email`, `login_submit`, ...) are unchanged, so the Appium locators still work.
- Not yet seen in Datadog itself: the view and action names and the RUM-to-trace link need the real RUM
  application (step 1 above) and the API deployed with devblog 16's tracing.

## How to check it, once it's set up
1. Install a debug E1 build with the two properties set, sign in as alex, and add £200.
2. Datadog → Digital Experience → **Sessions**: your session, with views `login` → `home` → `add-money` →
   `home`, taps such as `Tap on add_money_continue`, and the funnel actions in order.
3. Open the `POST /deposits` resource. Its **Traces** tab opens the API's trace (once devblog 16 is live on E1).
4. Filter sessions with `@mbdemo.traffic:internal`. That's you. Real people will be `user`.
