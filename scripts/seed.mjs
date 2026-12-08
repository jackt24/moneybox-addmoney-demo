// Resets the emulator data and seeds the demo users/accounts.
// Usage: npm run seed            (emulators must be running: npm run emulators)
const base = process.env.API_BASE_URL ?? 'http://127.0.0.1:5001/demo-mbdemo/europe-west2/api'
const res = await fetch(`${base}/test/reset`, { method: 'POST' })
const body = await res.text()
if (!res.ok) {
  console.error(`Seed failed (${res.status}): ${body}`)
  process.exit(1)
}
console.log(JSON.stringify(JSON.parse(body), null, 2))
