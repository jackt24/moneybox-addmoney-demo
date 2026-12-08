// Resets the data and seeds the demo users/accounts.
//   npm run seed              local emulators (npm run emulators must be running)
//   npm run seed -- e1        the deployed E1 project (uses TEST_ROUTES_TOKEN from backend/functions/.env.mbdemo-e1)
import { readFileSync } from 'node:fs'

const envName = process.argv[2] ?? 'dev'
let base = process.env.API_BASE_URL ?? 'http://127.0.0.1:5001/demo-mbdemo/europe-west2/api'
const headers = {}
if (envName !== 'dev') {
  const project = `mbdemo-${envName}`
  base = process.env.API_BASE_URL ?? `https://europe-west2-${project}.cloudfunctions.net/api`
  let token = process.env.TEST_ROUTES_TOKEN
  if (!token) {
    const file = new URL(`../backend/functions/.env.${project}`, import.meta.url)
    token = readFileSync(file, 'utf8').match(/^TEST_ROUTES_TOKEN=(.+)$/m)?.[1]?.trim()
  }
  if (!token) throw new Error(`No TEST_ROUTES_TOKEN for ${project}`)
  headers['x-test-token'] = token
}
const res = await fetch(`${base}/test/reset`, { method: 'POST', headers })
const body = await res.text()
if (!res.ok) {
  console.error(`Seed failed (${res.status}): ${body}`)
  process.exit(1)
}
console.log(JSON.stringify(JSON.parse(body), null, 2))
