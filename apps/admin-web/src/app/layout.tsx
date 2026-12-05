import type { Metadata } from 'next';
import { LocaleProvider } from '@/lib/i18n/locale-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krishi Saathi — Human Inspector & Admin Command Center',
  description:
    'Admin Operations Dashboard, All WhatsApp Chats Explorer, Human Crop Quality Inspector, KYC & Support Queue.',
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
