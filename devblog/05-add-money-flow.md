# 05 · The Add Money flow

## What we built
The screens from the brief's mock-ups:
1. **Login**. Dev builds show test-account chips (alex / sam / jo).
2. **Home**:
   - total value and the **"£X processing" pill**
   - Add money button and upcoming collection
   - account cards (Cash / Investments split) and recent activity with status chips
3. **Add money**:
   - amount keypad and an "Instant available" / "Collected in 3 days" hint
   - a **Choose account** sheet, and a **Depositing to** sheet that appears for the Stocks & Shares ISA only
4. **Choose a deposit method**:
   - **Deposit instantly** (IBT), disabled for ineligible customers
   - **Add to my next collection** (the existing Weekly Collection flow, which is our regression target)
5. **Taking you to your bank**, then the mock bank in a Chrome Custom Tab.
6. **Back in the app**: Home with the Processing pill. Home keeps checking and the balance updates once
   the money clears.
7. **Failure states**:
   - declined, cancelled, can't reach the bank, no connection
   - **"Did you finish at your bank?"**, if the customer comes back without a result

## Why
These are the four BDD scenarios from the test plan, plus the negative paths from its Testing Scope
Checklist:
- approve, reject and abandon
- Processing vs Cleared
- the default to Cash
- duplicates
- the Weekly Collection regression

## How it works
The interesting part is **leaving the app and coming back**, which is where test plan **risk #4** lives:

```mermaid
stateDiagram-v2
  [*] --> Entry
  Entry --> Submitting: choose method
  Submitting --> AwaitingBank: IBT created, open bank
  Submitting --> Failed: error
  AwaitingBank --> Checking: deep link arrives
  AwaitingBank --> Checking: app resumed, no link after 1.5s
  Checking --> Done: PROCESSING / CLEARED
  Checking --> Failed: REJECTED / ABANDONED
  Checking --> AskCustomer: still AWAITING_AUTH
  AskCustomer --> AwaitingBank: open my bank again
  AskCustomer --> Checking: check again / cancel
  Failed --> Submitting: try again
```

- **Deep link back:** `mbdemo-dev://payment-return?depositId=…&result=approved`. The activity is
  `singleTask`, so the link brings the *existing* app to the front and closes the Custom Tab. It doesn't
  start a second copy.
- **When the link never comes** (the customer closed the tab, or the link failed), the app notices that
  it's visible again and asks the server. If the money actually went through, the customer still sees
  success.
- **When the link says "approved" but the webhook is late** (the `FAULT_WEBHOOK_DELAY_MS` scenario), the
  app keeps checking for about 10 seconds before asking the customer.
- **Idempotency on the client:** each attempt gets one `Idempotency-Key`. A retry after a *network* error
  reuses it, so a request that reached the server isn't turned into a second deposit. Anything else gets
  a fresh key.
- **The view model (`AddMoneyViewModel`) holds all of this logic, and the screen is "stateless".** The
  screen just draws whatever state it's given, so Compose UI tests can show any state, including failure
  screens, without a backend.

## How to run / verify it
With emulators running, seeded, and `npm run android:reverse` done:
1. Install the Dev build, tap **alex**, **Sign in**, **Add money**.
2. Type 200, choose Stocks & Shares ISA → Investment allocation → Continue → Deposit instantly.
3. Approve at the bank. You land on Home with **£200.00 processing**.
4. About 20 seconds later, Investments go from £4,272.80 to **£4,472.80** and the activity shows
   **Completed**.
5. `adb logcat -s MbDemoTelemetry` shows the funnel:
   `add_money_start → account_selected → destination_selected → method_selected → ibt_redirect → ibt_return → deposit_processing`,
   and the `time_to_processing` trace.

## Decisions & trade-offs
- **Decimal point on the keypad.** The mock-up shows whole pounds; pence are allowed here because the
  "£1 minimum" and allowance boundaries are better tests with pence.
- **When the customer doesn't choose a destination, the app sends no destination at all**, and the
  *server* applies the default to Cash. That makes BDD scenario 4 a real end-to-end check of the server
  rule, not just the UI.

## What's next
Testing it, and what testing found.
