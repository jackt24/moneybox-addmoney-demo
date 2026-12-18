import { When, Then } from '@wdio/cucumber-framework'
import { expect } from '@wdio/globals'
import HomePage from '../pageobjects/HomePage.js'
import AddMoneyPage from '../pageobjects/AddMoneyPage.js'
import DepositMethodSheet from '../pageobjects/DepositMethodSheet.js'
import { DESTINATIONS, accountId } from '../support/testData.js'

/** Home → Add money → type the amount → choose the account. */
async function startDeposit(pounds, account) {
    await HomePage.addMoney()
    await AddMoneyPage.enterAmount(pounds)
    await AddMoneyPage.chooseAccount(accountId(account))
    // The tap must actually select it: the field shows the account's name (a tap that did nothing once
    // got this far on Android 17, devblog 17).
    await AddMoneyPage.waitForText('add_money_account_selector', account)
}

When('they add £{int} to their {string} by instant bank transfer', async (pounds, account) => {
    await startDeposit(pounds, account)
    await AddMoneyPage.continue()
    await DepositMethodSheet.depositInstantly()
})

When('they add £{int} to their {string} choosing {string} by instant bank transfer', async (pounds, account, destination) => {
    await startDeposit(pounds, account)
    // "no choice" leaves the destination empty: the server then puts the money in Available cash.
    if (destination !== 'no choice') {
        const id = DESTINATIONS[destination]
        if (!id) throw new Error(`Unknown destination "${destination}"`)
        await AddMoneyPage.chooseDestination(id)
    }
    await AddMoneyPage.continue()
    await DepositMethodSheet.depositInstantly()
})

When('they add £{int} to their {string}', async (pounds, account) => {
    await startDeposit(pounds, account)
    await AddMoneyPage.continue()
    await DepositMethodSheet.waitForOpen()
})

When('they enter £{int} for their {string}', async (pounds, account) => {
    await startDeposit(pounds, account)
})

When('they choose to add it to their next collection', async () => {
    await DepositMethodSheet.addToNextCollection()
    await HomePage.waitForLoaded()
})

When('they close Add money', async () => {
    await AddMoneyPage.close()
    await HomePage.waitForLoaded()
})

Then('{string} is not available', async (option) => {
    expect(option).toBe('Deposit instantly') // the only method that can be unavailable
    expect(await DepositMethodSheet.isInstantEnabled()).toBe(false)
})

Then('they see {string}', async (title) => {
    await expect(AddMoneyPage.resultTitle).toHaveText(title, { wait: 30000 })
})

Then('they are offered {string}', async (button) => {
    await expect(AddMoneyPage.retryButton).toBeDisplayed()
    await expect(AddMoneyPage.retryButton).toHaveText(button)
})

Then('they see the message {string}', async (message) => {
    expect(await AddMoneyPage.amountError()).toBe(message)
})
