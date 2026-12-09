import { z } from 'zod';
import { guid, jsonObject, listQueryShape, maxLength, requiredText, typeError } from '../http/parse.js';
import { isoDateOf, utcDate } from '../policies/rules.js';
import { isValidThaiNationalId } from './thai-national-id.js';

export const customerIdSchema = guid().brand<'CustomerId'>();
export type CustomerId = z.output<typeof customerIdSchema>;

export interface Customer {
  id: CustomerId;
  nationalId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  email: string;
  phone: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  isDeleted: boolean;
}

export const customerRowSchema = z
  .object({
    Id: customerIdSchema,
    NationalId: z.string(),
    FirstName: z.string(),
    LastName: z.string(),
    DateOfBirth: z.date(),
    Email: z.string(),
    Phone: z.string().nullable(),
    CreatedAt: z.date(),
    UpdatedAt: z.date().nullable(),
    IsDeleted: z.boolean(),
  })
  .transform(
    (row): Customer => ({
      id: row.Id,
      nationalId: row.NationalId,
      firstName: row.FirstName,
      lastName: row.LastName,
      dateOfBirth: isoDateOf(row.DateOfBirth),
      email: row.Email,
      phone: row.Phone,
      createdAt: row.CreatedAt,
      updatedAt: row.UpdatedAt,
      isDeleted: row.IsDeleted,
    }),
  );

const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && isoDateOf(utcDate(value)) === value;

// FluentValidation's EmailAddress rule: one '@', neither first nor last. Rows the .NET API
// accepted must stay editable here.
const isEmailAddress = (value: string) => {
  const at = value.indexOf('@');
  return at > 0 && at < value.length - 1 && at === value.lastIndexOf('@');
};

/** `today` is the clock's UTC date, 'YYYY-MM-DD'. */
export function customerBodySchema(today: string) {
  return z.object(
    {
    nationalId: requiredText('National Id')
      .refine((id) => id.trim() === '' || id.length === 13, 'NationalId must be 13 digits.')
      .refine((id) => id.trim() === '' || /^\d*$/.test(id), 'NationalId must contain only digits.')
      .refine((id) => !/^\d{13}$/.test(id) || isValidThaiNationalId(id), 'NationalId checksum is invalid.'),
    firstName: requiredText('First Name').max(100, maxLength('First Name', 100)),
    lastName: requiredText('Last Name').max(100, maxLength('Last Name', 100)),
    dateOfBirth: requiredText('Date Of Birth')
      .refine(
        (dob) => dob.trim() === '' || isIsoDate(dob),
        'DateOfBirth must be a valid date in YYYY-MM-DD format.',
      )
      .refine((dob) => !isIsoDate(dob) || dob <= today, 'DateOfBirth must not be in the future.')
      .meta({ format: 'date' }),
    email: requiredText('Email')
      .refine((email) => email.trim() === '' || isEmailAddress(email), "'Email' is not a valid email address.")
      .max(200, maxLength('Email', 200)),
    phone: z
      .string(typeError('Phone', 'a string'))
      .nullish()
      .transform((phone) => (phone == null || phone.trim() === '' ? null : phone))
      .refine((phone) => phone === null || /^\d{9,10}$/.test(phone), "'Phone' is not in the correct format."),
    },
    jsonObject,
  );
}

export type CustomerInput = z.output<ReturnType<typeof customerBodySchema>>;

export const customerListQuerySchema = z.object(listQueryShape);
export type CustomerListQuery = z.output<typeof customerListQuerySchema>;

export const CUSTOMER_NOT_FOUND = 'Customer not found';
