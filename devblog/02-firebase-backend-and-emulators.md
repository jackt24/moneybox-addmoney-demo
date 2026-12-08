# 02 · Firebase backend and emulators

## What we built
A REST API as a single Cloud Function (`api`), running on the **Firebase Emulator Suite**:
- **Auth** for customers (email + password)
- **Firestore** as the database
- **Hosting** for the mock bank page
- **Functions** for the API

Nothing needs a real Google Cloud project: the project id `demo-mbdemo` uses the special `demo-` prefix,
which tells Firebase "emulators only".

| Route | Does |
| --- | --- |
| `GET /accounts` | Home screen data: balances, **Processing** total, upcoming collection, allowance left |
| `POST /deposits` | Starts a deposit. Needs an **`Idempotency-Key`** header |
| `GET /deposits/{id}` | Where a deposit has got to |
| `POST /deposits/{id}/cancel` | The customer gave up |
| `POST /webhooks/payment-provider` | The provider telling us the bank's answer (HMAC-signed) |
| `POST /test/reset` · `/test/settle/{id}` | Test-only helpers (emulator/E1 only) |

## Why
The test plan names **Playwright API**, **k6** and the **Firebase Emulator Suite**. All three need a real
API with real behaviour to test. The behaviour was designed straight from the plan's risk table:

| Risk in the plan | What the backend does about it |
| --- | --- |
| #1 Funds leave the bank but the balance doesn't update | Settlement is **one atomic transaction**: status → CLEARED, balance credited and ledger entry written, or none of them. Webhooks are **idempotent** (each event is processed once), and a **late approval** after the customer cancelled is still credited |
| #2 Plaid authorisation fails | Provider errors become a clean `502 PROVIDER_UNAVAILABLE`, and the deposit is marked ABANDONED, never left half-made |
| #3 Deposit lands in the wrong S&S balance | One pure function, `resolveDestination`, decides Cash vs Investment. A Stocks & Shares ISA with no choice → **Cash** |
| Duplicate deposits (scope checklist: "could duplicate processing occur?") | The `Idempotency-Key` header: the same key returns the same deposit, never a second one |

## How it works
The code is in layers, so most of it can be tested without any database:

```mermaid
flowchart TB
  R["api/app.ts<br/>HTTP routes, auth, error format"] --> S["service/depositService.ts<br/>the business rules"]
  S --> D["domain/*<br/>pure functions: limits, allocation, state machine"]
  S --> St["store/Store interface"]
  St --> F["FirestoreStore (real)"]
  St --> M["MemoryStore (unit tests)"]
```

- **Money is always whole pence** (`20000` = £200), never floating point.
- **Deposit state machine** (`domain/stateMachine.ts`):
  `CREATED → AWAITING_AUTH → PROCESSING → CLEARED`, or `REJECTED` / `ABANDONED`.
  Applying the same event twice is a harmless no-op, which is what makes duplicate webhooks safe.
- **Allowances:** min £1, the Lifetime ISA's £4,000/year, and £20,000/year across all ISAs. **Pending**
  deposits count too, so two quick deposits can't sneak past the limit together.
- **Settlement** is "lazy": a PROCESSING deposit clears 20 seconds after approval (`AUTO_SETTLE_SECONDS`),
  checked whenever the customer's data is read. Tests can skip the wait with `POST /test/settle/{id}`.
- **Fault injection** via env flags (`backend/functions/.env.example`):
  - a late webhook
  - a duplicate webhook
  - a lost ledger write
  - the provider down

  These let a test *prove* it would catch the real failure.
- **Firestore rules deny all client access.** The app only ever talks to the API, so a modified app
  can't edit balances.

## How to run / verify it
```bash
npm run emulators         # terminal 1. Emulator UI at http://127.0.0.1:4000
npm run seed              # terminal 2: loads alex / sam / jo
bash scripts/smoke.sh     # create → bank approves → PROCESSING → settle → balance updated
npm run test:backend      # 38 unit tests
```

## Decisions & trade-offs
- **One Express app in one function**, not one function per route: one cold start and simple routing.
  It's also the shape Playwright will hit.
- **No Firestore SDK in the app.** Rules can stay "deny all", and the API is the one source of truth,
  which is also the layer we load-test.
- **Vitest instead of Jest:** it runs TypeScript with no extra config.

## What's next
The provider itself: a mock Plaid, and the "bank" the customer is sent to.
