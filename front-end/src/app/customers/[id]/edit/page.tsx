'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import CustomerForm from '../../_components/customer-form';
import { getCustomer, updateCustomer } from '@/lib/services/customers';
import { Customer } from '@/lib/types';

export default function EditCustomerPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCustomer(params.id).then(setCustomer).catch((e) => setError(e.message));
  }, [params.id]);

  if (error) return <div className="rounded-md bg-red-50 p-4 text-red-700">{error}</div>;
  if (!customer) return <div>Loading...</div>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Edit Customer</h1>
      <CustomerForm
        initial={{
          nationalId: customer.nationalId,
          firstName: customer.firstName,
          lastName: customer.lastName,
          dateOfBirth: customer.dateOfBirth,
          email: customer.email,
          phone: customer.phone
        }}
        submitLabel="Update Customer"
        onSubmit={async (data) => {
          await updateCustomer(params.id, data);
          router.push('/customers');
          router.refresh();
        }}
      />
    </div>
  );
}
