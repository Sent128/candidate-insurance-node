import { randomUUID } from 'node:crypto';
import sql from 'mssql';
import { z } from 'zod';
import { containsPattern, isUniqueViolation, type Db } from '../db/pool.js';
import { conflict } from '../http/problem.js';
import { POLICY_STATUSES, utcDate } from '../policies/rules.js';
import {
  customerRowSchema,
  type Customer,
  type CustomerId,
  type CustomerInput,
  type CustomerListQuery,
} from './schema.js';

const rows = z.array(customerRowSchema);
const countRow = z.tuple([z.object({ total: z.number() })]);
const oneRow = z.tuple([customerRowSchema]);

export function duplicateCustomer() {
  return conflict('Customer already exists.', { nationalId: ['National ID or email already exists.'] });
}

export async function listCustomers(db: Db, query: CustomerListQuery) {
  const where = `
    WHERE IsDeleted = 0
      AND (@pattern IS NULL OR NationalId LIKE @pattern OR FirstName LIKE @pattern
           OR LastName LIKE @pattern OR Email LIKE @pattern)`;
  const result = await db
    .request()
    .input('pattern', sql.NVarChar(sql.MAX), query.search === null ? null : containsPattern(query.search))
    .input('skip', sql.BigInt, (query.page - 1) * query.pageSize)
    .input('take', sql.Int, query.pageSize).query(`
      SELECT COUNT(*) AS total FROM Customers ${where};
      SELECT * FROM Customers ${where}
      ORDER BY CreatedAt DESC, Id DESC
      OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY;`);
  const [count, page] = z.tuple([countRow, rows]).parse(result.recordsets);
  return { items: page, totalItems: count[0].total };
}

export async function findCustomer(db: Db, id: CustomerId): Promise<Customer | null> {
  const result = await db
    .request()
    .input('id', sql.UniqueIdentifier, id)
    .query('SELECT * FROM Customers WHERE Id = @id AND IsDeleted = 0');
  return rows.max(1).parse(result.recordset)[0] ?? null;
}

/** Is the national ID or email taken by a non-deleted customer other than `exceptId`? */
export async function isDuplicate(db: Db, input: CustomerInput, exceptId: CustomerId | null = null): Promise<boolean> {
  const result = await db
    .request()
    .input('nationalId', sql.NVarChar(13), input.nationalId)
    .input('email', sql.NVarChar(200), input.email)
    .input('exceptId', sql.UniqueIdentifier, exceptId).query(`
      SELECT TOP (1) 1 AS found FROM Customers
      WHERE IsDeleted = 0 AND (@exceptId IS NULL OR Id <> @exceptId)
        AND (LOWER(NationalId) = LOWER(@nationalId) OR LOWER(Email) = LOWER(@email))`);
  return result.recordset.length > 0;
}

function withCustomerInput(request: sql.Request, input: CustomerInput): sql.Request {
  return request
    .input('nationalId', sql.NVarChar(13), input.nationalId)
    .input('firstName', sql.NVarChar(100), input.firstName)
    .input('lastName', sql.NVarChar(100), input.lastName)
    .input('dateOfBirth', sql.Date, utcDate(input.dateOfBirth))
    .input('email', sql.NVarChar(200), input.email)
    .input('phone', sql.NVarChar(20), input.phone);
}

function isDuplicateCustomerKey(err: unknown): boolean {
  return isUniqueViolation(err, 'IX_Customers_NationalId') || isUniqueViolation(err, 'IX_Customers_Email');
}

export async function insertCustomer(db: Db, input: CustomerInput, now: Date): Promise<Customer> {
  const request = withCustomerInput(db.request(), input)
    .input('id', sql.UniqueIdentifier, randomUUID())
    .input('now', sql.DateTime2, now);
  try {
    const result = await request.query(`
      INSERT INTO Customers (Id, NationalId, FirstName, LastName, DateOfBirth, Email, Phone, CreatedAt, UpdatedAt, IsDeleted)
      OUTPUT inserted.*
      VALUES (@id, @nationalId, @firstName, @lastName, @dateOfBirth, @email, @phone, @now, NULL, 0)`);
    return oneRow.parse(result.recordset)[0];
  } catch (err) {
    if (isDuplicateCustomerKey(err)) throw duplicateCustomer();
    throw err;
  }
}

/** Returns null when no non-deleted customer has this id. */
export async function updateCustomer(
  db: Db,
  id: CustomerId,
  input: CustomerInput,
  now: Date,
): Promise<Customer | null> {
  const request = withCustomerInput(db.request(), input)
    .input('id', sql.UniqueIdentifier, id)
    .input('now', sql.DateTime2, now);
  try {
    const result = await request.query(`
      UPDATE Customers
      SET NationalId = @nationalId, FirstName = @firstName, LastName = @lastName,
          DateOfBirth = @dateOfBirth, Email = @email, Phone = @phone, UpdatedAt = @now
      OUTPUT inserted.*
      WHERE Id = @id AND IsDeleted = 0`);
    return rows.max(1).parse(result.recordset)[0] ?? null;
  } catch (err) {
    if (isDuplicateCustomerKey(err)) throw duplicateCustomer();
    throw err;
  }
}

export async function hasActivePolicies(db: Db, id: CustomerId): Promise<boolean> {
  const result = await db
    .request()
    .input('id', sql.UniqueIdentifier, id)
    .input('active', sql.Int, POLICY_STATUSES.indexOf('Active'))
    .query('SELECT TOP (1) 1 AS found FROM Policies WHERE CustomerId = @id AND IsDeleted = 0 AND Status = @active');
  return result.recordset.length > 0;
}

export async function softDeleteCustomer(db: Db, id: CustomerId, now: Date): Promise<void> {
  await db
    .request()
    .input('id', sql.UniqueIdentifier, id)
    .input('now', sql.DateTime2, now)
    .query('UPDATE Customers SET IsDeleted = 1, UpdatedAt = @now WHERE Id = @id AND IsDeleted = 0');
}
