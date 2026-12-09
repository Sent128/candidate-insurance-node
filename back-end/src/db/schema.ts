import sql from 'mssql';
import { connect, type DbConfig } from './pool.js';

// The EF Core migration 20261124154058_InitialCreate, one guarded statement per object, so a
// rerun or a run after a crash at any statement creates only what is missing.
const table = (name: string, ddl: string) => `IF OBJECT_ID(N'[dbo].[${name}]', N'U') IS NULL\n${ddl}`;
const index = (name: string, tableName: string, ddl: string) =>
  `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'${name}' AND object_id = OBJECT_ID(N'[dbo].[${tableName}]'))\n${ddl}`;

const STATEMENTS = [
  table(
    'Customers',
    `CREATE TABLE [Customers] (
    [Id] uniqueidentifier NOT NULL,
    [NationalId] nvarchar(13) NOT NULL,
    [FirstName] nvarchar(100) NOT NULL,
    [LastName] nvarchar(100) NOT NULL,
    [DateOfBirth] date NOT NULL,
    [Email] nvarchar(200) NOT NULL,
    [Phone] nvarchar(20) NULL,
    [CreatedAt] datetime2 NOT NULL,
    [UpdatedAt] datetime2 NULL,
    [IsDeleted] bit NOT NULL,
    CONSTRAINT [PK_Customers] PRIMARY KEY ([Id])
);`,
  ),
  table(
    'PolicyDailyCounters',
    `CREATE TABLE [PolicyDailyCounters] (
    [DateKey] nvarchar(450) NOT NULL,
    [LastNumber] int NOT NULL,
    [RowVersion] rowversion NOT NULL,
    CONSTRAINT [PK_PolicyDailyCounters] PRIMARY KEY ([DateKey])
);`,
  ),
  table(
    'Policies',
    `CREATE TABLE [Policies] (
    [Id] uniqueidentifier NOT NULL,
    [PolicyNumber] nvarchar(30) NOT NULL,
    [CustomerId] uniqueidentifier NOT NULL,
    [ProductType] int NOT NULL,
    [SumInsured] decimal(18,2) NOT NULL,
    [Premium] decimal(18,2) NOT NULL,
    [StartDate] datetime2 NOT NULL,
    [EndDate] datetime2 NOT NULL,
    [Status] int NOT NULL,
    [CancelReason] nvarchar(500) NULL,
    [RowVersion] rowversion NOT NULL,
    [CreatedAt] datetime2 NOT NULL,
    [UpdatedAt] datetime2 NULL,
    [IsDeleted] bit NOT NULL,
    CONSTRAINT [PK_Policies] PRIMARY KEY ([Id]),
    CONSTRAINT [FK_Policies_Customers_CustomerId] FOREIGN KEY ([CustomerId]) REFERENCES [Customers] ([Id]) ON DELETE NO ACTION
);`,
  ),
  index(
    'IX_Customers_Email',
    'Customers',
    'CREATE UNIQUE INDEX [IX_Customers_Email] ON [Customers] ([Email]) WHERE [IsDeleted] = 0;',
  ),
  index(
    'IX_Customers_NationalId',
    'Customers',
    'CREATE UNIQUE INDEX [IX_Customers_NationalId] ON [Customers] ([NationalId]) WHERE [IsDeleted] = 0;',
  ),
  index('IX_Policies_CustomerId', 'Policies', 'CREATE INDEX [IX_Policies_CustomerId] ON [Policies] ([CustomerId]);'),
  index(
    'IX_Policies_PolicyNumber',
    'Policies',
    'CREATE UNIQUE INDEX [IX_Policies_PolicyNumber] ON [Policies] ([PolicyNumber]);',
  ),
  index('IX_Policies_ProductType', 'Policies', 'CREATE INDEX [IX_Policies_ProductType] ON [Policies] ([ProductType]);'),
  index('IX_Policies_Status', 'Policies', 'CREATE INDEX [IX_Policies_Status] ON [Policies] ([Status]);'),
  index(
    'IX_PolicyDailyCounters_DateKey',
    'PolicyDailyCounters',
    'CREATE UNIQUE INDEX [IX_PolicyDailyCounters_DateKey] ON [PolicyDailyCounters] ([DateKey]);',
  ),
];

// Another process got there between our existence check and the CREATE: the object exists.
const ALREADY_EXISTS = new Set<number | undefined>([1801, 2714, 1913]);

async function runIdempotent(pool: sql.ConnectionPool, statement: (request: sql.Request) => Promise<unknown>) {
  try {
    await statement(pool.request());
  } catch (err) {
    if (!(err instanceof sql.RequestError && ALREADY_EXISTS.has(err.number))) throw err;
  }
}

export async function ensureDatabase(config: DbConfig): Promise<void> {
  const master = await connect({ ...config, database: 'master' });
  try {
    await runIdempotent(master, (request) =>
      request
        .input('name', sql.NVarChar(128), config.database)
        .query(
          "IF DB_ID(@name) IS NULL BEGIN DECLARE @ddl nvarchar(max) = N'CREATE DATABASE ' + QUOTENAME(@name); EXEC (@ddl); END",
        ),
    );
  } finally {
    await master.close();
  }
}

export async function applySchema(pool: sql.ConnectionPool): Promise<void> {
  for (const statement of STATEMENTS) await runIdempotent(pool, (request) => request.batch(statement));
}

/** Creates the database if it is missing, then applies the schema. Safe to run any number of times. */
export async function migrate(config: DbConfig): Promise<void> {
  await ensureDatabase(config);
  const pool = await connect(config);
  try {
    await applySchema(pool);
  } finally {
    await pool.close();
  }
}
