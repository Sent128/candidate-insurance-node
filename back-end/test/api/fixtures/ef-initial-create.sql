-- Output of `dotnet ef migrations script` for 20261124154058_InitialCreate (EF Core 8.0.34),
-- with the __EFMigrationsHistory statements and the transaction wrapper removed.
CREATE TABLE [Customers] (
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
);
GO

CREATE TABLE [PolicyDailyCounters] (
    [DateKey] nvarchar(450) NOT NULL,
    [LastNumber] int NOT NULL,
    [RowVersion] rowversion NOT NULL,
    CONSTRAINT [PK_PolicyDailyCounters] PRIMARY KEY ([DateKey])
);
GO

CREATE TABLE [Policies] (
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
);
GO

CREATE UNIQUE INDEX [IX_Customers_Email] ON [Customers] ([Email]) WHERE [IsDeleted] = 0;
GO

CREATE UNIQUE INDEX [IX_Customers_NationalId] ON [Customers] ([NationalId]) WHERE [IsDeleted] = 0;
GO

CREATE INDEX [IX_Policies_CustomerId] ON [Policies] ([CustomerId]);
GO

CREATE UNIQUE INDEX [IX_Policies_PolicyNumber] ON [Policies] ([PolicyNumber]);
GO

CREATE INDEX [IX_Policies_ProductType] ON [Policies] ([ProductType]);
GO

CREATE INDEX [IX_Policies_Status] ON [Policies] ([Status]);
GO

CREATE UNIQUE INDEX [IX_PolicyDailyCounters_DateKey] ON [PolicyDailyCounters] ([DateKey]);
GO
