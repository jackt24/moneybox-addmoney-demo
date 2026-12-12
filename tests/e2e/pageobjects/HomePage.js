import Page from './Page.js'

/** How long to wait for a deposit to clear: E1/E2 settle automatically after about 20 seconds. */
const CLEARING_TIMEOUT = 90000

class HomePage extends Page {
    get addMoneyButton() { return this.byId('home_add_money') }

    async waitForLoaded() {
        await this.addMoneyButton.waitForDisplayed({ timeout: 30000 })
    }

    async addMoney() {
        await this.waitForLoaded()
        await this.addMoneyButton.click()
    }

    async upcomingCollection() {
        return this.textOf('home_upcoming_collection')
    }

    /** e.g. "Cash £2,800.00" */
    async cashOf(accountId) {
        return (await this.scrollToId(`home_account_${accountId}_cash`)).getText()
    }

    /** The "£200.00 processing" pill on an account card. */
    async waitForProcessing(accountId, amount) {
        await this.waitForText(`home_account_${accountId}_processing`, `${amount} processing`, { timeout: 30000, scroll: true })
    }

    /** Home keeps checking while money is processing, so the balance updates by itself once it clears. */
    async waitForCash(accountId, amount, timeout = CLEARING_TIMEOUT) {
        await this.waitForText(`home_account_${accountId}_cash`, `Cash ${amount}`, { timeout, scroll: true })
    }

    async waitForInvestments(accountId, amount, timeout = CLEARING_TIMEOUT) {
        await this.waitForText(`home_account_${accountId}_investment`, `Investments ${amount}`, { timeout, scroll: true })
    }

    /** Status chip of a recent activity row: 0 is the newest. */
    async waitForActivityStatus(index, status, timeout = CLEARING_TIMEOUT) {
        await this.waitForText(`home_activity_${index}_status`, status, { timeout, scroll: true })
    }
}

export default new HomePage()
