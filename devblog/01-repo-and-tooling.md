# 01 · Repo and tooling

## What we built
A new repo, `moneybox-addmoney-demo`, holding everything in one place:

```
android/     the app (Kotlin + Jetpack Compose)
backend/     Firebase Cloud Functions + Firestore rules + provider contracts
mock-bank/   the fake "bank approval" web page
scripts/     seed data, smoke test, adb port forwarding
devblog/     you are here
tests/       (next stages) Playwright API, Appium E2E, k6
```

## Why
The test plan's automation strategy spans **unit → integration → API/contract → mobile E2E → performance**.
Keeping the app, the API and the tests in one repo (a *monorepo*) means one pull request can change a
feature *and* its tests together. Later, one CI pipeline can run the whole pyramid.

## How it works
- **Versions are pinned** to what was current in December 2026:
  - Android Gradle Plugin 9.5.3, Kotlin 2.5.0 and Gradle 9.9.3
  - Firebase Android BoM 35.2.0
  - firebase-functions 7.4 and firebase-admin 14.5 (Node)
- **Firebase CLI is a local dev dependency** (`npm install`), not a global install. Anyone who clones the
  repo gets the same version with `npx firebase` / `npm run emulators`.
- **`.gitignore`** keeps out build output, emulator logs, `local.properties` and any `google-services.json`
  or `.env` files, so no secrets get committed by accident.

## How to run / verify it
```bash
npm install
npm --prefix backend/functions install
cd android && ./gradlew --version
```

## Decisions & trade-offs
- **Java:** the Firebase emulators now need **Java 21+**, and this PC had Java 20 on its PATH. Rather than
  install another JDK, I point `JAVA_HOME` at Android Studio's bundled JBR. The README says how.
- **Compose BOM 2026.09.00, not the newest:** Compose 1.13 (BOM 2026.10+) needs the Android **37.1** SDK
  platform, and only 37.0 was installed. Picking a slightly older BOM avoided changing the SDK setup. It's
  a one-line bump later.
- **Gradle wrapper committed:** `./gradlew` downloads the right Gradle automatically. No global install is
  needed, here or in CI.

## What's next
The backend: the API the app talks to, running entirely on the local Firebase emulators.
