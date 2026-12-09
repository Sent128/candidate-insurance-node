'use client';

import Link from 'next/link';
import { Policy } from '@/lib/types';

export function PolicyActions({
  policy,
  onDelete,
  onActivate,
  onCancel
}: {
  policy: Policy;
  onDelete: () => void;
  onActivate: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {policy.status === 'Draft' && (
        <Link href={`/policies/${policy.id}/edit`} className="rounded border px-2 py-1 text-xs hover:bg-slate-50">Edit</Link>
      )}
      {policy.status === 'Draft' && (
        <button onClick={onActivate} className="rounded border border-green-200 px-2 py-1 text-xs text-green-700 hover:bg-green-50">Activate</button>
      )}
      {(policy.status === 'Draft' || policy.status === 'Active') && (
        <button onClick={onCancel} className="rounded border border-amber-200 px-2 py-1 text-xs text-amber-700 hover:bg-amber-50">Cancel</button>
      )}
      {policy.status === 'Draft' && (
        <button onClick={onDelete} className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50">Delete</button>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    Draft: 'bg-slate-100 text-slate-700',
    Active: 'bg-green-100 text-green-700',
    Cancelled: 'bg-red-100 text-red-700',
    Expired: 'bg-amber-100 text-amber-700'
  };
  return <span className={`rounded-full px-2 py-1 text-xs font-medium ${cls[status] || 'bg-slate-100 text-slate-700'}`}>{status}</span>;
}
