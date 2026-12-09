import { describe, expect, it } from 'vitest';
import {
  addYearsUtc,
  ageAt,
  ageErrors,
  canTransition,
  POLICY_STATUSES,
  termErrors,
  type PolicyStatus,
  type Terms,
} from '../../src/policies/rules.js';

const at = (iso: string) => new Date(iso);

describe('ageAt', () => {
  it('counts the year on the exact birthday', () => {
    expect(ageAt('2000-06-15', at('2018-06-15T00:00:00Z'))).toBe(18);
  });

  it('does not count the year on the day before the birthday', () => {
    expect(ageAt('2000-06-15', at('2018-06-14T23:59:59Z'))).toBe(17);
  });

  it('counts a Feb 29 birthday on Feb 28 of a non-leap year, like .NET AddYears', () => {
    expect(ageAt('2000-02-29', at('2018-02-28T00:00:00Z'))).toBe(18);
    expect(ageAt('2000-02-29', at('2018-02-27T00:00:00Z'))).toBe(17);
  });

  it('uses the UTC calendar date of the instant', () => {
    // 2018-06-14T20:00:00-05:00 is June 15 in UTC.
    expect(ageAt('2000-06-15', at('2018-06-14T20:00:00-05:00'))).toBe(18);
  });
});

describe('addYearsUtc', () => {
  it('clamps Feb 29 to Feb 28 in a non-leap year and keeps the time of day', () => {
    expect(addYearsUtc(at('2024-02-29T10:30:00Z'), 1).toISOString()).toBe('2025-02-28T10:30:00.000Z');
    expect(addYearsUtc(at('2024-02-29T10:30:00Z'), 4).toISOString()).toBe('2028-02-29T10:30:00.000Z');
  });
});

describe('age range', () => {
  it.each([
    ['Health', '2008-01-01', []],
    ['Health', '2008-01-02', ['Age at startDate must be between 18 and 70.']],
    ['Health', '1955-01-02', []],
    ['Health', '1955-01-01', ['Age at startDate must be between 18 and 70.']],
    ['Travel', '2025-01-01', []],
    ['Travel', '2025-01-02', ['Age at startDate must be between 1 and 80.']],
    ['Travel', '1945-01-02', []],
    ['Travel', '1945-01-01', ['Age at startDate must be between 1 and 80.']],
  ] as const)('%s, born %s, starting 2026-01-01', (productType, dateOfBirth, expected) => {
    const errors = ageErrors({ productType, startDate: at('2026-01-01T00:00:00Z') }, dateOfBirth);
    expect(errors.dateOfBirth ?? []).toEqual(expected);
  });
});

describe('termErrors', () => {
  const terms = (overrides: Partial<Terms> = {}): Terms => ({
    productType: 'Health',
    sumInsured: 100000,
    premium: 1000,
    startDate: at('2026-01-01T00:00:00Z'),
    endDate: at('2026-12-31T00:00:00Z'),
    ...overrides,
  });

  it('accepts valid terms', () => {
    expect(termErrors(terms())).toEqual({});
  });

  it('accepts a premium equal to the sum insured and rejects one above it', () => {
    expect(termErrors(terms({ premium: 100000 }))).toEqual({});
    expect(termErrors(terms({ premium: 100000.01 }))).toEqual({ premium: ['Premium must not exceed sumInsured.'] });
  });

  it('reports every failing rule on sumInsured and premium', () => {
    expect(termErrors(terms({ sumInsured: -1, premium: 0 }))).toEqual({
      sumInsured: ['SumInsured must be greater than 0.'],
      premium: ['Premium must be greater than 0.', 'Premium must not exceed sumInsured.'],
    });
  });

  it('requires endDate after startDate', () => {
    const startDate = at('2026-01-01T00:00:00Z');
    expect(termErrors(terms({ startDate, endDate: startDate }))).toEqual({
      endDate: ['EndDate must be greater than StartDate.'],
    });
  });

  it('allows exactly one year of coverage and rejects one millisecond more', () => {
    expect(termErrors(terms({ endDate: at('2027-01-01T00:00:00.000Z') }))).toEqual({});
    expect(termErrors(terms({ endDate: at('2027-01-01T00:00:00.001Z') }))).toEqual({
      endDate: ['Policy coverage must not exceed 1 year.'],
    });
  });

  it('allows exactly thirty years of Life coverage and rejects one millisecond more', () => {
    const life = { productType: 'Life' as const };
    expect(termErrors(terms({ ...life, endDate: at('2056-01-01T00:00:00.000Z') }))).toEqual({});
    expect(termErrors(terms({ ...life, endDate: at('2056-01-01T00:00:00.001Z') }))).toEqual({
      endDate: ['Life policy coverage must not exceed 30 years.'],
    });
  });

  it('measures one year from Feb 29 to Feb 28', () => {
    const startDate = at('2028-02-29T00:00:00Z');
    expect(termErrors(terms({ startDate, endDate: at('2029-02-28T00:00:00Z') }))).toEqual({});
    expect(termErrors(terms({ startDate, endDate: at('2029-03-01T00:00:00Z') }))).toEqual({
      endDate: ['Policy coverage must not exceed 1 year.'],
    });
  });
});

describe('transition table', () => {
  const allowed: [PolicyStatus, PolicyStatus][] = [
    ['Draft', 'Active'],
    ['Draft', 'Cancelled'],
    ['Active', 'Cancelled'],
    ['Active', 'Expired'],
  ];
  const isAllowed = (from: PolicyStatus, to: PolicyStatus) =>
    allowed.some(([f, t]) => f === from && t === to);
  const everyPair = POLICY_STATUSES.flatMap((from) =>
    POLICY_STATUSES.map((to) => [from, to, isAllowed(from, to)] as const),
  );

  it.each(everyPair)('%s -> %s allowed: %s', (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected);
  });
});
