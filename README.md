# Rush Dispatch

Rush Dispatch is a web application for US trucking dispatch workflows, built with Next.js, TypeScript and Prisma. It brings fleet and driver records, loads, tasks, contacts, documents, financial records and an AI-assisted dispatch workspace together.

The project is under active development. It is not a substitute for a dispatcher's judgment, legal compliance review or verified freight information.

## Features

- Fleet, driver, load and dispatch-board management
- Trip economics, equipment matching and hours-of-service evaluation
- Organization-scoped records and authentication
- AI-assisted extraction and broker communication drafts, with deterministic fallbacks
- Document, financial, task and contact workflows
- Mock integration providers for development without paid API services

AI suggestions require human review; estimates are not verified facts. External providers require separate configuration and validation.

## Local development

Use Node.js 22, npm and Git. Start with an isolated SQLite database and synthetic data only.

```bash
npm ci
```

Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; bash: `cp .env.example .env`). Review the template and keep all credentials private. Use the SQLite and mock-provider defaults. Generate a unique local authentication secret, for example:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set the generated value as AUTH_SECRET in your local .env file. For local demo bootstrapping, configure DEV_BOOTSTRAP_EMAIL and DEV_BOOTSTRAP_PASSWORD with a unique test-only identity and password. Private deployment-specific bootstrap and seed scripts are excluded from this distribution.

```bash
npm run prisma:generate:sqlite
npx prisma db push --schema=prisma/schema.prisma
npm run dev
```

Open http://localhost:3000. Never connect a development checkout to a production database.

## Development checks

```bash
npm run type-check
npm test
npm run build
```

For browser testing, install Chromium with `npx playwright install chromium` and use the isolated test database workflow documented in `.github/workflows/ci.yml`. PostgreSQL integration tests require a disposable PostgreSQL instance. Do not run database reset commands against live data.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Do not include real freight documents, customer records, access tokens or deployment secrets in issues, examples or pull requests.

## Maintainer

Maintained by [CodeHunter-lab](https://github.com/CodeHunter-lab).

## License

See [LICENSE](LICENSE). 
