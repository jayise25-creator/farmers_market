import type { Metadata } from 'next';
import { LocaleProvider } from '@/lib/i18n/locale-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krishi Saathi — Verified Buyer Portal',
  description: 'Buyer onboarding, KYC verification, and verified agricultural marketplace bidding.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
