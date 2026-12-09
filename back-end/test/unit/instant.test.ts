import { describe, expect, it } from 'vitest';
import { parseInstant } from '../../src/policies/schema.js';

describe('parseInstant', () => {
  it.each([
    ['2026-03-01', '2026-03-01T00:00:00.000Z'],
    ['2026-03-01T10:15', '2026-03-01T10:15:00.000Z'],
    ['2026-03-01T10:15:30', '2026-03-01T10:15:30.000Z'],
    ['2026-03-01T10:15:30.1234567', '2026-03-01T10:15:30.123Z'],
    ['2026-03-01T10:15:30Z', '2026-03-01T10:15:30.000Z'],
    ['2026-03-01T10:15:30.500Z', '2026-03-01T10:15:30.500Z'],
    ['2026-03-01T07:00:00+07:00', '2026-03-01T00:00:00.000Z'],
    ['2026-02-28T22:00:00-05:00', '2026-03-01T03:00:00.000Z'],
  ])('reads %s as %s (no offset means UTC)', (input, expected) => {
    expect(parseInstant(input)?.toISOString()).toBe(expected);
  });

  it.each(['', '2026-02-30', '2026-13-01', '2026-03-01T24:00', '2026-03-01T10:60', '2026-03-01 10:15', '01/03/2026', '2026-03-01Z', 'tomorrow'])(
    'rejects %s',
    (input) => {
      expect(parseInstant(input)).toBeNull();
    },
  );
});
