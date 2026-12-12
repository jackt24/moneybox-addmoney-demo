import { browser, driver } from '@wdio/globals'
import Page from './Page.js'
import { APP_PACKAGE } from '../support/env.js'

/**
 * The mock bank's approval page (mock-bank/index.html), which the app opens in a Chrome Custom Tab.
 * Chrome doesn't expose the page's HTML ids to UiAutomator, so this page is found by visible text.
 */
class BankPage extends Page {
    async decide(buttonText) {
        // The page loads the payment from the bank's API first, which can take a few seconds on a cold start.
        const button = this.byText(buttonText)
        await button.waitForDisplayed({ timeout: 45000 })
        await button.click()
        await this.returnToApp()
    }

    approve() { return this.decide('Approve payment') }
    reject() { return this.decide('Reject') }
    cancel() { return this.decide('Cancel and go back') }

    /**
     * The page sends the customer back to the app by itself. Chrome can block that without a tap,
     * so if the app isn't in front after a few seconds, tap the page's "Return to MB-Demo" link.
     */
    async returnToApp() {
        const inApp = async () => (await driver.getCurrentPackage()) === APP_PACKAGE
        try {
            await browser.waitUntil(inApp, { timeout: 8000, interval: 500 })
        } catch {
            const link = this.byText('Return to MB-Demo')
            await link.waitForDisplayed({ timeout: 10000 })
            await link.click()
            await browser.waitUntil(inApp, { timeout: 15000, interval: 500, timeoutMsg: 'The bank never returned to the app' })
        }
    }
}

export default new BankPage()
