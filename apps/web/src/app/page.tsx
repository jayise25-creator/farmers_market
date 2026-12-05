'use client';

import Link from 'next/link';
import {
  Building2,
  CheckCircle2,
  MessageSquare,
  ShieldCheck,
  Sprout,
  UserCheck,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default function HomePage() {
  return (
    <AppShell wide>
      <div className="space-y-6">
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="verified">KRISHI SAATHI — REAL MARKETPLACE</Badge>
              <span className="text-xs font-medium text-emerald-900">
                Web + Real Meta WhatsApp Cloud API + Gemini AI Advisory + Human Verification
              </span>
            </div>
            <CardTitle className="mt-2 text-2xl sm:text-3xl">
              Farmer-First Crop Marketplace with Real WhatsApp, AI Grading &amp; Anonymous Bidding
            </CardTitle>
            <CardDescription className="text-sm">
              Farmers list harvests via Web or their own WhatsApp phone (English, हिन्दी, ಕನ್ನಡ), Gemini AI advises crop match &amp; grade, Human Quality Inspectors verify every lot &amp; KYC, farmers confirm before going LIVE, and buyers place strictly anonymous bids ranked by Net Cash In-Hand.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <a href="/buyer-site">
              <Button size="lg">Open Buyer-Only Website</Button>
            </a>
            <a href="/admin-site">
              <Button variant="secondary" size="lg">
                Open Admin &amp; Inspector Website
              </Button>
            </a>
            <Link href="/login">
              <Button variant="outline" size="lg">
                Sign In / Register (Farmer · Buyer · Inspector)
              </Button>
            </Link>
            <Link href="/farmer">
              <Button variant="outline" size="lg">
                Open Farmer Portal
              </Button>
            </Link>
            <Link href="/buyer">
              <Button variant="outline" size="lg">
                Browse LiveVerified Crop Lots
              </Button>
            </Link>
            <Link href="/inspector">
              <Button variant="outline" size="lg">
                Human Inspector &amp; WhatsApp Setup
              </Button>
            </Link>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card className="border-emerald-300">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Sprout className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                1. Farmer (Web + WhatsApp)
              </CardTitle>
              <CardDescription>
                List crops from the web wizard or directly from your WhatsApp chat via text, buttons, or voice notes.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
              <p className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                Set your own bidding timer (2h, 6h, 12h, 24h) &amp; minimum reserve price.
              </p>
              <p className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                Give final YES confirmation after Human Inspector approves your photo/video.
              </p>
              <p className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                See anonymous bids + Best Net Payout, or close early &amp; sell elsewhere (₹0 fee).
              </p>
              <Link href="/farmer" className="block pt-1">
                <Button className="w-full" size="sm">
                  Enter Farmer Portal
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="border-blue-300">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Building2 className="h-5 w-5 text-blue-700" aria-hidden="true" />
                2. Buyer (Verified Bidding)
              </CardTitle>
              <CardDescription>
                Complete KYC onboarding, browse Human-Verified lots with AI-assisted grades, and place transparent bids.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
              <p className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                Choose Farm-Gate Pickup (₹0 farmer transport) or Mandi Hub Delivery.
              </p>
              <p className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                Identity stays masked as a Verified Buyer code (#B-209) during bidding.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link href="/buyer">
                  <Button variant="default" size="sm" className="w-full">
                    Live Marketplace
                  </Button>
                </Link>
                <Link href="/onboarding/buyer">
                  <Button variant="outline" size="sm" className="w-full">
                    Buyer KYC
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card className="border-amber-300">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-amber-700" aria-hidden="true" />
                3. Human Inspector &amp; Coordinator
              </CardTitle>
              <CardDescription>
                Final human authority on every crop photo/video (with Gemini AI grade advice) and Buyer/Farmer KYC.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
              <p className="flex items-start gap-1.5">
                <UserCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                Approve or reject crop media — notifies the farmer on WhatsApp immediately.
              </p>
              <p className="flex items-start gap-1.5">
                <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                Includes Meta WhatsApp Cloud API live webhook status &amp; 1-click test sender.
              </p>
              <Link href="/inspector" className="block pt-1">
                <Button variant="secondary" size="sm" className="w-full">
                  Open Inspector &amp; KYC Portal
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
