'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Mail, ShieldCheck, Smartphone } from 'lucide-react';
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
import { ensureDemoSession } from '@/lib/api/demo';

function normalizeE164Phone(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  return `+${cleaned.replace(/[^\d]/g, '')}`;
}

export default function AdminLoginPage() {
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

  async function handleQuickOperatorEnter() {
    setSubmitting(true);
    setError(null);
    try {
      await ensureDemoSession('VERIFICATION_OFFICER', true);
      window.dispatchEvent(new Event('fm-demo-persona-changed'));
      router.push('/');
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to enter Inspector & Admin Command Center.',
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
        setError('Please enter a valid officer email address.');
        setSubmitting(false);
        return;
      }

      try {
        const challenge = await requestEmailOtp(normalizedEmail, 'REGISTRATION');
        setChallengeId(challenge.challengeId);
        setCode('');
        setInfo(`6-digit OTP sent to ${normalizedEmail}. Enter it below.`);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to send Email OTP.');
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
      setInfo(`6-digit OTP sent via SMS to ${formatted}.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to send SMS OTP.');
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
          registrationRole: 'VERIFICATION_OFFICER',
          displayName: displayName.trim() || undefined,
        });
      } else {
        await verifyOtp({
          challengeId,
          code: code.trim(),
          phoneNumber: normalizedPhone || normalizeE164Phone(phoneNumber.trim()),
          registrationRole: 'VERIFICATION_OFFICER',
          displayName: displayName.trim() || undefined,
        });
      }
      window.dispatchEvent(new Event('fm-demo-persona-changed'));
      router.push('/');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Invalid or expired OTP.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell wide={false}>
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-1.5 text-center">
          <Badge variant="pendingVerification">INSPECTOR &amp; ADMIN ACCESS</Badge>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Human Inspector &amp; Platform Admin Sign In
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Authenticate to inspect crop media, manage Buyer/Farmer KYC, view all WhatsApp chats, and administer accounts.
          </p>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <ShieldCheck className="h-5 w-5 text-[var(--primary)]" />
                  Operator OTP Authentication
                </CardTitle>
                <CardDescription className="text-xs">
                  Sign in as Verification Officer / Administrator.
                </CardDescription>
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-zinc-50 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod('EMAIL');
                    setChallengeId(null);
                    setError(null);
                  }}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                    authMethod === 'EMAIL'
                      ? 'bg-[var(--primary)] text-white'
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
                  }}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                    authMethod === 'PHONE'
                      ? 'bg-[var(--primary)] text-white'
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
                  <Label htmlFor="admin-display">Officer Name (optional)</Label>
                  <Input
                    id="admin-display"
                    placeholder="e.g. Anita Deshmukh"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
                {authMethod === 'EMAIL' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-email">Email Address</Label>
                    <Input
                      id="admin-email"
                      type="email"
                      placeholder="inspector@krishisaathi.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-phone">Mobile Number</Label>
                    <Input
                      id="admin-phone"
                      type="tel"
                      placeholder="+919845098450"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      required
                    />
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Sending OTP...' : 'Send Operator OTP'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="admin-otp">6-Digit OTP</Label>
                  <Input
                    id="admin-otp"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Verifying...' : 'Verify & Open Command Center'}
                </Button>
              </form>
            )}

            {process.env.NEXT_PUBLIC_DEMO_MODE !== 'false' ? (
              <div className="border-t border-[var(--border)] pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={submitting}
                  onClick={() => void handleQuickOperatorEnter()}
                >
                  Quick Enter as Anita Deshmukh (Inspector + Platform Administrator)
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
