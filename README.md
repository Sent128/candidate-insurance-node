# PolicyHub on Node.js and Express

PolicyHub manages insurance customers and their policies. This repository is the Node.js edition of
`candidate-insurance`: an Express and TypeScript API replaces the .NET 8 API. The Next.js front-end is
the original, unchanged. The API serves the same endpoints under `/api/v1` on the same SQL Server
schema, so it can also run on a database that the .NET API created.

[docs/migration-from-dotnet.md](docs/migration-from-dotnet.md) lists how parity was checked, the .NET
bugs that this API fixes, and every intentional difference.

## Tech stack

- Front-end: Next.js 14 (App Router), TypeScript, Tailwind CSS, TanStack Query, React Hook Form, zod
- Back-end: Node.js 24, Express 5, TypeScript, zod, `mssql`, pino
- Database: SQL Server 2022 in docker-compose
- Tests: Vitest and Supertest against a real SQL Server (back-end). Jest and React Testing Library (front-end).
- DevOps: Docker, docker-compose, GitLab CI

## Run everything with Docker Compose

You need Docker Desktop or Docker Engine with Compose.

```bash
cp .env.example .env
# Set MSSQL_SA_PASSWORD in .env to a strong password.
docker compose up --build
```

On startup, the API creates the `PolicyHubDb` database and schema if they are missing. It then seeds
10 customers and 20 policies if the `Customers` table is empty.

| URL | What it serves |
| --- | --- |
| http://localhost:3000 | Front-end |
| http://localhost:8080/swagger | Swagger UI (development only) |
| http://localhost:8080/health | `Healthy` when the API can reach SQL Server |

## Environment variables

Root `.env.example`:

| Variable | Description |
| --- | --- |
| `MSSQL_SA_PASSWORD` | SQL Server `sa` password. The database and the API connection string both use it. |
| `NEXT_PUBLIC_API_URL` | API base URL for the browser. Default `http://localhost:8080`. |
| `API_INTERNAL_URL` | API base URL for server-side rendering inside the Docker network. Default `http://api:8080`. |

The API reads `DB_CONNECTION_STRING`, `NODE_ENV`, `PORT`, and `CORS_ALLOWED_ORIGINS`.
[back-end/README.md](back-end/README.md) describes them.

## Back-end

```bash
cd back-end
npm ci
NODE_ENV=development DB_CONNECTION_STRING='Server=localhost,1433;Database=PolicyHubDb;User Id=sa;Password=<password>;TrustServerCertificate=True;' npm run dev
```

The tests need SQL Server on `localhost:1433`. They create and use the `PolicyHubTest` database.

```bash
cd back-end
MSSQL_SA_PASSWORD='<password>' npm test
```

`npm run test:unit` runs only the rule tests, which need no database.

### Layout

Each feature folder holds its routes, SQL, request schemas, and rules. Route handlers parse the
input, call the repository and the pure rules, and write the response.

```text
back-end/src/
├── app.ts               # createApp({ db, clock }): middleware, routes, error handler
├── server.ts            # reads env, migrates and seeds in development, listens
├── customers/           # routes, repo (SQL), zod schemas, Thai national ID checksum
├── policies/            # routes, repo (SQL), zod schemas, rules (state machine, age, coverage)
├── http/                # ProblemDetails errors, input parsing, OpenAPI document
└── db/                  # connection, idempotent schema, seed, migrate CLI
```

## Front-end

The front-end is unchanged from `candidate-insurance`.

```bash
cd front-end
cp .env.example .env.local   # set NEXT_PUBLIC_API_URL=http://localhost:8080
HUSKY=0 npm install
npm run dev
```

`HUSKY=0` skips the `prepare` script. That script runs `husky install`, which fails because
`front-end/` is not the git root.

Run the front-end tests with `npm run test:ci`.

### SSR and CSR

| Page | Rendering | Reason |
| --- | --- | --- |
| `/customers` | SSR (`dynamic = 'force-dynamic'`) | The list must be fresh on each request. Search and paging live in URL parameters, so a result can be shared. |
| `/customers/[id]` | SSR | The detail page and its policies are read-heavy and should be current on each request. |
| `/customers/new`, `/customers/[id]/edit` | CSR | The forms need client-side validation, field errors, and mutations. |
| `/policies` | CSR | Filters, status actions, dialogs, and React Query cache invalidation are interactive. |
| `/policies/new`, `/policies/[id]/edit` | CSR | The forms need client-side validation, async submit, and API errors mapped to fields. |

## CI/CD

`.gitlab-ci.yml` has lint, test, build, and package stages for both apps. Jobs run on merge requests
and on the default branch, and only when files of that app change. `backend:test` starts a SQL Server
service and fails when line coverage drops below 70%.

## Project structure

```text
.
├── back-end/                  # Express API and its tests
├── front-end/                 # Next.js 14 front-end
├── docs/                      # Design decisions and the .NET migration record
├── tools/compare-apis.mjs     # Records and compares API responses (see docs/migration-from-dotnet.md)
├── docker-compose.yml
├── .gitlab-ci.yml
├── .env.example
├── SECURITY.md
└── README.md
```
