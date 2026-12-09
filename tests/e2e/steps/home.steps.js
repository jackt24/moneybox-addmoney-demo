import { Given, Then } from '@wdio/cucumber-framework'
import HomePage from '../pageobjects/HomePage.js'
import { accountId } from '../support/testData.js'

Then('they are back on Home with {word} processing on their {string}', async (amount, account) => {
    await HomePage.waitForLoaded()
    await HomePage.waitForProcessing(accountId(account), amount)
})

Then('once the payment clears, the {string} shows cash of {word}', async (account, cash) => {
    await HomePage.waitForCash(accountId(account), cash)
})

Then('once the payment clears, the {string} shows cash of {word} and investments of {word}', async (account, cash, investments) => {
    const id = accountId(account)
    await HomePage.waitForCash(id, cash)
    await HomePage.waitForInvestments(id, investments)
})

Then('the {string} still shows cash of {word}', async (account, cash) => {
    // Nothing should change, so only wait long enough for Home to load the balances.
    await HomePage.waitForCash(accountId(account), cash, 10000)
})

Then('their latest activity shows {string}', async (status) => {
    await HomePage.waitForActivityStatus(0, status)
})

Given('their upcoming collection is {word}', async (amount) => {
    await HomePage.waitForText('home_upcoming_collection', amount, { timeout: 30000 })
})
