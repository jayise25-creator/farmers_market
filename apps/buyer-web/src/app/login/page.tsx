'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Building2, Mail, Smartphone } from 'lucide-react';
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

  async function handleQuickBuyerEnter(persona: DemoPersonaKey, destination: string) {
    setSubmitting(true);
    setError(null);
    try {
      await ensureDemoSession(persona, true);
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

    if (authMethod === 'EMAIL') {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        setError('Please enter a valid email address.');
        setSubmitting(false);
        return;
      }

      try {
        const challenge = await requestEmailOtp(normalizedEmail, 'REGISTRATION');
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
      const challenge = await requestOtp(formatted, 'REGISTRATION');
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
      setInfo('Signed in as Buyer! Redirecting to onboarding & marketplace...');
      router.push('/onboarding');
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
        <div className="space-y-1.5 text-center">
          <Badge variant="verified">BUYER PORTAL ACCESS</Badge>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Buyer Sign In &amp; Registration
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Sign in or register as an Individual or Organisation Buyer to complete KYC and bid on verified lots.
          </p>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Building2 className="h-5 w-5 text-[var(--primary)]" />
                  Buyer OTP Authentication
                </CardTitle>
                <CardDescription className="text-xs">
                  Verify using your Email or Indian mobile number.
                </CardDescription>
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-zinc-50 p-1">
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
                <AlertTitle>OTP Sent</AlertTitle>
                <AlertDescription>{info}</AlertDescription>
              </Alert>
            ) : null}

            {!challengeId ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="buyer-displayName">Full Name / Business Name (optional)</Label>
                  <Input
                    id="buyer-displayName"
                    placeholder="e.g. Rajesh Traders"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>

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
                    : `Send ${authMethod === 'EMAIL' ? 'Email' : 'Mobile'} OTP`}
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
                    {submitting ? 'Verifying...' : 'Verify & Enter Buyer Portal'}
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

            {process.env.NEXT_PUBLIC_DEMO_MODE !== 'false' ? (
              <div className="border-t border-[var(--border)] pt-4 space-y-2">
                <p className="text-xs font-medium text-[var(--muted-foreground)]">
                  Quick Buyer Demo Access:
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleQuickBuyerEnter('BUYER_VERIFIED', '/')}
                  >
                    Verified Buyer
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleQuickBuyerEnter('BUYER_DRAFT', '/onboarding')}
                  >
                    Buyer Onboarding Draft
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
                    Buyer KYC Pending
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
