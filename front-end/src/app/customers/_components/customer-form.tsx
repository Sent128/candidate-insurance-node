'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CustomerRequest } from '@/lib/types';

const schema = z.object({
  nationalId: z.string().regex(/^\d{13}$/, 'National ID must be 13 digits'),
  firstName: z.string().min(1, 'Required').max(100),
  lastName: z.string().min(1, 'Required').max(100),
  dateOfBirth: z.string().min(1, 'Required'),
  email: z.string().email('Invalid email').max(200),
  phone: z.string().regex(/^\d{9,10}$/, 'Phone must be 9-10 digits').optional().or(z.literal(''))
});

type FormValues = z.infer<typeof schema>;

type Props = {
  initial?: CustomerRequest;
  submitLabel: string;
  onSubmit: (data: CustomerRequest) => Promise<void>;
};

export default function CustomerForm({ initial, submitLabel, onSubmit }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      nationalId: initial?.nationalId || '',
      firstName: initial?.firstName || '',
      lastName: initial?.lastName || '',
      dateOfBirth: initial?.dateOfBirth || '',
      email: initial?.email || '',
      phone: initial?.phone || ''
    }
  });

  return (
    <form
      className="space-y-4 rounded-xl border bg-white p-6"
      onSubmit={handleSubmit(async (values) => {
        try {
          await onSubmit({ ...values, phone: values.phone || null });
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
        <Field label="National ID" error={errors.nationalId?.message}><input className="input" {...register('nationalId')} /></Field>
        <Field label="Date of Birth" error={errors.dateOfBirth?.message}><input type="date" className="input" {...register('dateOfBirth')} /></Field>
        <Field label="First Name" error={errors.firstName?.message}><input className="input" {...register('firstName')} /></Field>
        <Field label="Last Name" error={errors.lastName?.message}><input className="input" {...register('lastName')} /></Field>
        <Field label="Email" error={errors.email?.message}><input type="email" className="input" {...register('email')} /></Field>
        <Field label="Phone" error={errors.phone?.message}><input className="input" {...register('phone')} /></Field>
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
