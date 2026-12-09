import type { Express } from 'express';
import type sql from 'mssql';
import { pino } from 'pino';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import { createApp, type AppOptions } from '../../src/app.js';
import { withCheckDigit } from '../../src/customers/thai-national-id.js';
import { connect } from '../../src/db/pool.js';
import { testDbConfig } from './db-config.js';

export async function emptyTables(db: sql.ConnectionPool): Promise<void> {
  await db.request().batch('DELETE FROM Policies; DELETE FROM Customers; DELETE FROM PolicyDailyCounters;');
}

/** 10:00 Bangkok on 2026-12-09, 03:00 UTC. */
export const NOW = '2026-12-09T03:00:00.000Z';

/**
 * Registers hooks that connect to the test database, build the app on a clock the test can
 * move, and empty every table before each test.
 */
export function useTestApp(options: Omit<AppOptions, 'db' | 'clock'> = {}) {
  let db: sql.ConnectionPool | undefined;
  let app: Express | undefined;
  const clock = { now: new Date(NOW) };

  beforeAll(async () => {
    db = await connect(testDbConfig());
    app = createApp({ db, clock: () => new Date(clock.now), logger: pino({ level: 'silent' }), ...options });
  });
  afterAll(async () => {
    await db?.close();
  });
  beforeEach(async () => {
    clock.now = new Date(NOW);
    if (db) await emptyTables(db);
  });

  return {
    clock,
    get db() {
      if (!db) throw new Error('The test database is not connected yet.');
      return db;
    },
    get api() {
      if (!app) throw new Error('The app is not built yet.');
      return request(app);
    },
  };
}

let sequence = 0;

/** A valid customer body with a unique national ID and email. */
export function customerBody(overrides: Record<string, unknown> = {}) {
  sequence++;
  return {
    nationalId: withCheckDigit(String(300000000000 + sequence)),
    firstName: `Ann${sequence}`,
    lastName: 'Lee',
    dateOfBirth: '1990-05-20',
    email: `ann${sequence}@example.com`,
    phone: '0812345678',
    ...overrides,
  };
}

export function policyBody(customerId: string, overrides: Record<string, unknown> = {}) {
  return {
    customerId,
    productType: 'Health',
    startDate: '2027-01-01T00:00:00Z',
    endDate: '2027-12-31T00:00:00Z',
    sumInsured: 500000,
    premium: 12000,
    ...overrides,
  };
}

export const TRACE_ID = /^00-[0-9a-f]{32}-[0-9a-f]{16}-00$/;
export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const PROBLEM_TYPES = {
  400: ['Validation failed', 'https://example.com/errors/validation'],
  404: ['Not Found', 'https://example.com/errors/not-found'],
  409: ['Conflict', 'https://example.com/errors/conflict'],
  500: ['Internal Server Error', 'https://example.com/errors/internal-server-error'],
} as const;

/** Asserts the whole ProblemDetails body, so a missing or extra key fails the test. */
export function expectProblem(
  res: Response,
  status: keyof typeof PROBLEM_TYPES,
  detail: string,
  errors: Record<string, string[]> | null = null,
) {
  const [title, type] = PROBLEM_TYPES[status];
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.body).toEqual({
    type,
    title,
    status,
    detail,
    instance: new URL(res.request.url).pathname,
    traceId: expect.stringMatching(TRACE_ID),
    errors,
  });
}

export const VALIDATION = 'One or more validation errors occurred.';
