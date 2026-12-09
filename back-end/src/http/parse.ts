import { z } from 'zod';
import type { FieldErrors } from '../policies/rules.js';
import { notFound, validationError } from './problem.js';

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const messages = (errors[issue.path.map(String).join('.') || 'body'] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  throw validationError(errors);
}

/** A route id that is not a GUID names no entity, so it is a 404 like an unknown GUID. */
export function parseId<S extends z.ZodType>(schema: S, raw: unknown, notFoundDetail: string): z.output<S> {
  const result = schema.safeParse(raw);
  if (!result.success) throw notFound(notFoundDetail);
  return result.data;
}

// z.guid, not z.uuid: EF Core writes sequential GUIDs that fail the RFC version check.
export function guid(params?: Parameters<typeof z.guid>[0]) {
  return z.guid(params).transform((value) => value.toLowerCase());
}

// Messages follow FluentValidation's defaults, so clients see what the .NET API said.
export const required = (label: string) => `'${label}' must not be empty.`;

export const jsonObject = { error: 'Request body must be a JSON object.' };

export const typeError = (label: string, expected: string) => ({
  error: (issue: { input?: unknown }) =>
    issue.input === undefined || issue.input === null ? required(label) : `'${label}' must be ${expected}.`,
});

export const maxLength = (label: string, max: number) => ({
  error: (issue: { input?: unknown }) =>
    `The length of '${label}' must be ${max} characters or fewer. You entered ${String(issue.input).length} characters.`,
});

export function requiredText(label: string) {
  return z.string(typeError(label, 'a string')).refine((value) => value.trim() !== '', required(label));
}

/** Matches an enum name case-insensitively and yields the canonical name. */
export function enumName<const T extends readonly [string, ...string[]]>(values: T, message: (input: unknown) => string) {
  return z.string({ error: (issue) => message(issue.input) }).transform((input, ctx): T[number] => {
    const match = values.find((value) => value.toLowerCase() === input.toLowerCase());
    if (match !== undefined) return match;
    ctx.issues.push({ code: 'custom', input, message: message(input) });
    return z.NEVER;
  });
}

const notValidFor = (name: string) => (input: unknown) => `The value '${String(input)}' is not valid for ${name}.`;

/** A query value that is absent or empty means "not given", as with ASP.NET model binding. */
export function optionalQuery<S extends z.ZodType>(schema: S) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}

function int32Query(name: string) {
  return optionalQuery(
    z.string({ error: (issue) => notValidFor(name)(issue.input) }).transform((input, ctx) => {
      const value = Number(input.trim());
      if (/^[+-]?\d+$/.test(input.trim()) && value >= -2147483648 && value <= 2147483647) return value;
      ctx.issues.push({ code: 'custom', input, message: notValidFor(name)(input) });
      return z.NEVER;
    }),
  );
}

export const listQueryShape = {
  page: int32Query('Page')
    .refine((page) => page === undefined || page >= 0, 'Page must be greater than or equal to 1.')
    .transform((page) => (page === undefined || page === 0 ? 1 : page)),
  pageSize: int32Query('PageSize')
    .refine((size) => size === undefined || (size >= 0 && size <= 100), 'PageSize must be between 1 and 100.')
    .transform((size) => (size === undefined || size === 0 ? 20 : size)),
  search: optionalQuery(z.string({ error: (issue) => notValidFor('Search')(issue.input) })).transform(
    (search) => search?.trim() || null,
  ),
};

export function enumQuery<const T extends readonly [string, ...string[]]>(values: T, name: string) {
  return optionalQuery(enumName(values, notValidFor(name))).transform((value) => value ?? null);
}

export function guidQuery(name: string) {
  return optionalQuery(guid({ error: (issue) => notValidFor(name)(issue.input) })).transform(
    (value) => value ?? null,
  );
}

export interface Page {
  page: number;
  pageSize: number;
}

export function listResponse<T>(items: T[], { page, pageSize }: Page, totalItems: number) {
  return { items, page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize) };
}
