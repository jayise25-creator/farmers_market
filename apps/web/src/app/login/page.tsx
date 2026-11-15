'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/lib/api/client';
import { requestOtp, verifyOtp } from '@/lib/api/auth';
import { ensureDemoSession } from '@/lib/api/demo';
import { useLocale } from '@/lib/i18n/locale-context';

export default function LoginPage() {
  const router = useRouter();
  const { messages } = useLocale();

  const [phoneNumber, setPhoneNumber] = React.useState('');
  const [challengeId, setChallengeId] = React.useState<string | null>(null);
  const [code, setCode] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  async function handleRequestOtp(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const challenge = await requestOtp(phoneNumber.trim(), 'REGISTRATION');
      setChallengeId(challenge.challengeId);
      setInfo(messages.auth.otpSentBanner);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to send verification code.');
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
      await verifyOtp({
        challengeId,
        code: code.trim(),
        phoneNumber: phoneNumber.trim(),
        registrationRole: 'BUYER',
      });
      setInfo(messages.auth.signedInRedirecting);
      router.push('/onboarding/buyer');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to verify code.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-md">
        <Card>
          <CardHeader>
            <CardTitle>{messages.auth.title}</CardTitle>
            <CardDescription>{messages.auth.subtitle}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {info ? (
              <Alert variant="success">
                <AlertTitle>{info}</AlertTitle>
                <AlertDescription>{messages.auth.devOtpHint}</AlertDescription>
              </Alert>
            ) : null}

            {!challengeId ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="phoneNumber">{messages.auth.phoneLabel}</Label>
                  <Input
                    id="phoneNumber"
                    name="phoneNumber"
                    data-testid="login-phone-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    placeholder={messages.auth.phonePlaceholder}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                  />
                  <p className="text-xs text-[var(--muted-foreground)]">{messages.auth.phoneHint}</p>
                </div>

                <Button
                  type="submit"
                  data-testid="login-send-otp"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? messages.auth.sendingOtp : messages.auth.sendOtp}
                </Button>
              </form>
            ) : (
              <form
                onSubmit={handleVerifyOtp}
                data-challenge-id={challengeId}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="otpCode">{messages.auth.otpLabel}</Label>
                  <Input
                    id="otpCode"
                    name="otpCode"
                    data-testid="login-otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    placeholder={messages.auth.otpPlaceholder}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Button
                    type="submit"
                    data-testid="login-verify-otp"
                    className="w-full"
                    disabled={submitting}
                  >
                    {submitting ? messages.auth.verifying : messages.auth.verifyAndContinue}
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
                    {messages.auth.changePhone}
                  </Button>
                </div>
              </form>
            )}

            <div className="border-t border-[var(--border)] pt-4">
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  setError(null);
                  const tokens = await ensureDemoSession('BUYER_DRAFT', true);
                  setSubmitting(false);
                  if (tokens) {
                    router.push('/onboarding/buyer');
                  } else {
                    setError('Unable to start demo session. Ensure API server is running.');
                  }
                }}
              >
                Quick Enter Demo as Ramesh Traders (Skip OTP)
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
