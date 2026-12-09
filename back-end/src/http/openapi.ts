import { z } from 'zod';
import { customerBodySchema } from '../customers/schema.js';
import { POLICY_STATUSES, PRODUCT_TYPES } from '../policies/rules.js';
import { cancelBodySchema, policyBodySchema } from '../policies/schema.js';

function requestSchema(schema: z.ZodType) {
  const jsonSchema = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
  delete jsonSchema.$schema;
  return jsonSchema;
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const string = { type: 'string' };
const nullableString = { type: ['string', 'null'] };
const dateTime = { type: 'string', format: 'date-time' };
const uuid = { type: 'string', format: 'uuid' };

const object = (properties: Record<string, object>) => ({
  type: 'object',
  required: Object.keys(properties),
  properties,
});

const list = (item: string) =>
  object({
    items: { type: 'array', items: ref(item) },
    page: { type: 'integer' },
    pageSize: { type: 'integer' },
    totalItems: { type: 'integer' },
    totalPages: { type: 'integer' },
  });

const json = (schema: object, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: ref('ProblemDetails') } },
});
const body = (name: string) => ({ required: true, content: { 'application/json': { schema: ref(name) } } });
const created = (name: string) => ({
  ...json(ref(name), 'Created'),
  headers: { Location: { schema: string, description: 'Path of the created resource' } },
});

const query = (name: string, schema: object, description: string) => ({ name, in: 'query', schema, description });
const listParameters = [
  query('page', { type: 'integer', minimum: 0, default: 1 }, '1-based page; 0 or empty means 1'),
  query('pageSize', { type: 'integer', minimum: 0, maximum: 100, default: 20 }, '0 or empty means 20'),
  query('search', string, 'Contains match, trimmed'),
];
const idParameter = { name: 'id', in: 'path', required: true, schema: uuid };

const entityPaths = (tag: string, name: string) => ({
  get: {
    tags: [tag],
    parameters: [idParameter],
    responses: { 200: json(ref(name), 'OK'), 404: problem('Not found') },
  },
  put: {
    tags: [tag],
    parameters: [idParameter],
    requestBody: body(`${name}Request`),
    responses: {
      200: json(ref(name), 'OK'),
      400: problem('Validation failed'),
      404: problem('Not found'),
      409: problem('Conflict'),
    },
  },
  delete: {
    tags: [tag],
    parameters: [idParameter],
    responses: { 204: { description: 'Deleted' }, 404: problem('Not found'), 409: problem('Conflict') },
  },
});

const transition = (summary: string, requestBody?: object) => ({
  post: {
    tags: ['Policies'],
    summary,
    parameters: [idParameter],
    ...(requestBody ? { requestBody } : {}),
    responses: {
      200: json(ref('Policy'), 'OK'),
      400: problem('Validation failed'),
      404: problem('Not found'),
      409: problem('Conflict'),
    },
  },
});

export function openApiDocument() {
  return {
    openapi: '3.1.0',
    info: { title: 'PolicyHub API', version: 'v1' },
    paths: {
      '/api/v1/customers': {
        get: {
          tags: ['Customers'],
          parameters: listParameters,
          responses: { 200: json(ref('CustomerList'), 'OK'), 400: problem('Validation failed') },
        },
        post: {
          tags: ['Customers'],
          requestBody: body('CustomerRequest'),
          responses: { 201: created('Customer'), 400: problem('Validation failed'), 409: problem('Conflict') },
        },
      },
      '/api/v1/customers/{id}': entityPaths('Customers', 'Customer'),
      '/api/v1/policies': {
        get: {
          tags: ['Policies'],
          parameters: [
            ...listParameters,
            query('customerId', uuid, 'Only this customer'),
            query('productType', { enum: PRODUCT_TYPES }, 'Case-insensitive'),
            query('status', { enum: POLICY_STATUSES }, 'Case-insensitive'),
          ],
          responses: { 200: json(ref('PolicyList'), 'OK'), 400: problem('Validation failed') },
        },
        post: {
          tags: ['Policies'],
          requestBody: body('PolicyRequest'),
          responses: {
            201: created('Policy'),
            400: problem('Validation failed'),
            404: problem('Customer not found'),
            409: problem('Conflict'),
          },
        },
      },
      '/api/v1/policies/{id}': entityPaths('Policies', 'Policy'),
      '/api/v1/policies/{id}/activate': transition('Draft to Active'),
      '/api/v1/policies/{id}/cancel': transition('Draft or Active to Cancelled', body('CancelRequest')),
    },
    components: {
      schemas: {
        CustomerRequest: requestSchema(customerBodySchema('9999-12-31')),
        PolicyRequest: requestSchema(policyBodySchema),
        CancelRequest: requestSchema(cancelBodySchema),
        Customer: object({
          id: uuid,
          nationalId: string,
          firstName: string,
          lastName: string,
          dateOfBirth: { type: 'string', format: 'date' },
          email: string,
          phone: nullableString,
          createdAt: dateTime,
          updatedAt: { type: ['string', 'null'], format: 'date-time' },
          isDeleted: { type: 'boolean' },
        }),
        Policy: object({
          id: uuid,
          customerId: uuid,
          policyNumber: { type: 'string', pattern: '^POL-\\d{8}-\\d{4,}$' },
          productType: { enum: PRODUCT_TYPES },
          sumInsured: { type: 'number' },
          premium: { type: 'number' },
          startDate: dateTime,
          endDate: dateTime,
          status: { enum: POLICY_STATUSES },
          cancelReason: nullableString,
          rowVersion: { type: 'string', contentEncoding: 'base64' },
        }),
        CustomerList: list('Customer'),
        PolicyList: list('Policy'),
        ProblemDetails: object({
          type: string,
          title: string,
          status: { type: 'integer' },
          detail: nullableString,
          instance: string,
          traceId: string,
          errors: {
            type: ['object', 'null'],
            additionalProperties: { type: 'array', items: string },
          },
        }),
      },
    },
  };
}
