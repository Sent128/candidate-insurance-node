'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { getCustomers } from '@/lib/services/customers';
import { Customer, PolicyRequest, PRODUCT_TYPES, ProductType } from '@/lib/types';

const schema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  productType: z.enum(['Life', 'Health', 'Motor', 'Travel'], { message: 'Product type is required' }),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  sumInsured: z.coerce.number().positive('Sum insured must be greater than 0'),
  premium: z.coerce.number().positive('Premium must be greater than 0')
}).refine((d) => new Date(d.endDate) > new Date(d.startDate), {
  message: 'End date must be after start date',
  path: ['endDate']
}).refine((d) => d.premium <= d.sumInsured, {
  message: 'Premium must not exceed sum insured',
  path: ['premium']
});

type FormValues = z.infer<typeof schema>;

type Props = {
  initial?: PolicyRequest;
  submitLabel: string;
  onSubmit: (data: PolicyRequest) => Promise<void>;
};

function toLocalInput(value?: string) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value.slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function PolicyForm({ initial, submitLabel, onSubmit }: Props) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(schema) as any,
    defaultValues: {
      customerId: initial?.customerId || '',
      productType: (initial?.productType as ProductType) || 'Life',
      startDate: toLocalInput(initial?.startDate),
      endDate: toLocalInput(initial?.endDate),
      sumInsured: initial?.sumInsured ?? 0,
      premium: initial?.premium ?? 0
    }
  });

  useEffect(() => {
    getCustomers({ page: 1, pageSize: 100 })
      .then((res) => setCustomers(res.items))
      .catch(() => setCustomers([]));
  }, []);

  return (
    <form
      className="space-y-4 rounded-xl border bg-white p-6"
      onSubmit={handleSubmit(async (values) => {
        try {
          await onSubmit({
            ...values,
            startDate: new Date(values.startDate).toISOString(),
            endDate: new Date(values.endDate).toISOString()
          });
        } catch (e: any) {
          const fieldErrors = e?.problem?.errors;
          if (fieldErrors && typeof fieldErrors === 'object') {
            Object.entries(fieldErrors).forEach(([k, v]) => {
              const key = k.charAt(0).toLowerCase() + k.slice(1);
              if (key in values) setError(key as keyof FormValues, { message: Array.isArray(v) ? v[0] : String(v) });
            });
          }
          setError('root', { message: e?.message || 'Save failed' });
        }
      })}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Customer" error={errors.customerId?.message}>
          <select className="input" {...register('customerId')}>
            <option value="">Select customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.firstName} {c.lastName} ({c.nationalId})</option>
            ))}
          </select>
        </Field>
        <Field label="Product Type" error={errors.productType?.message}>
          <select className="input" {...register('productType')}>
            {PRODUCT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Start Date" error={errors.startDate?.message}>
          <input type="datetime-local" className="input" {...register('startDate')} />
        </Field>
        <Field label="End Date" error={errors.endDate?.message}>
          <input type="datetime-local" className="input" {...register('endDate')} />
        </Field>
        <Field label="Sum Insured" error={errors.sumInsured?.message}>
          <input type="number" step="0.01" className="input" {...register('sumInsured')} />
        </Field>
        <Field label="Premium" error={errors.premium?.message}>
          <input type="number" step="0.01" className="input" {...register('premium')} />
        </Field>
      </div>
      {errors.root?.message && <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{errors.root.message}</div>}
      <button disabled={isSubmitting} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
        {isSubmitting ? 'Saving...' : submitLabel}
      </button>
      <style jsx>{`
        .input { width: 100%; border: 1px solid #cbd5e1; border-radius: 0.375rem; padding: 0.5rem 0.75rem; font-size: 0.875rem; }
      `}</style>
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}
