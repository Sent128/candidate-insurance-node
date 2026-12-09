import { Router } from 'express';
import type { Clock } from '../clock.js';
import type { Db } from '../db/pool.js';
import { listResponse, parse, parseId } from '../http/parse.js';
import { conflict, notFound } from '../http/problem.js';
import { isoDateOf } from '../policies/rules.js';
import {
  duplicateCustomer,
  findCustomer,
  hasActivePolicies,
  insertCustomer,
  isDuplicate,
  listCustomers,
  softDeleteCustomer,
  updateCustomer,
} from './repo.js';
import { CUSTOMER_NOT_FOUND, customerBodySchema, customerIdSchema, customerListQuerySchema } from './schema.js';

export function customersRouter({ db, clock }: { db: Db; clock: Clock }): Router {
  const router = Router();
  const parseBody = (body: unknown) => parse(customerBodySchema(isoDateOf(clock())), body ?? {});
  const parseCustomerId = (raw: unknown) => parseId(customerIdSchema, raw, CUSTOMER_NOT_FOUND);

  router.get('/', async (req, res) => {
    const query = parse(customerListQuerySchema, req.query);
    const { items, totalItems } = await listCustomers(db, query);
    res.json(listResponse(items, query, totalItems));
  });

  router.get('/:id', async (req, res) => {
    const customer = await findCustomer(db, parseCustomerId(req.params.id));
    if (!customer) throw notFound(CUSTOMER_NOT_FOUND);
    res.json(customer);
  });

  router.post('/', async (req, res) => {
    const input = parseBody(req.body);
    if (await isDuplicate(db, input)) throw duplicateCustomer();
    const customer = await insertCustomer(db, input, clock());
    res.status(201).location(`/api/v1/customers/${customer.id}`).json(customer);
  });

  router.put('/:id', async (req, res) => {
    const id = parseCustomerId(req.params.id);
    const input = parseBody(req.body);
    if (!(await findCustomer(db, id))) throw notFound(CUSTOMER_NOT_FOUND);
    if (await isDuplicate(db, input, id)) throw duplicateCustomer();
    const customer = await updateCustomer(db, id, input, clock());
    if (!customer) throw notFound(CUSTOMER_NOT_FOUND);
    res.json(customer);
  });

  router.delete('/:id', async (req, res) => {
    const id = parseCustomerId(req.params.id);
    if (!(await findCustomer(db, id))) throw notFound(CUSTOMER_NOT_FOUND);
    if (await hasActivePolicies(db, id)) {
      throw conflict('Cannot delete customer with active policies.', {
        customerId: ['Customer has active policies.'],
      });
    }
    await softDeleteCustomer(db, id, clock());
    res.status(204).end();
  });

  return router;
}
