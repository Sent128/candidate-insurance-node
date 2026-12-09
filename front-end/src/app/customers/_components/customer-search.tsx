'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function CustomerSearch({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    setValue(initial);
  }, [initial]);

  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set('search', value);
      else params.delete('search');
      params.set('page', '1');
      if ((searchParams.get('search') || '') !== value) {
        router.replace(`${pathname}?${params.toString()}`);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [value, pathname, router, searchParams]);

  return (
    <input
      aria-label="Search customers"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      placeholder="Search by name, email, national ID..."
      className="w-full rounded-md border px-3 py-2 text-sm"
    />
  );
}
