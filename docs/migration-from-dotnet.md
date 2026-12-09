# Migration from the .NET API

This project replaces the .NET 8 API of the `candidate-insurance` repository with an Express and
TypeScript API. The front-end in `front-end/` is a copy of the original at commit
`143e856`, unchanged. The new API keeps the HTTP contract that the front-end calls and the SQL Server
schema that EF Core created. This page records how parity was checked and every place where the new
API answers differently on purpose.

## How parity was checked

Parity was checked in three ways.

1. Schema. `back-end/test/api/schema.test.ts` applies the EF Core migration script
   (`back-end/test/api/fixtures/ef-initial-create.sql`, the output of `dotnet ef migrations script`)
   and this API's schema to the same database in turn. It then requires the two catalogs to match:
   tables, columns, types, nullability, keys, foreign keys, indexes, and index filters. A catalog dump
   of a database created by the running .NET API matched the one created by this API line for line
   (38 lines).
2. HTTP. `tools/compare-apis.mjs` runs one 48-step scenario against a freshly seeded API and records
   every response. The steps cover customers, policies, the state machine, validation, 404s, malformed
   JSON, CORS, and `/health`. The scenario was recorded against the .NET API and this API, each on a
   new database, and the recordings were compared. Ids, trace ids, and timestamps are normalized before
   the comparison.
3. Shared database. This API ran against a database that the .NET API had created and written to.
   It read the .NET rows, including the sequential GUIDs that EF Core generates, and continued the
   daily policy-number counter where .NET had stopped.

Two fresh runs of the .NET API differ from each other on 2 of the 48 steps. Both steps read a middle
page of a list, and .NET sorts lists by GUID, so the page contents change from run to run.

## Results

The status code is the same on 42 of the 48 steps. The other 6 steps hit .NET bugs, listed in the
next section. Response bodies are identical on 7 steps. The other 41 differ only in the ways that
the table under "Intentional differences" lists.

### .NET bugs that this API fixes

| Request | .NET API | This API | Cause in the .NET code |
| --- | --- | --- | --- |
| `POST /api/v1/customers` | 500 for every request | 201, or 409 for a duplicate | `ExistsByNationalIdOrEmail` calls `string.Equals(..., StringComparison.OrdinalIgnoreCase)` inside an EF query. EF Core cannot translate it. |
| `PUT /api/v1/customers/{id}` | 500 for every request | 200 | `CustomerRepository.UpdateCustomer` rejects the update when any customer has the same national ID. That includes the customer that is being updated. |
| `DELETE /api/v1/customers/{id}` | 500 when the customer has no active policy | 204 | The soft delete calls the same `UpdateCustomer`. |
| `GET /api/v1/customers?page=0` | 500 | Page 1 | The service defaults page 0 to 1, but the repository still sends `OFFSET -20`. |
| `GET /api/v1/customers?pageSize=0` | Empty `items`, `totalPages` 1 | 20 items | Same cause, with `FETCH NEXT 0 ROWS`. |
| Policy responses | `sumInsured` is always 0, `cancelReason` is always null, `rowVersion` is always `""` | The stored values | `PoliciesService.MapToDetailDto` does not copy those fields. |
| Policy dates in the edit form | Each save moves `startDate` and `endDate` back by the browser's UTC offset. In Bangkok, that is 7 hours. | Unchanged | The front-end sends UTC with `Z`. .NET returns the value without `Z`, so the browser reads it as local time. |
| `updatedAt` | Always null | Set on every update and soft delete | The services never set it. |

The policy-edit drift was measured with the logic from `front-end/src/app/policies/_components/policy-form.tsx`
and `TZ=Asia/Bangkok`.

### Intentional differences

| Area | .NET API | This API |
| --- | --- | --- |
| List order | `Id DESC`. Seeded GUIDs are random, so the order is random. | `CreatedAt DESC, Id DESC`, newest first |
| Date-times | `2026-12-10T03:00:00` | `2026-12-10T03:00:00.000Z` |
| Error content type | `application/json` | `application/problem+json` |
| Validation errors | Two shapes. Model binding and `[Required]` errors use the ASP.NET default (`title` "One or more validation errors occurred.", no `detail`). FluentValidation errors use the custom shape. | One shape for every 400: `title` "Validation failed", `detail`, `instance`, `traceId`, `errors` |
| Error keys | PascalCase, such as `NationalId` | camelCase, such as `nationalId`. The front-end lowercases the first letter, so forms show the same field errors. |
| Coverage-period message | `Coverage period exceeds allowed duration for product type.` | `Policy coverage must not exceed 1 year.` or `Life policy coverage must not exceed 30 years.` |
| End date before start date | Two messages, including the coverage message | `EndDate must be greater than StartDate.` only |
| Policy not-found detail | `Policies not found` on GET, PUT, and DELETE. `Policy not found.` on activate and cancel. | `Policy not found.` everywhere |
| Non-GUID id or unknown route | 404 with an empty body | 404 ProblemDetails |
| `Location` header | Absolute URL | Path, such as `/api/v1/policies/{id}` |
| Concurrent policy writes | EF detects the changed `RowVersion` and the client gets a 500 | 409 `The policy was modified by another request.` |
| Third duplicate policy number | 500. The retry filter lets the last exception escape. | 409 `Unable to generate unique policy number.` |
| Missing `dateOfBirth` | Passes validation as `0001-01-01` | 400 required |
| Numbers sent as strings, keys in any case | Accepted | 400. The front-end sends JSON numbers and camelCase keys. |
| `/health` | Always `Healthy` | Runs `SELECT 1`. Returns 503 `Unhealthy` when SQL Server is unreachable. |

## Rerun the HTTP comparison

You need both APIs running in development mode, each on a new database.

1. Start the .NET API from `candidate-insurance/back-end` with `ASPNETCORE_ENVIRONMENT=Development`.
   It creates and seeds its database.
2. Start this API with `NODE_ENV=development` and a different database name.
3. Record each API and compare the recordings:

```sh
node tools/compare-apis.mjs record http://localhost:5080 dotnet.json
node tools/compare-apis.mjs record http://localhost:5081 node.json
node tools/compare-apis.mjs diff dotnet.json node.json dotnet node > comparison.md
```

A recording changes its database. Start each API on a new database before you record it again.
