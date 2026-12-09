export function formatBaht(amount: number): string {
  return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(amount);
}

export function maskNationalId(nationalId: string): string {
  const digits = (nationalId || '').replace(/\D/g, '');
  if (digits.length !== 13) return nationalId;
  return `${digits[0]}-${digits.slice(1, 5)}-xxxxx-xx-${digits[12]}`;
}
