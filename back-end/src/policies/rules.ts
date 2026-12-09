// Tuple order is the int that SQL Server stores (EF Core maps enums to int).
export const PRODUCT_TYPES = ['Life', 'Health', 'Motor', 'Travel'] as const;
export const POLICY_STATUSES = ['Draft', 'Active', 'Cancelled', 'Expired'] as const;

export type ProductType = (typeof PRODUCT_TYPES)[number];
export type PolicyStatus = (typeof POLICY_STATUSES)[number];

export type FieldErrors = Record<string, string[]>;

export const TRANSITIONS: Record<PolicyStatus, readonly PolicyStatus[]> = {
  Draft: ['Active', 'Cancelled'],
  Active: ['Cancelled', 'Expired'],
  Cancelled: [],
  Expired: [],
};

export function canTransition(from: PolicyStatus, to: PolicyStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Terms can be changed, and the policy deleted, only while it is a Draft. */
export function isEditable(status: PolicyStatus): boolean {
  return status === 'Draft';
}

export interface Terms {
  productType: ProductType;
  sumInsured: number;
  premium: number;
  startDate: Date;
  endDate: Date;
}

const MAX_COVERAGE: Record<ProductType, { years: number; message: string }> = {
  Life: { years: 30, message: 'Life policy coverage must not exceed 30 years.' },
  Health: { years: 1, message: 'Policy coverage must not exceed 1 year.' },
  Motor: { years: 1, message: 'Policy coverage must not exceed 1 year.' },
  Travel: { years: 1, message: 'Policy coverage must not exceed 1 year.' },
};

const AGE_RANGE: Record<ProductType, { min: number; max: number }> = {
  Life: { min: 18, max: 70 },
  Health: { min: 18, max: 70 },
  Motor: { min: 18, max: 70 },
  Travel: { min: 1, max: 80 },
};

export function termErrors(terms: Terms): FieldErrors {
  const errors: FieldErrors = {};
  const add = (field: string, message: string) => {
    (errors[field] ??= []).push(message);
  };
  if (!(terms.sumInsured > 0)) add('sumInsured', 'SumInsured must be greater than 0.');
  if (!(terms.premium > 0)) add('premium', 'Premium must be greater than 0.');
  if (terms.premium > terms.sumInsured) add('premium', 'Premium must not exceed sumInsured.');
  const coverage = MAX_COVERAGE[terms.productType];
  if (terms.endDate.getTime() <= terms.startDate.getTime()) {
    add('endDate', 'EndDate must be greater than StartDate.');
  } else if (terms.endDate.getTime() > addYearsUtc(terms.startDate, coverage.years).getTime()) {
    add('endDate', coverage.message);
  }
  return errors;
}

export function ageErrors(terms: Pick<Terms, 'productType' | 'startDate'>, dateOfBirth: string): FieldErrors {
  const { min, max } = AGE_RANGE[terms.productType];
  const age = ageAt(dateOfBirth, terms.startDate);
  return age < min || age > max ? { dateOfBirth: [`Age at startDate must be between ${min} and ${max}.`] } : {};
}

/** Whole years from a 'YYYY-MM-DD' birth date to the UTC calendar date of `at`. */
export function ageAt(dateOfBirth: string, at: Date): number {
  const dob = utcDate(dateOfBirth);
  const atDay = utcDate(isoDateOf(at));
  let age = atDay.getUTCFullYear() - dob.getUTCFullYear();
  // Same clamp as .NET's `atDate < dob.AddYears(age)`, so a Feb 29 birthday counts on Feb 28.
  if (atDay.getTime() < addYearsUtc(dob, age).getTime()) age--;
  return age;
}

/** .NET DateTime.AddYears: Feb 29 becomes Feb 28 when the target year is not a leap year. */
export function addYearsUtc(date: Date, years: number): Date {
  const year = date.getUTCFullYear() + years;
  const month = date.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const result = new Date(date);
  result.setUTCFullYear(year, month, Math.min(date.getUTCDate(), lastDay));
  return result;
}

export function isoDateOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}
