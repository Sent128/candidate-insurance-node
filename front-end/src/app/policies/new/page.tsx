'use client';

import { useRouter } from 'next/navigation';
import PolicyForm from '../_components/policy-form';
import { createPolicy } from '@/lib/services/policies';

export default function NewPolicyPage() {
  const router = useRouter();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">New Policy</h1>
      <PolicyForm
        submitLabel="Create Policy"
        onSubmit={async (data) => {
          await createPolicy(data);
          router.push('/policies');
          router.refresh();
        }}
      />
    </div>
  );
}
