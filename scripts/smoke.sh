#!/usr/bin/env bash
# Quick end-to-end smoke check of the API.
# Usage: bash scripts/smoke.sh        local emulators (npm run emulators in another terminal)
#        bash scripts/smoke.sh e1     the deployed E1 project (needs backend/functions/.env.mbdemo-e1
#                                     and android/app/src/e1/google-services.json for the web API key)
set -euo pipefail
ENV=${1:-dev}
if [ "$ENV" = dev ]; then
  API=${API_BASE_URL:-http://127.0.0.1:5001/demo-mbdemo/europe-west2/api}
  SIGNIN="${AUTH_EMULATOR:-http://127.0.0.1:9099}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake"
  T=()
else
  ROOT=$(cd "$(dirname "$0")/.." && pwd)
  API=${API_BASE_URL:-https://europe-west2-mbdemo-$ENV.cloudfunctions.net/api}
  KEY=$(node -e 'const d=require(process.argv[1]);const c=d.client.find(c=>c.client_info.android_client_info.package_name===process.argv[2])||d.client[0];console.log(c.api_key[0].current_key)'     "$ROOT/android/app/src/$ENV/google-services.json" "com.mbdemo.app.$ENV")
  SIGNIN="https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$KEY"
  T=(-H "x-test-token: $(grep -E '^TEST_ROUTES_TOKEN=' "$ROOT/backend/functions/.env.mbdemo-$ENV" | cut -d= -f2-)")
fi
j() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const o=JSON.parse(s);console.log(eval(process.argv[1]))})' "$1"; }
c() { curl -s -m 20 "$@"; }

c -X POST "$API/test/reset" "${T[@]}" -d '' > /dev/null && echo "seeded"
TOKEN=$(c "$SIGNIN" -H 'content-type: application/json' \
  -d '{"email":"alex@mbdemo.test","password":"Passw0rd!","returnSecureToken":true}' | j 'o.idToken')
RUN=$(date +%s)
H=(-H "authorization: Bearer $TOKEN" -H 'content-type: application/json')

echo "before:   $(c "$API/accounts" "${H[@]}" | j 'JSON.stringify(o.accounts.map(a=>[a.id,a.cashBalancePence,a.investmentBalancePence]))')"
BODY='{"accountId":"ss-isa","amountPence":20000,"method":"IBT","destination":"INVESTMENT","returnUrl":"mbdemo-'"$ENV"'://payment-return"}'
R=$(c -X POST "$API/deposits" "${H[@]}" -H "idempotency-key: smoke-$RUN-1" -d "$BODY")
DEP=$(echo "$R" | j 'o.deposit.id'); PAY=$(echo "$R" | j 'o.deposit.providerPaymentId')
echo "created:  $DEP $(echo "$R" | j 'o.deposit.status')"
echo "retry:    HTTP $(c -o /dev/null -w '%{http_code}' -X POST "$API/deposits" "${H[@]}" -H "idempotency-key: smoke-$RUN-1" -d "$BODY") (expect 200)"
AUTH_URL=$(echo "$R" | j 'o.deposit.authUrl')
echo "bank:     HTTP $(c -o /dev/null -w '%{http_code}' "$AUTH_URL") (mock bank page)"
# Follow the api= link from the authUrl exactly as the bank page's JavaScript does
BANK_API=$(node -e 'console.log(new URL(process.argv[1]).searchParams.get("api"))' "$AUTH_URL")
echo "bank api: $(c "$BANK_API/payments/$PAY" | j 'o.status + " " + o.amountPence') (expect PENDING 20000)"
echo "approve:  $(c -X POST "$API/mock-plaid/payments/$PAY/decision" -H 'content-type: application/json' -d '{"decision":"APPROVE"}')"
echo "status:   $(c "$API/deposits/$DEP" "${H[@]}" | j 'o.deposit.status') (expect PROCESSING)"
echo "pill:     $(c "$API/accounts" "${H[@]}" | j 'o.processingTotalPence') pence processing"
echo "forged:   $(c -X POST "$API/webhooks/payment-provider" -H 'content-type: application/json' -d "{\"eventId\":\"x\",\"providerPaymentId\":\"$PAY\",\"status\":\"REJECTED\"}")"
echo "settle:   $(c -X POST "$API/test/settle/$DEP" "${T[@]}" -d '' | j 'o.deposit.status')"
echo "after:    $(c "$API/accounts" "${H[@]}" | j 'JSON.stringify(o.accounts.map(a=>[a.id,a.cashBalancePence,a.investmentBalancePence]))')"
echo "no token: $(c "$API/accounts")"
echo "too low:  $(c -X POST "$API/deposits" "${H[@]}" -H "idempotency-key: smoke-$RUN-2" -d '{"accountId":"lisa","amountPence":50,"method":"IBT"}')"
