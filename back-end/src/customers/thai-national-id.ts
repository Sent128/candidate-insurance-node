/** Check digit for the first 12 digits: (11 - sum(d[i] * (13 - i)) % 11) % 10. */
export function thaiIdCheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += (first12.charCodeAt(i) - 48) * (13 - i);
  return (11 - (sum % 11)) % 10;
}

export function isValidThaiNationalId(id: string): boolean {
  return /^\d{13}$/.test(id) && thaiIdCheckDigit(id) === id.charCodeAt(12) - 48;
}

export function withCheckDigit(first12: string): string {
  return `${first12}${thaiIdCheckDigit(first12)}`;
}
