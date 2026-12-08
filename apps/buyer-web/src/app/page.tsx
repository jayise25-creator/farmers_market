'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  Clock,
  EyeOff,
  FileCheck2,
  IndianRupee,
  Lock,
  LogIn,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Sprout,
  Truck,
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
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError, getApiBaseUrl } from '@/lib/api/client';
import {
  type BuyerActivityResponse,
  type BuyerLiveLot,
  type DeliveryMode,
  getBuyerActivity,
  getLiveBuyerLots,
  placeRealBuyerBid,
} from '@/lib/api/marketplace';
import { clearStoredTokens, getStoredTokens } from '@/lib/api/token-storage';

function resolveMediaUrl(url: string | null | undefined, apiBase: string): string {
  if (!url) return '';
  if (url.startsWith('/api/v1/')) {
    return `${apiBase}${url.slice('/api/v1'.length)}`;
  }
  return url;
}

function formatBidCountdown(
  biddingEndsAt: string | null | undefined,
  durationHours: number,
  nowMs: number,
): { label: string; closesAtLabel: string | null; urgent: boolean; expired: boolean } {
  if (!biddingEndsAt) {
    return {
      label: `${durationHours}h Bidding Window`,
      closesAtLabel: null,
      urgent: false,
      expired: false,
    };
  }
  const endMs = Date.parse(biddingEndsAt);
  if (!Number.isFinite(endMs)) {
    return {
      label: `${durationHours}h Bidding Window`,
      closesAtLabel: null,
      urgent: false,
      expired: false,
    };
  }
  const diffMs = endMs - nowMs;
  if (diffMs <= 0) {
    return {
      label: 'Expired',
      closesAtLabel: null,
      urgent: true,
      expired: true,
    };
  }
  const totalMinutes = Math.max(1, Math.floor(diffMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const closesAtLabel = new Date(endMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return {
    label: hours > 0 ? `Closes in ${hours}h ${minutes}m` : `Closes in ${minutes}m`,
    closesAtLabel,
    urgent: diffMs < 2 * 60 * 60 * 1000,
    expired: false,
  };
}

export default function BuyerMarketplacePage() {
  const [lots, setLots] = React.useState<BuyerLiveLot[]>([]);
  const [activity, setActivity] = React.useState<BuyerActivityResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [busyLotId, setBusyLotId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const [apiBase, setApiBase] = React.useState('/api/v1');

  const [cropFilter, setCropFilter] = React.useState('');
  const [gradeFilter, setGradeFilter] = React.useState('');
  const [bidAmounts, setBidAmounts] = React.useState<Record<string, string>>({});
  const [deliveryModes, setDeliveryModes] = React.useState<
    Record<string, DeliveryMode>
  >({});

  const loadData = React.useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      setError(null);
      try {
        const hasTokens = Boolean(getStoredTokens());
        const liveLots = await getLiveBuyerLots({
          crop: cropFilter.trim() || undefined,
          grade: gradeFilter || undefined,
        });
        setLots(liveLots);

        if (hasTokens) {
          try {
            const myAct = await getBuyerActivity();
            setActivity(myAct);
          } catch (err) {
            if (err instanceof ApiClientError && err.status === 401) {
              clearStoredTokens();
            }
            setActivity(null);
          }
        } else {
          setActivity(null);
        }

        setBidAmounts((prev) => {
          const next = { ...prev };
          for (const lot of liveLots) {
            if (!next[lot.id]) {
              const suggested = Math.max(
                (lot.highestBidPerKg ?? lot.reservePricePerKg) + 4,
                lot.reservePricePerKg + 5,
              );
              next[lot.id] = String(suggested);
            }
          }
          return next;
        });
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load current marketplace listings.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [cropFilter, gradeFilter],
  );

  React.useEffect(() => {
    setApiBase(getApiBaseUrl());
  }, []);

  React.useEffect(() => {
    void loadData(false);
    const onPersonaChanged = () => {
      void loadData(false);
    };
    window.addEventListener('fm-demo-persona-changed', onPersonaChanged);
    return () => {
      window.removeEventListener('fm-demo-persona-changed', onPersonaChanged);
    };
  }, [loadData]);

  React.useEffect(() => {
    const timer = setInterval(() => {
      const nextNow = Date.now();
      setNowMs(nextNow);
      if (
        lots.some(
          (l) => l.biddingEndsAt && Date.parse(l.biddingEndsAt) <= nextNow,
        )
      ) {
        void loadData(false);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [lots, loadData]);

  const activeLots = React.useMemo(
    () =>
      lots.filter(
        (lot) => !lot.biddingEndsAt || Date.parse(lot.biddingEndsAt) > nowMs,
      ),
    [lots, nowMs],
  );

  const isSignedIn = Boolean(activity);
  const onboardingComplete = activity?.buyer.onboardingStatus === 'SUBMITTED';
  const isKycVerified = activity?.buyer.eligibilityStatus === 'ELIGIBLE';

  const totalOpenKg = activeLots.reduce((sum, lot) => sum + lot.quantityKg, 0);

  async function handleBidSubmit(lot: BuyerLiveLot) {
    if (!getStoredTokens() || !activity) {
      setError('Please register or sign in as a Buyer to place bids.');
      return;
    }
    if (!isKycVerified) {
      setError(
        onboardingComplete
          ? 'Your Buyer KYC verification is pending approval. Bidding unlocks automatically once verified.'
          : 'Please complete Buyer Onboarding and KYC verification before placing bids.',
      );
      return;
    }

    const rawAmount = bidAmounts[lot.id] ?? '';
    const amountPerKg = Number.parseInt(rawAmount, 10);
    if (!Number.isFinite(amountPerKg) || amountPerKg <= 0) {
      setError('Please enter a valid bid amount in ₹/kg.');
      return;
    }

    const deliveryMode = deliveryModes[lot.id] ?? 'FARM_GATE_PICKUP';
    setBusyLotId(lot.id);
    setError(null);
    setNotice(null);

    try {
      const res = (await placeRealBuyerBid(lot.id, {
        amountPerKg,
        deliveryMode,
      })) as {
        bid?: { aliasCode?: string; netFarmerPayout?: number };
      };
      const alias = res?.bid?.aliasCode ?? 'Verified Buyer';
      setNotice(
        `Sealed bid of ₹${amountPerKg}/kg submitted on "${lot.cropName}" under masked buyer ID ${alias}!`,
      );
      await loadData(false);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to submit bid right now.',
      );
    } finally {
      setBusyLotId(null);
    }
  }

  return (
    <AppShell
      wide
      rightSlot={
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void loadData(true)}
          disabled={refreshing}
        >
          <RefreshCw
            className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Appealing Hero + Dynamic New-User / Onboarding / KYC Gate */}
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left 7 Cols: Value Proposition & Open Browsing */}
            <div className="space-y-5 bg-gradient-to-br from-[#e3ece5]/65 via-[#f8f7f3] to-white p-6 sm:p-8 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="verified">KRISHI SAATHI BUYER EXCHANGE</Badge>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-submitted-border)] bg-[var(--status-submitted-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--status-submitted-fg)]">
                  <EyeOff className="h-3 w-3" />
                  Sealed Buyer Identity
                </span>
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">
                  Source Quality-Certified Harvest Lots Directly From Verified Farms
                </h1>
                <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
                  Every visitor can freely explore current harvest lots, certified crop grades, and live reserve prices. Create a Buyer account, finish quick KYC onboarding, and unlock direct sealed bidding.
                </p>
              </div>

              {/* 3 Trust Pillars */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                  <Award className="h-4 w-4 text-[var(--primary)]" />
                  <p className="mt-1.5 text-xs font-semibold">Certified Grades</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    Quality-verified photos &amp; grade checks on every lot.
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                  <Truck className="h-4 w-4 text-[var(--primary)]" />
                  <p className="mt-1.5 text-xs font-semibold">Flexible Pickup</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    Bid with Farm-Gate pickup or Mandi Hub delivery terms.
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                  <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
                  <p className="mt-1.5 text-xs font-semibold">KYC-Gated Bidding</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    Only KYC-verified buyers participate in live price discovery.
                  </p>
                </div>
              </div>
            </div>

            {/* Right 5 Cols: Personalized Onboarding & Verification Status Panel */}
            <div className="flex flex-col justify-between border-t border-[var(--border)] bg-[var(--secondary)]/35 p-6 sm:p-8 lg:col-span-5 lg:border-l lg:border-t-0">
              {!isSignedIn ? (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <Badge variant="pendingVerification">NEW BUYERS WELCOME</Badge>
                    <h2 className="pt-1 text-lg font-semibold text-[var(--foreground)]">
                      Start Buying in 3 Simple Steps
                    </h2>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Viewing current listings is open to everyone. Register or sign in to complete onboarding and unlock bidding.
                    </p>
                  </div>

                  <ol className="space-y-2 text-xs">
                    <li className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[11px] font-bold text-white">
                        1
                      </span>
                      <span>Create a New Buyer account via Email or Mobile OTP</span>
                    </li>
                    <li className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[11px] font-bold text-white">
                        2
                      </span>
                      <span>Complete Individual or Organisation Onboarding</span>
                    </li>
                    <li className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[11px] font-bold text-white">
                        3
                      </span>
                      <span>Verify KYC documents to unlock live bidding</span>
                    </li>
                  </ol>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Link href="/login?mode=register" className="w-full">
                      <Button className="w-full">
                        <UserPlus className="mr-1.5 h-4 w-4" />
                        New User
                      </Button>
                    </Link>
                    <Link href="/login?mode=login" className="w-full">
                      <Button variant="outline" className="w-full bg-[var(--card)]">
                        <LogIn className="mr-1.5 h-4 w-4" />
                        Existing Login
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : !onboardingComplete ? (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <Badge variant="draft">STEP 2: ONBOARDING REQUIRED</Badge>
                    <h2 className="pt-1 text-lg font-semibold">
                      Welcome, {activity?.buyer.displayName}
                    </h2>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      You can browse every current lot below. Complete your quick buyer onboarding so you can submit KYC documents and unlock bidding.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] p-3 text-xs text-[var(--status-draft-fg)]">
                    Onboarding Status: <strong>{activity?.buyer.onboardingStatus}</strong>
                  </div>
                  <div className="space-y-2">
                    <Link href="/onboarding" className="block">
                      <Button className="w-full">
                        <FileCheck2 className="mr-1.5 h-4 w-4" />
                        Complete Buyer Onboarding
                        <ArrowRight className="ml-1.5 h-4 w-4" />
                      </Button>
                    </Link>
                    <Link href="/profile" className="block">
                      <Button variant="outline" size="sm" className="w-full bg-[var(--card)]">
                        View Buyer Profile
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : !isKycVerified ? (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <Badge variant="pendingVerification">STEP 3: KYC VERIFICATION PENDING</Badge>
                    <h2 className="pt-1 text-lg font-semibold">
                      {activity?.buyer.displayName}
                    </h2>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Your onboarding is submitted! All listings remain visible for planning, and bidding unlocks automatically once KYC status is Verified.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--status-pending-verification-border)] bg-[var(--status-pending-verification-bg)] p-3 text-xs text-[var(--status-pending-verification-fg)]">
                    KYC Eligibility Status: <strong>{activity?.buyer.eligibilityStatus}</strong>
                  </div>
                  <div className="space-y-2">
                    <Link href="/onboarding/verification" className="block">
                      <Button className="w-full">
                        <ShieldCheck className="mr-1.5 h-4 w-4" />
                        Upload KYC Docs &amp; Check Status
                        <ArrowRight className="ml-1.5 h-4 w-4" />
                      </Button>
                    </Link>
                    <Link href="/profile" className="block">
                      <Button variant="outline" size="sm" className="w-full bg-[var(--card)]">
                        Manage Buyer Profile
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <Badge variant="verified">KYC VERIFIED • BIDDING UNLOCKED</Badge>
                    <h2 className="pt-1 text-lg font-semibold">
                      {activity?.buyer.displayName}
                    </h2>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {activity?.buyer.phoneNumber} • Eligible to place sealed competitive bids across all lots.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                      <span className="text-[11px] text-[var(--muted-foreground)]">
                        Active Bids
                      </span>
                      <p className="text-xl font-bold text-[var(--primary)]">
                        {activity?.bids.length ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                      <span className="text-[11px] text-[var(--muted-foreground)]">
                        Won Orders
                      </span>
                      <p className="text-xl font-bold text-[var(--primary)]">
                        {activity?.orders.length ?? 0}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Link href="/profile">
                      <Button variant="outline" size="sm" className="w-full bg-[var(--card)]">
                        Buyer Profile
                      </Button>
                    </Link>
                    <Link href="/onboarding/verification">
                      <Button variant="secondary" size="sm" className="w-full">
                        KYC Dossier
                      </Button>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Marketplace KPI Strip + Search & Grade Filter */}
        <Card>
          <CardContent className="grid grid-cols-1 items-end gap-4 pt-5 lg:grid-cols-12">
            <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 px-3 py-2">
                <span className="text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">
                  Live Lots
                </span>
                <p className="text-lg font-bold text-[var(--foreground)]">{activeLots.length}</p>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 px-3 py-2">
                <span className="text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">
                  Open Supply
                </span>
                <p className="text-lg font-bold text-[var(--foreground)]">
                  {totalOpenKg.toLocaleString('en-IN')} kg
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 px-3 py-2">
                <span className="text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">
                  Bidding
                </span>
                <p className="text-xs font-bold text-[var(--primary)] pt-1">
                  {isKycVerified ? 'Unlocked ✓' : 'KYC Required'}
                </p>
              </div>
            </div>

            <div className="lg:col-span-4">
              <Label htmlFor="cropSearch" className="text-xs">
                Search Produce Lots
              </Label>
              <div className="relative mt-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <Input
                  id="cropSearch"
                  placeholder="Byadgi Chilli, Nashik Onion, Tur Dal..."
                  value={cropFilter}
                  onChange={(e) => setCropFilter(e.target.value)}
                  className="pl-8 text-xs"
                />
              </div>
            </div>

            <div className="lg:col-span-3">
              <Label htmlFor="gradeSelect" className="text-xs">
                Certified Grade
              </Label>
              <Select
                id="gradeSelect"
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="mt-1 text-xs"
              >
                <option value="">All Certified Grades</option>
                <option value="Grade A">Grade A</option>
                <option value="Grade B">Grade B</option>
                <option value="Grade C">Grade C</option>
              </Select>
            </div>
          </CardContent>
        </Card>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {notice ? (
          <Alert variant="success" data-testid="buyer-bid-success">
            <AlertTitle>Sealed Bid Submitted</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-96 rounded-xl" />
            <Skeleton className="h-96 rounded-xl" />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* LEFT 8 COLS: All Current Produce Listings (Visible to Everyone) */}
            <div className="space-y-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Sprout className="h-4 w-4 text-[var(--primary)]" />
                  Current Harvest Listings ({activeLots.length})
                </h2>
                <span className="text-xs text-[var(--muted-foreground)]">
                  {isKycVerified
                    ? 'Verified KYC active — click Place Sealed Bid on any lot'
                    : 'Open browsing enabled • Verification unlocks bidding'}
                </span>
              </div>

              {activeLots.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-sm text-[var(--muted-foreground)]">
                    No active harvest lots match your current filter. Try clearing the search filter or refreshing shortly.
                  </CardContent>
                </Card>
              ) : (
                activeLots.map((lot) => {
                  const rawBid = bidAmounts[lot.id] ?? '';
                  const numericBid = Number.parseInt(rawBid, 10);
                  const isValid = Number.isFinite(numericBid) && numericBid > 0;
                  const mode = deliveryModes[lot.id] ?? 'FARM_GATE_PICKUP';
                  const transportPerKg = mode === 'FARM_GATE_PICKUP' ? 0 : 4;
                  const gross = isValid ? lot.quantityKg * numericBid : 0;
                  const fee = Math.round(gross * 0.015);
                  const transportTotal = isValid ? lot.quantityKg * transportPerKg : 0;
                  const netFarmer = gross - fee - transportTotal;
                  const timerMeta = formatBidCountdown(
                    lot.biddingEndsAt,
                    lot.biddingDurationHours,
                    nowMs,
                  );
                  const mediaSrc = resolveMediaUrl(lot.mediaUrl, apiBase);

                  return (
                    <Card
                      key={lot.id}
                      data-testid={`buyer-lot-${lot.id}`}
                      className="overflow-hidden transition hover:border-[var(--primary)]/50 hover:shadow-sm"
                    >
                      <CardHeader className="border-b border-[var(--border)]/60 bg-[var(--muted)]/20 pb-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <CardTitle className="flex flex-wrap items-center gap-2 text-base sm:text-lg">
                              <Package
                                className="h-4 w-4 text-[var(--primary)]"
                                aria-hidden="true"
                              />
                              {lot.cropName}
                              <span
                                title={
                                  timerMeta.closesAtLabel
                                    ? `Closes at ${timerMeta.closesAtLabel}`
                                    : undefined
                                }
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  timerMeta.urgent
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-[var(--secondary)] text-[var(--secondary-foreground)]'
                                }`}
                              >
                                <Clock className="h-3 w-3 text-[var(--primary)]" />
                                {timerMeta.label}
                                {timerMeta.closesAtLabel ? ` (${timerMeta.closesAtLabel})` : ''}
                              </span>
                            </CardTitle>
                            <CardDescription className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" />
                                {lot.location}
                              </span>
                              <span>•</span>
                              <span>{lot.biddingDurationHours}h Auction Window</span>
                            </CardDescription>
                          </div>
                          <Badge variant="verified">
                            <ShieldCheck className="mr-1 h-3 w-3" />
                            {lot.verifiedGrade}
                          </Badge>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4 pt-4 text-xs">
                        {/* Lot Visual + Quality Details */}
                        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 sm:grid-cols-12">
                          <div className="sm:col-span-5">
                            {mediaSrc.startsWith('data:video/') ? (
                              <video
                                src={mediaSrc}
                                controls
                                className="h-44 w-full rounded-lg border border-[var(--border)] bg-black object-cover"
                              />
                            ) : (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={mediaSrc}
                                alt={lot.cropName}
                                className="h-44 w-full rounded-lg border border-[var(--border)] bg-white object-cover"
                              />
                            )}
                          </div>
                          <div className="flex flex-col justify-between space-y-3 sm:col-span-7">
                            <div className="space-y-1.5">
                              <p className="font-semibold text-[var(--foreground)]">
                                Certified Quality Summary
                              </p>
                              {lot.inspectorNotes ? (
                                <p className="text-[var(--foreground)]/85">
                                  ✓ {lot.inspectorNotes}
                                </p>
                              ) : null}
                              {lot.aiExplanation ? (
                                <p className="text-[11px] text-[var(--muted-foreground)]">
                                  <strong>Grade Notes:</strong> {lot.aiExplanation}
                                </p>
                              ) : null}
                            </div>

                            <div className="grid grid-cols-3 gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-2.5">
                              <div>
                                <span className="text-[10px] text-[var(--muted-foreground)]">
                                  Lot Size
                                </span>
                                <p className="font-bold text-[var(--foreground)]">
                                  {lot.quantityKg.toLocaleString('en-IN')} kg
                                </p>
                              </div>
                              <div>
                                <span className="text-[10px] text-[var(--muted-foreground)]">
                                  Reserve Price
                                </span>
                                <p className="font-bold text-[var(--foreground)]">
                                  ₹{lot.reservePricePerKg}/kg
                                </p>
                              </div>
                              <div>
                                <span className="text-[10px] text-[var(--muted-foreground)]">
                                  Top Offer
                                </span>
                                <p className="font-bold text-[var(--primary)]">
                                  {lot.highestBidPerKg
                                    ? `₹${lot.highestBidPerKg}/kg (${lot.bidCount})`
                                    : 'No bids yet'}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Bid Estimator (Visible to all) + Verification-Gated Submission */}
                        <div className="space-y-3 rounded-xl border border-[var(--status-submitted-border)] bg-[var(--status-submitted-bg)]/45 p-3.5">
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                            <div className="space-y-1 sm:col-span-3">
                              <Label
                                htmlFor={`buyer-bid-${lot.id}`}
                                className="text-[11px]"
                              >
                                Offer Price (₹/kg)
                              </Label>
                              <div className="relative">
                                <IndianRupee className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                                <Input
                                  id={`buyer-bid-${lot.id}`}
                                  type="number"
                                  min={1}
                                  value={rawBid}
                                  onChange={(e) =>
                                    setBidAmounts((prev) => ({
                                      ...prev,
                                      [lot.id]: e.target.value,
                                    }))
                                  }
                                  className="h-9 bg-white pl-7 text-xs font-semibold"
                                />
                              </div>
                            </div>

                            <div className="space-y-1 sm:col-span-5">
                              <Label
                                htmlFor={`buyer-delivery-${lot.id}`}
                                className="text-[11px]"
                              >
                                Logistics Terms
                              </Label>
                              <Select
                                id={`buyer-delivery-${lot.id}`}
                                value={mode}
                                onChange={(e) =>
                                  setDeliveryModes((prev) => ({
                                    ...prev,
                                    [lot.id]: e.target.value as DeliveryMode,
                                  }))
                                }
                                className="bg-white text-xs"
                              >
                                <option value="FARM_GATE_PICKUP">
                                  🚜 Farm-Gate Pickup (₹0 transport deduction)
                                </option>
                                <option value="HUB_DELIVERY">
                                  🚚 Mandi Hub Delivery (-₹4/kg transport)
                                </option>
                              </Select>
                            </div>

                            <div className="flex items-end sm:col-span-4">
                              {isKycVerified ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-9 w-full"
                                  disabled={busyLotId !== null || !isValid}
                                  onClick={() => void handleBidSubmit(lot)}
                                >
                                  {busyLotId === lot.id
                                    ? 'Submitting Bid...'
                                    : 'Place Sealed Bid'}
                                </Button>
                              ) : !isSignedIn ? (
                                <Link href="/login?mode=register" className="w-full">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    className="h-9 w-full border border-[var(--border)]"
                                  >
                                    <Lock className="mr-1.5 h-3.5 w-3.5" />
                                    Register / Sign In to Bid
                                  </Button>
                                </Link>
                              ) : !onboardingComplete ? (
                                <Link href="/onboarding" className="w-full">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    className="h-9 w-full border border-[var(--border)]"
                                  >
                                    <Lock className="mr-1.5 h-3.5 w-3.5" />
                                    Finish Onboarding to Bid
                                  </Button>
                                </Link>
                              ) : (
                                <Link href="/onboarding/verification" className="w-full">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    className="h-9 w-full border border-[var(--border)]"
                                  >
                                    <Lock className="mr-1.5 h-3.5 w-3.5" />
                                    Verify KYC to Unlock Bid
                                  </Button>
                                </Link>
                              )}
                            </div>
                          </div>

                          {isValid ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--status-submitted-border)]/70 pt-2 text-[11px] text-[var(--foreground)]/80">
                              <span className="inline-flex items-center gap-1">
                                <Truck className="h-3.5 w-3.5 text-[var(--primary)]" />
                                Estimated Contract Value:{' '}
                                <strong>₹{gross.toLocaleString('en-IN')}</strong> • Fee: ₹
                                {fee.toLocaleString('en-IN')}
                              </span>
                              <span className="font-semibold text-[var(--primary)]">
                                Farmer Net Take-Home: ₹{netFarmer.toLocaleString('en-IN')}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>

            {/* RIGHT 4 COLS: Buyer Eligibility Checklist, Active Bids & Won Orders */}
            <div className="space-y-4 lg:col-span-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Building2 className="h-4 w-4 text-[var(--primary)]" />
                    Buyer Readiness Checklist
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Your path to live bidding eligibility.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between rounded-md border border-[var(--border)] px-3 py-2">
                    <span>1. Buyer Account Signed In</span>
                    <Badge variant={isSignedIn ? 'verified' : 'notStarted'}>
                      {isSignedIn ? 'Done' : 'Pending'}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between rounded-md border border-[var(--border)] px-3 py-2">
                    <span>2. Business Onboarding Submitted</span>
                    <Badge variant={onboardingComplete ? 'verified' : isSignedIn ? 'draft' : 'notStarted'}>
                      {onboardingComplete ? 'Done' : 'Required'}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between rounded-md border border-[var(--border)] px-3 py-2">
                    <span>3. KYC Document Approval</span>
                    <Badge variant={isKycVerified ? 'verified' : onboardingComplete ? 'pendingVerification' : 'notStarted'}>
                      {isKycVerified ? 'Verified' : activity?.buyer.eligibilityStatus ?? 'Pending'}
                    </Badge>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    My Sealed Bids ({activity?.bids.length ?? 0})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Track submitted offers and sealed buyer codes.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {!activity || activity.bids.length === 0 ? (
                    <p className="text-[var(--muted-foreground)]">
                      {isKycVerified
                        ? 'Submit a bid on any live lot to track your offers here.'
                        : 'Verify your Buyer KYC to place sealed bids and view live offer status.'}
                    </p>
                  ) : (
                    activity.bids.map((b) => (
                      <div
                        key={b.id}
                        className="space-y-1 rounded-lg border border-[var(--border)] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{b.cropName}</span>
                          <Badge
                            variant={
                              b.status === 'ACCEPTED'
                                ? 'verified'
                                : b.status === 'NOT_SELECTED'
                                  ? 'rejected'
                                  : 'submitted'
                            }
                          >
                            {b.status}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          Code: <strong>{b.aliasCode}</strong> • ₹{b.amountPerKg}/kg
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="border-[var(--status-verified-border)]">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-base">
                    <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />
                    Confirmed Orders ({activity?.orders.length ?? 0})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {!activity || activity.orders.length === 0 ? (
                    <p className="text-[var(--muted-foreground)]">
                      Accepted bids convert into locked procurement orders here.
                    </p>
                  ) : (
                    activity.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="space-y-1 rounded-lg border border-[var(--status-verified-border)] bg-[var(--status-verified-bg)] p-2.5"
                      >
                        <p className="font-bold text-[var(--status-verified-fg)]">
                          {ord.cropName} ({ord.quantityKg.toLocaleString('en-IN')} kg)
                        </p>
                        <p className="text-[11px] text-[var(--status-verified-fg)]">
                          Settled @ ₹{ord.pricePerKg}/kg • ₹
                          {ord.grossAmount.toLocaleString('en-IN')}
                        </p>
                        <Badge variant="verified">{ord.status}</Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
