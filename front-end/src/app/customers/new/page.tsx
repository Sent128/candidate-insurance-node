'use client';

import { useRouter } from 'next/navigation';
import CustomerForm from '../_components/customer-form';
import { createCustomer } from '@/lib/services/customers';

export default function NewCustomerPage() {
  const router = useRouter();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">New Customer</h1>
      <CustomerForm
        submitLabel="Create Customer"
        onSubmit={async (data) => {
          await createCustomer(data);
          router.push('/customers');
          router.refresh();
        }}
      />
    </div>
  );
}
