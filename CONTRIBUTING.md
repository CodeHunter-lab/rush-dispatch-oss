# Contributing

Contributions should improve reliability, usability, accessibility or correctness of trucking dispatch workflows.

1. Discuss substantial changes in an issue before implementation, once public issues are available.
2. Create a focused branch and make small, reviewable changes.
3. Install dependencies using npm ci and configure an isolated local SQLite database with mock providers, following the README.
4. Add tests for behavior changes, particularly authorization, organization isolation, financial calculations and provider fallback behavior.
5. Run npm run type-check, npm test and npm run build. Include relevant browser or PostgreSQL checks when applicable.
6. Open a pull request describing the change, tests, limitations and any migrations.

Keep human approval boundaries intact. Never automate external messages, bookings or commitments without explicit authorized action. Do not use real carrier, broker, driver or customer data in tests. Never commit credentials or environment files. Report vulnerabilities privately as described in SECURITY.md.

By submitting a contribution, you represent that you have the right to contribute it under the repository's approved license.
