import { parseConnectionString, type DbConfig } from '../../src/db/pool.js';

export function testDbConfig(): DbConfig {
  const password = process.env.MSSQL_SA_PASSWORD;
  const connectionString =
    process.env.TEST_DB_CONNECTION_STRING ??
    (password === undefined
      ? undefined
      : `Server=localhost,1433;Database=PolicyHubTest;User Id=sa;Password=${password};TrustServerCertificate=True;`);
  if (connectionString === undefined) {
    throw new Error('Set TEST_DB_CONNECTION_STRING, or MSSQL_SA_PASSWORD to use the local PolicyHubTest database.');
  }
  return parseConnectionString(connectionString);
}
