const { Given } = require("@cucumber/cucumber");
const { expect } = require("@playwright/test");

// The seeded test customers (backend/functions/src/service/seed.ts). All use the same password.
const CUSTOMERS = {
    Alex: "alex@mbdemo.test", // eligible for instant bank transfer
    Sam: "sam@mbdemo.test",   // NOT eligible for instant bank transfer
    Jo: "jo@mbdemo.test",     // only £100 of ISA allowance left
};

Given("I am logged in as {string}", async function (customer) {
    const signIn = await this.request.post(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${process.env.FIREBASE_API_KEY}`,
        {
            data: {
                email: CUSTOMERS[customer],
                password: "Passw0rd!",
                returnSecureToken: true,
            },
        }
    );
    expect(signIn.ok(), `Sign-in failed: ${signIn.status()} ${await signIn.text()}`).toBeTruthy();
    this.idToken = (await signIn.json()).idToken;
});

Given("I am not logged in", async function () {
    this.idToken = undefined;
});
