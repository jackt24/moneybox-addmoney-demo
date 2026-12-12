const { When, Then } = require("@cucumber/cucumber");
const { expect } = require("@playwright/test");

// `this` is the Cucumber World: this.request comes from the Before hook in hooks.js,
// and each step stores what later steps need (this.idToken, this.response).

When("I send a GET request to {string}", async function (path) {
    this.response = await this.request.get(path, {
        headers: this.idToken ? { Authorization: `Bearer ${this.idToken}` } : {},
    });
});

Then("the response status code should be {int}", async function (expectedStatus) {
    expect(this.response.status(), await this.response.text()).toBe(expectedStatus);
});

Then("the response body should contain {string}", async function (expectedContent) {
    expect(await this.response.text()).toContain(expectedContent);
});

// Errors always look like {"error": {"code": "...", "message": "..."}}. Test the code, not the wording.
Then("the error code should be {string}", async function (expectedCode) {
    const body = await this.response.json();
    expect(body.error?.code, JSON.stringify(body)).toBe(expectedCode);
});
