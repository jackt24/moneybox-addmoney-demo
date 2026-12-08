// Tunnels the device's 127.0.0.1 ports to the Firebase emulators on this PC (adb reverse).
// Run once per device boot: npm run android:reverse
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk')
const adb = process.platform === 'win32' ? join(sdk, 'platform-tools', 'adb.exe') : join(sdk, 'platform-tools', 'adb')
const ports = { 9099: 'Auth', 5001: 'Functions API', 5002: 'Mock bank (Hosting)' }

for (const [port, name] of Object.entries(ports)) {
  execFileSync(adb, ['reverse', `tcp:${port}`, `tcp:${port}`], { stdio: 'inherit' })
  console.log(`device 127.0.0.1:${port} -> PC 127.0.0.1:${port}  (${name})`)
}
