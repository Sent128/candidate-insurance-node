import { formatBaht, maskNationalId } from '@/lib/utils';

describe('utils', () => {
  it('formats amount as Thai Baht', () => {
    expect(formatBaht(1234.5)).toContain('1,234.50');
    expect(formatBaht(1234.5)).toContain('฿');
  });

  it('masks nationalId correctly', () => {
    expect(maskNationalId('1234567890123')).toBe('1-2345-xxxxx-xx-3');
  });

  it('returns original when nationalId is invalid length', () => {
    expect(maskNationalId('123')).toBe('123');
  });
});
