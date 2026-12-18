import { $ } from '@wdio/globals'

/**
 * Taps "Wait" on Android's "<app> isn't responding" dialog, if one is showing.
 *
 * On a freshly booted CI emulator the system's own apps sometimes stall (e.g. "Pixel Launcher isn't
 * responding"). The dialog covers our app, so the next step finds nothing and fails, though our app
 * is fine. Returns true when it dismissed one.
 */
export async function dismissSystemDialogs() {
    let dismissed = false
    for (let i = 0; i < 3; i++) {
        // android:id/aerr_wait is the ANR dialog's "Wait" button on every Android version we test.
        const wait = $('android=new UiSelector().resourceId("android:id/aerr_wait")')
        if (!(await wait.isExisting())) break
        const title = await $('android=new UiSelector().textContains("isn\'t responding")').getText().catch(() => 'a system app')
        console.log(`Dismissing system dialog: ${title}`)
        await wait.click()
        dismissed = true
        await new Promise((r) => setTimeout(r, 1000))
    }
    return dismissed
}
