import { Router } from 'express';
import type { Clock } from '../clock.js';
import { findCustomer } from '../customers/repo.js';
import type { CustomerId } from '../customers/schema.js';
import type { Db } from '../db/pool.js';
import { listResponse, parse, parseId } from '../http/parse.js';
import { conflict, notFound, throwIfAny } from '../http/problem.js';
import { findPolicy, insertPolicy, listPolicies, savePolicy } from './repo.js';
import { ageErrors, canTransition, isEditable, termErrors } from './rules.js';
import {
  cancelBodySchema,
  POLICY_NOT_FOUND,
  policyBodySchema,
  policyIdSchema,
  policyListQuerySchema,
  toPolicyResponse,
  type PolicyId,
} from './schema.js';

export function policiesRouter({ db, clock }: { db: Db; clock: Clock }): Router {
  const router = Router();

  const parsePolicyId = (raw: unknown) => parseId(policyIdSchema, raw, POLICY_NOT_FOUND);
  const requirePolicy = async (id: PolicyId) => {
    const policy = await findPolicy(db, id);
    if (!policy) throw notFound(POLICY_NOT_FOUND);
    return policy;
  };
  const requireCustomer = async (id: CustomerId, detail: string) => {
    const customer = await findCustomer(db, id);
    if (!customer) throw notFound(detail);
    return customer;
  };

  router.get('/', async (req, res) => {
    const query = parse(policyListQuerySchema, req.query);
    const { items, totalItems } = await listPolicies(db, query);
    res.json(listResponse(items.map(toPolicyResponse), query, totalItems));
  });

  router.get('/:id', async (req, res) => {
    res.json(toPolicyResponse(await requirePolicy(parsePolicyId(req.params.id))));
  });

  router.post('/', async (req, res) => {
    const input = parse(policyBodySchema, req.body ?? {});
    const customer = await requireCustomer(input.customerId, 'Customer not found');
    throwIfAny(ageErrors(input, customer.dateOfBirth));
    const policy = await insertPolicy(db, input, clock());
    res.status(201).location(`/api/v1/policies/${policy.id}`).json(toPolicyResponse(policy));
  });

  router.put('/:id', async (req, res) => {
    const id = parsePolicyId(req.params.id);
    const input = parse(policyBodySchema, req.body ?? {});
    const policy = await requirePolicy(id);
    if (!isEditable(policy.status)) throw conflict('Only Draft policy can be updated.');
    const customer = await requireCustomer(input.customerId, 'Customer not found');
    throwIfAny(ageErrors(input, customer.dateOfBirth));
    res.json(toPolicyResponse(await savePolicy(db, { ...policy, ...input }, clock())));
  });

  router.delete('/:id', async (req, res) => {
    const policy = await requirePolicy(parsePolicyId(req.params.id));
    if (!isEditable(policy.status)) throw conflict('Only Draft policy can be deleted.');
    await savePolicy(db, { ...policy, isDeleted: true }, clock());
    res.status(204).end();
  });

  router.post('/:id/activate', async (req, res) => {
    const policy = await requirePolicy(parsePolicyId(req.params.id));
    if (!canTransition(policy.status, 'Active')) throw conflict('Only Draft policy can be activated.');
    const customer = await requireCustomer(policy.customerId, 'Customer not found.');
    throwIfAny({ ...termErrors(policy), ...ageErrors(policy, customer.dateOfBirth) });
    res.json(toPolicyResponse(await savePolicy(db, { ...policy, status: 'Active' }, clock())));
  });

  router.post('/:id/cancel', async (req, res) => {
    const id = parsePolicyId(req.params.id);
    const { reason } = parse(cancelBodySchema, req.body ?? {});
    const policy = await requirePolicy(id);
    if (!canTransition(policy.status, 'Cancelled')) {
      throw conflict('Invalid policy state transition.', {
        status: ['Only Draft or Active policy can be cancelled.'],
      });
    }
    res.json(toPolicyResponse(await savePolicy(db, { ...policy, status: 'Cancelled', cancelReason: reason }, clock())));
  });

  return router;
}
