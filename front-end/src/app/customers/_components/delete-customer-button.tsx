'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { deleteCustomer } from '@/lib/services/customers';
import { ApiError } from '@/lib/api';

export default function DeleteCustomerButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50"
      disabled={pending}
      onClick={() => {
        if (!confirm('Delete this customer?')) return;
        startTransition(async () => {
          try {
            await deleteCustomer(id);
            router.refresh();
          } catch (e) {
            const msg = e instanceof ApiError ? e.message : 'Delete failed';
            alert(msg);
          }
        });
      }}
    >
      {pending ? '...' : 'Delete'}
    </button>
  );
}
