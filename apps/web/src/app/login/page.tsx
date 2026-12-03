'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Building2,
  CheckCircle2,
  Mail,
  MessageSquare,
  ShieldCheck,
  Smartphone,
  Sprout,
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
import { ApiClientError } from '@/lib/api/client';
import {
  type LoginRole,
  requestEmailOtp,
  requestOtp,
  verifyEmailOtp,
  verifyOtp,
} from '@/lib/api/auth';
import { type DemoPersonaKey, ensureDemoSession } from '@/lib/api/demo';

interface WebRoleOption {
  role: Extract<LoginRole, 'BUYER' | 'VERIFICATION_OFFICER'>;
  title: string;
  subtitle: string;
  channelBadge: string;
  redirectPath: string;
  quickPersona: DemoPersonaKey;
  quickLabel: string;
  icon: React.ReactNode;
}

const WEB_ROLE_OPTIONS: WebRoleOption[] = [
  {
    role: 'BUYER',
    title: 'Buyer',
    subtitle:
      'Complete KYC onboarding, browse Human-Verified crop lots, and place competitive anonymous bids.',
    channelBadge: 'Buyer Marketplace & KYC',
    redirectPath: '/buyer',
    quickPersona: 'BUYER_VERIFIED',
    quickLabel: 'Quick Enter as Punjab Agro (Verified Buyer)',
    icon: <Building2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />,
  },
  {
    role: 'VERIFICATION_OFFICER',
    title: 'Human Inspector / Coordinator',
    subtitle:
      'Verify farmer WhatsApp crop media (with Gemini AI grade advisory), review Buyer/Farmer KYC, and manage Meta WhatsApp.',
    channelBadge: 'Crop Review + KYC + WhatsApp',
    redirectPath: '/inspector',
    quickPersona: 'VERIFICATION_OFFICER',
    quickLabel: 'Quick Enter as Anita Deshmukh (Inspector & Coordinator)',
    icon: <ShieldCheck className="h-5 w-5 text-amber-700" aria-hidden="true" />,
  },
];

function normalizeE164Phone(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  return `+${cleaned.replace(/[^\d]/g, '')}`;
}

export default function LoginPage() {
  const router = useRouter();

  const [selectedRole, setSelectedRole] = React.useState<
    'BUYER' | 'VERIFICATION_OFFICER'
  >('BUYER');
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

  const activeRoleMeta =
    WEB_ROLE_OPTIONS.find((r) => r.role === selectedRole) ?? WEB_ROLE_OPTIONS[0]!;

  async function handleRequestOtp(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    if (authMethod === 'EMAIL') {
      const normalizedEmail = email.trim().toLowerCase();
      try {
        const challenge = await requestEmailOtp(normalizedEmail, 'REGISTRATION');
        setChallengeId(challenge.challengeId);
        setCode('');
        setInfo(
          `A unique 6-digit verification code has been emailed to ${normalizedEmail}. Check your inbox (and spam folder) and enter it below.`,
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
        `A unique 6-digit OTP has been sent via SMS to ${formatted}. Enter the code received on your phone below.`,
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to send SMS OTP. Use +91 followed by 10 digits.',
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
          registrationRole: selectedRole,
          displayName: displayName.trim() || undefined,
        });
      } else {
        await verifyOtp({
          challengeId,
          code: code.trim(),
          phoneNumber: normalizedPhone || normalizeE164Phone(phoneNumber.trim()),
          registrationRole: selectedRole,
          displayName: displayName.trim() || undefined,
        });
      }
      setInfo(`Signed in as ${activeRoleMeta.title}! Redirecting...`);
      router.push(activeRoleMeta.redirectPath);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Invalid or expired OTP code.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="text-center space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Web Portal Sign In — Buyer &amp; Human Inspector
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Select <strong>Buyer</strong> or <strong>Human Inspector / Coordinator</strong> to sign in with Email OTP or Mobile SMS OTP.
          </p>
        </div>

        {/* 2 Active Web Login Role Tiles */}
        <div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Select web login role"
        >
          {WEB_ROLE_OPTIONS.map((option) => {
            const isSelected = option.role === selectedRole;
            return (
              <button
                key={option.role}
                type="button"
                role="radio"
                aria-checked={isSelected}
                data-testid={`login-role-${option.role}`}
                disabled={submitting}
                onClick={() => {
                  setSelectedRole(option.role);
                  setError(null);
                }}
                className={`flex flex-col justify-between rounded-xl border-2 p-4 text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[var(--primary)] bg-emerald-50/70 shadow-sm'
                    : 'border-[var(--border)] bg-[var(--card)] hover:border-emerald-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white shadow-xs">
                      {option.icon}
                    </span>
                    {isSelected ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Selected
                      </span>
                    ) : null}
                  </div>
                  <div>
                    <p className="text-base font-bold text-[var(--foreground)]">
                      {option.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                      {option.subtitle}
                    </p>
                  </div>
                </div>
                <div className="mt-3 border-t border-zinc-200/80 pt-2">
                  <Badge variant="verified">{option.channelBadge}</Badge>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mx-auto max-w-lg">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Continue as {activeRoleMeta.title}
              </CardTitle>
              <CardDescription>
                {selectedRole === 'BUYER'
                  ? 'Sign in with a unique OTP sent to your Email or Mobile to browse Human-Verified lots, complete KYC, and place masked bids.'
                  : 'Sign in as a Human Quality Inspector / Coordinator via Email OTP or Mobile SMS OTP to verify farmer WhatsApp crop media and KYC cases.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Auth Method Toggle: Email OTP vs Mobile SMS OTP */}
              <div
                className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border)] bg-zinc-100/80 p-1"
                role="tablist"
                aria-label="Choose OTP delivery method"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'EMAIL'}
                  data-testid="login-method-email"
                  disabled={submitting}
                  onClick={() => {
                    setAuthMethod('EMAIL');
                    setChallengeId(null);
                    setCode('');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    authMethod === 'EMAIL'
                      ? 'bg-white text-emerald-800 shadow-xs ring-1 ring-emerald-200'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Email OTP
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'PHONE'}
                  data-testid="login-method-phone"
                  disabled={submitting}
                  onClick={() => {
                    setAuthMethod('PHONE');
                    setChallengeId(null);
                    setCode('');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    authMethod === 'PHONE'
                      ? 'bg-white text-emerald-800 shadow-xs ring-1 ring-emerald-200'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Mobile SMS OTP
                </button>
              </div>

              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              {info ? (
                <Alert variant="success">
                  <AlertTitle>{info}</AlertTitle>
                </Alert>
              ) : null}

              {!challengeId ? (
                <form onSubmit={handleRequestOtp} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="displayName">
                      Your Name / Organisation (Optional for existing users)
                    </Label>
                    <Input
                      id="displayName"
                      placeholder={
                        selectedRole === 'BUYER'
                          ? 'e.g. Sahyadri Fresh Produce'
                          : 'e.g. Anita Deshmukh'
                      }
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </div>

                  {authMethod === 'EMAIL' ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="emailAddress">Email Address</Label>
                      <Input
                        id="emailAddress"
                        name="emailAddress"
                        data-testid="login-email-input"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        required
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                      <p className="text-xs text-[var(--muted-foreground)]">
                        A unique 6-digit verification code will be sent privately to your email inbox.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="phoneNumber">Mobile Number</Label>
                      <Input
                        id="phoneNumber"
                        name="phoneNumber"
                        data-testid="login-phone-input"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        required
                        placeholder="+91 98450 12345 or 9845012345"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                      />
                      <p className="text-xs text-[var(--muted-foreground)]">
                        10-digit Indian numbers automatically default to +91.
                      </p>
                    </div>
                  )}

                  <Button
                    type="submit"
                    data-testid="login-send-otp"
                    className="w-full"
                    disabled={
                      submitting ||
                      (authMethod === 'EMAIL'
                        ? !email.trim().includes('@')
                        : phoneNumber.trim().length < 8)
                    }
                  >
                    {submitting
                      ? 'Sending OTP...'
                      : authMethod === 'EMAIL'
                        ? `Send OTP to Email (${activeRoleMeta.title})`
                        : `Send SMS OTP (${activeRoleMeta.title})`}
                  </Button>
                </form>
              ) : (
                <form
                  onSubmit={handleVerifyOtp}
                  data-challenge-id={challengeId}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="otpCode">6-Digit OTP Code</Label>
                    <Input
                      id="otpCode"
                      name="otpCode"
                      data-testid="login-otp-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      placeholder="Enter 6-digit code"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <Button
                      type="submit"
                      data-testid="login-verify-otp"
                      className="w-full"
                      disabled={submitting || code.trim().length !== 6}
                    >
                      {submitting
                        ? 'Verifying...'
                        : `Verify & Open ${activeRoleMeta.title} Portal`}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full"
                      disabled={submitting}
                      onClick={() => {
                        setChallengeId(null);
                        setCode('');
                        setError(null);
                        setInfo(null);
                      }}
                    >
                      {authMethod === 'EMAIL'
                        ? 'Change Email Address'
                        : 'Change Mobile Number'}
                    </Button>
                  </div>
                </form>
              )}

              <div className="border-t border-[var(--border)] pt-4 space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                  Instant Review Access
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    setError(null);
                    const tokens = await ensureDemoSession(
                      activeRoleMeta.quickPersona,
                      true,
                    );
                    setSubmitting(false);
                    if (tokens) {
                      router.push(activeRoleMeta.redirectPath);
                    } else {
                      setError('Unable to start session. Ensure API server is running.');
                    }
                  }}
                >
                  {activeRoleMeta.quickLabel}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Farmer via Real WhatsApp Banner (Farmer Web Portal = Future Phase) */}
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
            <div className="flex items-start gap-2.5">
              <Sprout className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div>
                <p className="font-bold text-emerald-950">
                  Are you a Farmer? Operate Directly on WhatsApp (Farmer Web Portal: Future Phase)
                </p>
                <p className="text-emerald-900">
                  Farmers list crops, send harvest photos/voice notes, confirm going LIVE, and accept anonymous buyer bids directly on WhatsApp.
                </p>
              </div>
            </div>
            <Link href="/farmer">
              <Button variant="outline" size="sm">
                <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
                Connect Farmer WhatsApp
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
