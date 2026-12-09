'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import PolicyForm from '../../_components/policy-form';
import { getPolicy, updatePolicy } from '@/lib/services/policies';
import { Policy } from '@/lib/types';

export default function EditPolicyPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getPolicy(params.id).then(setPolicy).catch((e) => setError(e.message));
  }, [params.id]);

  if (error) return <div className="rounded-md bg-red-50 p-4 text-red-700">{error}</div>;
  if (!policy) return <div>Loading...</div>;
  if (policy.status !== 'Draft') return <div className="rounded-md bg-amber-50 p-4 text-amber-800">Only Draft policies can be edited.</div>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Edit Policy</h1>
      <PolicyForm
        initial={{
          customerId: policy.customerId,
          productType: policy.productType as any,
          startDate: policy.startDate,
          endDate: policy.endDate,
          sumInsured: policy.sumInsured,
          premium: policy.premium
        }}
        submitLabel="Update Policy"
        onSubmit={async (data) => {
          await updatePolicy(params.id, data);
          router.push('/policies');
          router.refresh();
        }}
      />
    </div>
  );
}
