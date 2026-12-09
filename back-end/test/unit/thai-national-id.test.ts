import { describe, expect, it } from 'vitest';
import { isValidThaiNationalId, withCheckDigit } from '../../src/customers/thai-national-id.js';

// 110370207123?: sum = 1*13 + 1*12 + 0*11 + 3*10 + 7*9 + 0*8 + 2*7 + 0*6 + 7*5 + 1*4 + 2*3 + 3*2 = 183,
// 183 % 11 = 7, (11 - 7) % 10 = 4.
const VALID = '1103702071234';

describe('Thai national ID checksum', () => {
  it('accepts an ID whose 13th digit is the checksum', () => {
    expect(isValidThaiNationalId(VALID)).toBe(true);
  });

  it.each(['1103702071230', '1103702071233', '1103702071239'])('rejects a wrong check digit: %s', (id) => {
    expect(isValidThaiNationalId(id)).toBe(false);
  });

  it.each(['110370207123', '11037020712333', ''])('rejects a wrong length: "%s"', (id) => {
    expect(isValidThaiNationalId(id)).toBe(false);
  });

  it.each(['110370207123A', 'a103702071234', '1103702 71234'])('rejects letters and spaces: %s', (id) => {
    expect(isValidThaiNationalId(id)).toBe(false);
  });

  it('wraps a check value of 10 or 11 to one digit', () => {
    // sum 0: (11 - 0) % 10 = 1. sum 6*2 = 12, 12 % 11 = 1: (11 - 1) % 10 = 0.
    expect(withCheckDigit('000000000000')).toBe('0000000000001');
    expect(withCheckDigit('000000000006')).toBe('0000000000060');
  });
});
