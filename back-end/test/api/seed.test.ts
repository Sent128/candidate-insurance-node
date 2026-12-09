import { describe, expect, it } from 'vitest';
import { isValidThaiNationalId } from '../../src/customers/thai-national-id.js';
import { seed } from '../../src/db/seed.js';
import { useTestApp } from './support.js';

const t = useTestApp();

describe('seed', () => {
  it('writes the PolicyHubSeed.cs data once, only into an empty Customers table', async () => {
    const now = new Date('2026-12-09T03:00:00Z');
    expect(await seed(t.db, now)).toBe(true);
    expect(await seed(t.db, now)).toBe(false);

    const customers = await t.api.get('/api/v1/customers?pageSize=100').expect(200);
    expect(customers.body.totalItems).toBe(10);
    const byName = new Map<string, { id: string; nationalId: string }>(
      customers.body.items.map((c: { firstName: string; id: string; nationalId: string }) => [c.firstName, c]),
    );
    for (let i = 1; i <= 10; i++) {
      const customer = customers.body.items.find((c: { firstName: string }) => c.firstName === `First${i}`);
      expect(customer).toEqual({
        id: expect.any(String),
        nationalId: expect.stringMatching(new RegExp(`^${String(100000000000 + i).padStart(12, '0')}\\d$`)),
        firstName: `First${i}`,
        lastName: `Last${i}`,
        dateOfBirth: '1990-01-01',
        email: `customer${i}@example.com`,
        phone: null,
        createdAt: now.toISOString(),
        updatedAt: null,
        isDeleted: false,
      });
      expect(isValidThaiNationalId(customer.nationalId)).toBe(true);
    }
    expect(byName.get('First1')?.nationalId).toBe('1000000000017');
    expect(byName.get('First10')?.nationalId).toBe('1000000000106');

    const policies = await t.api.get('/api/v1/policies?pageSize=100').expect(200);
    expect(policies.body.totalItems).toBe(20);
    const numbers = policies.body.items.map((p: { policyNumber: string }) => p.policyNumber).sort();
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, k) => `POL-20260101-${String(k + 1).padStart(4, '0')}`));
    for (const policy of policies.body.items) {
      const i = Number(policy.policyNumber.slice(-4));
      expect(policy).toMatchObject({
        // Policy i belongs to customers[i % 10], the customer named First{(i % 10) + 1}.
        customerId: byName.get(`First${(i % 10) + 1}`)?.id,
        productType: 'Health',
        sumInsured: 100000,
        premium: 1000,
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2026-12-31T00:00:00.000Z',
        status: 'Draft',
        cancelReason: null,
      });
    }
  });
});
