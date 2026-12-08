# 11 · Contracts for every endpoint the app calls

## Who did what
- **`GET /accounts`: me (jackt24), by hand**, following the Pact guide (post 10). That test set the pattern.
- **The deposit endpoints: Claude Code**, at my request, following my test's pattern. The files say so at the top.

## What we built
The contract (`pacts/mbdemo-app-mbdemo-api.json`) now covers all four calls the app makes, in nine interactions:

| Interaction | Response | Provider state |
| --- | --- | --- |
| `GET /accounts` | 200 | alex has a Lifetime ISA and a Stocks & Shares ISA |
| `POST /deposits`, bank transfer | 201 `AWAITING_AUTH`, with `authUrl` | alex has a Lifetime ISA and a Stocks & Shares ISA |
| `POST /deposits`, weekly collection | 201 `SCHEDULED`, no `authUrl` | sam is not eligible for instant bank transfer |
| `POST /deposits`, over the LISA allowance | 422 `LISA_LIMIT_EXCEEDED` | alex has a Lifetime ISA and a Stocks & Shares ISA |
| `POST /deposits`, not eligible | 403 `USER_NOT_ELIGIBLE` | sam is not eligible for instant bank transfer |
| `POST /deposits`, bank down | 502 `PROVIDER_UNAVAILABLE` | alex is signed in and the bank connection is down |
| `GET /deposits/{id}` | 200 | alex has deposit dep_contract_1 waiting for bank approval |
| `GET /deposits/{id}`, unknown | 404 `DEPOSIT_NOT_FOUND` | alex has a Lifetime ISA and a Stocks & Shares ISA |
| `POST /deposits/{id}/cancel` | 200 `ABANDONED` | alex has deposit dep_contract_1 waiting for bank approval |

- **Consumer:** `DepositsPactTest.kt` sits next to my `AccountsPactTest.kt`. It calls through the app's real repository,
  not just the Retrofit interface, so the error cases also prove the app can read the error envelope and gets the code
  it shows the customer ("Check the amount", "Your bank can't be reached"...).
- **Provider:** the same verification file gained three provider states, a fake bank connection that a state can take
  down, and a sign-in for each state (alex or sam). My original state handler and token swap are unchanged.
- **CI:** the consumer job now runs every test in `com.mbdemo.app.contract`, not just `AccountsPactTest`.

## Decisions & trade-offs
- **Status and error codes are exact values; everything else is matched by type.** The app branches on `status` and
  `error.code`, so a renamed code is a real break. A different id or amount isn't.
- **Request bodies are pinned too.** The app's `CreateDepositRequest` is part of the contract, so if the app stops
  sending `method` or `returnUrl`, the consumer test fails.
- **Only what the app calls.** The webhook (Plaid → us) and our calls to Plaid are a different consumer/provider pair:
  they're covered by `backend/contracts/` schemas today, and are the next Pact candidate (bi-directional, since Plaid
  won't run our verification). Test-support routes are covered by the OpenAPI conformance test.

## Checked
- 49 Android unit tests pass (9 of them Pact), and 50 backend tests pass.
- Provider verification passes for all nine interactions.
- A deliberate break, changing `USER_NOT_ELIGIBLE` from 403 to 400 in the API, fails verification with
  `expected 403 but was 400` for exactly that interaction.
