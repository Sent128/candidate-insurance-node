# Security notes (PolicyHub, Node.js API)

## OWASP checklist

| Topic | Status | What is done | Code | Limits and next steps |
| --- | --- | --- | --- | --- |
| A01 Broken Access Control | Partial | The server enforces every business rule: the policy state machine, Draft-only update and delete, and no delete of a customer with an Active policy. | `back-end/src/policies/rules.ts`, `back-end/src/*/routes.ts` | No authentication or roles yet (JWT with Admin and Viewer is Level 2). |
| A02 Cryptographic Failures | Partial | No secret is committed. The connection string comes from `DB_CONNECTION_STRING`. `.env.example` holds placeholders only. | `.env.example`, `docker-compose.yml`, `back-end/src/config.ts` | Use a secret manager in production. Rotate the database credentials. |
| A03 Injection | Done | Every value reaches SQL Server as a typed `mssql` parameter. The SQL text is static. The one dynamic statement, `CREATE DATABASE`, quotes the name with `QUOTENAME`. LIKE wildcards in `search` are escaped. | `back-end/src/*/repo.ts`, `back-end/src/db/schema.ts`, `back-end/src/db/pool.ts` | Keep new SQL parameterized. |
| A04 Insecure Design | Done | The API enforces the national ID checksum, the age at `startDate`, `premium <= sumInsured`, the date range, the coverage period, and the state machine. Policy updates check `RowVersion`, so two concurrent status changes cannot both succeed. | `back-end/src/policies/rules.ts`, `back-end/src/policies/repo.ts` | Add rules here as requirements grow. |
| A05 Security Misconfiguration | Partial | CORS allows only the origins in `CORS_ALLOWED_ORIGINS` (default `http://localhost:3000`). Swagger runs only when `NODE_ENV=development`. Express does not send `X-Powered-By`. Error responses never include a stack trace. | `back-end/src/app.ts`, `back-end/src/http/problem.ts` | Add security headers, such as HSTS and a CSP, and TLS termination for production. |
| A07 Auth Failures | Not implemented | No authentication in the current scope. | | Add JWT with expiry, and validate issuer, audience, and signing key (Level 2). |
| A09 Logging Failures | Partial | pino writes JSON logs. Each request log line holds only the trace id, method, and path. Bodies and query strings are never logged, because they can hold a national ID. The `traceId` in a ProblemDetails response is the request id in the log. | `back-end/src/app.ts` | Log business events, such as cancellations, with masked national IDs. |
| XSS | Partial | The API returns JSON. React renders text, and the front-end does not use `dangerouslySetInnerHTML` with user input. | `front-end/src/**` | Sanitize if the front-end ever renders rich HTML. |
| Mass Assignment | Done | zod schemas define each request body and drop unknown keys. Clients cannot set `id`, `status`, `policyNumber`, `isDeleted`, or the timestamps. | `back-end/src/customers/schema.ts`, `back-end/src/policies/schema.ts` | Review the schemas when you add fields. |

## Input validation

- zod parses request bodies, query strings, route ids, environment variables, and database rows at the edge of the API.
- The server checks the state machine on every status change. It checks the age and term rules on create, update, and activation.
- The front-end validates with zod and React Hook Form for fast feedback. The API remains the source of truth.

## Personal data

- Sensitive fields: `nationalId`, `email`, `phone`, and `dateOfBirth`.
- The API does not log request bodies or query strings.
- The front-end masks the national ID on the customer detail page, for example `1-2345-xxxxx-xx-1`. The customer list shows it in full.

## Known limits

- No JWT authentication or role-based authorization (Level 2).
- No rate limiting or audit log.
- Set CORS origins for each environment in production.
