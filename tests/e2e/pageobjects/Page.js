import { $, browser } from '@wdio/globals'
import { dismissSystemDialogs } from '../support/systemDialogs.js'

/**
 * Shared helpers for every page object.
 *
 * The app's ids are Compose test tags, listed in android/.../ui/TestTags.kt. They appear on the device
 * as bare resource-ids ("home_add_money", with no "com.mbdemo.app.e1:id/" prefix). Appium's plain id
 * strategy ($('id=…')) adds the app package to the id and finds nothing, so we match the resource-id
 * exactly with a UiAutomator selector instead.
 */
export default class Page {
    /** An element by its automation id from TestTags.kt. */
    byId(id) {
        return $(`android=new UiSelector().resourceId("${id}")`)
    }

    /** An element by its visible text, for screens we don't own (the bank page in Chrome). */
    byText(text) {
        return $(`//*[@text="${text}" or @content-desc="${text}"]`)
    }

    /** Scrolls the screen's scrollable list until the element is on screen, then returns it. */
    async scrollToId(id) {
        const target = `new UiSelector().resourceId("${id}")`
        const el = $(`android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(${target})`)
        await el.waitForDisplayed()
        return el
    }

    /**
     * Waits for an element like waitForDisplayed, but taps "Wait" on any system "isn't responding" dialog
     * that covers the app meanwhile (see support/systemDialogs.js).
     */
    async waitForDisplayedPastDialogs(el, { timeout = 30000 } = {}) {
        await browser.waitUntil(async () => {
            await dismissSystemDialogs()
            return el.isDisplayed()
        }, { timeout, interval: 1000, timeoutMsg: `${el.selector} still not displayed after ${timeout}ms` })
    }

    async tap(id) {
        const el = this.byId(id)
        await el.waitForDisplayed()
        await el.click()
    }

    async textOf(id) {
        const el = this.byId(id)
        await el.waitForDisplayed()
        return el.getText()
    }

    /** Waits until an element's text contains the expected value, e.g. a balance that updates later. */
    async waitForText(id, expected, { timeout = 15000, scroll = false } = {}) {
        let last = ''
        await browser.waitUntil(async () => {
            const el = scroll ? await this.scrollToId(id) : this.byId(id)
            last = (await el.isExisting()) ? await el.getText() : '(not on screen)'
            return last.includes(expected)
        }, { timeout, interval: 1000, timeoutMsg: `${id}: expected "${expected}", last saw "${last}"` })
    }
}
