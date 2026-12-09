'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { activatePolicy, cancelPolicy, deletePolicy, getPolicies } from '@/lib/services/policies';
import { Policy, PRODUCT_TYPES, POLICY_STATUSES } from '@/lib/types';
import { ApiError } from '@/lib/api';
import { PolicyActions, StatusBadge } from './_components/policy-actions';

export default function PoliciesPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [productType, setProductType] = useState('');
  const [status, setStatus] = useState('');
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const params = useMemo(() => ({ page, pageSize: 10, search: search || undefined, productType: productType || undefined, status: status || undefined }), [page, search, productType, status]);
  const { data, isLoading, error } = useQuery({ queryKey: ['policies', params], queryFn: () => getPolicies(params) });

  const refresh = () => qc.invalidateQueries({ queryKey: ['policies'] });
  const onErr = (e: unknown) => alert(e instanceof ApiError ? e.message : 'Action failed');

  const delMut = useMutation({ mutationFn: deletePolicy, onSuccess: refresh, onError: onErr });
  const actMut = useMutation({ mutationFn: activatePolicy, onSuccess: refresh, onError: onErr });
  const cancelMut = useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => cancelPolicy(id, reason), onSuccess: () => { setCancelId(null); setReason(''); refresh(); }, onError: onErr });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Policies</h1>
          <p className="text-sm text-slate-600">Client-rendered (CSR) for interactive filtering and actions.</p>
        </div>
        <Link href="/policies/new" className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">New Policy</Link>
      </div>

      <div className="grid gap-2 rounded-xl border bg-white p-4 sm:grid-cols-4">
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Search policy number" value={search} onChange={(e) => { setPage(1); setSearch(e.target.value); }} />
        <select className="rounded-md border px-3 py-2 text-sm" value={productType} onChange={(e) => { setPage(1); setProductType(e.target.value); }}>
          <option value="">All Product Types</option>
          {PRODUCT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className="rounded-md border px-3 py-2 text-sm" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All Statuses</option>
          {POLICY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="rounded-md border px-3 py-2 text-sm hover:bg-slate-50" onClick={() => { setSearch(''); setProductType(''); setStatus(''); setPage(1); }}>Clear</button>
      </div>

      {isLoading && <div>Loading...</div>}
      {error && <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">{(error as Error).message}</div>}

      {data && (
        <>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3">Policy</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Premium</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="px-4 py-3 font-mono text-xs">{p.policyNumber}</td>
                    <td className="px-4 py-3">{p.productType}</td>
                    <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                    <td className="px-4 py-3">{p.premium.toLocaleString()}</td>
                    <td className="px-4 py-3 text-xs">{fmt(p.startDate)} - {fmt(p.endDate)}</td>
                    <td className="px-4 py-3"><PolicyActions policy={p} onDelete={() => confirm('Delete draft policy?') && delMut.mutate(p.id)} onActivate={() => actMut.mutate(p.id)} onCancel={() => setCancelId(p.id)} /></td>
                  </tr>
                ))}
                {data.items.length === 0 && <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={6}>No policies found.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm text-slate-600">
            <div>Total: {data.totalItems}</div>
            <div className="flex gap-2">
              <button className="rounded border px-3 py-1 disabled:opacity-50" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
              <span className="px-2 py-1">Page {data.page} / {data.totalPages || 1}</span>
              <button className="rounded border px-3 py-1 disabled:opacity-50" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          </div>
        </>
      )}

      {cancelId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-lg">
            <h2 className="text-lg font-semibold">Cancel Policy</h2>
            <p className="mt-1 text-sm text-slate-600">Please provide a reason.</p>
            <textarea className="mt-4 w-full rounded-md border px-3 py-2 text-sm" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="mt-4 flex justify-end gap-2">
              <button className="rounded-md border px-4 py-2 text-sm" onClick={() => { setCancelId(null); setReason(''); }}>Close</button>
              <button className="rounded-md bg-red-600 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={!reason.trim() || cancelMut.isPending} onClick={() => cancelMut.mutate({ id: cancelId, reason })}>
                {cancelMut.isPending ? 'Cancelling...' : 'Cancel Policy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function fmt(s: string) {
  return s ? new Date(s).toLocaleDateString() : '-';
}
