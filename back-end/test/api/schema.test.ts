import { readFile } from 'node:fs/promises';
import type sql from 'mssql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect } from '../../src/db/pool.js';
import { applySchema, migrate } from '../../src/db/schema.js';
import { testDbConfig } from './db-config.js';

let db: sql.ConnectionPool;

beforeAll(async () => {
  db = await connect(testDbConfig());
});

afterAll(async () => {
  // Leave the database the way the other test files expect it.
  await migrate(testDbConfig());
  await db.close();
});

/** Everything about the three tables that another program could depend on. */
async function describeSchema(db: sql.ConnectionPool) {
  const result = await db.request().query(`
    SELECT t.name AS tableName, c.column_id AS position, c.name AS columnName, ty.name AS typeName,
           c.max_length AS maxLength, c.precision, c.scale, c.is_nullable AS nullable, c.is_identity AS isIdentity,
           c.collation_name AS collation, OBJECT_NAME(c.default_object_id) AS defaultName
    FROM sys.columns c JOIN sys.tables t ON t.object_id = c.object_id
    JOIN sys.types ty ON ty.user_type_id = c.user_type_id
    WHERE t.name IN ('Customers', 'Policies', 'PolicyDailyCounters')
    ORDER BY t.name, c.column_id;

    SELECT t.name AS tableName, i.name AS indexName, i.type_desc AS kind, i.is_unique AS isUnique,
           i.is_primary_key AS isPrimaryKey, i.has_filter AS hasFilter, i.filter_definition AS filter,
           STRING_AGG(c.name, ',') WITHIN GROUP (ORDER BY ic.key_ordinal) AS columns
    FROM sys.indexes i JOIN sys.tables t ON t.object_id = i.object_id
    JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    WHERE t.name IN ('Customers', 'Policies', 'PolicyDailyCounters')
    GROUP BY t.name, i.name, i.type_desc, i.is_unique, i.is_primary_key, i.has_filter, i.filter_definition
    ORDER BY t.name, i.name;

    SELECT fk.name, OBJECT_NAME(fk.parent_object_id) AS tableName, OBJECT_NAME(fk.referenced_object_id) AS referenced,
           fk.delete_referential_action_desc AS onDelete, fk.update_referential_action_desc AS onUpdate
    FROM sys.foreign_keys fk ORDER BY fk.name;

    SELECT name FROM sys.tables ORDER BY name;`);
  const recordsets: unknown = result.recordsets;
  if (!Array.isArray(recordsets)) throw new Error('Expected one recordset per statement.');
  return recordsets.map((recordset: unknown[]) => [...recordset]);
}

async function dropTables(db: sql.ConnectionPool) {
  await db.request().batch('DROP TABLE IF EXISTS Policies; DROP TABLE IF EXISTS PolicyDailyCounters; DROP TABLE IF EXISTS Customers;');
}

describe('schema', () => {
  it('is identical to the one the EF Core migration creates', async () => {
    const efScript = await readFile(new URL('fixtures/ef-initial-create.sql', import.meta.url), 'utf8');
    await dropTables(db);
    for (const batch of efScript.split(/^GO$/m).filter((part) => part.trim() !== '')) {
      await db.request().batch(batch);
    }
    const fromEf = await describeSchema(db);

    await dropTables(db);
    await applySchema(db);
    const fromNode = await describeSchema(db);

    expect(fromNode).toEqual(fromEf);
    expect(fromNode[3]).toEqual([{ name: 'Customers' }, { name: 'Policies' }, { name: 'PolicyDailyCounters' }]);
  });

  it('converges when run again, and after a crash left objects missing', async () => {
    const before = await describeSchema(db);
    await migrate(testDbConfig());
    expect(await describeSchema(db)).toEqual(before);

    await db.request().batch('DROP INDEX IX_Policies_Status ON Policies; DROP INDEX IX_Customers_Email ON Customers;');
    await migrate(testDbConfig());
    expect(await describeSchema(db)).toEqual(before);
  });
});
