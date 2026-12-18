import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENV, APP_PACKAGE } from './support/env.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const apk = process.env.APK_PATH
    ?? path.resolve(here, `../../android/app/build/outputs/apk/${ENV}/debug/app-${ENV}-debug.apk`)

/** Runs adb on the device the tests will use. Used before Appium starts, so no session is needed. */
function adb(...args) {
    execFileSync('adb', args, { stdio: 'inherit' })
}

export const config = {
    runner: 'local',
    port: 4723,
    specs: ['./features/**/*.feature'],

    // One device, and every scenario resets the environment's shared test data: never run in parallel.
    maxInstances: 1,
    capabilities: [{
        platformName: 'Android',
        'appium:automationName': 'UiAutomator2',
        'appium:app': apk,
        'appium:appPackage': APP_PACKAGE,
        'appium:appActivity': 'com.mbdemo.app.MainActivity',
        'appium:autoGrantPermissions': true,
        'appium:newCommandTimeout': 240,
        // CI emulators are slow to install the UiAutomator2 server the first time.
        'appium:uiautomator2ServerInstallTimeout': 120000,
        'appium:adbExecTimeout': 60000,
    }],

    logLevel: 'warn',
    bail: 0,
    waitforTimeout: 15000,
    connectionRetryTimeout: 180000,
    connectionRetryCount: 2,
    // The CI emulator sometimes stalls or crashes UiAutomator2 (app never appears, "instrumentation process
    // is not running"). Retry a failed feature once in a fresh session; a real bug fails both attempts.
    specFileRetries: 1,

    // Starts Appium from this folder's node_modules, with the UiAutomator2 driver installed next to it.
    services: [['appium', { args: { port: 4723 }, logPath: './artifacts' }]],

    framework: 'cucumber',
    // Console output; a JUnit XML file per run (CI's summary table); and Allure results, which CI turns into
    // one HTML report: Gherkin steps, failure screenshots, and the device and environment it ran on.
    reporters: [
        'spec',
        // A retried feature runs again under the same cid, so the time keeps its first attempt's file (and
        // sorts after it): support/summary.mjs marks the scenario as retried, and Datadog sees both attempts.
        ['junit', { outputDir: './artifacts/reports', outputFileFormat: (o) => `e2e-${o.cid}-${Date.now()}.xml` }],
        ['allure', {
            outputDir: './artifacts/allure-results',
            // Show the Gherkin steps, not every WebDriver command behind them.
            useCucumberStepReporter: true,
            disableWebdriverStepsReporting: true,
            // Screenshots (afterStep below) are attached to the failed step.
            disableWebdriverScreenshotsReporting: false,
            reportedEnvironmentVars: {
                Environment: ENV,
                Device: process.env.DEVICE_NAME ?? 'local device',
                Tags: process.env.TAGS || '(all)',
            },
        }],
    ],
    cucumberOpts: {
        require: ['./support/*.js', './steps/*.js'],
        // e.g. TAGS="@smoke" or TAGS="@smoke or @regression". Empty runs everything.
        tags: process.env.TAGS ?? '',
        // A scenario step can wait for a deposit to clear (about 20s on E1/E2) plus app start-up.
        timeout: 120000,
        snippets: true,
        source: true,
        strict: true,
        failAmbiguousDefinitions: true,
    },

    /** Once, before Appium starts: stop Chrome's first-run screen from covering the bank page. */
    onPrepare() {
        mkdirSync(path.join(here, 'artifacts'), { recursive: true })
        adb('shell', "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line")
        adb('shell', 'am', 'set-debug-app', '--persistent', 'com.android.chrome')
    },

    /** A screenshot of every failed step, uploaded by CI as an artifact. */
    async afterStep(step, scenario, result) {
        if (result.passed) return
        const name = `${scenario.name}--${step.text}`.replace(/[^a-z0-9]+/gi, '_').slice(0, 120)
        await browser.saveScreenshot(path.join(here, 'artifacts', `${name}.png`))
    },
}
