# 10 · A Pact contract for GET /accounts, enforced in CI

> **Who did what:** I (jackt24) built the `GET /accounts` contract myself, by hand, following the guide below:
> the Kotlin consumer test, the provider verification and the GitHub Actions workflow. Claude Code wrote the guide and
> a reference solution to check against, and later fixed the merge (see "What happened next").

## What we built
**A step-by-step guide**, [`docs/guides/pact-get-accounts.pdf`](../docs/guides/pact-get-accounts.pdf) (18 pages; HTML source
next to it). You follow it to build, by hand, a consumer-driven contract for one endpoint, `GET /accounts`. The pieces:
- **Consumer test (Kotlin, pact-jvm 4.7.7).** The Android app's real Retrofit client calls a Pact mock API. The test writes
  `pacts/mbdemo-app-mbdemo-api.json`.
- **Provider verification (TypeScript, pact-js 17).** The backend replays the contract against the real Express app, using
  in-memory data, a provider state for alex, and a token swap.
- **CI (GitHub Actions).** `consumer` uploads the contract, `provider` verifies it, and both run on every PR and merge to `main`.
  The check is made required, and an optional deploy to E1 runs only when it's green.
- **Optional:** a Pact Broker / PactFlow with `can-i-deploy` per environment.

**A reference solution** is on the local branch `pact-get-accounts-reference` (a git worktree at
`../moneybox-addmoney-demo-pact`), so you can compare after doing it yourself.

## Why
The test plan's pyramid has an "API and contract" layer, and says key checks run on every merge to `main`. Contract tests
catch "the app and the API disagree" in seconds, without a full environment. That's cheaper and more precise than finding
it in Appium or UAT.

## What I checked before writing it up
Every command and code block in the guide was run first:
- The consumer test passes and writes the contract.
- Provider verification passes.
- Three deliberate breaks each fail with a clear message:
  - renamed field: `missing the following keys: totalValuePence`
  - wrong type: `Expected '807280' (String) to be an integer`
  - the app asks for a field the API doesn't send: `missing keys: nickname`. Only the provider catches this one; the consumer test still passes.
- The existing tests still pass.

Not yet run: the GitHub Actions workflow on GitHub itself (it runs when you push the branch), and the broker section,
which needs a PactFlow account.

## Decisions & trade-offs
- **The real app as consumer**, not a stand-in. It's more realistic, and shows Pact's point: two languages, one contract.
- **The contract travels as a CI artifact**, not via a broker. Both sides live in one repo and are verified from the same
  commit. A broker earns its keep with separate repos or release cadences, or to check what's actually *deployed* (`can-i-deploy`).
- **Only the fields the app uses, matched by type.** The API can add fields freely; removing or retyping one the app uses fails.
- **JUnit 4 rule:** the `@Pact` method must return `RequestResponsePact`. This tripped the first run and is in the guide's
  troubleshooting.

## What's next
Follow the guide on a branch, push it, and make the provider check required. Then add interactions: `POST /deposits`
(idempotency, the 422 error shape) and the Plaid boundary (bi-directional contract).

## What happened next
My first merge (PR #1) didn't run in CI. The workflow was in `.github/` rather than `.github/workflows/`, two files had
been staged before they were saved (so they went in empty), and the Gradle changes were left out. PR #2 fixed all
three, and on its first real run the consumer job took 2m9s and the provider job 20s, both green. Lesson: check
`git diff --cached --stat` before committing; a `| 0` means an empty file.

The rest of the app's endpoints followed in [post 11](11-pact-all-app-endpoints.md).

