# 03 · Mock Plaid and the bank journey

## What we built
- **`MockPlaidProvider`**: what our backend calls to start a payment. It returns a bank `authUrl`.
- **`/mock-plaid` routes**: play the part of Plaid's servers. When the customer decides, they send our
  API a **signed webhook**.
- **`mock-bank/index.html`**: the "customer's bank" page, served by Firebase Hosting. It has **Approve**,
  **Reject** and **Cancel** buttons, then sends the customer back to the app with a deep link.
- **`backend/contracts/*.schema.json`**: the contract for everything that crosses the provider boundary.

## Why
The plan's information box warns that **third-party testability** (Plaid, bank apps) could be the hard
part. A real Plaid sandbox needs an account, may not offer UK payment initiation, and can't easily be made
to fail on demand. A mock we control gives us:
- every outcome on demand: approve, reject, cancel, and the fault flags (late or duplicate webhook,
  provider down)
- a real **app switch**, because the bank opens in a Chrome Custom Tab, outside the app, like a banking app
- a **contract** to test against, so swapping in the real Plaid later is a known, testable change

## How it works
```mermaid
sequenceDiagram
  participant App
  participant API as MB-Demo API
  participant Plaid as Mock Plaid
  participant Bank as Mock bank page (Chrome)
  App->>API: POST /deposits (Idempotency-Key)
  API->>Plaid: createPayment(depositId, amount, returnUrl)
  Plaid-->>API: providerPaymentId + authUrl
  API-->>App: deposit AWAITING_AUTH + authUrl
  App->>Bank: open authUrl in Custom Tab
  Bank->>Plaid: POST decision = APPROVE
  Plaid->>API: webhook AUTHORISED (HMAC signed)
  API-->>Plaid: 200 (deposit now PROCESSING)
  Plaid-->>Bank: returnUrl
  Bank->>App: mbdemo-dev://payment-return?depositId=…&result=approved
  App->>API: GET /deposits/{id} (trust the server, not the link)
```

Points worth knowing:
- **The webhook is signed** with HMAC-SHA256 (`x-mock-plaid-signature`). A forged "REJECTED" call gets
  `401 INVALID_SIGNATURE`, and the smoke test checks this.
- **The app never trusts the deep link's `result`** on its own. It always asks the API. The link is only a
  hint that the customer is back.
- **The bank page works out the API address from its own link** (`api=` in the `authUrl`), so the same
  page works on the PC, on the Android emulator, and when deployed.

## How to run / verify it
With the emulators running and seeded, `bash scripts/smoke.sh` walks the whole sequence over HTTP. It
follows the `authUrl` exactly as the browser does, then approves, settles and checks the balance.

## Decisions & trade-offs
- **Mock vs Plaid sandbox:** mock now, with the contract written down. The real integration is a later
  `PaymentProvider` implementation, and the contract tests are what make that swap safe.
- **The mock lives in the same function** (under `/mock-plaid`) for simplicity, but keeps its own data
  (`mockPlaidPayments`) and talks to our API over HTTP, as a separate company would.

## What's next
The Android app.
