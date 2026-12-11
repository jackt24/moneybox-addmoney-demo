# Payment provider contract

> The contract between the app and our API is a Pact file, [`../../pacts/`](../../pacts/) (see the main README).
> Our own API is described in [`../openapi.yaml`](../openapi.yaml). Its `WebhookEvent` schema mirrors
> `webhook-event.schema.json` below: keep them in step.

These JSON Schemas describe everything that crosses the boundary between our backend and the
open banking provider (Plaid in the real project, `MockPlaidProvider` here). They are the target for
the later **contract tests**: if the provider (or our mock) changes shape, the tests fail before production does.

| Schema | Direction | When |
| --- | --- | --- |
| `create-payment.request.schema.json` | us -> provider | Customer chooses "Deposit instantly" |
| `create-payment.response.schema.json` | provider -> us | Provider returns the bank auth URL |
| `webhook-event.schema.json` | provider -> us (`POST /webhooks/payment-provider`) | Customer approves / rejects / cancels at their bank |

Webhooks are signed: header `x-mock-plaid-signature` = hex HMAC-SHA256 of the raw body using the shared
secret (`MOCK_PLAID_WEBHOOK_SECRET`). Unsigned or wrongly signed calls get `401 INVALID_SIGNATURE`.
