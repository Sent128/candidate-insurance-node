import Link from 'next/link';
import { getCustomers } from '@/lib/services/customers';
import DeleteCustomerButton from './_components/delete-customer-button';
import CustomerSearch from './_components/customer-search';

export const dynamic = 'force-dynamic'; // SSR: fetch on every request

type Props = {
  searchParams: { page?: string; search?: string };
};

export default async function CustomersPage({ searchParams }: Props) {
  const page = Number(searchParams.page || '1');
  const search = searchParams.search || '';

  let data;
  let error: string | null = null;
  try {
    data = await getCustomers({ page, pageSize: 10, search });
  } catch (e) {
    error = e instanceof Error ? e.message : 'Failed to load customers';
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Customers</h1>
          <p className="text-sm text-slate-600">Server-rendered list (SSR) for fresh data on each request.</p>
        </div>
        <Link href="/customers/new" className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          New Customer
        </Link>
      </div>

      <div className="flex gap-2">
        <CustomerSearch initial={search} />
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {data && (
        <>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">National ID</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">DOB</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="px-4 py-3">{c.firstName} {c.lastName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{c.nationalId}</td>
                    <td className="px-4 py-3">{c.email}</td>
                    <td className="px-4 py-3">{c.dateOfBirth}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Link href={`/customers/${c.id}`} className="rounded border px-2 py-1 text-xs hover:bg-slate-50">View</Link>
                        <Link href={`/customers/${c.id}/edit`} className="rounded border px-2 py-1 text-xs hover:bg-slate-50">Edit</Link>
                        <DeleteCustomerButton id={c.id} />
                      </div>
                    </td>
                  </tr>
                ))}
                {data.items.length === 0 && (
                  <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={5}>No customers found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm text-slate-600">
            <div>Total: {data.totalItems}</div>
            <div className="flex gap-2">
              {page > 1 && <Link className="rounded border px-3 py-1 hover:bg-slate-50" href={`/customers?page=${page - 1}&search=${encodeURIComponent(search)}`}>Prev</Link>}
              <span className="px-2 py-1">Page {data.page} / {data.totalPages || 1}</span>
              {page < data.totalPages && <Link className="rounded border px-3 py-1 hover:bg-slate-50" href={`/customers?page=${page + 1}&search=${encodeURIComponent(search)}`}>Next</Link>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
