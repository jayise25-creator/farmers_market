'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { BuyerVerificationPanel } from '@/components/verification/buyer-verification-panel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { logout } from '@/lib/api/auth';
import { ApiClientError } from '@/lib/api/client';
import { ensureDemoSession } from '@/lib/api/demo';
import type { VerificationCaseDetail } from '@/lib/api/types';
import { getMyVerificationCase } from '@/lib/api/verification';
import { useLocale } from '@/lib/i18n/locale-context';
import { getEligibilityBadgeConfig } from '@/lib/verification-ui';

export default function BuyerVerificationPage() {
  const router = useRouter();
  const { messages } = useLocale();

  const [verificationCase, setVerificationCase] = React.useState<VerificationCaseDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadCase = React.useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      setError(null);
      try {
        const tokens = await ensureDemoSession('BUYER_PENDING_KYC');
        if (!tokens) {
          router.replace('/login');
          return;
        }
        try {
          const data = await getMyVerificationCase();
          setVerificationCase(data);
        } catch (err) {
          if (err instanceof ApiClientError && err.status === 401) {
            const recovered = await ensureDemoSession('BUYER_PENDING_KYC', true);
            if (recovered) {
              const retried = await getMyVerificationCase();
              setVerificationCase(retried);
              return;
            }
            router.replace('/login');
            return;
          }
          setError(
            err instanceof ApiClientError ? err.message : 'Unable to load verification dossier.',
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router],
  );

  React.useEffect(() => {
    void loadCase(false);
  }, [loadCase]);

  async function handleSignOut() {
    await logout();
    router.replace('/login');
  }

  const rightSlot = (
    <div className="flex items-center gap-2">
      <Link href="/profile/buyer">
        <Button variant="ghost" size="sm">
          Profile
        </Button>
      </Link>
      <Link href="/admin/verification">
        <Button variant="ghost" size="sm">
          Officer Queue
        </Button>
      </Link>
      <Button variant="outline" size="sm" onClick={handleSignOut}>
        {messages.common.signOut}
      </Button>
    </div>
  );

  if (loading) {
    return (
      <AppShell rightSlot={rightSlot}>
        <div className="mx-auto max-w-3xl space-y-4">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-64" />
              <Skeleton className="h-4 w-96" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
            </CardContent>
          </Card>
        </div>
      </AppShell>
    );
  }

  const eligibilityBadge = getEligibilityBadgeConfig(
    verificationCase?.buyerProfile?.eligibilityStatus,
  );

  return (
    <AppShell rightSlot={rightSlot}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <ShieldCheck className="h-6 w-6 text-[var(--primary)]" aria-hidden="true" />
              Buyer KYC & Verification Status
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Upload regulatory documents and track verification officer approval for marketplace bidding eligibility.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={eligibilityBadge.variant} data-testid="buyer-eligibility-pill">
              Eligibility: {eligibilityBadge.label}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadCase(true)}
              disabled={refreshing}
              data-testid="refresh-verification-status"
            >
              <RefreshCw
                className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </Button>
          </div>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <BuyerVerificationPanel
          verificationCase={verificationCase}
          onCaseUpdated={setVerificationCase}
        />

        <div className="flex flex-wrap justify-between gap-3 pt-2">
          <Link href="/onboarding/buyer">
            <Button variant="outline">Back to Onboarding Summary</Button>
          </Link>
          <Link href="/profile/buyer">
            <Button variant="secondary">Manage Buyer Profile</Button>
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
