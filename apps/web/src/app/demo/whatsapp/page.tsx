'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  IndianRupee,
  MapPin,
  MessageSquare,
  Package,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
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
import { ApiClientError } from '@/lib/api/client';
import {
  getWhatsAppDemoState,
  placeDemoBid,
  sendWhatsAppDemoMessage,
} from '@/lib/api/demo';
import type {
  DemoProduceListing,
  DemoProduceListingStatus,
  DemoWhatsAppLocale,
  WhatsAppDemoStateResponse,
} from '@/lib/api/types';

interface ParsedButton {
  label: string;
  action: string;
}

const VERIFIED_BIDDERS = [
  'Punjab Agro Exports (Ludhiana)',
  'Sahyadri Fresh Produce Pvt Ltd (Bengaluru)',
  'Kaveri Spices & Exports (Mysuru)',
] as const;

const LOCALE_OPTIONS: Array<{ code: DemoWhatsAppLocale; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
];

function parseMessageButtons(buttonsJson: string | null): ParsedButton[] {
  if (!buttonsJson) return [];
  try {
    const parsed: unknown = JSON.parse(buttonsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ParsedButton =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ParsedButton).label === 'string' &&
        typeof (item as ParsedButton).action === 'string',
    );
  } catch {
    return [];
  }
}

function getListingStatusBadge(status: DemoProduceListingStatus) {
  switch (status) {
    case 'FARMER_ACCEPTED':
      return { variant: 'verified' as const, label: 'FARMER ACCEPTED — DEAL LOCKED' };
    case 'FARMER_REJECTED':
      return { variant: 'rejected' as const, label: 'FARMER REJECTED OFFER' };
    case 'BID_RECEIVED':
      return { variant: 'pendingVerification' as const, label: 'BID SENT TO FARMER WHATSAPP' };
    default:
      return { variant: 'submitted' as const, label: 'OPEN FOR BIDS' };
  }
}

export default function WhatsAppAndLiveBiddingDemoPage() {
  const [state, setState] = React.useState<WhatsAppDemoStateResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [marketNotice, setMarketNotice] = React.useState<string | null>(null);

  const [chatInput, setChatInput] = React.useState('');
  const [selectedBidder, setSelectedBidder] = React.useState<string>(VERIFIED_BIDDERS[0]);
  const [bidAmounts, setBidAmounts] = React.useState<Record<string, string>>({});

  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);

  const syncDefaultBids = React.useCallback((listings: DemoProduceListing[]) => {
    setBidAmounts((prev) => {
      const next = { ...prev };
      for (const lot of listings) {
        if (!next[lot.id]) {
          const suggested = Math.max(
            (lot.highestBidPerKg ?? lot.reservePricePerKg) + 10,
            lot.reservePricePerKg + 10,
          );
          next[lot.id] = String(suggested);
        }
      }
      return next;
    });
  }, []);

  const fetchState = React.useCallback(async () => {
    setError(null);
    try {
      const res = await getWhatsAppDemoState();
      setState(res);
      syncDefaultBids(res.listings);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load WhatsApp & Live Marketplace demo state.',
      );
    } finally {
      setLoading(false);
    }
  }, [syncDefaultBids]);

  React.useEffect(() => {
    void fetchState();
  }, [fetchState]);

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state?.messages.length]);

  async function handleSendWhatsApp(payload: {
    text?: string;
    buttonAction?: string;
    locale?: DemoWhatsAppLocale;
    actionKey: string;
  }) {
    if (busyAction) return;
    setBusyAction(payload.actionKey);
    setError(null);

    try {
      const updated = await sendWhatsAppDemoMessage({
        text: payload.text,
        buttonAction: payload.buttonAction,
        locale: payload.locale,
      });
      setState(updated);
      syncDefaultBids(updated.listings);
      if (payload.text && payload.actionKey === 'CHAT_TEXT') {
        setChatInput('');
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to send WhatsApp message.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePlaceBid(lot: DemoProduceListing) {
    if (busyAction) return;
    const rawValue = bidAmounts[lot.id] ?? '';
    const bidPerKg = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(bidPerKg) || bidPerKg <= 0) {
      setError('Enter a valid bid amount in ₹/kg.');
      return;
    }

    setBusyAction(`BID_${lot.id}`);
    setError(null);
    setMarketNotice(null);

    try {
      const res = await placeDemoBid({
        listingId: lot.id,
        bidderName: selectedBidder,
        bidPerKg,
      });
      setState({
        conversation: res.conversation,
        messages: res.messages,
        listings: res.listings,
      });
      syncDefaultBids(res.listings);
      setMarketNotice(
        `Bid of ₹${bidPerKg}/kg from ${selectedBidder} pushed to farmer WhatsApp (+91 98450 12345). Farmer can now Accept or Reject directly in WhatsApp!`,
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to place verified buyer bid.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  const rightSlot = (
    <div className="flex items-center gap-2">
      <Link href="/admin/verification">
        <Button variant="outline" size="sm">
          Officer Queue
        </Button>
      </Link>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void fetchState()}
        disabled={busyAction !== null}
        data-testid="whatsapp-refresh-state"
      >
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        Refresh
      </Button>
    </div>
  );

  return (
    <AppShell wide rightSlot={rightSlot}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <MessageSquare className="h-6 w-6 text-[var(--primary)]" aria-hidden="true" />
              Split-Screen Demo: WhatsApp Farmer Assistant &amp; Verified Buyer Auction
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Watch live end-to-end interactions: farmers list harvest on WhatsApp (zero app install needed), verified buyers bid on the marketplace, and the farmer holds 100% final sale authority.
            </p>
          </div>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {loading || !state ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Skeleton className="h-[680px] rounded-3xl lg:col-span-5" />
            <Skeleton className="h-[680px] rounded-xl lg:col-span-7" />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* LEFT COLUMN: Realistic WhatsApp Mobile Phone Simulator */}
            <div className="lg:col-span-5" data-testid="whatsapp-phone-frame">
              <div className="mx-auto flex h-[760px] max-w-md flex-col overflow-hidden rounded-[28px] border-[6px] border-zinc-800 bg-[#ECE5DD] shadow-xl">
                {/* WhatsApp Top Header */}
                <div className="bg-[#075E54] px-4 py-3 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-xs font-bold text-[#075E54]">
                        KS
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold leading-tight">
                          Krishi Saathi — Farmer Assistant
                        </p>
                        <p className="truncate text-[11px] text-emerald-100">
                          {state.conversation.phoneNumber} • {state.conversation.farmerName}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-500/30 px-2 py-0.5 text-[10px] font-medium text-emerald-50">
                      online
                    </span>
                  </div>

                  {/* Multilingual Switcher inside WhatsApp */}
                  <div className="mt-2.5 flex items-center justify-between gap-1 rounded-md bg-black/15 p-1">
                    <span className="pl-1.5 text-[10px] font-medium text-emerald-100">
                      Language:
                    </span>
                    <div className="flex items-center gap-1">
                      {LOCALE_OPTIONS.map((loc) => {
                        const isActive = state.conversation.preferredLocale === loc.code;
                        return (
                          <button
                            key={loc.code}
                            type="button"
                            data-testid={`wa-locale-${loc.code}`}
                            disabled={busyAction !== null}
                            onClick={() =>
                              void handleSendWhatsApp({
                                locale: loc.code,
                                actionKey: `LOCALE_${loc.code}`,
                              })
                            }
                            className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                              isActive
                                ? 'bg-white text-[#075E54]'
                                : 'text-emerald-50 hover:bg-white/15'
                            }`}
                          >
                            {loc.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Scrollable WhatsApp Messages */}
                <div
                  className="flex-1 space-y-2.5 overflow-y-auto p-3"
                  data-testid="wa-messages-list"
                >
                  {state.messages.map((msg) => {
                    const isInbound = msg.direction === 'INBOUND';
                    const buttons = parseMessageButtons(msg.buttonsJson);
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isInbound ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[90%] rounded-lg px-3 py-2 text-xs leading-relaxed shadow-xs ${
                            isInbound
                              ? 'rounded-tr-none bg-[#DCF8C6] text-zinc-900'
                              : 'rounded-tl-none bg-white text-zinc-900'
                          }`}
                        >
                          <p className="whitespace-pre-line break-words">{msg.text}</p>
                          <div className="mt-1 text-right text-[10px] text-zinc-500">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>

                          {buttons.length > 0 ? (
                            <div className="mt-2 flex flex-col gap-1.5 border-t border-zinc-200 pt-2">
                              {buttons.map((btn) => (
                                <button
                                  key={`${msg.id}-${btn.action}`}
                                  type="button"
                                  data-testid={`wa-btn-${btn.action.split(':')[0]}`}
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleSendWhatsApp({
                                      buttonAction: btn.action,
                                      actionKey: `BTN_${btn.action}`,
                                    })
                                  }
                                  className="w-full rounded-md border border-[#128C7E]/30 bg-[#E7FCEB] px-2.5 py-1.5 text-center text-xs font-semibold text-[#075E54] transition-colors hover:bg-[#d2f7da] disabled:opacity-50 cursor-pointer"
                                >
                                  {btn.label}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {/* 1-Click Preset Chips */}
                <div className="border-t border-zinc-300 bg-[#F0F2F5] px-2.5 py-2">
                  <p className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    <Sparkles className="h-3 w-3 text-[#075E54]" aria-hidden="true" />
                    1-Click Farmer Reply Presets (State: {state.conversation.state})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleSendWhatsApp({
                          text: 'Namaste',
                          actionKey: 'PRESET_NAMASTE',
                        })
                      }
                      className="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 cursor-pointer"
                    >
                      🙏 Namaste / Start Listing
                    </button>
                    <button
                      type="button"
                      data-testid="wa-preset-quick-list"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleSendWhatsApp({
                          buttonAction: 'QUICK_LIST_CHILLI',
                          actionKey: 'PRESET_QUICK_LIST',
                        })
                      }
                      className="rounded-full border border-emerald-400 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#075E54] hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                    >
                      ⚡ Quick-List Byadgi Chilli (1,500kg @ ₹180/kg)
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleSendWhatsApp({
                          buttonAction: 'CHECK_BIDS',
                          actionKey: 'PRESET_CHECK_BIDS',
                        })
                      }
                      className="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 cursor-pointer"
                    >
                      📊 Check My Bids
                    </button>
                  </div>
                </div>

                {/* WhatsApp Composer Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = chatInput.trim();
                    if (!trimmed) return;
                    void handleSendWhatsApp({
                      text: trimmed,
                      actionKey: 'CHAT_TEXT',
                    });
                  }}
                  className="flex items-center gap-2 border-t border-zinc-200 bg-[#F0F2F5] px-3 py-2.5"
                >
                  <Input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type farmer reply (e.g. Turmeric, 2000, 145)..."
                    data-testid="wa-chat-input"
                    className="h-9 flex-1 rounded-full bg-white text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busyAction !== null || chatInput.trim().length === 0}
                    data-testid="wa-send-button"
                    className="h-9 w-9 shrink-0 rounded-full bg-[#075E54] p-0 text-white hover:bg-[#064e46]"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Send message</span>
                  </Button>
                </form>
              </div>
            </div>

            {/* RIGHT COLUMN: Verified Buyer Live Marketplace */}
            <div className="space-y-4 lg:col-span-7" data-testid="live-buyer-marketplace">
              {/* Verified Buyer Eligibility Banner */}
              <Card className="border-emerald-200 bg-emerald-50/40">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                      <CardTitle className="text-base">Verified Buyer Live Marketplace</CardTitle>
                    </div>
                    <Badge variant="verified" data-testid="marketplace-buyer-badge">
                      VERIFIED BUYER — ELIGIBLE TO BID
                    </Badge>
                  </div>
                  <CardDescription>
                    Only KYC-approved buyers can view harvest supply and place binding bids. Farmers hold final acceptance authority with transparent 1.5% capped commission.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="activeVerifiedBuyer" className="text-xs">
                      Acting As KYC-Verified Buyer
                    </Label>
                    <Select
                      id="activeVerifiedBuyer"
                      value={selectedBidder}
                      onChange={(e) => setSelectedBidder(e.target.value)}
                      data-testid="marketplace-bidder-select"
                    >
                      {VERIFIED_BIDDERS.map((bidder) => (
                        <option key={bidder} value={bidder}>
                          {bidder}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="flex flex-col justify-center rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--muted-foreground)]">Platform Fee Cap</span>
                      <span className="font-semibold text-[var(--primary)]">1.5% Max (Transparent)</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between">
                      <span className="text-[var(--muted-foreground)]">Farmer Sale Authority</span>
                      <span className="font-semibold text-[var(--foreground)]">100% Farmer Decision</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {marketNotice ? (
                <Alert variant="success" data-testid="marketplace-bid-notice">
                  <AlertTitle>Bid Sent to Farmer WhatsApp</AlertTitle>
                  <AlertDescription>{marketNotice}</AlertDescription>
                </Alert>
              ) : null}

              {/* Produce Lots List */}
              <div className="space-y-3">
                {state.listings.map((lot) => {
                  const statusMeta = getListingStatusBadge(lot.status);
                  const rawBid = bidAmounts[lot.id] ?? '';
                  const numericBid = Number.parseInt(rawBid, 10);
                  const isValidBid = Number.isFinite(numericBid) && numericBid > 0;
                  const grossBid = isValidBid ? lot.quantityKg * numericBid : 0;
                  const fee = Math.round(grossBid * 0.015);
                  const netToFarmer = grossBid - fee;
                  const isAccepted = lot.status === 'FARMER_ACCEPTED';

                  return (
                    <Card
                      key={lot.id}
                      data-testid={`listing-card-${lot.id}`}
                      className={isAccepted ? 'border-emerald-400 bg-emerald-50/30' : ''}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <CardTitle className="flex items-center gap-2 text-base">
                              <Package className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                              {lot.cropName}
                            </CardTitle>
                            <CardDescription className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                              <span className="inline-flex items-center gap-1">
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                {lot.farmerName} ({lot.farmerPhone})
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                {lot.location}
                              </span>
                            </CardDescription>
                          </div>
                          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3 text-xs">
                        <div className="grid grid-cols-3 gap-2 rounded-md bg-[var(--muted)]/60 p-2.5">
                          <div>
                            <span className="text-[var(--muted-foreground)]">Lot Quantity</span>
                            <p className="text-sm font-semibold">
                              {lot.quantityKg.toLocaleString('en-IN')} kg
                            </p>
                          </div>
                          <div>
                            <span className="text-[var(--muted-foreground)]">Reserve Benchmark</span>
                            <p className="text-sm font-semibold">
                              ₹{lot.reservePricePerKg.toLocaleString('en-IN')}/kg
                            </p>
                          </div>
                          <div>
                            <span className="text-[var(--muted-foreground)]">Current Top Bid</span>
                            <p className="text-sm font-semibold text-[var(--primary)]">
                              {lot.highestBidPerKg
                                ? `₹${lot.highestBidPerKg.toLocaleString('en-IN')}/kg`
                                : 'No bids yet'}
                            </p>
                            {lot.highestBidderName ? (
                              <p className="truncate text-[10px] text-[var(--muted-foreground)]">
                                by {lot.highestBidderName}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        {isAccepted ? (
                          <div className="flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-100/70 px-3 py-2 text-emerald-950">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                            <span>
                              Sold to <strong>{lot.highestBidderName}</strong> at{' '}
                              <strong>₹{lot.highestBidPerKg}/kg</strong> via Farmer WhatsApp acceptance. Escrow settlement &amp; dispatch active.
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-2 rounded-md border border-[var(--border)] p-3">
                            <div className="flex flex-wrap items-end gap-2">
                              <div className="w-36 space-y-1">
                                <Label htmlFor={`bid-input-${lot.id}`} className="text-[11px]">
                                  Your Bid (₹/kg)
                                </Label>
                                <div className="relative">
                                  <IndianRupee
                                    className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]"
                                    aria-hidden="true"
                                  />
                                  <Input
                                    id={`bid-input-${lot.id}`}
                                    type="number"
                                    min={1}
                                    data-testid={`bid-input-${lot.id}`}
                                    value={rawBid}
                                    onChange={(e) =>
                                      setBidAmounts((prev) => ({
                                        ...prev,
                                        [lot.id]: e.target.value,
                                      }))
                                    }
                                    className="h-9 pl-7 text-xs font-semibold"
                                  />
                                </div>
                              </div>

                              <Button
                                type="button"
                                size="sm"
                                disabled={busyAction !== null || !isValidBid}
                                data-testid={`place-bid-btn-${lot.id}`}
                                onClick={() => void handlePlaceBid(lot)}
                                className="flex-1"
                              >
                                {busyAction === `BID_${lot.id}`
                                  ? 'Sending to WhatsApp...'
                                  : 'Place Bid & Notify Farmer on WhatsApp'}
                              </Button>
                            </div>

                            {isValidBid ? (
                              <div className="grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-2 text-[11px]">
                                <div>
                                  <span className="text-[var(--muted-foreground)]">Gross Bid:</span>{' '}
                                  <span className="font-semibold">
                                    ₹{grossBid.toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[var(--muted-foreground)]">Fee (1.5%):</span>{' '}
                                  <span className="font-semibold">
                                    ₹{fee.toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[var(--muted-foreground)]">Net to Farmer:</span>{' '}
                                  <span className="font-semibold text-[var(--primary)]">
                                    ₹{netToFarmer.toLocaleString('en-IN')}
                                  </span>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
