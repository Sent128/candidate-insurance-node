import sql from 'mssql';
import { insertCustomer } from '../customers/repo.js';
import { withCheckDigit } from '../customers/thai-national-id.js';
import { insertPolicyRow } from '../policies/repo.js';

/**
 * The data PolicyHubSeed.cs writes: 10 customers and 20 Health Draft policies. Runs only when
 * the Customers table is empty, in one transaction. Returns whether it wrote anything.
 */
export async function seed(pool: sql.ConnectionPool, now: Date): Promise<boolean> {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    // UPDLOCK + HOLDLOCK makes a second process that seeds at the same time wait, then see rows.
    const existing = await tx.request().query('SELECT TOP (1) 1 AS found FROM Customers WITH (UPDLOCK, HOLDLOCK)');
    if (existing.recordset.length > 0) {
      await tx.rollback();
      return false;
    }
    const customers = [];
    for (let i = 1; i <= 10; i++) {
      const customer = await insertCustomer(
        tx,
        {
          nationalId: withCheckDigit(String(100000000000 + i).padStart(12, '0')),
          firstName: `First${i}`,
          lastName: `Last${i}`,
          dateOfBirth: '1990-01-01',
          email: `customer${i}@example.com`,
          phone: null,
        },
        now,
      );
      customers.push(customer);
    }
    // Policy i (1..20) belongs to customers[i % 10], as in PolicyHubSeed.cs.
    const owners = [...customers.slice(1), ...customers.slice(0, 1)];
    for (const [index, owner] of [...owners, ...owners].entries()) {
      await insertPolicyRow(
        tx,
        {
          customerId: owner.id,
          policyNumber: `POL-20260101-${String(index + 1).padStart(4, '0')}`,
          productType: 'Health',
          sumInsured: 100000,
          premium: 1000,
          startDate: new Date('2026-01-01T00:00:00Z'),
          endDate: new Date('2026-12-31T00:00:00Z'),
          status: 'Draft',
        },
        now,
      );
    }
    await tx.commit();
    return true;
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}
