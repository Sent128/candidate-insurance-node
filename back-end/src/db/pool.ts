import sql from 'mssql';

/** A pool or an open transaction: anything a repo function can run a request on. */
export type Db = sql.ConnectionPool | sql.Transaction;

export type DbConfig = sql.config & { database: string };

/** Parses an ADO.NET connection string, the format the .NET API used. */
export function parseConnectionString(connectionString: string): DbConfig {
  const config = sql.ConnectionPool.parseConnectionString(connectionString);
  if (!config.database) throw new Error('The connection string must name a Database.');
  // Rows hold UTC instants; tedious must read and write datetime2 as UTC.
  return { ...config, database: config.database, options: { ...config.options, useUTC: true } };
}

export async function connect(config: DbConfig): Promise<sql.ConnectionPool> {
  return new sql.ConnectionPool(config).connect();
}

const UNIQUE_KEY_ERRORS = new Set<number | undefined>([2601, 2627]);

export function isUniqueViolation(err: unknown, indexName: string): boolean {
  return (
    err instanceof sql.RequestError &&
    UNIQUE_KEY_ERRORS.has(err.number) &&
    err.message.includes(indexName)
  );
}

/** A LIKE pattern for "contains", escaping wildcards the way EscapeLikePatternExtensions.cs does. */
export function containsPattern(keyword: string): string {
  return `%${keyword.replace(/[[%_]/g, '[$&]')}%`;
}
