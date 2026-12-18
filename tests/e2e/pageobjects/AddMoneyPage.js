import { $ } from '@wdio/globals'
import Page from './Page.js'

class AddMoneyPage extends Page {
    get continueButton() { return this.byId('add_money_continue') }

    async waitForLoaded() {
        await this.continueButton.waitForDisplayed({ timeout: 30000 })
    }

    /** Types an amount such as "200" or "12.50" on the app's keypad. */
    async enterAmount(amount) {
        await this.waitForLoaded()
        for (const key of String(amount)) {
            await this.tap(key === '.' ? 'keypad_dot' : `keypad_${key}`)
        }
    }

    async amount() {
        return this.textOf('add_money_amount')
    }

    /** Opens "Choose account" and picks an account by id (lisa, ss-isa). */
    async chooseAccount(accountId) {
        await this.tap('add_money_account_selector')
        await this.byId('account_sheet').waitForDisplayed()
        await this.tap(`account_option_${accountId}`)
        await this.byId('account_sheet').waitForDisplayed({ reverse: true })
    }

    /**
     * Waits until the Account field shows this account, e.g. "Lifetime ISA". The field is one clickable
     * node, but its label is a child element, so look for the text inside it.
     */
    async waitForSelectedAccount(name, { timeout = 10000 } = {}) {
        const label = $(`android=new UiSelector().resourceId("add_money_account_selector").childSelector(new UiSelector().text("${name}"))`)
        await label.waitForDisplayed({ timeout, timeoutMsg: `Account field never showed "${name}": the account wasn't selected` })
    }

    /** Opens "Depositing to" (Stocks & Shares ISA only) and picks cash or investment. */
    async chooseDestination(destination) {
        await this.tap('add_money_destination_selector')
        await this.byId('destination_sheet').waitForDisplayed()
        await this.tap(`destination_option_${destination}`)
        await this.byId('destination_sheet').waitForDisplayed({ reverse: true })
    }

    async continue() {
        await this.continueButton.click()
    }

    async close() {
        await this.tap('add_money_close')
    }

    async amountError() {
        return this.textOf('add_money_error')
    }

    // The failure panel shown after the bank declines or the payment is cancelled.
    get resultTitle() { return this.byId('result_title') }
    get resultMessage() { return this.byId('result_message') }
    get retryButton() { return this.byId('result_retry') }
}

export default new AddMoneyPage()
