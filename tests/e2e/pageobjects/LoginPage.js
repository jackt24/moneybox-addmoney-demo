import Page from './Page.js'

class LoginPage extends Page {
    get email() { return this.byId('login_email') }
    get password() { return this.byId('login_password') }
    get submit() { return this.byId('login_submit') }

    async signIn(email, password) {
        await this.waitForDisplayedPastDialogs(this.email, { timeout: 30000 })
        await this.email.setValue(email)
        await this.password.setValue(password)
        await this.submit.waitForEnabled()
        await this.submit.click()
    }
}

export default new LoginPage()
