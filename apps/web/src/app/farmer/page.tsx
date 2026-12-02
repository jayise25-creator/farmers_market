'use client';

import * as React from 'react';
import Link from 'next/link';
import { Clock, MessageSquare, Send, Sprout } from 'lucide-react';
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
import { sendRealWhatsAppTest } from '@/lib/api/marketplace';

export default function FarmerWhatsAppHandoffPage() {
  const [phone, setPhone] = React.useState('');
  const [farmerName, setFarmerName] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleStartOnWhatsApp(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    setError(null);
    const cleaned = phone.replace(/[\s()-]/g, '');
    const formatted = cleaned.startsWith('+')
      ? cleaned
      : /^\d{10}$/.test(cleaned)
        ? `+91${cleaned}`
        : `+${cleaned.replace(/[^\d]/g, '')}`;

    try {
      const res = await sendRealWhatsAppTest({
        toPhoneNumber: formatted,
        farmerName: farmerName.trim() || 'Farmer',
        locale: 'en',
      });
      setNotice(
        res.deliveredViaCloudApi
          ? `Sent Krishi Saathi menu directly to your WhatsApp (${res.toPhone})! Reply "Hi" or send a voice note / crop photo on WhatsApp to list your harvest.`
          : `Logged WhatsApp onboarding for ${res.toPhone}. Once Meta Cloud API keys (WHATSAPP_PHONE_NUMBER_ID & WHATSAPP_ACCESS_TOKEN) are added in Railway Variables, messages arrive directly on your phone!`,
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Please enter a valid 10-digit Indian mobile number.',
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <Card className="border-emerald-300 bg-emerald-50/40">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="verified">
                <MessageSquare className="mr-1 h-3 w-3" />
                LIVE ON WHATSAPP NOW
              </Badge>
              <Badge variant="draft">
                <Clock className="mr-1 h-3 w-3" />
                FARMER WEB PORTAL — FUTURE PHASE
              </Badge>
            </div>
            <CardTitle className="mt-2 flex items-center gap-2 text-xl sm:text-2xl">
              <Sprout className="h-6 w-6 text-[var(--primary)]" />
              Farmers Sell Directly via WhatsApp
            </CardTitle>
            <CardDescription className="text-sm">
              In this release, farmers list crops, upload photos/videos, receive Human Inspector approval, confirm going LIVE, and accept anonymous buyer bids <strong>100% inside WhatsApp</strong> (English, हिन्दी, ಕನ್ನಡ — text, buttons, or voice notes). The dedicated Farmer Web Portal is scheduled for a future phase.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            {notice ? (
              <Alert variant="success">
                <AlertTitle>WhatsApp Onboarding</AlertTitle>
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            ) : null}

            <form onSubmit={handleStartOnWhatsApp} className="space-y-3 rounded-lg border border-emerald-200 bg-white p-4">
              <p className="text-sm font-semibold text-zinc-900">
                📲 Start Listing on Your WhatsApp Phone
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="waFarmerName" className="text-xs">
                    Your Name
                  </Label>
                  <Input
                    id="waFarmerName"
                    placeholder="e.g. Basavaraj Patil"
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="waFarmerPhone" className="text-xs">
                    WhatsApp Mobile Number
                  </Label>
                  <Input
                    id="waFarmerPhone"
                    placeholder="+91 98450 12345"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={sending || phone.trim().length < 8}
              >
                <Send className="mr-1.5 h-4 w-4" />
                {sending
                  ? 'Sending to WhatsApp...'
                  : 'Send Krishi Saathi Menu to My WhatsApp'}
              </Button>
            </form>

            <div className="flex flex-wrap justify-between gap-2 pt-2 text-xs">
              <Link href="/login">
                <Button variant="outline" size="sm">
                  Buyer / Inspector Web Login
                </Button>
              </Link>
              <Link href="/demo/whatsapp">
                <Button variant="ghost" size="sm">
                  Open Interactive WhatsApp Simulator
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
