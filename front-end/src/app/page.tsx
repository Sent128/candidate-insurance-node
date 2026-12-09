import Link from 'next/link';

export default function Home() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">PolicyHub Dashboard</h1>
        <p className="mt-2 text-slate-600">Manage customers and insurance policies.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/customers" className="rounded-xl border bg-white p-6 shadow-sm hover:border-blue-300">
          <h2 className="text-lg font-semibold">Customers</h2>
          <p className="mt-2 text-sm text-slate-600">View, create, update, and delete customers.</p>
        </Link>
        <Link href="/policies" className="rounded-xl border bg-white p-6 shadow-sm hover:border-blue-300">
          <h2 className="text-lg font-semibold">Policies</h2>
          <p className="mt-2 text-sm text-slate-600">Manage policies, activate, cancel, and filter.</p>
        </Link>
      </div>
    </div>
  );
}
