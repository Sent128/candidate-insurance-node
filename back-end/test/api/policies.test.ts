import sql from 'mssql';
import { describe, expect, it } from 'vitest';
import type { CustomerId } from '../../src/customers/schema.js';
import { insertPolicyRow, type PolicyRowInput } from '../../src/policies/repo.js';
import { customerBody, expectProblem, GUID, NOW, policyBody, useTestApp, VALIDATION } from './support.js';

const t = useTestApp();
const POLICIES = '/api/v1/policies';
const UNKNOWN_ID = 'c0c0c0c0-0000-4000-8000-000000000001';

interface PolicyJson {
  id: string;
  customerId: string;
  policyNumber: string;
  status: string;
  rowVersion: string;
}

async function createCustomer(overrides: Record<string, unknown> = {}) {
  const res = await t.api.post('/api/v1/customers').send(customerBody(overrides)).expect(201);
  return res.body as { id: CustomerId };
}

async function createPolicy(customerId: string, overrides: Record<string, unknown> = {}) {
  const res = await t.api.post(POLICIES).send(policyBody(customerId, overrides)).expect(201);
  return res.body as PolicyJson;
}

/** Writes a row straight to the database, skipping the API's rules. */
async function insertRow(customerId: CustomerId, overrides: Partial<PolicyRowInput> = {}) {
  return insertPolicyRow(
    t.db,
    {
      customerId,
      policyNumber: `RAW-${Math.random().toString(36).slice(2, 10)}`,
      productType: 'Health',
      sumInsured: 500000,
      premium: 12000,
      startDate: new Date('2027-01-01T00:00:00Z'),
      endDate: new Date('2027-12-31T00:00:00Z'),
      status: 'Draft',
      ...overrides,
    },
    t.clock.now,
  );
}

describe('POST /api/v1/policies', () => {
  it('creates a Draft and returns the stored row with a Location header', async () => {
    const customer = await createCustomer();
    const res = await t.api.post(POLICIES).send(policyBody(customer.id));

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(GUID),
      customerId: customer.id,
      policyNumber: 'POL-20261209-0001',
      productType: 'Health',
      sumInsured: 500000,
      premium: 12000,
      startDate: '2027-01-01T00:00:00.000Z',
      endDate: '2027-12-31T00:00:00.000Z',
      status: 'Draft',
      cancelReason: null,
      rowVersion: expect.stringMatching(/^[A-Za-z0-9+/]{11}=$/),
    });
    expect(res.headers.location).toBe(`${POLICIES}/${res.body.id}`);
    await t.api.get(res.headers.location ?? '').expect(200, res.body);
  });

  it('numbers policies per UTC day and starts again at 0001 on the next UTC day', async () => {
    const customer = await createCustomer();
    const numbers: string[] = [];
    for (const now of ['2026-12-09T00:00:00Z', '2026-12-09T12:00:00Z', '2026-12-09T23:59:59.999Z', '2026-12-10T00:00:00Z']) {
      t.clock.now = new Date(now);
      numbers.push((await createPolicy(customer.id)).policyNumber);
    }
    // 23:59 UTC on Dec 9 is already Dec 10 in Bangkok; the number still uses the UTC date.
    expect(numbers).toEqual(['POL-20261209-0001', 'POL-20261209-0002', 'POL-20261209-0003', 'POL-20261210-0001']);
  });

  it('draws another number when the drawn one is already taken', async () => {
    const customer = await createCustomer();
    await insertRow(customer.id, { policyNumber: 'POL-20261209-0001' });
    expect((await createPolicy(customer.id)).policyNumber).toBe('POL-20261209-0002');
  });

  it('gives up with 409 after three taken numbers', async () => {
    const customer = await createCustomer();
    for (const n of ['0001', '0002', '0003']) await insertRow(customer.id, { policyNumber: `POL-20261209-${n}` });

    expectProblem(
      await t.api.post(POLICIES).send(policyBody(customer.id)),
      409,
      'Unable to generate unique policy number.',
    );
    expect((await createPolicy(customer.id)).policyNumber).toBe('POL-20261209-0004');
  });

  it('reports every failing term rule before looking the customer up', async () => {
    const res = await t.api.post(POLICIES).send(
      policyBody(UNKNOWN_ID, {
        sumInsured: 0,
        premium: 10,
        startDate: '2027-01-01T00:00:00Z',
        endDate: '2027-01-01T00:00:00Z',
      }),
    );
    expectProblem(res, 400, VALIDATION, {
      sumInsured: ['SumInsured must be greater than 0.'],
      premium: ['Premium must not exceed sumInsured.'],
      endDate: ['EndDate must be greater than StartDate.'],
    });
  });

  it('limits coverage to one year, and thirty for Life', async () => {
    const customer = await createCustomer();
    const oneYearAndADay = { startDate: '2027-01-01', endDate: '2028-01-02' };
    expectProblem(await t.api.post(POLICIES).send(policyBody(customer.id, oneYearAndADay)), 400, VALIDATION, {
      endDate: ['Policy coverage must not exceed 1 year.'],
    });
    const life = { productType: 'Life', startDate: '2027-01-01', endDate: '2057-01-02' };
    expectProblem(await t.api.post(POLICIES).send(policyBody(customer.id, life)), 400, VALIDATION, {
      endDate: ['Life policy coverage must not exceed 30 years.'],
    });
    await createPolicy(customer.id, { productType: 'Life', startDate: '2027-01-01', endDate: '2057-01-01' });
  });

  it('reports malformed fields by name', async () => {
    expectProblem(await t.api.post(POLICIES), 400, VALIDATION, {
      customerId: ["'Customer Id' must not be empty."],
      productType: ["'Product Type' must not be empty."],
      startDate: ["'Start Date' must not be empty."],
      endDate: ["'End Date' must not be empty."],
      sumInsured: ["'Sum Insured' must not be empty."],
      premium: ["'Premium' must not be empty."],
    });

    const res = await t.api.post(POLICIES).send({
      customerId: '00000000-0000-0000-0000-000000000000',
      productType: 'Pet',
      startDate: '2027-02-30',
      endDate: 'next year',
      sumInsured: '1000',
      premium: 1e17,
    });
    expectProblem(res, 400, VALIDATION, {
      customerId: ["'Customer Id' must not be empty."],
      productType: ["'Product Type' must be one of Life, Health, Motor, Travel."],
      startDate: ["'Start Date' must be an ISO-8601 date or date-time."],
      endDate: ["'End Date' must be an ISO-8601 date or date-time."],
      sumInsured: ["'Sum Insured' must be a number."],
      premium: ["'Premium' must be less than 10000000000000000."],
    });
  });

  it('reads a date-time without an offset as UTC and converts one with an offset', async () => {
    const customer = await createCustomer();
    const policy = await createPolicy(customer.id, {
      productType: 'health',
      startDate: '2027-03-01T09:30',
      endDate: '2027-06-01T07:00:00+07:00',
    });
    expect(policy).toMatchObject({
      productType: 'Health',
      startDate: '2027-03-01T09:30:00.000Z',
      endDate: '2027-06-01T00:00:00.000Z',
    });
  });

  it('returns 404 for a missing or deleted customer', async () => {
    const deleted = await createCustomer();
    await t.api.delete(`/api/v1/customers/${deleted.id}`).expect(204);
    for (const id of [UNKNOWN_ID, deleted.id]) {
      expectProblem(await t.api.post(POLICIES).send(policyBody(id)), 404, 'Customer not found');
    }
  });

  it('checks the age at the start date against the product range', async () => {
    const child = await createCustomer({ dateOfBirth: '2020-06-01' });
    expectProblem(await t.api.post(POLICIES).send(policyBody(child.id)), 400, VALIDATION, {
      dateOfBirth: ['Age at startDate must be between 18 and 70.'],
    });
    await createPolicy(child.id, { productType: 'Travel' });

    const turns18 = await createCustomer({ dateOfBirth: '2009-01-01' });
    await createPolicy(turns18.id, { startDate: '2027-01-01T00:00:00Z' });
    expectProblem(
      await t.api.post(POLICIES).send(policyBody(turns18.id, { startDate: '2026-12-31T23:59:59Z' })),
      400,
      VALIDATION,
      { dateOfBirth: ['Age at startDate must be between 18 and 70.'] },
    );
  });
});

describe('GET /api/v1/policies/:id', () => {
  it('returns 404 for an unknown, deleted or non-GUID id', async () => {
    const customer = await createCustomer();
    const deleted = await createPolicy(customer.id);
    await t.api.delete(`${POLICIES}/${deleted.id}`).expect(204);
    for (const id of [UNKNOWN_ID, deleted.id, 'POL-20261209-0001']) {
      expectProblem(await t.api.get(`${POLICIES}/${id}`), 404, 'Policy not found.');
    }
  });
});

describe('GET /api/v1/policies', () => {
  it('filters by customer, product type and status, case-insensitively, newest first', async () => {
    const alice = await createCustomer();
    const bob = await createCustomer();
    const created: PolicyJson[] = [];
    for (const [i, [customer, productType]] of ([
      [alice, 'Health'],
      [alice, 'Motor'],
      [bob, 'Health'],
    ] as const).entries()) {
      t.clock.now = new Date(Date.parse(NOW) + i * 1000);
      created.push(await createPolicy(customer.id, { productType }));
    }
    const [aliceHealth, aliceMotor, bobHealth] = created;
    await t.api.post(`${POLICIES}/${aliceMotor?.id}/activate`).expect(200);

    const ids = async (query: Record<string, string>) => {
      const res = await t.api.get(POLICIES).query(query).expect(200);
      return res.body.items.map((p: PolicyJson) => p.id) as string[];
    };
    expect(await ids({})).toEqual([bobHealth?.id, aliceMotor?.id, aliceHealth?.id]);
    expect(await ids({ customerId: alice.id.toUpperCase() })).toEqual([aliceMotor?.id, aliceHealth?.id]);
    expect(await ids({ productType: 'HEALTH' })).toEqual([bobHealth?.id, aliceHealth?.id]);
    expect(await ids({ status: 'active' })).toEqual([aliceMotor?.id]);
    expect(await ids({ customerId: alice.id, productType: 'health', status: 'Draft' })).toEqual([aliceHealth?.id]);
    expect(await ids({ customerId: '', productType: '', status: '' })).toHaveLength(3);
  });

  it('searches the policy number, pages and leaves out deleted policies', async () => {
    const customer = await createCustomer();
    const policies: PolicyJson[] = [];
    for (let i = 0; i < 3; i++) policies.push(await createPolicy(customer.id));
    await t.api.delete(`${POLICIES}/${policies[0]?.id}`).expect(204);

    const search = await t.api.get(POLICIES).query({ search: ' 20261209-0002 ' }).expect(200);
    expect(search.body.items.map((p: PolicyJson) => p.policyNumber)).toEqual(['POL-20261209-0002']);

    const page = await t.api.get(POLICIES).query({ pageSize: 1, page: 2 }).expect(200);
    expect(page.body).toMatchObject({ page: 2, pageSize: 1, totalItems: 2, totalPages: 2 });
    expect(page.body.items).toHaveLength(1);
  });

  it('rejects filters that are not a GUID or an enum name', async () => {
    const res = await t.api.get(POLICIES).query({ customerId: 'abc', productType: 'Pet', status: '1', page: '1.0' });
    expectProblem(res, 400, VALIDATION, {
      page: ["The value '1.0' is not valid for Page."],
      customerId: ["The value 'abc' is not valid for CustomerId."],
      productType: ["The value 'Pet' is not valid for ProductType."],
      status: ["The value '1' is not valid for Status."],
    });
  });
});

describe('PUT /api/v1/policies/:id', () => {
  it('replaces the terms of a Draft and returns the stored row with a new row version', async () => {
    const customer = await createCustomer();
    const other = await createCustomer();
    const policy = await createPolicy(customer.id);
    const changes = policyBody(other.id, {
      productType: 'Motor',
      startDate: '2027-02-01T00:00:00Z',
      endDate: '2028-02-01T00:00:00Z',
      sumInsured: 750000.5,
      premium: 15000.25,
    });

    const res = await t.api.put(`${POLICIES}/${policy.id}`).send(changes).expect(200);

    expect(res.body).toEqual({
      ...policy,
      customerId: other.id,
      productType: 'Motor',
      startDate: '2027-02-01T00:00:00.000Z',
      endDate: '2028-02-01T00:00:00.000Z',
      sumInsured: 750000.5,
      premium: 15000.25,
      rowVersion: expect.any(String),
    });
    expect(res.body.rowVersion).not.toBe(policy.rowVersion);
    await t.api.get(`${POLICIES}/${policy.id}`).expect(200, res.body);
  });

  it('checks the body, then the policy, then its status, then the customer, then the age', async () => {
    const customer = await createCustomer();
    const child = await createCustomer({ dateOfBirth: '2020-01-01' });
    const draft = await createPolicy(customer.id);
    const active = await createPolicy(customer.id);
    await t.api.post(`${POLICIES}/${active.id}/activate`).expect(200);

    const badBody = policyBody(customer.id, { premium: -1 });
    expectProblem(await t.api.put(`${POLICIES}/${UNKNOWN_ID}`).send(badBody), 400, VALIDATION, {
      premium: ['Premium must be greater than 0.'],
    });
    expectProblem(await t.api.put(`${POLICIES}/${UNKNOWN_ID}`).send(policyBody(customer.id)), 404, 'Policy not found.');
    expectProblem(
      await t.api.put(`${POLICIES}/${active.id}`).send(policyBody(UNKNOWN_ID)),
      409,
      'Only Draft policy can be updated.',
    );
    expectProblem(await t.api.put(`${POLICIES}/${draft.id}`).send(policyBody(UNKNOWN_ID)), 404, 'Customer not found');
    expectProblem(await t.api.put(`${POLICIES}/${draft.id}`).send(policyBody(child.id)), 400, VALIDATION, {
      dateOfBirth: ['Age at startDate must be between 18 and 70.'],
    });
  });
});

describe('DELETE /api/v1/policies/:id', () => {
  it('soft-deletes a Draft and refuses any other status', async () => {
    const customer = await createCustomer();
    const draft = await createPolicy(customer.id);
    const active = await createPolicy(customer.id);
    await t.api.post(`${POLICIES}/${active.id}/activate`).expect(200);

    await t.api.delete(`${POLICIES}/${draft.id}`).expect(204, '');
    expectProblem(await t.api.delete(`${POLICIES}/${draft.id}`), 404, 'Policy not found.');
    expectProblem(await t.api.delete(`${POLICIES}/${active.id}`), 409, 'Only Draft policy can be deleted.');
    expectProblem(await t.api.delete(`${POLICIES}/nope`), 404, 'Policy not found.');

    const row = await t.db
      .request()
      .input('id', sql.UniqueIdentifier, draft.id)
      .query<{ IsDeleted: boolean }>('SELECT IsDeleted FROM Policies WHERE Id = @id');
    expect([...row.recordset]).toEqual([{ IsDeleted: true }]);
  });
});

describe('POST /api/v1/policies/:id/activate', () => {
  it('moves a Draft to Active once', async () => {
    const customer = await createCustomer();
    const policy = await createPolicy(customer.id);

    const res = await t.api.post(`${POLICIES}/${policy.id}/activate`).expect(200);
    expect(res.body).toEqual({ ...policy, status: 'Active', rowVersion: expect.any(String) });
    expectProblem(await t.api.post(`${POLICIES}/${policy.id}/activate`), 409, 'Only Draft policy can be activated.');
    expectProblem(await t.api.post(`${POLICIES}/${UNKNOWN_ID}/activate`), 404, 'Policy not found.');
  });

  it('refuses a Cancelled or Expired policy', async () => {
    const customer = await createCustomer();
    for (const status of ['Cancelled', 'Expired'] as const) {
      const row = await insertRow(customer.id, { status });
      expectProblem(await t.api.post(`${POLICIES}/${row.id}/activate`), 409, 'Only Draft policy can be activated.');
    }
  });

  it('returns 404 when the customer was deleted after the policy was written', async () => {
    const customer = await createCustomer();
    const policy = await createPolicy(customer.id);
    await t.api.delete(`/api/v1/customers/${customer.id}`).expect(204);
    expectProblem(await t.api.post(`${POLICIES}/${policy.id}/activate`), 404, 'Customer not found.');
  });

  it('checks the stored terms and the age again', async () => {
    const customer = await createCustomer({ dateOfBirth: '2015-01-01' });
    const row = await insertRow(customer.id, {
      sumInsured: 1000,
      premium: 2000,
      startDate: new Date('2027-01-01T00:00:00Z'),
      endDate: new Date('2029-01-01T00:00:00Z'),
    });
    expectProblem(await t.api.post(`${POLICIES}/${row.id}/activate`), 400, VALIDATION, {
      premium: ['Premium must not exceed sumInsured.'],
      endDate: ['Policy coverage must not exceed 1 year.'],
      dateOfBirth: ['Age at startDate must be between 18 and 70.'],
    });
  });
});

describe('POST /api/v1/policies/:id/cancel', () => {
  it('cancels a Draft or an Active policy and stores the reason', async () => {
    const customer = await createCustomer();
    const draft = await createPolicy(customer.id);
    const active = await createPolicy(customer.id);
    await t.api.post(`${POLICIES}/${active.id}/activate`).expect(200);

    for (const policy of [draft, active]) {
      const res = await t.api.post(`${POLICIES}/${policy.id}/cancel`).send({ reason: 'Customer request' }).expect(200);
      expect(res.body).toMatchObject({ id: policy.id, status: 'Cancelled', cancelReason: 'Customer request' });
      await t.api.get(`${POLICIES}/${policy.id}`).expect(200, res.body);
    }
  });

  it('requires a reason before looking the policy up', async () => {
    for (const body of [{}, { reason: '   ' }, { reason: null }]) {
      expectProblem(await t.api.post(`${POLICIES}/${UNKNOWN_ID}/cancel`).send(body), 400, VALIDATION, {
        reason: ['Cancel reason is required.'],
      });
    }
    expectProblem(
      await t.api.post(`${POLICIES}/${UNKNOWN_ID}/cancel`).send({ reason: 'x'.repeat(501) }),
      400,
      VALIDATION,
      { reason: ["The length of 'Reason' must be 500 characters or fewer. You entered 501 characters."] },
    );
    expectProblem(await t.api.post(`${POLICIES}/${UNKNOWN_ID}/cancel`).send({ reason: 'x' }), 404, 'Policy not found.');
  });

  it('refuses a Cancelled or Expired policy', async () => {
    const customer = await createCustomer();
    for (const status of ['Cancelled', 'Expired'] as const) {
      const row = await insertRow(customer.id, { status });
      expectProblem(
        await t.api.post(`${POLICIES}/${row.id}/cancel`).send({ reason: 'again' }),
        409,
        'Invalid policy state transition.',
        { status: ['Only Draft or Active policy can be cancelled.'] },
      );
    }
  });
});

describe('optimistic concurrency', () => {
  async function waitUntilBlockedBy(sessionId: number) {
    for (let tries = 0; tries < 500; tries++) {
      const result = await t.db
        .request()
        .input('sessionId', sql.Int, sessionId)
        .query<{ waiting: number }>(
          'SELECT COUNT(*) AS waiting FROM sys.dm_exec_requests WHERE blocking_session_id = @sessionId',
        );
      if ((result.recordset[0]?.waiting ?? 0) > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('The API request never blocked on the test transaction.');
  }

  it('returns 409 when another write lands between the read and the update', async () => {
    const customer = await createCustomer();
    const policy = await createPolicy(customer.id);

    const other = new sql.Transaction(t.db);
    await other.begin();
    const session = await other.request().query<{ id: number }>('SELECT @@SPID AS id');
    // An update lock lets the API read the row but makes its UPDATE wait for this transaction.
    await other
      .request()
      .input('id', sql.UniqueIdentifier, policy.id)
      .query('SELECT Id FROM Policies WITH (UPDLOCK, ROWLOCK) WHERE Id = @id');

    const activation = t.api.post(`${POLICIES}/${policy.id}/activate`).then((res) => res);
    await waitUntilBlockedBy(session.recordset[0]?.id ?? -1);
    await other
      .request()
      .input('id', sql.UniqueIdentifier, policy.id)
      .query("UPDATE Policies SET Status = 2, CancelReason = N'Cancelled meanwhile' WHERE Id = @id");
    await other.commit();

    expectProblem(await activation, 409, 'The policy was modified by another request.');
    const stored = await t.api.get(`${POLICIES}/${policy.id}`).expect(200);
    expect(stored.body).toMatchObject({ status: 'Cancelled', cancelReason: 'Cancelled meanwhile' });
  });

  it('lets exactly one of several concurrent activations win', async () => {
    const customer = await createCustomer();
    const policy = await createPolicy(customer.id);
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map(() => t.api.post(`${POLICIES}/${policy.id}/activate`).then((res) => res)),
    );
    expect(results.map((res) => res.status).sort()).toEqual([200, 409, 409, 409, 409]);
  });
});
