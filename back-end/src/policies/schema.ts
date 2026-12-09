import { z } from 'zod';
import { customerIdSchema, type CustomerId } from '../customers/schema.js';
import {
  enumName,
  enumQuery,
  guid,
  jsonObject,
  guidQuery,
  listQueryShape,
  maxLength,
  required,
  typeError,
} from '../http/parse.js';
import { POLICY_STATUSES, PRODUCT_TYPES, termErrors, type PolicyStatus, type ProductType } from './rules.js';

export const policyIdSchema = guid().brand<'PolicyId'>();
export type PolicyId = z.output<typeof policyIdSchema>;

export interface Policy {
  id: PolicyId;
  customerId: CustomerId;
  policyNumber: string;
  productType: ProductType;
  sumInsured: number;
  premium: number;
  startDate: Date;
  endDate: Date;
  status: PolicyStatus;
  cancelReason: string | null;
  rowVersion: Buffer;
  createdAt: Date;
  updatedAt: Date | null;
  isDeleted: boolean;
}

function intEnum<const T extends readonly string[]>(values: T) {
  return z.number().transform((n, ctx) => {
    const value: T[number] | undefined = values[n];
    if (value !== undefined) return value;
    ctx.issues.push({ code: 'custom', input: n, message: `No enum value for ${n}.` });
    return z.NEVER;
  });
}

export const policyRowSchema = z
  .object({
    Id: policyIdSchema,
    CustomerId: customerIdSchema,
    PolicyNumber: z.string(),
    ProductType: intEnum(PRODUCT_TYPES),
    SumInsured: z.number(),
    Premium: z.number(),
    StartDate: z.date(),
    EndDate: z.date(),
    Status: intEnum(POLICY_STATUSES),
    CancelReason: z.string().nullable(),
    RowVersion: z.instanceof(Buffer),
    CreatedAt: z.date(),
    UpdatedAt: z.date().nullable(),
    IsDeleted: z.boolean(),
  })
  .transform(
    (row): Policy => ({
      id: row.Id,
      customerId: row.CustomerId,
      policyNumber: row.PolicyNumber,
      productType: row.ProductType,
      sumInsured: row.SumInsured,
      premium: row.Premium,
      startDate: row.StartDate,
      endDate: row.EndDate,
      status: row.Status,
      cancelReason: row.CancelReason,
      rowVersion: row.RowVersion,
      createdAt: row.CreatedAt,
      updatedAt: row.UpdatedAt,
      isDeleted: row.IsDeleted,
    }),
  );

export function toPolicyResponse(policy: Policy) {
  return {
    id: policy.id,
    customerId: policy.customerId,
    policyNumber: policy.policyNumber,
    productType: policy.productType,
    sumInsured: policy.sumInsured,
    premium: policy.premium,
    startDate: policy.startDate.toISOString(),
    endDate: policy.endDate.toISOString(),
    status: policy.status,
    cancelReason: policy.cancelReason,
    rowVersion: policy.rowVersion.toString('base64'),
  };
}

const INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,7}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;

/**
 * An ISO-8601 date or date-time. An offset or Z names the instant; without one the value is
 * read as UTC. `new Date('2026-01-01T10:00')` would read it as server-local time.
 */
export function parseInstant(value: string): Date | null {
  const match = INSTANT.exec(value);
  if (!match) return null;
  const [, year, month, day, hour = '00', minute = '00', second = '00', fraction = '', offset = 'Z'] = match;
  const local = `${year}-${month}-${day}T${hour}:${minute}:${second}.${fraction.padEnd(3, '0').slice(0, 3)}`;
  const date = new Date(`${local}${offset}`);
  if (Number.isNaN(date.getTime())) return null;
  // Date accepts 2026-02-30 and rolls it over to March; a calendar round trip rejects it.
  const asWritten = new Date(`${local}Z`);
  return asWritten.toISOString().slice(0, 19) === local.slice(0, 19) ? date : null;
}

const instant = (label: string) =>
  z.string(typeError(label, 'a string')).transform((value, ctx) => {
    const date = parseInstant(value);
    if (date !== null) return date;
    const message = value.trim() === '' ? required(label) : `'${label}' must be an ISO-8601 date or date-time.`;
    ctx.issues.push({ code: 'custom', input: value, message });
    return z.NEVER;
  }).meta({ description: 'ISO-8601 date or date-time. Without an offset it is read as UTC.' });

// decimal(18,2) holds 16 integer digits. The lower bound is the term rule `> 0`.
const DECIMAL_18_2_LIMIT = 1e16;

const money = (label: string) =>
  z
    .number(typeError(label, 'a number'))
    .refine((value) => value < DECIMAL_18_2_LIMIT, `'${label}' must be less than 10000000000000000.`);

const TERM_FIELDS = new Set(['productType', 'sumInsured', 'premium', 'startDate', 'endDate']);

const NIL_GUID = '00000000-0000-0000-0000-000000000000';

export const policyBodySchema = z
  .object(
    {
      customerId: guid({
        error: (issue) =>
          issue.input === undefined || issue.input === null || issue.input === ''
            ? required('Customer Id')
            : "'Customer Id' must be a valid GUID.",
      })
        .refine((id) => id !== NIL_GUID, required('Customer Id'))
        .brand<'CustomerId'>(),
      productType: enumName(PRODUCT_TYPES, (input) =>
        input === undefined || input === null || input === ''
          ? required('Product Type')
          : `'Product Type' must be one of ${PRODUCT_TYPES.join(', ')}.`,
      ).meta({ enum: PRODUCT_TYPES }),
      startDate: instant('Start Date'),
      endDate: instant('End Date'),
      sumInsured: money('Sum Insured'),
      premium: money('Premium'),
    },
    jsonObject,
  )
  .superRefine(
    (terms, ctx) => {
      for (const [field, messages] of Object.entries(termErrors(terms))) {
        for (const message of messages) ctx.addIssue({ code: 'custom', path: [field], message });
      }
    },
    // Term rules need the body and every term field parsed; whatever failed reports its own issue.
    {
      when: (payload) =>
        payload.issues.every((issue) => issue.path?.[0] !== undefined && !TERM_FIELDS.has(String(issue.path[0]))),
    },
  );

export type PolicyInput = z.output<typeof policyBodySchema>;

export const cancelBodySchema = z.object(
  {
    reason: z
      .string({ error: 'Cancel reason is required.' })
      .refine((reason) => reason.trim() !== '', 'Cancel reason is required.')
      .max(500, maxLength('Reason', 500)),
  },
  jsonObject,
);

export const policyListQuerySchema = z.object({
  ...listQueryShape,
  customerId: guidQuery('CustomerId'),
  productType: enumQuery(PRODUCT_TYPES, 'ProductType'),
  status: enumQuery(POLICY_STATUSES, 'Status'),
});
export type PolicyListQuery = z.output<typeof policyListQuerySchema>;

export const POLICY_NOT_FOUND = 'Policy not found.';
