# PolicyHub API (Node.js)

Express 5 and TypeScript port of the PolicyHub .NET 8 API. It serves the same HTTP contract under
`/api/v1` on the same SQL Server schema, so it can share a database with the .NET API.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `DB_CONNECTION_STRING` | required | ADO.NET format, for example `Server=localhost,1433;Database=PolicyHubDb;User Id=sa;Password=...;TrustServerCertificate=True;` |
| `NODE_ENV` | `production` | `development` creates the database and schema, seeds sample data, and serves Swagger at startup |
| `PORT` | `8080` | HTTP port |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated origins the browser may call from |

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Run `src/server.ts` with reload on change |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run `dist/server.js` |
| `npm run lint` | ESLint and `tsc --noEmit` |
| `npm run test:unit` | Pure rule tests, no database |
| `npm test` | All tests, including the HTTP tests against SQL Server |
| `npm run db:migrate` | Create the database if missing and apply the schema. Safe to rerun. In the image: `node dist/db/migrate.js` |

## Tests

The HTTP tests run the app with supertest against a real SQL Server database, with a fixed clock.
They create the database and schema on first run and empty the tables before each test.

```sh
docker run -d --name policyhub-mssql -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD='<password>' \
  -p 1433:1433 mcr.microsoft.com/mssql/server:2022-latest
MSSQL_SA_PASSWORD='<password>' npm test
```

`TEST_DB_CONNECTION_STRING` overrides the default
`Server=localhost,1433;Database=PolicyHubTest;User Id=sa;Password=${MSSQL_SA_PASSWORD};TrustServerCertificate=True;`.

`test/api/fixtures/ef-initial-create.sql` is the output of `dotnet ef migrations script` for the .NET
migration. A test applies it and this API's schema in turn and compares the catalogs.

## Docker

```sh
docker build -t policyhub-api-node .
docker run -p 8080:8080 -e DB_CONNECTION_STRING='...' policyhub-api-node
```
