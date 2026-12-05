'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  LogIn,
  Mail,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getBuyerOnboarding } from '@/lib/api/buyer-onboarding';
import { ApiClientError } from '@/lib/api/client';
import {
  requestEmailOtp,
  requestOtp,
  verifyEmailOtp,
  verifyOtp,
} from '@/lib/api/auth';
import { type DemoPersonaKey, ensureDemoSession } from '@/lib/api/demo';

function normalizeE164Phone(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  return `+${cleaned.replace(/[^\d]/g, '')}`;
}

export default function BuyerLoginPage() {
  const router = useRouter();
  const [accountMode, setAccountMode] = React.useState<'REGISTER' | 'LOGIN'>('REGISTER');
  const [authMethod, setAuthMethod] = React.useState<'EMAIL' | 'PHONE'>('EMAIL');
  const [displayName, setDisplayName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phoneNumber, setPhoneNumber] = React.useState('');
  const [normalizedPhone, setNormalizedPhone] = React.useState('');
  const [challengeId, setChallengeId] = React.useState<string | null>(null);
  const [code, setCode] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('mode');
      if (m === 'login') setAccountMode('LOGIN');
      else if (m === 'register') setAccountMode('REGISTER');
    }
  }, []);

  async function routeAfterBuyerAuth() {
    window.dispatchEvent(new Event('fm-demo-persona-changed'));
    try {
      const onboarding = await getBuyerOnboarding();
      if (onboarding.buyerProfile.onboardingStatus !== 'SUBMITTED') {
        router.push('/onboarding');
        return;
      }
      if (onboarding.buyerProfile.eligibilityStatus !== 'ELIGIBLE') {
        router.push('/onboarding/verification');
        return;
      }
      router.push('/');
    } catch {
      router.push('/onboarding');
    }
  }

  async function handleQuickBuyerEnter(persona: DemoPersonaKey, destination: string) {
    setSubmitting(true);
    setError(null);
    try {
      await ensureDemoSession(persona, true);
      window.dispatchEvent(new Event('fm-demo-persona-changed'));
      router.push(destination);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to enter Buyer Portal.',
      );
      setSubmitting(false);
    }
  }

  async function handleRequestOtp(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    const purpose = accountMode === 'REGISTER' ? 'REGISTRATION' : 'LOGIN';

    if (authMethod === 'EMAIL') {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        setError('Please enter a valid email address.');
        setSubmitting(false);
        return;
      }

      try {
        const challenge = await requestEmailOtp(normalizedEmail, purpose);
        setChallengeId(challenge.challengeId);
        setCode('');
        setInfo(
          `A unique 6-digit verification code has been emailed to ${normalizedEmail}. Enter it below to continue.`,
        );
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to send Email OTP. Please check your email address.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const formatted = normalizeE164Phone(phoneNumber.trim());
    setNormalizedPhone(formatted);

    try {
      const challenge = await requestOtp(formatted, purpose);
      setChallengeId(challenge.challengeId);
      setCode('');
      setInfo(
        `A 6-digit OTP has been sent via SMS to ${formatted}. Enter the code below.`,
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to send SMS OTP. Enter +91 followed by 10 digits.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(event: React.FormEvent) {
    event.preventDefault();
    if (!challengeId) return;
    setError(null);
    setSubmitting(true);

    try {
      if (authMethod === 'EMAIL') {
        await verifyEmailOtp({
          challengeId,
          code: code.trim(),
          email: email.trim().toLowerCase(),
          registrationRole: 'BUYER',
          displayName: displayName.trim() || undefined,
        });
      } else {
        await verifyOtp({
          challengeId,
          code: code.trim(),
          phoneNumber: normalizedPhone || normalizeE164Phone(phoneNumber.trim()),
          registrationRole: 'BUYER',
          displayName: displayName.trim() || undefined,
        });
      }
      setInfo('Signed in cleanly! Checking your onboarding and KYC status...');
      await routeAfterBuyerAuth();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Invalid or expired OTP code.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="verified">BUYER ACCOUNT &amp; ONBOARDING ACCESS</Badge>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {accountMode === 'REGISTER'
              ? 'Create Your Verified Buyer Account'
              : 'Sign In to Your Buyer Account'}
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            {accountMode === 'REGISTER'
              ? 'Step 1: Register with Email or Mobile OTP -> Step 2: Complete Onboarding -> Step 3: Verify KYC to Bid.'
              : 'Welcome back! Sign in cleanly — we will automatically take you to onboarding, KYC tracking, or live bidding.'}
          </p>
        </div>

        {/* New User vs Existing Login Mode Tabs */}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5">
          <button
            type="button"
            onClick={() => {
              setAccountMode('REGISTER');
              setChallengeId(null);
              setError(null);
              setInfo(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
              accountMode === 'REGISTER'
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs'
                : 'text-[var(--foreground)] hover:bg-[var(--muted)]'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            New User Registration
          </button>
          <button
            type="button"
            onClick={() => {
              setAccountMode('LOGIN');
              setChallengeId(null);
              setError(null);
              setInfo(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
              accountMode === 'LOGIN'
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs'
                : 'text-[var(--foreground)] hover:bg-[var(--muted)]'
            }`}
          >
            <LogIn className="h-4 w-4" />
            Existing User Login
          </button>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Building2 className="h-5 w-5 text-[var(--primary)]" />
                  {accountMode === 'REGISTER' ? 'New Buyer Sign Up' : 'Buyer Sign In'}
                </CardTitle>
                <CardDescription className="text-xs">
                  Verify using your Email address or Indian mobile number.
                </CardDescription>
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod('EMAIL');
                    setChallengeId(null);
                    setError(null);
                    setInfo(null);
                  }}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    authMethod === 'EMAIL'
                      ? 'bg-[var(--primary)] text-white shadow-xs'
                      : 'text-zinc-700 hover:bg-zinc-200/70'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod('PHONE');
                    setChallengeId(null);
                    setError(null);
                    setInfo(null);
                  }}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    authMethod === 'PHONE'
                      ? 'bg-[var(--primary)] text-white shadow-xs'
                      : 'text-zinc-700 hover:bg-zinc-200/70'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Mobile OTP
                </button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertTitle>Authentication Notice</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {info ? (
              <Alert variant="success">
                <AlertTitle>Status</AlertTitle>
                <AlertDescription>{info}</AlertDescription>
              </Alert>
            ) : null}

            {!challengeId ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                {accountMode === 'REGISTER' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="buyer-displayName">Full Name or Business Trade Name</Label>
                    <Input
                      id="buyer-displayName"
                      placeholder="e.g. Rajesh Agro Traders"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                    />
                  </div>
                ) : null}

                {authMethod === 'EMAIL' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="buyer-email">Buyer Email Address</Label>
                    <Input
                      id="buyer-email"
                      type="email"
                      placeholder="buyer@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="buyer-phone">Mobile Number (10 digits or +91)</Label>
                    <Input
                      id="buyer-phone"
                      type="tel"
                      placeholder="9845098450"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      required
                    />
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting
                    ? 'Sending OTP...'
                    : accountMode === 'REGISTER'
                      ? `Continue as New Buyer (${authMethod === 'EMAIL' ? 'Email' : 'Mobile'} OTP)`
                      : `Send Sign-In ${authMethod === 'EMAIL' ? 'Email' : 'Mobile'} OTP`}
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="buyer-otp">Enter 6-Digit Verification Code</Label>
                  <Input
                    id="buyer-otp"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" className="flex-1" disabled={submitting}>
                    {submitting ? 'Verifying...' : 'Verify OTP & Continue'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => {
                      setChallengeId(null);
                      setInfo(null);
                      setError(null);
                    }}
                  >
                    Change {authMethod === 'EMAIL' ? 'Email' : 'Number'}
                  </Button>
                </div>
              </form>
            )}

            <div className="rounded-lg border border-[var(--border)] bg-[var(--secondary)]/45 p-3 text-xs text-[var(--muted-foreground)] space-y-1">
              <p className="font-semibold text-[var(--foreground)]">What happens next?</p>
              <p className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                If you haven&apos;t completed Buyer Onboarding yet, we open the quick 3-step onboarding form automatically.
              </p>
              <p className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                Once your KYC documents are verified, live bidding unlocks immediately across all harvest lots.
              </p>
            </div>

            {process.env.NEXT_PUBLIC_DEMO_MODE !== 'false' ? (
              <div className="border-t border-[var(--border)] pt-4 space-y-2">
                <p className="text-xs font-medium text-[var(--muted-foreground)]">
                  Instant Demo Accounts (Test Verified vs Unverified Flow):
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleQuickBuyerEnter('BUYER_VERIFIED', '/')}
                  >
                    Verified Buyer (Can Bid)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleQuickBuyerEnter('BUYER_DRAFT', '/onboarding')}
                  >
                    Draft Onboarding
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() =>
                      void handleQuickBuyerEnter('BUYER_PENDING_KYC', '/onboarding/verification')
                    }
                  >
                    KYC Pending Approval
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
