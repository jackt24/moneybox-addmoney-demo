# 09 · OpenAPI, Swagger UI and Postman: the first step towards Pact

## What we built
- **`backend/openapi.yaml`**: an **OpenAPI 3.1** description of every endpoint. It covers:
  - every route, with its request body and headers
  - every response status, with the exact shape of each response
  - every error code
  - examples that use the seed customers
- **Browsable docs** at **https://mbdemo-e1.web.app/docs/** (and `http://127.0.0.1:5002/docs/` locally).
  This is Swagger UI: you can read the API and *call it* from the page. A **"Get a token"** box signs you
  in as a test customer and fills in the auth for you.
- **A test that keeps the spec honest** (`backend/functions/test/openapi.test.ts`, 12 tests). It runs the
  real API and fails if code and spec ever disagree.
- **`npm run docs:lint`**: checks the spec itself is valid OpenAPI (Redocly).

## Why
The plan's next stage is **contract testing with Pact**. A contract is a precise, machine-readable
statement of "this request gets this response". Before writing one you need to know the API exactly,
and the best way to learn it is to call it yourself, in Postman. The spec gets you there fast:
- **Postman builds the whole collection from it**, so no request needs typing by hand.
- **It's the provider's side of a contract.** Pact's "bi-directional" mode compares a consumer's Pact
  file against the provider's OpenAPI spec (see the end of this post).
- **It documents the API for everyone else**, including interviewers.

## How it works

### Reading the spec
OpenAPI is just YAML. The parts that matter:
```yaml
paths:
  /deposits:                       # the route
    post:                          # the method
      security: [{ bearerAuth: [] }]       # needs "Authorization: Bearer <token>"
      parameters:
        - $ref: '#/components/parameters/IdempotencyKey'   # a required header
      requestBody: ...             # the JSON you send (schema: CreateDepositRequest)
      responses:
        '201': ...                 # created   -> DepositResponse
        '200': ...                 # replay    -> DepositResponse (same deposit)
        '422': ...                 # AMOUNT_TOO_LOW, LISA_LIMIT_EXCEEDED, ...
components:
  schemas:                         # reusable shapes; $ref points at them
    Deposit: ...
```
`additionalProperties: false` means "no extra fields allowed". The spec is deliberately strict, so an
unexpected new field is spotted rather than slipping through.

### Keeping it honest
A spec that drifts from the code is worse than none. `openapi.test.ts`:
1. Starts the **real Express app** on a random local port. It uses in-memory storage instead of
   Firestore, and a fake token checker that accepts `token-alex` / `token-sam`.
2. Calls every endpoint over HTTP: happy paths, a replay, every main error code, a signed webhook, a
   forged webhook, and the mock-bank approval, which sends a real signed webhook back to the API.
3. Checks **every response** against the spec. The status must be one the spec lists for that operation,
   and the body must match its schema (validated with **Ajv**, a JSON Schema validator).
4. At the end, checks that **every operation in the spec was called**, and **every route in the code is
   in the spec**.

I proved it bites by breaking things on purpose:
- I added a required field to the spec that the API doesn't return. The test failed with
  `must have required property 'bogusField'`.
- I made `/health` return an extra field. The test failed with `must NOT have additional properties`.

It also covers a gap from post 06: bug #1 (every logged-in call hung) lived in the HTTP layer, which
the service tests never touched. These tests now go through HTTP.

## How to run / verify it
```bash
npm run docs:lint                 # is the spec valid OpenAPI?
npm run test:backend              # 50 tests, including the conformance and CORS ones
```
Open **https://mbdemo-e1.web.app/docs/**, then **Sign in & authorise**, then **GET /accounts**,
**Try it out** and **Execute**. You should get a 200 with alex's balances.

## Your turn: Postman exercises
### Set up (10 minutes)
1. **Import the API.** In Postman: **Import** → paste `https://mbdemo-e1.web.app/docs/openapi.yaml`.
   Choose to generate a **collection**. You get a folder per tag (App API, Provider webhook, Mock Plaid,
   Test support) with every request filled in.
2. **Create two environments**, *MB-Demo Dev* and *MB-Demo E1*, each with a `baseUrl` variable:
   - Dev: `http://127.0.0.1:5001/demo-mbdemo/europe-west2/api`
   - E1: `https://europe-west2-mbdemo-e1.cloudfunctions.net/api`

   Set the collection's base URL to `{{baseUrl}}`. You can now switch environments with the dropdown.
   For Dev you need the Postman **desktop app**, because the web version can't reach `127.0.0.1` without
   Postman's agent.
3. **Add a "Sign in" request** (the spec documents it but doesn't own it):
   - Method: `POST`
   - Dev URL: `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`
   - E1 URL: `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={{apiKey}}`
   - Body: `{"email":"alex@mbdemo.test","password":"Passw0rd!","returnSecureToken":true}`
   - The E1 `apiKey` is in `android/app/src/e1/google-services.json` (`current_key`) or in the docs
     page's `config.js`.

   In its **Scripts → Post-response** tab, save the token:
   ```js
   pm.environment.set('idToken', pm.response.json().idToken)
   ```
4. Set the collection's **Authorization** to *Bearer Token* with `{{idToken}}`. Every request inherits
   it. Tokens last an hour; re-run Sign in when you get a 401.
5. On `POST /deposits`, set the `Idempotency-Key` header to `{{$guid}}`. Postman makes a fresh unique
   value on every send.

### Exercises
Write down what you expect *before* you press Send. That habit is the heart of contract testing.

| # | Do this | Expect |
| --- | --- | --- |
| 1 | `GET /accounts` | 200. `totalValuePence: 807280` after a fresh seed |
| 2 | Remove the token and repeat | 401, `UNAUTHENTICATED` |
| 3 | `POST /deposits` £200 to `ss-isa`, `INVESTMENT` | 201, `status: AWAITING_AUTH`, with an `authUrl` and `providerPaymentId` |
| 4 | Send exactly the same request with the **same** key (replace `{{$guid}}` with the value used) | **200** (not 201), the **same** `deposit.id` |
| 5 | Same key, but change the amount | 422, `IDEMPOTENCY_KEY_REUSED` |
| 6 | `amountPence: 50` to `lisa` | 422, `AMOUNT_TOO_LOW`, `details.minPence: 100` |
| 7 | `lisa` with `destination: INVESTMENT` | 422, `DESTINATION_NOT_ALLOWED` |
| 8 | Sign in as `sam`, then any IBT deposit | 403, `USER_NOT_ELIGIBLE` |
| 9 | Sign in as `jo`, then £200 to `ss-isa` | 422, `ISA_LIMIT_EXCEEDED`, `details.remainingPence: 10000` |
| 10 | `POST /mock-plaid/payments/{id}/decision` `{"decision":"APPROVE"}` using exercise 3's `providerPaymentId` | 200, `status: AUTHORISED`, plus a `returnUrl` deep link |
| 11 | `GET /deposits/{id}` straight away, then again after 20 seconds | `PROCESSING`, then `CLEARED`, with three entries in `history` |
| 12 | `GET /accounts` | Investments up by 20000 pence |

**Chain the requests (stretch).** In exercise 3's Post-response script, save
`pm.environment.set('depositId', pm.response.json().deposit.id)` and the payment id. Then use
`{{depositId}}` in later requests, so the whole journey runs with **Run collection**.

**Add assertions (stretch).** Postman tests are JavaScript in the Post-response tab:
```js
pm.test('replay returns the same deposit', () => {
  pm.response.to.have.status(200)
  pm.expect(pm.response.json().deposit.id).to.eql(pm.environment.get('depositId'))
})
```

**Sign a webhook (stretch, Dev only).** `POST /webhooks/payment-provider` must be signed. In a
**Pre-request** script:
```js
const body = pm.request.body.raw
const sig = CryptoJS.HmacSHA256(body, 'dev-webhook-secret').toString(CryptoJS.enc.Hex)
pm.request.headers.upsert({ key: 'x-mock-plaid-signature', value: sig })
```
Send `{"eventId":"evt_1","providerPaymentId":"<id>","status":"AUTHORISED"}`, then send it again. The
second reply says `duplicate: true`. Change one character of the body *after* signing it and you get
401 `INVALID_SIGNATURE`.

### Keep secrets out of the repo
The repo is public. **Don't commit Postman environments** that contain the E1 `TEST_ROUTES_TOKEN`
(needed for `/test/*` on E1) or a webhook secret. Keep them in Postman, or export them without values.

## Decisions & trade-offs
- **Hand-written spec ("design-first")**, not generated from code. It's easier to read and learn from,
  and closer to how API-first teams work. The conformance test is what stops it rotting.
- **The docs live on Hosting**, next to the bank page, and the spec is copied there at deploy time
  (`scripts/copy-openapi.mjs`). So `backend/openapi.yaml` is the only copy in git.
- **CORS is open only to the docs origins** (`DOCS_ORIGINS`), so Swagger UI can call the API from the
  browser. The app and Postman don't need CORS; it's purely a browser rule.
- **A caching bug found while testing the page.** Firebase Hosting tells browsers to cache everything for
  an hour. The browser had fetched `openapi.yaml` a moment before the deploy finished, cached the
  "404 Not Found" page, and kept serving it, so Swagger UI showed nothing. Hosting now sends
  `Cache-Control: no-cache`, so every visit checks for a newer version.
  **Lesson:** after a deploy, test in a fresh browser profile, and always check caching headers.

## What's next: from here to Pact
Pact is **consumer-driven**: the side that *calls* an API writes down exactly what it relies on, as a
Pact file, and the provider is then tested against that file.

| Contract | Consumer → Provider | How |
| --- | --- | --- |
| App ↔ our API | Android app → backend | Consumer tests in Kotlin (`pact-jvm`) against a Pact mock server produce the Pact file. The backend replays it against itself (`@pact-foundation/pact` Verifier, using the provider states "alex exists", "deposit is PROCESSING", and so on) |
| Our backend ↔ Plaid | backend → Plaid | You can't make the real Plaid replay your Pact file. Instead, use **bi-directional** contracts: compare our Pact file with Plaid's published OpenAPI spec (in PactFlow), or verify against our mock Plaid |
| Plaid's webhook → us | Plaid → our webhook | Reversed: Plaid is the consumer, and our `WebhookEvent` schema is what we promise to accept |

Everything you check by hand in the exercises above becomes a Pact *interaction*: a request, plus the
response the consumer relies on. That's why Postman comes first.
