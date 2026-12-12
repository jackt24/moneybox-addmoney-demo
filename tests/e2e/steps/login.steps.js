import { Given } from '@wdio/cucumber-framework'
import LoginPage from '../pageobjects/LoginPage.js'
import HomePage from '../pageobjects/HomePage.js'
import { password, emailOf } from '../support/testData.js'

Given('{word} has signed in', async (customer) => {
    await LoginPage.signIn(emailOf(customer), password())
    await HomePage.waitForLoaded()
})
