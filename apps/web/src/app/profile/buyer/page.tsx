'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { logout } from '@/lib/api/auth';
import { getBuyerOnboarding, updateBuyerProfile } from '@/lib/api/buyer-onboarding';
import { ApiClientError } from '@/lib/api/client';
import { ensureDemoSession } from '@/lib/api/demo';
import { BuyerVerificationPanel } from '@/components/verification/buyer-verification-panel';
import { getMyVerificationCase } from '@/lib/api/verification';
import type { BuyerEligibilityStatus, BuyerOnboardingState, VerificationCaseDetail } from '@/lib/api/types';
import { useLocale } from '@/lib/i18n/locale-context';
import { LOCALE_LABELS, normalizeLocale, SUPPORTED_LOCALES, type SupportedLocale } from '@/lib/i18n/locales';
import { validateProfileUpdate } from '@/lib/onboarding-validation';

function eligibilityBadge(status: BuyerEligibilityStatus) {
  switch (status) {
    case 'ELIGIBLE':
      return { variant: 'verified' as const, label: 'VERIFIED' };
    case 'INELIGIBLE':
    case 'SUSPENDED':
      return { variant: 'rejected' as const, label: 'REJECTED' };
    default:
      return { variant: 'pendingVerification' as const, label: 'PENDING_VERIFICATION' };
  }
}

export default function BuyerProfilePage() {
  const router = useRouter();
  const { messages, setLocale } = useLocale();

  const [state, setState] = React.useState<BuyerOnboardingState | null>(null);
  const [verificationCase, setVerificationCase] = React.useState<VerificationCaseDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const [contactName, setContactName] = React.useState('');
  const [contactEmail, setContactEmail] = React.useState('');
  const [preferredLocale, setPreferredLocale] = React.useState<SupportedLocale>('en');

  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const tokens = await ensureDemoSession('BUYER_PENDING_KYC');
        if (!active) return;
        if (!tokens) {
          router.replace('/login');
          return;
        }

        const hydrateProfile = (
          data: BuyerOnboardingState,
          myCase: VerificationCaseDetail | null,
        ) => {
          const nextLocale = normalizeLocale(data.buyerProfile.preferredLocale);
          setState(data);
          setVerificationCase(myCase);
          setContactName(data.buyerProfile.contactName ?? '');
          setContactEmail(data.buyerProfile.contactEmail ?? '');
          setPreferredLocale(nextLocale);
          setLocale(nextLocale);
        };

        try {
          const [data, myCase] = await Promise.all([
            getBuyerOnboarding(),
            getMyVerificationCase().catch(() => null),
          ]);
          if (!active) return;
          hydrateProfile(data, myCase);
        } catch (err) {
          if (!active) return;
          if (err instanceof ApiClientError && err.status === 401) {
            const recovered = await ensureDemoSession('BUYER_PENDING_KYC', true);
            if (!active) return;
            if (recovered) {
              const [data, myCase] = await Promise.all([
                getBuyerOnboarding(),
                getMyVerificationCase().catch(() => null),
              ]);
              if (!active) return;
              hydrateProfile(data, myCase);
              return;
            }
            router.replace('/login');
            return;
          }
          setError(err instanceof ApiClientError ? err.message : 'Unable to load buyer profile.');
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof ApiClientError ? err.message : 'Unable to load buyer profile.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [router, setLocale]);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const errors = validateProfileUpdate({
      contactName,
      contactEmail,
      preferredLocale,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSaving(true);

    try {
      const updated = await updateBuyerProfile({
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
        preferredLocale,
      });
      setState((prev) => (prev ? { ...prev, buyerProfile: updated } : prev));
      setLocale(normalizeLocale(updated.preferredLocale));
      setSuccessMsg(messages.onboarding.profileUpdatedNotice);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update buyer profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLocaleSync(next: SupportedLocale) {
    setPreferredLocale(next);
    if (!state) return;
    try {
      const updated = await updateBuyerProfile({ preferredLocale: next });
      setState({ ...state, buyerProfile: updated });
      setSuccessMsg(messages.onboarding.profileUpdatedNotice);
    } catch {
      // Non-blocking sync
    }
  }

  async function handleSignOut() {
    await logout();
    router.replace('/login');
  }

  const rightSlot = (
    <div className="flex items-center gap-2">
      <Link href="/onboarding/buyer">
        <Button variant="ghost" size="sm">
          Onboarding
        </Button>
      </Link>
      <Link href="/onboarding/buyer/verification">
        <Button variant="ghost" size="sm">
          KYC Verification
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
        <div className="mx-auto max-w-2xl space-y-4">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-72" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </CardContent>
          </Card>
        </div>
      </AppShell>
    );
  }

  const bp = state?.buyerProfile;
  const op = state?.organisationProfile;
  const onboardingVariant =
    bp?.onboardingStatus === 'SUBMITTED'
      ? 'submitted'
      : bp?.onboardingStatus === 'DRAFT'
        ? 'draft'
        : 'notStarted';
  const eligibility = eligibilityBadge(bp?.eligibilityStatus ?? 'PENDING');

  return (
    <AppShell onLocaleSync={handleLocaleSync} rightSlot={rightSlot}>
      <div className="mx-auto max-w-2xl space-y-6">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Buyer Profile & Status</CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={onboardingVariant} data-testid="profile-onboarding-status">
                  {bp?.onboardingStatus ?? 'NOT_STARTED'}
                </Badge>
                <Badge variant={eligibility.variant} data-testid="profile-eligibility-status">
                  {bp?.eligibilityStatus ?? 'PENDING'}
                </Badge>
              </div>
            </div>
            <CardDescription>
              Onboarding completion and verification eligibility status. Manage KYC documents below or open the full verification view.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <span className="text-xs text-[var(--muted-foreground)]">Submitted at</span>
                <p className="font-medium" data-testid="profile-submitted-at">
                  {bp?.submittedAt ? new Date(bp.submittedAt).toLocaleString() : 'Not submitted yet'}
                </p>
              </div>
              <div>
                <span className="text-xs text-[var(--muted-foreground)]">Buyer type</span>
                <p className="font-medium">{bp?.buyerType ?? 'Unassigned'}</p>
              </div>
              <div>
                <span className="text-xs text-[var(--muted-foreground)]">Operating location</span>
                <p className="font-medium">
                  {bp?.operatingDistrict && bp?.operatingState
                    ? `${bp.operatingDistrict}, ${bp.operatingState}`
                    : 'Not provided'}
                </p>
              </div>
            </div>

            {op ? (
              <>
                <Separator />
                <div className="space-y-2">
                  <h3 className="font-semibold">Organisation Details</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.tradeName}
                      </span>
                      <p className="font-medium" data-testid="profile-org-tradeName">
                        {op.tradeName}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.organisationType}
                      </span>
                      <p className="font-medium">{op.organisationType}</p>
                    </div>
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.businessAddress}
                      </span>
                      <p className="font-medium">{op.businessAddress}</p>
                    </div>
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.registeredAddress}
                      </span>
                      <p className="font-medium">{op.registeredAddress}</p>
                    </div>
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contact Preferences</CardTitle>
            <CardDescription>
              Update your buyer contact name, email, and preferred marketplace language without affecting onboarding or verification state.
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleSave}>
            <CardContent className="space-y-4">
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              {successMsg ? (
                <Alert variant="success" data-testid="profile-save-success">
                  <AlertTitle>{successMsg}</AlertTitle>
                </Alert>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="profileContactName">{messages.onboarding.fields.contactName}</Label>
                <Input
                  id="profileContactName"
                  data-testid="profile-input-contactName"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
                {fieldErrors.contactName ? (
                  <p className="text-xs text-[var(--destructive)]">{fieldErrors.contactName}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="profileContactEmail">{messages.onboarding.fields.contactEmail}</Label>
                <Input
                  id="profileContactEmail"
                  type="email"
                  data-testid="profile-input-contactEmail"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
                {fieldErrors.contactEmail ? (
                  <p className="text-xs text-[var(--destructive)]">{fieldErrors.contactEmail}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="profilePreferredLocale">
                  {messages.onboarding.fields.preferredLocale}
                </Label>
                <Select
                  id="profilePreferredLocale"
                  data-testid="profile-select-preferredLocale"
                  value={preferredLocale}
                  onChange={(e) => setPreferredLocale(normalizeLocale(e.target.value))}
                >
                  {SUPPORTED_LOCALES.map((code) => (
                    <option key={code} value={code}>
                      {LOCALE_LABELS[code]}
                    </option>
                  ))}
                </Select>
              </div>
            </CardContent>
            <CardFooter className="flex justify-between gap-3">
              <Link href="/onboarding/buyer">
                <Button type="button" variant="outline">
                  Back to Onboarding
                </Button>
              </Link>
              <Button type="submit" data-testid="profile-save-button" disabled={saving}>
                {saving ? messages.common.saving : 'Save Profile'}
              </Button>
            </CardFooter>
          </form>
        </Card>

        {verificationCase ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">KYC Verification &amp; Documents</h2>
              <Link href="/onboarding/buyer/verification">
                <Button variant="outline" size="sm">
                  Open Full Verification View
                </Button>
              </Link>
            </div>
            <BuyerVerificationPanel
              verificationCase={verificationCase}
              onCaseUpdated={(updated) => {
                setVerificationCase(updated);
                if (updated.buyerProfile) {
                  setState((prev) =>
                    prev ? { ...prev, buyerProfile: updated.buyerProfile! } : prev,
                  );
                }
              }}
            />
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
