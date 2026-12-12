import { defineConfig } from 'vitest/config'
// Don't send Pact's anonymous usage statistics.
process.env.PACT_DO_NOT_TRACK = 'true'
// Pact provider verification only (npm run test:pact).
// Kept out of `npm test` because it needs the pact file that the
// Android consumer test writes to <repo>/pacts.
export default defineConfig({
    test: {
        include: ['test/contract/**/*.pact.ts'],
        // Console output, plus a JUnit report that CI turns into HTML and uploads.
        reporters: ['default', 'junit'],
        outputFile: { junit: 'reports/contract-provider.xml' },
    },
})