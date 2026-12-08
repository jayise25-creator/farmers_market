'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Building2,
  CheckCircle2,
  Clock,
  EyeOff,
  FileCheck2,
  IndianRupee,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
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
import { ensureDemoSession } from '@/lib/api/demo';
import {
  type BuyerActivityResponse,
  type BuyerLiveLot,
  type DeliveryMode,
  getBuyerActivity,
  getLiveBuyerLots,
  placeRealBuyerBid,
} from '@/lib/api/marketplace';
import { getStoredTokens } from '@/lib/api/token-storage';

export default function BuyerMarketplacePage() {
  const [lots, setLots] = React.useState<BuyerLiveLot[]>([]);
  const [activity, setActivity] = React.useState<BuyerActivityResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busyLotId, setBusyLotId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const [apiBase, setApiBase] = React.useState('/api/v1');

  React.useEffect(() => {
    setApiBase(getApiBaseUrl());
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const [cropFilter, setCropFilter] = React.useState('');
  const [gradeFilter, setGradeFilter] = React.useState('');
  const [bidAmounts, setBidAmounts] = React.useState<Record<string, string>>({});
  const [deliveryModes, setDeliveryModes] = React.useState<
    Record<string, DeliveryMode>
  >({});

  const loadData = React.useCallback(async () => {
    setError(null);
    try {
      if (!getStoredTokens()) {
        await ensureDemoSession('BUYER_VERIFIED');
      }
      const [liveLots, myAct] = await Promise.all([
        getLiveBuyerLots({
          crop: cropFilter.trim() || undefined,
          grade: gradeFilter || undefined,
        }),
        getBuyerActivity().catch(() => null),
      ]);
      setLots(liveLots);
      setActivity(myAct);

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
          : 'Unable to load verified marketplace lots.',
      );
    } finally {
      setLoading(false);
    }
  }, [cropFilter, gradeFilter]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleBidSubmit(lot: BuyerLiveLot) {
    if (!getStoredTokens()) {
      setError('Please sign in as a Buyer first to place a bid.');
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
        `Bid of ₹${amountPerKg}/kg placed on "${lot.cropName}"! The farmer has been notified on WhatsApp with your masked identity "${alias}" and full net-payout comparison.`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to submit bid. Please verify your session.',
      );
    } finally {
      setBusyLotId(null);
    }
  }

  const rightSlot = (
    <div className="flex items-center gap-2">
      <Link href="/onboarding/buyer">
        <Button variant="outline" size="sm">
          <FileCheck2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Buyer KYC
        </Button>
      </Link>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void loadData()}
        disabled={busyLotId !== null}
      >
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        Refresh
      </Button>
    </div>
  );

  return (
    <AppShell wide rightSlot={rightSlot}>
      <div className="space-y-6">
        {/* Top Buyer Header & KYC Status */}
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-xl sm:text-2xl">
                  <Building2
                    className="h-6 w-6 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  Verified Buyer Marketplace — Live Human-Inspected Harvest Lots
                </CardTitle>
                <CardDescription className="mt-1">
                  Every lot listed below was uploaded by a farmer on WhatsApp, graded with Gemini AI assistance, approved by a Human Quality Inspector, and explicitly confirmed LIVE by the farmer.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="verified">
                  <EyeOff className="mr-1 h-3 w-3" aria-hidden="true" />
                  YOUR IDENTITY MASKED TO FARMER
                </Badge>
                {activity ? (
                  <Badge
                    variant={
                      activity.buyer.eligibilityStatus === 'ELIGIBLE'
                        ? 'verified'
                        : 'pendingVerification'
                    }
                  >
                    KYC: {activity.buyer.eligibilityStatus}
                  </Badge>
                ) : null}
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <Label htmlFor="cropSearch" className="text-xs">
                Filter by Crop Name
              </Label>
              <div className="relative mt-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]"
                  aria-hidden="true"
                />
                <Input
                  id="cropSearch"
                  placeholder="Search Byadgi Chilli, Nashik Onion, Tur Dal..."
                  value={cropFilter}
                  onChange={(e) => setCropFilter(e.target.value)}
                  className="pl-8 text-xs"
                />
              </div>
            </div>
            <div className="sm:col-span-3">
              <Label htmlFor="gradeSelect" className="text-xs">
                Verified Grade
              </Label>
              <Select
                id="gradeSelect"
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="mt-1 text-xs"
              >
                <option value="">All Verified Grades</option>
                <option value="Grade A">Grade A</option>
                <option value="Grade B">Grade B</option>
                <option value="Grade C">Grade C</option>
              </Select>
            </div>
            <div className="flex items-end justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs sm:col-span-4">
              <div>
                <p className="font-semibold text-[var(--foreground)]">
                  {activity ? activity.buyer.displayName : 'Guest Buyer View'}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {activity
                    ? `${activity.buyer.phoneNumber} • ${activity.bids.length} Active Bid(s)`
                    : 'Sign in on /login to bid'}
                </p>
              </div>
              <Link href="/profile/buyer">
                <Button variant="outline" size="sm" className="h-7 text-xs">
                  KYC Profile
                </Button>
              </Link>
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
            <AlertTitle>Bid Sent to Farmer&apos;s WhatsApp</AlertTitle>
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
            {/* LEFT 8 COLS: Live Verified Produce Lots */}
            <div className="space-y-4 lg:col-span-8">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  Live Lots Open for Bidding ({lots.length})
                </h2>
                <span className="text-xs text-[var(--muted-foreground)]">
                  Instant WhatsApp bid alert to farmer
                </span>
              </div>

              {lots.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                    No verified crop lots match your current filter. Once a Human Inspector approves a farmer&apos;s WhatsApp crop media and the farmer confirms LIVE, it appears here automatically.
                  </CardContent>
                </Card>
              ) : (
                lots
                  .filter(
                    (lot) => !lot.biddingEndsAt || Date.parse(lot.biddingEndsAt) > nowMs,
                  )
                  .map((lot) => {
                  const rawBid = bidAmounts[lot.id] ?? '';
                  const numericBid = Number.parseInt(rawBid, 10);
                  const isValid = Number.isFinite(numericBid) && numericBid > 0;
                  const mode = deliveryModes[lot.id] ?? 'FARM_GATE_PICKUP';
                  const transportPerKg = mode === 'FARM_GATE_PICKUP' ? 0 : 4;
                  const gross = isValid ? lot.quantityKg * numericBid : 0;
                  const fee = Math.round(gross * 0.015);
                  const transportTotal = isValid ? lot.quantityKg * transportPerKg : 0;
                  const netFarmer = gross - fee - transportTotal;
                  const imgSrc = lot.mediaUrl?.startsWith('/api/v1/')
                    ? `${apiBase}${lot.mediaUrl.slice('/api/v1'.length)}`
                    : lot.mediaUrl;
                  const msLeft = lot.biddingEndsAt
                    ? Math.max(0, Date.parse(lot.biddingEndsAt) - nowMs)
                    : null;
                  const hrsLeft = msLeft !== null ? Math.floor(msLeft / 3600000) : null;
                  const minsLeft = msLeft !== null ? Math.floor((msLeft % 3600000) / 60000) : null;

                  return (
                    <Card key={lot.id} data-testid={`buyer-lot-${lot.id}`}>
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                              <Package
                                className="h-4 w-4 text-[var(--primary)]"
                                aria-hidden="true"
                              />
                              {lot.cropName}
                              <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-800">
                                <Clock className="h-3 w-3 text-[var(--primary)]" />
                                {hrsLeft !== null && minsLeft !== null
                                  ? `Closes in ${hrsLeft}h ${minsLeft}m`
                                  : `${lot.biddingDurationHours}h Window`}
                              </span>
                            </CardTitle>
                            <CardDescription className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5" />
                                {lot.location}
                              </span>
                              <span>•</span>
                              <span>
                                Verified by{' '}
                                <strong>
                                  {lot.inspectorName ?? 'Human Quality Inspector'}
                                </strong>
                              </span>
                            </CardDescription>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="verified">
                              <ShieldCheck className="mr-1 h-3 w-3" />
                              {lot.verifiedGrade} (Human Verified)
                            </Badge>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3 text-xs">
                        {/* Crop Media + Quality Report */}
                        <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] bg-zinc-50/70 p-3 sm:grid-cols-12">
                          <div className="sm:col-span-5">
                            {imgSrc?.startsWith('data:video/') ? (
                              <video
                                src={imgSrc}
                                controls
                                className="h-36 w-full rounded border border-zinc-300 object-cover"
                              />
                            ) : (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={imgSrc}
                                alt={lot.cropName}
                                className="h-36 w-full rounded border border-zinc-300 bg-white object-cover"
                              />
                            )}
                          </div>
                          <div className="flex flex-col justify-between space-y-2 sm:col-span-7">
                            <div className="space-y-1">
                              <p className="font-semibold text-zinc-900">
                                Quality &amp; Grade Report:
                              </p>
                              {lot.inspectorNotes ? (
                                <p className="text-zinc-700">
                                  👩‍🔬 <strong>Inspector:</strong> {lot.inspectorNotes}
                                </p>
                              ) : null}
                              {lot.aiExplanation ? (
                                <p className="text-[11px] text-zinc-600">
                                  ✨ <strong>AI Grade Advisory:</strong>{' '}
                                  {lot.aiExplanation}
                                </p>
                              ) : null}
                            </div>

                            <div className="grid grid-cols-3 gap-2 rounded bg-white p-2 border border-zinc-200">
                              <div>
                                <span className="text-[10px] text-zinc-500">
                                  Quantity
                                </span>
                                <p className="font-bold text-zinc-900">
                                  {lot.quantityKg.toLocaleString('en-IN')} kg
                                </p>
                              </div>
                              <div>
                                <span className="text-[10px] text-zinc-500">
                                  Farmer Reserve
                                </span>
                                <p className="font-bold text-zinc-900">
                                  ₹{lot.reservePricePerKg}/kg
                                </p>
                              </div>
                              <div>
                                <span className="text-[10px] text-zinc-500">
                                  Current Top Bid
                                </span>
                                <p className="font-bold text-emerald-700">
                                  {lot.highestBidPerKg
                                    ? `₹${lot.highestBidPerKg}/kg (${lot.bidCount})`
                                    : 'No bids yet'}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Place Anonymous Bid Form */}
                        <div className="space-y-2.5 rounded-lg border border-emerald-200 bg-emerald-50/30 p-3">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                            <div className="space-y-1 sm:col-span-3">
                              <Label
                                htmlFor={`buyer-bid-${lot.id}`}
                                className="text-[11px]"
                              >
                                Your Offer (₹/kg)
                              </Label>
                              <div className="relative">
                                <IndianRupee className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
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
                                Pickup / Logistics Mode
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
                                  🚜 Farm-Gate Pickup (₹0 farmer transport)
                                </option>
                                <option value="HUB_DELIVERY">
                                  🚚 Mandi Hub Delivery (-₹4/kg farmer transport)
                                </option>
                              </Select>
                            </div>

                            <div className="flex items-end sm:col-span-4">
                              <Button
                                type="button"
                                size="sm"
                                className="h-9 w-full"
                                disabled={busyLotId !== null || !isValid}
                                onClick={() => void handleBidSubmit(lot)}
                              >
                                {busyLotId === lot.id
                                  ? 'Sending to WhatsApp...'
                                  : 'Place Anonymous Bid'}
                              </Button>
                            </div>
                          </div>

                          {isValid ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/80 pt-2 text-[11px] text-zinc-700">
                              <span className="inline-flex items-center gap-1">
                                <Truck className="h-3.5 w-3.5 text-emerald-700" />
                                Gross Offer:{' '}
                                <strong>₹{gross.toLocaleString('en-IN')}</strong> •
                                1.5% Fee: -₹{fee.toLocaleString('en-IN')} •
                                Farmer Transport:{' '}
                                {transportTotal === 0
                                  ? '₹0'
                                  : `-₹${transportTotal.toLocaleString('en-IN')}`}
                              </span>
                              <span className="font-bold text-emerald-900">
                                Farmer Net Cash In-Hand: ₹
                                {netFarmer.toLocaleString('en-IN')}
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

            {/* RIGHT 4 COLS: Buyer's Active Masked Bids & Confirmed Orders */}
            <div className="space-y-4 lg:col-span-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    My Anonymous Bids ({activity?.bids.length ?? 0})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Farmers see only your masked buyer code during live bidding.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {!activity || activity.bids.length === 0 ? (
                    <p className="text-[var(--muted-foreground)]">
                      Place a bid on any live lot to track your anonymous offers here.
                    </p>
                  ) : (
                    activity.bids.map((b) => (
                      <div
                        key={b.id}
                        className="rounded-md border border-[var(--border)] p-2.5 space-y-1"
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
                          Masked Code: <strong>{b.aliasCode}</strong> • ₹
                          {b.amountPerKg}/kg
                        </p>
                        <p className="text-[11px] font-medium text-emerald-800">
                          Net to Farmer: ₹
                          {b.netFarmerPayout.toLocaleString('en-IN')}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="border-emerald-300">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-base">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    Won Orders ({activity?.orders.length ?? 0})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {!activity || activity.orders.length === 0 ? (
                    <p className="text-[var(--muted-foreground)]">
                      When a farmer accepts your bid on WhatsApp, your confirmed order appears here.
                    </p>
                  ) : (
                    activity.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="rounded-md border border-emerald-300 bg-emerald-50/50 p-2.5 space-y-1"
                      >
                        <p className="font-bold text-emerald-950">
                          {ord.cropName} ({ord.quantityKg.toLocaleString('en-IN')} kg)
                        </p>
                        <p className="text-[11px] text-emerald-900">
                          Accepted @ ₹{ord.pricePerKg}/kg • Gross ₹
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
