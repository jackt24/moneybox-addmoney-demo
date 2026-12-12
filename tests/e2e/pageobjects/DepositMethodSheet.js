import Page from './Page.js'

/** The "Choose a deposit method" sheet that opens after Continue. */
class DepositMethodSheet extends Page {
    get sheet() { return this.byId('method_sheet') }
    get instant() { return this.byId('method_option_ibt') }
    get nextCollection() { return this.byId('method_option_collection') }

    async waitForOpen() {
        await this.sheet.waitForDisplayed()
    }

    async isInstantEnabled() {
        await this.waitForOpen()
        return (await this.instant.getAttribute('enabled')) === 'true'
    }

    async depositInstantly() {
        await this.waitForOpen()
        await this.instant.click()
    }

    async addToNextCollection() {
        await this.waitForOpen()
        await this.nextCollection.click()
    }
}

export default new DepositMethodSheet()
