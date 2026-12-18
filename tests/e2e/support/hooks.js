import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Before } from '@wdio/cucumber-framework'
import { driver } from '@wdio/globals'
import { ENV, APP_PACKAGE } from './env.js'
import { dismissSystemDialogs } from './systemDialogs.js'

const seedScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../scripts/seed.mjs')

/**
 * Every scenario starts from the same place:
 *  1. The environment's test data is reset to the seed (POST /test/reset, via scripts/seed.mjs).
 *     The test routes are locked, so TEST_ROUTES_TOKEN must be set (a GitHub Actions secret in CI).
 *  2. The app's data is cleared, so it opens signed out on the Login screen.
 *  3. Any system "isn't responding" dialog left by the emulator is dismissed (support/systemDialogs.js).
 */
Before(async () => {
    execFileSync('node', [seedScript, ENV], { stdio: ['ignore', 'ignore', 'inherit'] })
    await driver.execute('mobile: clearApp', { appId: APP_PACKAGE })
    await driver.execute('mobile: activateApp', { appId: APP_PACKAGE })
    await dismissSystemDialogs()
})
