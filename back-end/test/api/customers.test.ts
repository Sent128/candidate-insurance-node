import { describe, expect, it } from 'vitest';
import { insertCustomer } from '../../src/customers/repo.js';
import { customerBody, expectProblem, GUID, NOW, policyBody, useTestApp, VALIDATION } from './support.js';

const t = useTestApp();
const CUSTOMERS = '/api/v1/customers';
const UNKNOWN_ID = 'b0b0b0b0-0000-4000-8000-000000000001';

async function createCustomer(overrides: Record<string, unknown> = {}) {
  const res = await t.api.post(CUSTOMERS).send(customerBody(overrides)).expect(201);
  return res.body as { id: string; nationalId: string; email: string };
}

describe('POST /api/v1/customers', () => {
  it('creates a customer and returns the stored row with a Location header', async () => {
    const body = customerBody({ phone: '   ' });
    const res = await t.api.post(CUSTOMERS).send(body);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(GUID),
      nationalId: body.nationalId,
      firstName: body.firstName,
      lastName: body.lastName,
      dateOfBirth: '1990-05-20',
      email: body.email,
      phone: null,
      createdAt: NOW,
      updatedAt: null,
      isDeleted: false,
    });
    expect(res.headers.location).toBe(`${CUSTOMERS}/${res.body.id}`);
    await t.api.get(res.headers.location ?? '').expect(200, res.body);
  });

  it('reports every failing rule per field', async () => {
    const res = await t.api.post(CUSTOMERS).send({
      nationalId: '12345abc',
      firstName: '',
      lastName: 'x'.repeat(101),
      dateOfBirth: '2026-12-10',
      email: 'not-an-email',
      phone: '12-34',
    });

    expectProblem(res, 400, VALIDATION, {
      nationalId: ['NationalId must be 13 digits.', 'NationalId must contain only digits.'],
      firstName: ["'First Name' must not be empty."],
      lastName: ["The length of 'Last Name' must be 100 characters or fewer. You entered 101 characters."],
      dateOfBirth: ['DateOfBirth must not be in the future.'],
      email: ["'Email' is not a valid email address."],
      phone: ["'Phone' is not in the correct format."],
    });
  });

  it('rejects a bad checksum, a missing body and an impossible date', async () => {
    const wrongCheck = customerBody().nationalId.replace(/\d$/, (d) => String((Number(d) + 1) % 10));
    const checksum = await t.api.post(CUSTOMERS).send(customerBody({ nationalId: wrongCheck }));
    expectProblem(checksum, 400, VALIDATION, { nationalId: ['NationalId checksum is invalid.'] });

    const empty = await t.api.post(CUSTOMERS);
    expectProblem(empty, 400, VALIDATION, {
      nationalId: ["'National Id' must not be empty."],
      firstName: ["'First Name' must not be empty."],
      lastName: ["'Last Name' must not be empty."],
      dateOfBirth: ["'Date Of Birth' must not be empty."],
      email: ["'Email' must not be empty."],
    });

    const badDate = await t.api.post(CUSTOMERS).send(customerBody({ dateOfBirth: '1990-02-30' }));
    expectProblem(badDate, 400, VALIDATION, {
      dateOfBirth: ['DateOfBirth must be a valid date in YYYY-MM-DD format.'],
    });
  });

  it("checks the date of birth against the clock's UTC date", async () => {
    t.clock.now = new Date('2026-12-09T23:30:00Z');
    await t.api.post(CUSTOMERS).send(customerBody({ dateOfBirth: '2026-12-09' })).expect(201);
    expectProblem(await t.api.post(CUSTOMERS).send(customerBody({ dateOfBirth: '2026-12-10' })), 400, VALIDATION, {
      dateOfBirth: ['DateOfBirth must not be in the future.'],
    });
  });

  it('returns 409 for a national ID or email that a live customer has, ignoring case', async () => {
    const existing = await createCustomer({ email: 'Mixed.Case@Example.com' });
    const duplicate = { nationalId: ['National ID or email already exists.'] };

    const sameId = await t.api.post(CUSTOMERS).send(customerBody({ nationalId: existing.nationalId }));
    expectProblem(sameId, 409, 'Customer already exists.', duplicate);
    const sameEmail = await t.api.post(CUSTOMERS).send(customerBody({ email: 'mixed.case@example.COM' }));
    expectProblem(sameEmail, 409, 'Customer already exists.', duplicate);
  });

  it('allows the national ID and email of a deleted customer', async () => {
    const deleted = await createCustomer();
    await t.api.delete(`${CUSTOMERS}/${deleted.id}`).expect(204);
    await t.api
      .post(CUSTOMERS)
      .send(customerBody({ nationalId: deleted.nationalId, email: deleted.email }))
      .expect(201);
  });

  it('lets exactly one of several concurrent creates of the same customer win', async () => {
    const body = customerBody();
    const results = await Promise.all([1, 2, 3, 4].map(() => t.api.post(CUSTOMERS).send(body)));
    const statuses = results.map((res) => res.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409]);
    for (const res of results.filter((r) => r.status === 409)) {
      expectProblem(res, 409, 'Customer already exists.', { nationalId: ['National ID or email already exists.'] });
    }
  });
});

describe('insertCustomer', () => {
  it('maps a unique index violation, which a concurrent insert can cause after the pre-check, to the 409', async () => {
    const existing = await createCustomer();
    const input = { ...customerBody({ nationalId: existing.nationalId }), phone: null };
    await expect(insertCustomer(t.db, input, new Date(NOW))).rejects.toMatchObject({
      kind: 'conflict',
      detail: 'Customer already exists.',
      errors: { nationalId: ['National ID or email already exists.'] },
    });
  });
});

describe('GET /api/v1/customers/:id', () => {
  it('finds a customer by id in any letter case', async () => {
    const customer = await createCustomer();
    const res = await t.api.get(`${CUSTOMERS}/${customer.id.toUpperCase()}`).expect(200);
    expect(res.body.id).toBe(customer.id);
  });

  it('returns 404 for an unknown id, a deleted customer and a non-GUID id', async () => {
    const deleted = await createCustomer();
    await t.api.delete(`${CUSTOMERS}/${deleted.id}`).expect(204);

    for (const id of [UNKNOWN_ID, deleted.id, 'not-a-guid']) {
      expectProblem(await t.api.get(`${CUSTOMERS}/${id}`), 404, 'Customer not found');
    }
  });
});

describe('GET /api/v1/customers', () => {
  it('pages newest first with real totals, and an empty page past the end', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      t.clock.now = new Date(Date.parse(NOW) + i * 1000);
      ids.push((await createCustomer()).id);
    }

    const first = await t.api.get(`${CUSTOMERS}?page=1&pageSize=2`).expect(200);
    expect(first.body).toMatchObject({ page: 1, pageSize: 2, totalItems: 3, totalPages: 2 });
    expect(first.body.items.map((c: { id: string }) => c.id)).toEqual([ids[2], ids[1]]);

    const second = await t.api.get(`${CUSTOMERS}?page=2&pageSize=2`).expect(200);
    expect(second.body.items.map((c: { id: string }) => c.id)).toEqual([ids[0]]);

    const past = await t.api.get(`${CUSTOMERS}?page=9&pageSize=2`).expect(200);
    expect(past.body).toEqual({ items: [], page: 9, pageSize: 2, totalItems: 3, totalPages: 2 });
  });

  it('defaults page to 1 and pageSize to 20 when absent, empty or 0', async () => {
    for (const query of ['', '?page=&pageSize=', '?page=0&pageSize=0']) {
      const res = await t.api.get(`${CUSTOMERS}${query}`).expect(200);
      expect(res.body).toEqual({ items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0 });
    }
  });

  it('rejects out-of-range and non-integer paging values', async () => {
    expectProblem(await t.api.get(`${CUSTOMERS}?page=-1`), 400, VALIDATION, {
      page: ['Page must be greater than or equal to 1.'],
    });
    expectProblem(await t.api.get(`${CUSTOMERS}?pageSize=101`), 400, VALIDATION, {
      pageSize: ['PageSize must be between 1 and 100.'],
    });
    expectProblem(await t.api.get(`${CUSTOMERS}?pageSize=-5`), 400, VALIDATION, {
      pageSize: ['PageSize must be between 1 and 100.'],
    });
    expectProblem(await t.api.get(`${CUSTOMERS}?page=abc&pageSize=2.5`), 400, VALIDATION, {
      page: ["The value 'abc' is not valid for Page."],
      pageSize: ["The value '2.5' is not valid for PageSize."],
    });
  });

  it('searches national ID, names and email with a trimmed keyword, treating wildcards literally', async () => {
    const ann = await createCustomer({ firstName: 'Annabel', lastName: 'Smith', email: 'annabel@example.com' });
    const bob = await createCustomer({ firstName: 'Bob', lastName: 'Jones_Jr', email: 'bob@example.org' });
    await createCustomer({ firstName: 'Carl', lastName: 'JonesXJr', email: 'carl@example.net' });

    const search = async (keyword: string) => {
      const res = await t.api.get(CUSTOMERS).query({ search: keyword }).expect(200);
      return res.body.items.map((c: { id: string }) => c.id) as string[];
    };
    expect(await search('  annabel  ')).toEqual([ann.id]);
    expect(await search('SMITH')).toEqual([ann.id]);
    expect(await search(bob.nationalId)).toEqual([bob.id]);
    expect(await search('example.org')).toEqual([bob.id]);
    expect(await search('Jones_Jr')).toEqual([bob.id]);
    expect(await search('%')).toEqual([]);
    expect(await search('[')).toEqual([]);
  });

  it('leaves out deleted customers', async () => {
    const kept = await createCustomer();
    const deleted = await createCustomer();
    await t.api.delete(`${CUSTOMERS}/${deleted.id}`).expect(204);

    const res = await t.api.get(CUSTOMERS).expect(200);
    expect(res.body.items.map((c: { id: string }) => c.id)).toEqual([kept.id]);
    expect(res.body.totalItems).toBe(1);
  });
});

describe('PUT /api/v1/customers/:id', () => {
  it('updates every field, keeps its own national ID and email, and sets updatedAt', async () => {
    const customer = await createCustomer();
    t.clock.now = new Date('2026-12-10T08:00:00Z');
    const changes = {
      nationalId: customer.nationalId,
      firstName: 'Renamed',
      lastName: 'Person',
      dateOfBirth: '1985-01-31',
      email: customer.email.toUpperCase(),
      phone: '021234567',
    };

    const res = await t.api.put(`${CUSTOMERS}/${customer.id}`).send(changes).expect(200);

    expect(res.body).toEqual({
      id: customer.id,
      ...changes,
      createdAt: NOW,
      updatedAt: '2026-12-10T08:00:00.000Z',
      isDeleted: false,
    });
    await t.api.get(`${CUSTOMERS}/${customer.id}`).expect(200, res.body);
  });

  it('validates the body before looking the customer up', async () => {
    const res = await t.api.put(`${CUSTOMERS}/${UNKNOWN_ID}`).send(customerBody({ email: 'nope' }));
    expectProblem(res, 400, VALIDATION, { email: ["'Email' is not a valid email address."] });
  });

  it('returns 404 for an unknown or non-GUID id', async () => {
    expectProblem(await t.api.put(`${CUSTOMERS}/${UNKNOWN_ID}`).send(customerBody()), 404, 'Customer not found');
    expectProblem(await t.api.put(`${CUSTOMERS}/123`).send(customerBody()), 404, 'Customer not found');
  });

  it("returns 409 when the new national ID or email belongs to another customer", async () => {
    const other = await createCustomer();
    const customer = await createCustomer();
    const res = await t.api.put(`${CUSTOMERS}/${customer.id}`).send(customerBody({ email: other.email }));
    expectProblem(res, 409, 'Customer already exists.', { nationalId: ['National ID or email already exists.'] });
  });
});

describe('DELETE /api/v1/customers/:id', () => {
  it('soft-deletes, so the customer is gone from reads but the row stays', async () => {
    const customer = await createCustomer();
    t.clock.now = new Date('2026-12-11T00:00:00Z');
    await t.api.delete(`${CUSTOMERS}/${customer.id}`).expect(204, '');

    expectProblem(await t.api.get(`${CUSTOMERS}/${customer.id}`), 404, 'Customer not found');
    const row = await t.db
      .request()
      .input('id', customer.id)
      .query<{ IsDeleted: boolean; UpdatedAt: Date }>('SELECT IsDeleted, UpdatedAt FROM Customers WHERE Id = @id');
    expect([...row.recordset]).toEqual([{ IsDeleted: true, UpdatedAt: new Date('2026-12-11T00:00:00Z') }]);
  });

  it('returns 404 for an unknown, already deleted or non-GUID id', async () => {
    const customer = await createCustomer();
    await t.api.delete(`${CUSTOMERS}/${customer.id}`).expect(204);
    for (const id of [UNKNOWN_ID, customer.id, 'x']) {
      expectProblem(await t.api.delete(`${CUSTOMERS}/${id}`), 404, 'Customer not found');
    }
  });

  it('refuses while the customer has an Active policy, and allows it with only Draft policies', async () => {
    const customer = await createCustomer();
    const draft = await t.api.post('/api/v1/policies').send(policyBody(customer.id)).expect(201);
    const active = await t.api.post('/api/v1/policies').send(policyBody(customer.id)).expect(201);
    await t.api.post(`/api/v1/policies/${active.body.id}/activate`).expect(200);

    expectProblem(
      await t.api.delete(`${CUSTOMERS}/${customer.id}`),
      409,
      'Cannot delete customer with active policies.',
      { customerId: ['Customer has active policies.'] },
    );

    await t.api.post(`/api/v1/policies/${active.body.id}/cancel`).send({ reason: 'Moving abroad' }).expect(200);
    await t.api.delete(`${CUSTOMERS}/${customer.id}`).expect(204);
    expect(draft.body.status).toBe('Draft');
  });
});
