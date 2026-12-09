import { randomUUID } from 'node:crypto';
import sql from 'mssql';
import { z } from 'zod';
import { containsPattern, isUniqueViolation, type Db } from '../db/pool.js';
import { conflict } from '../http/problem.js';
import { POLICY_STATUSES, PRODUCT_TYPES, type PolicyStatus } from './rules.js';
import { policyRowSchema, type Policy, type PolicyId, type PolicyInput, type PolicyListQuery } from './schema.js';

const rows = z.array(policyRowSchema);
const oneRow = z.tuple([policyRowSchema]);
const countRow = z.tuple([z.object({ total: z.number() })]);

const nullableIndex = <T extends string>(values: readonly T[], value: T | null) =>
  value === null ? null : values.indexOf(value);

export async function listPolicies(db: Db, query: PolicyListQuery) {
  const where = `
    WHERE IsDeleted = 0
      AND (@pattern IS NULL OR PolicyNumber LIKE @pattern)
      AND (@customerId IS NULL OR CustomerId = @customerId)
      AND (@productType IS NULL OR ProductType = @productType)
      AND (@status IS NULL OR Status = @status)`;
  const result = await db
    .request()
    .input('pattern', sql.NVarChar(sql.MAX), query.search === null ? null : containsPattern(query.search))
    .input('customerId', sql.UniqueIdentifier, query.customerId)
    .input('productType', sql.Int, nullableIndex(PRODUCT_TYPES, query.productType))
    .input('status', sql.Int, nullableIndex(POLICY_STATUSES, query.status))
    .input('skip', sql.BigInt, (query.page - 1) * query.pageSize)
    .input('take', sql.Int, query.pageSize).query(`
      SELECT COUNT(*) AS total FROM Policies ${where};
      SELECT * FROM Policies ${where}
      ORDER BY CreatedAt DESC, Id DESC
      OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY;`);
  const [count, page] = z.tuple([countRow, rows]).parse(result.recordsets);
  return { items: page, totalItems: count[0].total };
}

export async function findPolicy(db: Db, id: PolicyId): Promise<Policy | null> {
  const result = await db
    .request()
    .input('id', sql.UniqueIdentifier, id)
    .query('SELECT * FROM Policies WHERE Id = @id AND IsDeleted = 0');
  return rows.max(1).parse(result.recordset)[0] ?? null;
}

/** Draws the next POL-YYYYMMDD-NNNN for the UTC date of `now` in one atomic statement. */
export async function nextPolicyNumber(db: Db, now: Date): Promise<string> {
  const dateKey = now.toISOString().slice(0, 10).replaceAll('-', '');
  const result = await db.request().input('dateKey', sql.NVarChar(450), dateKey).query(`
    MERGE PolicyDailyCounters WITH (HOLDLOCK) AS counter
    USING (SELECT @dateKey AS DateKey) AS source ON counter.DateKey = source.DateKey
    WHEN MATCHED THEN UPDATE SET LastNumber = counter.LastNumber + 1
    WHEN NOT MATCHED THEN INSERT (DateKey, LastNumber) VALUES (source.DateKey, 1)
    OUTPUT inserted.LastNumber;`);
  const [{ LastNumber }] = z.tuple([z.object({ LastNumber: z.number() })]).parse(result.recordset);
  return `POL-${dateKey}-${String(LastNumber).padStart(4, '0')}`;
}

export interface PolicyRowInput extends PolicyInput {
  policyNumber: string;
  status: PolicyStatus;
}

export async function insertPolicyRow(db: Db, input: PolicyRowInput, now: Date): Promise<Policy> {
  const result = await db
    .request()
    .input('id', sql.UniqueIdentifier, randomUUID())
    .input('policyNumber', sql.NVarChar(30), input.policyNumber)
    .input('customerId', sql.UniqueIdentifier, input.customerId)
    .input('productType', sql.Int, PRODUCT_TYPES.indexOf(input.productType))
    .input('sumInsured', sql.Decimal(18, 2), input.sumInsured)
    .input('premium', sql.Decimal(18, 2), input.premium)
    .input('startDate', sql.DateTime2, input.startDate)
    .input('endDate', sql.DateTime2, input.endDate)
    .input('status', sql.Int, POLICY_STATUSES.indexOf(input.status))
    .input('now', sql.DateTime2, now).query(`
      INSERT INTO Policies (Id, PolicyNumber, CustomerId, ProductType, SumInsured, Premium, StartDate, EndDate,
                            Status, CancelReason, CreatedAt, UpdatedAt, IsDeleted)
      OUTPUT inserted.*
      VALUES (@id, @policyNumber, @customerId, @productType, @sumInsured, @premium, @startDate, @endDate,
              @status, NULL, @now, NULL, 0)`);
  return oneRow.parse(result.recordset)[0];
}

const POLICY_NUMBER_ATTEMPTS = 3;

/** Inserts a Draft under a fresh policy number, drawing again if the number is already taken. */
export async function insertPolicy(db: Db, input: PolicyInput, now: Date): Promise<Policy> {
  for (let attempt = 1; attempt <= POLICY_NUMBER_ATTEMPTS; attempt++) {
    const policyNumber = await nextPolicyNumber(db, now);
    try {
      return await insertPolicyRow(db, { ...input, policyNumber, status: 'Draft' }, now);
    } catch (err) {
      if (!isUniqueViolation(err, 'IX_Policies_PolicyNumber')) throw err;
    }
  }
  throw conflict('Unable to generate unique policy number.');
}

/**
 * Writes `next` over the stored row only if the row still has the row version that `next` was
 * read with, so a concurrent write between our read and this update is a 409, not lost.
 */
export async function savePolicy(db: Db, next: Policy, now: Date): Promise<Policy> {
  const result = await db
    .request()
    .input('id', sql.UniqueIdentifier, next.id)
    .input('rowVersion', sql.VarBinary(8), next.rowVersion)
    .input('customerId', sql.UniqueIdentifier, next.customerId)
    .input('productType', sql.Int, PRODUCT_TYPES.indexOf(next.productType))
    .input('sumInsured', sql.Decimal(18, 2), next.sumInsured)
    .input('premium', sql.Decimal(18, 2), next.premium)
    .input('startDate', sql.DateTime2, next.startDate)
    .input('endDate', sql.DateTime2, next.endDate)
    .input('status', sql.Int, POLICY_STATUSES.indexOf(next.status))
    .input('cancelReason', sql.NVarChar(500), next.cancelReason)
    .input('isDeleted', sql.Bit, next.isDeleted)
    .input('now', sql.DateTime2, now).query(`
      UPDATE Policies
      SET CustomerId = @customerId, ProductType = @productType, SumInsured = @sumInsured, Premium = @premium,
          StartDate = @startDate, EndDate = @endDate, Status = @status, CancelReason = @cancelReason,
          IsDeleted = @isDeleted, UpdatedAt = @now
      OUTPUT inserted.*
      WHERE Id = @id AND RowVersion = @rowVersion`);
  const saved = rows.max(1).parse(result.recordset)[0];
  if (!saved) throw conflict('The policy was modified by another request.');
  return saved;
}
