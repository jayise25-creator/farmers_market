'use client';

import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/lib/i18n/locale-context';

export default function HomePage() {
  const { messages } = useLocale();

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>{messages.onboarding.title}</CardTitle>
            <CardDescription>{messages.onboarding.subtitle}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link href="/login" className="w-full">
              <Button variant="outline" className="w-full">
                {messages.auth.title}
              </Button>
            </Link>
            <Link href="/onboarding/buyer" className="w-full">
              <Button variant="outline" className="w-full">
                1. {messages.onboarding.title}
              </Button>
            </Link>
            <Link href="/profile/buyer" className="w-full">
              <Button variant="secondary" className="w-full">
                2. Buyer Profile &amp; KYC Status
              </Button>
            </Link>
            <Link href="/admin/verification" className="w-full">
              <Button variant="secondary" className="w-full">
                3. Verification Officer Dashboard
              </Button>
            </Link>
            <Link href="/demo/whatsapp" className="w-full sm:col-span-2">
              <Button className="w-full">
                4. WhatsApp Farmer Assistant &amp; Verified Buyer Live Bidding
              </Button>
            </Link>
            <Link href="/onboarding/buyer/verification" className="w-full sm:col-span-2">
              <Button variant="ghost" className="w-full border border-[var(--border)]">
                Buyer KYC Document Submission View
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
