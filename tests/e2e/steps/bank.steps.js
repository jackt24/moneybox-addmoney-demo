import { When } from '@wdio/cucumber-framework'
import BankPage from '../pageobjects/BankPage.js'

When('they approve the payment at their bank', () => BankPage.approve())
When('they reject the payment at their bank', () => BankPage.reject())
When('they cancel the payment at their bank', () => BankPage.cancel())
