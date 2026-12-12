// k6 load test for the MB-Demo API on E1, run in Grafana Cloud k6.
//
// Kept small on purpose (E1 is on a Firebase trial):
//   - one sign-in for the whole run, shared by every virtual user
//   - "browse": two users read GET /health and GET /accounts, like customers opening the app
//   - "deposit": one user goes through the Add Money journey: start a deposit and cancel it, then start
//     another, open it at the mock bank, approve it (which sends the signed webhook to the API) and read it
// About 250 API calls a run. The deposits are £1 each, and E1's test data is reset at the end
// (teardown), so the run leaves nothing behind.
//
// Not covered: the /test/* routes. They're test tools, not customer endpoints (teardown uses /test/reset).
//
// If a threshold below is broken, k6 exits non-zero, the "Performance tests" check goes red and the
// build is not promoted past E1.
import http from 'k6/http';
import secrets from 'k6/secrets';
import { check, fail, sleep } from 'k6';

const API = 'https://europe-west2-mbdemo-e1.cloudfunctions.net/api';

export const options = {
  scenarios: {
    browse: {
      executor: 'ramping-vus',
      exec: 'browse',
      stages: [
        { duration: '10s', target: 2 }, // ramp up
        { duration: '40s', target: 2 }, // steady
        { duration: '10s', target: 0 }, // ramp down
      ],
    },
    deposit: {
      executor: 'constant-vus',
      exec: 'deposit',
      vus: 1,
      duration: '50s',
      startTime: '5s',
    },
  },
  thresholds: {
    // Only the API's calls count (tag api:mbdemo), not the Firebase Auth sign-in or the reset.
    'http_req_duration{api:mbdemo}': ['p(95)<800'],
    'http_req_failed{api:mbdemo}': ['rate<0.01'],
    checks: ['rate>0.99'],
  },
  cloud: {
    name: 'MB-Demo API on E1',
    // Run from London, next to E1 (europe-west2), so the numbers measure the API, not the distance.
    distribution: { london: { loadZone: 'amazon:gb:london', percent: 100 } },
  },
};

// One request to the API, tagged so it counts towards the thresholds and shows per endpoint in Grafana.
function call(method, name, path, idToken, body) {
  const params = { tags: { api: 'mbdemo', name } };
  params.headers = { 'Content-Type': 'application/json' };
  if (idToken) params.headers.Authorization = `Bearer ${idToken}`;
  if (method === 'POST' && path === '/deposits') params.headers['Idempotency-Key'] = crypto.randomUUID();
  return http.request(method, `${API}${path}`, body ? JSON.stringify(body) : null, params);
}

// A £1 instant bank transfer into Alex's Stocks & Shares ISA.
function startDeposit(idToken) {
  const res = call('POST', 'POST /deposits', '/deposits', idToken, {
    accountId: 'ss-isa',
    amountPence: 100,
    method: 'IBT',
    returnUrl: 'mbdemo-e1://payment-return',
  });
  check(res, { 'POST /deposits is 201 AWAITING_AUTH': (r) => r.status === 201 && r.json('deposit.status') === 'AWAITING_AUTH' });
  return res.status === 201 ? res.json('deposit') : null;
}

// Runs once per test: sign in as the test customer and share the ID token with every virtual user.
export async function setup() {
  const signIn = http.post(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${await secrets.get('firebase-api-key')}`,
    JSON.stringify({
      email: await secrets.get('test-email'),
      password: await secrets.get('test-password'),
      returnSecureToken: true,
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  if (signIn.status !== 200) {
    fail(`Firebase sign-in failed (${signIn.status}): ${signIn.body} - check the firebase-api-key, test-email and test-password secrets`);
  }
  return { idToken: signIn.json('idToken') };
}

export function browse({ idToken }) {
  const health = call('GET', 'GET /health', '/health');
  check(health, { 'GET /health is 200': (r) => r.status === 200 });

  const accounts = call('GET', 'GET /accounts', '/accounts', idToken);
  check(accounts, { 'GET /accounts is 200': (r) => r.status === 200 });

  sleep(1);
}

export function deposit({ idToken }) {
  // The customer starts a transfer, then changes their mind.
  const abandoned = startDeposit(idToken);
  if (abandoned) {
    const cancel = call('POST', 'POST /deposits/{id}/cancel', `/deposits/${abandoned.id}/cancel`, idToken);
    check(cancel, { 'cancel is 200 ABANDONED': (r) => r.status === 200 && r.json('deposit.status') === 'ABANDONED' });
  }
  sleep(1);

  // The customer starts a transfer and approves it at their bank.
  const approved = startDeposit(idToken);
  if (approved) {
    const payment = call('GET', 'GET /mock-plaid/payments/{id}', `/mock-plaid/payments/${approved.providerPaymentId}`);
    check(payment, { 'bank page loads the payment': (r) => r.status === 200 });

    // The mock bank sends the signed webhook (POST /webhooks/payment-provider) before it answers.
    const decision = call('POST', 'POST /mock-plaid/payments/{id}/decision', `/mock-plaid/payments/${approved.providerPaymentId}/decision`, null, { decision: 'APPROVE' });
    check(decision, { 'bank approves the payment': (r) => r.status === 200 });

    const status = call('GET', 'GET /deposits/{id}', `/deposits/${approved.id}`, idToken);
    check(status, { 'deposit is PROCESSING after the webhook': (r) => r.status === 200 && r.json('deposit.status') === 'PROCESSING' });
  }
  sleep(1);
}

// Runs once at the end: put E1's test data back to the seed, like the API suite does.
export async function teardown() {
  const reset = http.post(`${API}/test/reset`, null, {
    headers: { 'x-test-token': await secrets.get('test-routes-token') },
    tags: { name: 'POST /test/reset' },
  });
  if (reset.status !== 200) fail(`Resetting E1's test data failed (${reset.status}): ${reset.body} - check the test-routes-token secret`);
}
