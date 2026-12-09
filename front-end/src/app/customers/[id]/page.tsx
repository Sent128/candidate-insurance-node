import Link from 'next/link';
import { getCustomer } from '@/lib/services/customers';
import { getPolicies } from '@/lib/services/policies';
import { formatBaht, maskNationalId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type Props = { params: { id: string } };

export default async function CustomerDetailPage({ params }: Props) {
  let customer;
  let policies;
  let error: string | null = null;

  try {
    [customer, policies] = await Promise.all([
      getCustomer(params.id),
      getPolicies({ customerId: params.id, page: 1, pageSize: 50 })
    ]);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Failed to load customer';
  }

  if (error || !customer) {
    return <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || 'Customer not found'}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{customer.firstName} {customer.lastName}</h1>
          <p className="text-sm text-slate-600">Customer detail and related policies.</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/customers/${customer.id}/edit`} className="rounded-md border px-4 py-2 text-sm hover:bg-slate-50">Edit</Link>
          <Link href="/customers" className="rounded-md border px-4 py-2 text-sm hover:bg-slate-50">Back</Link>
        </div>
      </div>

      <div className="grid gap-4 rounded-xl border bg-white p-6 sm:grid-cols-2">
        <Info label="National ID" value={maskNationalId(customer.nationalId)} />
        <Info label="Email" value={customer.email} />
        <Info label="Date of Birth" value={customer.dateOfBirth} />
        <Info label="Phone" value={customer.phone || '-'} />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Policies</h2>
          <Link href="/policies/new" className="rounded-md bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700">New Policy</Link>
        </div>
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3">Policy No.</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Premium</th>
                <th className="px-4 py-3">Period</th>
              </tr>
            </thead>
            <tbody>
              {(policies?.items || []).map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-4 py-3 font-mono text-xs">{p.policyNumber}</td>
                  <td className="px-4 py-3">{p.productType}</td>
                  <td className="px-4 py-3">{p.status}</td>
                  <td className="px-4 py-3">{formatBaht(p.premium)}</td>
                  <td className="px-4 py-3 text-xs">{new Date(p.startDate).toLocaleDateString()} - {new Date(p.endDate).toLocaleDateString()}</td>
                </tr>
              ))}
              {(policies?.items?.length || 0) === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No policies for this customer.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-sm text-slate-900">{value}</div>
    </div>
  );
}
