# Design decisions

Each entry records one decision for the Node.js API, the reason, and its cost.

## 1. Keep SQL Server and the EF Core schema

- Status: accepted
- Decision: the API uses SQL Server through `mssql` and creates exactly the schema that the EF Core
  migration `20261124154058_InitialCreate` created. Table names, column types, keys, and filtered
  unique indexes are the same.
- Why: the task was a port of the API, not a change of database. With the same schema, the Node.js
  API can run on a database that the .NET API created, and docker-compose stays the same.
- Cost: no ORM and no migration framework. `back-end/src/db/schema.ts` is one list of guarded DDL
  statements. A schema change means a new guarded statement there. `back-end/test/api/schema.test.ts`
  fails if the schema drifts from the EF script.

## 2. Feature folders with pure rules

- Status: accepted
- Decision: each feature folder (`customers/`, `policies/`) holds `routes.ts`, `repo.ts`, `schema.ts`,
  and its rules. The app has no DI container, no interfaces with one implementation, and no service
  classes. Route handlers parse input, call repository functions and pure rule functions, and respond.
- Why: the .NET API had a controller, a service, a repository, and an interface for each feature,
  and the premium and coverage rules existed in three places. Here each rule has one home:
  `policies/rules.ts` holds the transition table, the age rule, and the term rules.
- Cost: the HTTP tests need SQL Server, because there are no mocked repositories. The pure rules have
  their own tests, which need no database.

## 3. One error shape

- Status: accepted
- Decision: every error is an RFC 7807 ProblemDetails with `type`, `title`, `status`, `detail`,
  `instance`, `traceId`, and `errors`, sent as `application/problem+json`. `http/problem.ts` maps
  each error kind to its status, title, and type. zod issues become `errors`, keyed by the camelCase
  field name.
- Why: the front-end maps `errors` to form fields and shows `title` as the form error. The .NET API
  had two validation shapes and returned 404 with an empty body for some requests.
- Cost: the messages for required fields and wrong types follow FluentValidation's wording by hand.

## 4. Injected clock

- Status: accepted
- Decision: `createApp` takes `clock: () => Date`. Policy-number dates, `createdAt`, `updatedAt`, and
  the "date of birth is not in the future" rule read it.
- Why: tests fix the date, so policy numbers and age boundaries are deterministic.

## 5. Policy numbers from one atomic statement

- Status: accepted
- Decision: `POL-YYYYMMDD-NNNN` uses the UTC date of the clock. One
  `MERGE PolicyDailyCounters WITH (HOLDLOCK) ... OUTPUT` statement draws the next number. If the insert
  hits the unique index on `PolicyNumber`, the API draws again, up to 3 times, then answers 409.
- Why: one statement needs no explicit transaction and stays correct with several API instances.
- Cost: a failed insert leaves a gap in the day's numbers.

## 6. Optimistic concurrency on policies

- Status: accepted
- Decision: every policy update runs `WHERE Id = @id AND RowVersion = @rowVersion` with the row
  version that the same request read. If no row matches, the API answers 409.
- Why: two requests can both read a Draft policy, and one activates while the other cancels. The
  row version check lets only one of them write.
- Cost: clients do not send `rowVersion` yet, so the check covers only the time between the read and
  the write inside one request.

## 7. Date-times are UTC instants

- Status: accepted
- Decision: `startDate` and `endDate` are stored as UTC and returned in ISO 8601 with `Z`. Input with
  an offset or `Z` keeps that instant. Input without an offset is read as UTC.
  `dateOfBirth` is a `YYYY-MM-DD` date.
- Why: the front-end sends `toISOString()` values. The .NET API returned them without `Z`, so each
  save from the edit form moved the time by the browser's UTC offset.

## 8. Front-end rendering

- Status: accepted, unchanged from `candidate-insurance`
- Decision: `/customers` and `/customers/[id]` render on the server with `dynamic = 'force-dynamic'`.
  The forms and `/policies` render on the client.
- Cost: server-rendered pages call the API at `API_INTERNAL_URL` inside Docker. The browser calls
  `NEXT_PUBLIC_API_URL`.

## 9. Not implemented

- Status: open
- Items: JWT authentication and roles (Level 2), the batch job that moves Active policies to Expired,
  the policy count on `GET /customers/{id}`, rate limiting, and an audit log. The .NET API does not
  have them either.
