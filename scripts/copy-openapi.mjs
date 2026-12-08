// Publishes the API docs with the mock bank site (Firebase Hosting serves mock-bank/):
//   backend/openapi.yaml                          -> mock-bank/docs/openapi.yaml
//   android/app/src/e1/google-services.json key   -> mock-bank/docs/config.js (E1 web API key, for "Get a token")
// Both outputs are gitignored: backend/openapi.yaml stays the one source of truth.
// Runs before `firebase deploy` (hosting predeploy) and `npm run emulators`.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const out = new URL('mock-bank/docs/', root)
copyFileSync(new URL('backend/openapi.yaml', root), new URL('openapi.yaml', out))

let apiKey = ''
const gs = new URL('android/app/src/e1/google-services.json', root)
if (existsSync(gs)) {
  const clients = JSON.parse(readFileSync(gs, 'utf8')).client
  const client = clients.find((c) => c.client_info.android_client_info.package_name === 'com.mbdemo.app.e1') ?? clients[0]
  apiKey = client?.api_key?.[0]?.current_key ?? ''
}
writeFileSync(new URL('config.js', out), `window.MBDEMO_CONFIG = ${JSON.stringify({ apiKey })}\n`)
console.log(`API docs: copied openapi.yaml${apiKey ? ' and the E1 API key' : ' (no E1 API key found: Get a token only works locally)'}`)
