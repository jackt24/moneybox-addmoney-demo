const { BeforeAll, Before, After } = require('@cucumber/cucumber');
const { request } = require('@playwright/test');
const { existsSync } = require('node:fs');

// Cucumber doesn't read playwright.config.js, so load .env and set baseURL here.
if (existsSync('.env')) process.loadEnvFile();

// Trailing slash matters: paths without a leading slash (e.g. 'accounts') resolve under /api/.
const baseURL = 'https://europe-west2-mbdemo-e1.cloudfunctions.net/api/';

// Start from known data: wipe E1 and re-create the test customers once, before any scenario.
BeforeAll(async function () {
  const api = await request.newContext({ baseURL });
  const reset = await api.post('test/reset', {
    headers: { 'x-test-token': process.env.TEST_ROUTES_TOKEN ?? '' },
  });
  if (!reset.ok()) throw new Error(`Test data reset failed: ${reset.status()} ${await reset.text()}`);
  await api.dispose();
});

Before(async function () {
  this.request = await request.newContext({ baseURL });
});

After(async function () {
  await this.request?.dispose();
});
