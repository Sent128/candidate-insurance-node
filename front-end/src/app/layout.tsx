import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import Link from 'next/link';
import './globals.css';
import Providers from './providers';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'PolicyHub',
  description: 'Insurance Policy Management System'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.className} min-h-screen bg-slate-50 text-slate-900`}>
        <Providers>
          <header className="border-b bg-white">
            <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
              <Link href="/" className="text-xl font-semibold text-blue-700">
                PolicyHub
              </Link>
              <nav className="flex gap-4 text-sm font-medium">
                <Link href="/customers" className="text-slate-600 hover:text-blue-700">
                  Customers
                </Link>
                <Link href="/policies" className="text-slate-600 hover:text-blue-700">
                  Policies
                </Link>
              </nav>
            </div>
          </header>
          <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
