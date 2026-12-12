const { When, Then } = require("@cucumber/cucumber");
const { expect } = require("@playwright/test");
const { randomUUID } = require("node:crypto");

// Sends POST /deposits and remembers the request, so it can be sent again, and the deposit, for later steps.
async function postDeposit(world, data, idempotencyKey) {
    const headers = { Authorization: `Bearer ${world.idToken}` };
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    world.lastDeposit = { data, idempotencyKey };
    world.response = await world.request.post("deposits", { headers, data });
    if (world.response.ok()) world.deposit = (await world.response.json()).deposit;
}

function depositRequest(amount, account, method, destination) {
    const data = { accountId: account, amountPence: amount, method };
    if (method === "IBT") data.returnUrl = "mbdemo-e1://payment-return";
    if (destination) data.destination = destination;
    return data;
}

When("I start a deposit of {int} pence to {string} by {string}", async function (amount, account, method) {
    await postDeposit(this, depositRequest(amount, account, method), randomUUID());
});

When("I start a deposit of {int} pence to {string} by {string} with destination {string}",
    async function (amount, account, method, destination) {
        await postDeposit(this, depositRequest(amount, account, method, destination), randomUUID());
    }
);

When("I start a deposit without an Idempotency-Key", async function () {
    await postDeposit(this, depositRequest(20000, "lisa", "IBT"));
});

When("I send the same deposit request again", async function () {
    this.firstDeposit = this.deposit;
    await postDeposit(this, this.lastDeposit.data, this.lastDeposit.idempotencyKey);
});

When("I cancel the deposit", async function () {
    this.response = await this.request.post(`deposits/${this.deposit.id}/cancel`, {
        headers: { Authorization: `Bearer ${this.idToken}` },
    });
});

When("I check the deposit", async function () {
    this.response = await this.request.get(`deposits/${this.deposit.id}`, {
        headers: { Authorization: `Bearer ${this.idToken}` },
    });
});

// The customer's choice on the mock bank page: approve, reject or cancel.
When("I {word} the payment at my bank", async function (decision) {
    const response = await this.request.post(`mock-plaid/payments/${this.deposit.providerPaymentId}/decision`, {
        data: { decision: decision.toUpperCase() },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
});

// Test route: clear a PROCESSING deposit now instead of waiting 20 seconds.
When("the deposit is settled", async function () {
    this.response = await this.request.post(`test/settle/${this.deposit.id}`, {
        headers: { "x-test-token": process.env.TEST_ROUTES_TOKEN ?? "" },
    });
});

When("the provider sends a webhook with a bad signature", async function () {
    this.response = await this.request.post("webhooks/payment-provider", {
        headers: { "x-mock-plaid-signature": "not-a-real-signature" },
        data: { eventId: randomUUID(), providerPaymentId: this.deposit.providerPaymentId, status: "AUTHORISED" },
    });
});

Then("the deposit status should be {string}", async function (expectedStatus) {
    const body = await this.response.json();
    expect(body.deposit?.status, JSON.stringify(body)).toBe(expectedStatus);
});

Then("the deposit id should be the same", async function () {
    expect(this.deposit.id).toBe(this.firstDeposit.id);
});
