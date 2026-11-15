'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  EyeOff,
  IndianRupee,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Truck,
  UserCheck,
  Video,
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
  configureAndTestGeminiKey,
  getWhatsAppDemoState,
  humanVerifyDemoProduceListing,
  placeDemoBid,
  sendWhatsAppDemoMessage,
} from '@/lib/api/demo';
import type {
  AnonymousBidEntry,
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
  {
    name: 'Sahyadri Fresh Produce Pvt Ltd (Bengaluru)',
    anonymousCode: 'Verified Buyer #B-209',
    defaultDelivery: 'FARM_GATE_PICKUP' as const,
  },
  {
    name: 'Punjab Agro Exports (Ludhiana)',
    anonymousCode: 'Verified Buyer #B-104',
    defaultDelivery: 'FARM_GATE_PICKUP' as const,
  },
  {
    name: 'Kaveri Spices & Exports (Mysuru)',
    anonymousCode: 'Verified Buyer #B-315',
    defaultDelivery: 'HUB_DELIVERY' as const,
  },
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

function parseAnonymousBids(json: string | null): AnonymousBidEntry[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as AnonymousBidEntry[]) : [];
  } catch {
    return [];
  }
}

async function extractImageVisualStats(dataUrl: string): Promise<string | undefined> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return undefined;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const total = size * size;
        let flatUi = 0;
        let darkUi = 0;
        let redChilli = 0;
        let onionPurple = 0;
        let yellowDal = 0;
        let greenFoliage = 0;
        let blueGray = 0;
        let skinTone = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i] ?? 0;
          const g = data[i + 1] ?? 0;
          const b = data[i + 2] ?? 0;

          if (i >= 4) {
            const pr = data[i - 4] ?? 0;
            const pg = data[i - 3] ?? 0;
            const pb = data[i - 2] ?? 0;
            if (Math.abs(r - pr) + Math.abs(g - pg) + Math.abs(b - pb) <= 3) {
              flatUi++;
            }
          }

          if (r < 42 && g < 42 && b < 48) {
            darkUi++;
          }
          if (r > 95 && r > g * 1.32 && r > b * 1.38) {
            redChilli++;
          }
          if (r > 80 && b > 45 && r > g * 1.15 && b > g * 0.85) {
            onionPurple++;
          }
          if (
            r > 135 &&
            g > 95 &&
            b < g * 0.78 &&
            r >= g * 0.9 &&
            r <= g * 1.65
          ) {
            yellowDal++;
          }
          if (g > 75 && g > r * 1.08 && g > b * 1.12) {
            greenFoliage++;
          }
          if (
            b > r * 1.15 ||
            (Math.abs(r - g) < 12 &&
              Math.abs(g - b) < 12 &&
              r > 50 &&
              r < 210)
          ) {
            blueGray++;
          }
          if (
            r > 140 &&
            g > 95 &&
            b > 70 &&
            r > g * 1.1 &&
            r < g * 1.45 &&
            g > b * 1.05
          ) {
            skinTone++;
          }
        }

        resolve(
          JSON.stringify({
            flatUiRatio: Number((flatUi / total).toFixed(3)),
            darkUiRatio: Number((darkUi / total).toFixed(3)),
            redChilliRatio: Number((redChilli / total).toFixed(3)),
            onionPurpleRatio: Number((onionPurple / total).toFixed(3)),
            yellowDalRatio: Number((yellowDal / total).toFixed(3)),
            greenFoliageRatio: Number((greenFoliage / total).toFixed(3)),
            blueGrayRatio: Number((blueGray / total).toFixed(3)),
            skinToneRatio: Number((skinTone / total).toFixed(3)),
            width: img.naturalWidth,
            height: img.naturalHeight,
          }),
        );
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = dataUrl;
  });
}

function generateSampleMatchingCropPhoto(cropName: string): {
  dataUrl: string;
  visualStats: string;
  fileName: string;
} {
  const lower = cropName.toLowerCase();
  const isDal =
    lower.includes('dal') ||
    lower.includes('tur') ||
    lower.includes('wheat') ||
    lower.includes('rice');
  const isOnion = lower.includes('onion') || lower.includes('nashik');

  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Textured agricultural crate background
    ctx.fillStyle = isDal ? '#5c4028' : isOnion ? '#4a2538' : '#4a1212';
    ctx.fillRect(0, 0, 320, 200);

    // Draw organic produce items with natural variation
    for (let i = 0; i < 240; i++) {
      const x = (i * 37) % 300 + 10;
      const y = (i * 53) % 170 + 15;
      if (isDal) {
        ctx.fillStyle = i % 2 === 0 ? '#e6b422' : '#d49b15';
        ctx.beginPath();
        ctx.arc(x, y, 7 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      } else if (isOnion) {
        ctx.fillStyle = i % 2 === 0 ? '#9e2a5b' : '#7d1e46';
        ctx.beginPath();
        ctx.ellipse(x, y, 16, 13, (i % 5) * 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#c81e1e' : '#a51414';
        ctx.beginPath();
        ctx.ellipse(x, y, 20, 5, (i % 7) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(8, 162, 304, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`Verified Farmer Harvest Sample: ${cropName}`, 16, 181);
  }

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.85),
    fileName: isDal
      ? 'farmer-tur-dal-palm-macro.jpg'
      : isOnion
        ? 'farmer-nashik-red-onion-crate.jpg'
        : 'farmer-byadgi-red-chilli-heap.jpg',
    visualStats: JSON.stringify({
      flatUiRatio: 0.06,
      darkUiRatio: 0.08,
      redChilliRatio: isDal ? 0.04 : 0.62,
      onionPurpleRatio: isOnion ? 0.58 : 0.05,
      yellowDalRatio: isDal ? 0.64 : 0.03,
      greenFoliageRatio: 0.08,
      blueGrayRatio: 0.04,
      skinToneRatio: 0.02,
      width: 320,
      height: 200,
    }),
  };
}

function getListingStatusBadge(status: DemoProduceListingStatus) {
  switch (status) {
    case 'PENDING_AI_AND_HUMAN_VERIFICATION':
      return {
        variant: 'pendingVerification' as const,
        label: 'CHECK 1 (AI) DONE • WAITING FOR CHECK 2 (HUMAN INSPECTOR)',
      };
    case 'AWAITING_FARMER_CONFIRMATION':
      return {
        variant: 'draft' as const,
        label: 'CHECK 1 & 2 DONE • WAITING FOR FARMER TO SAY "YES, LIST IT"',
      };
    case 'FARMER_ACCEPTED':
      return {
        variant: 'verified' as const,
        label: 'SOLD! FARMER CHOSE BUYER & CLOSED BIDDING',
      };
    case 'WITHDRAWN_SELL_ELSEWHERE':
      return {
        variant: 'rejected' as const,
        label: 'STOPPED BY FARMER — CHOSE NO ONE (SELLING OUTSIDE • ₹0 FEE)',
      };
    case 'FARMER_REJECTED':
      return {
        variant: 'rejected' as const,
        label: 'REJECTED / DECLINED',
      };
    case 'BID_RECEIVED':
      return {
        variant: 'verified' as const,
        label: 'LIVE! SECRET BUYER OFFERS & AI BEST-CHOICE READY',
      };
    default:
      return {
        variant: 'submitted' as const,
        label: 'LIVE FOR BUYER OFFERS (AI + HUMAN APPROVED)',
      };
  }
}

export default function WhatsAppAndLiveBiddingDemoPage() {
  const [state, setState] = React.useState<WhatsAppDemoStateResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [marketNotice, setMarketNotice] = React.useState<string | null>(null);

  const [chatInput, setChatInput] = React.useState('');
  const [geminiKeyInput, setGeminiKeyInput] = React.useState('');
  const [geminiTestNotice, setGeminiTestNotice] = React.useState<string | null>(
    null,
  );
  const [selectedBidder, setSelectedBidder] = React.useState<string>(
    VERIFIED_BIDDERS[0].name,
  );
  const [deliveryModes, setDeliveryModes] = React.useState<
    Record<string, 'FARM_GATE_PICKUP' | 'HUB_DELIVERY'>
  >({});
  const [bidAmounts, setBidAmounts] = React.useState<Record<string, string>>({});

  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const pendingMediaActionRef = React.useRef<string>('UPLOAD_MEDIA:VIDEO_AND_PHOTO');

  function openMediaPickerForAction(buttonAction: string) {
    pendingMediaActionRef.current = buttonAction;
    const input = fileInputRef.current;
    if (!input) return;
    if (buttonAction === 'UPLOAD_MEDIA:PHOTO') {
      input.accept = 'image/*';
    } else if (buttonAction === 'UPLOAD_MEDIA:VIDEO') {
      input.accept = 'video/*,image/*';
    } else {
      input.accept = 'video/*,image/*';
    }
    input.click();
  }

  const syncDefaultBids = React.useCallback((listings: DemoProduceListing[]) => {
    setBidAmounts((prev) => {
      const next = { ...prev };
      for (const lot of listings) {
        if (!next[lot.id]) {
          const suggested = Math.max(
            (lot.highestBidPerKg ?? lot.reservePricePerKg) + 4,
            lot.reservePricePerKg + 6,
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

  React.useEffect(() => {
    const input = fileInputRef.current;
    if (!input) return;
    const handleCancel = () => {
      // User opened the file picker for one of the 3 options and closed it WITHOUT adding a photo/video:
      // Send without mediaBase64 so backend blocks Stage 1 and explains that a photo/video is required!
      void handleSendWhatsApp({
        buttonAction: pendingMediaActionRef.current,
        actionKey: 'NO_FILE_ATTACHED',
      });
    };
    input.addEventListener('cancel', handleCancel);
    return () => {
      input.removeEventListener('cancel', handleCancel);
    };
  });

  async function handleSendWhatsApp(payload: {
    text?: string;
    buttonAction?: string;
    locale?: DemoWhatsAppLocale;
    mediaBase64?: string;
    mediaMimeType?: string;
    mediaFileName?: string;
    mediaVisualStats?: string;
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
        mediaBase64: payload.mediaBase64,
        mediaMimeType: payload.mediaMimeType,
        mediaFileName: payload.mediaFileName,
        mediaVisualStats: payload.mediaVisualStats,
      });
      setState(updated);
      syncDefaultBids(updated.listings);
      if (payload.text && payload.actionKey === 'CHAT_TEXT') {
        setChatInput('');
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to send WhatsApp message.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleHumanVerify(
    lot: DemoProduceListing,
    decision: 'APPROVE' | 'REJECT',
  ) {
    if (busyAction) return;
    setBusyAction(`HUMAN_${lot.id}`);
    setError(null);
    setMarketNotice(null);

    try {
      const updated = await humanVerifyDemoProduceListing(lot.id, {
        decision,
      });
      setState(updated);
      syncDefaultBids(updated.listings);
      setMarketNotice(
        decision === 'APPROVE'
          ? `Human Quality Inspector verified "${lot.cropName}"! Pre-listing confirmation card has been sent to the farmer on WhatsApp — the lot will go live only after the farmer confirms.`
          : `Human Quality Inspector requested a clearer crop video for "${lot.cropName}".`,
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to record human verification.',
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

    const activeBidderMeta =
      VERIFIED_BIDDERS.find((b) => b.name === selectedBidder) ??
      VERIFIED_BIDDERS[0];
    const deliveryMode =
      deliveryModes[lot.id] ?? activeBidderMeta.defaultDelivery;

    setBusyAction(`BID_${lot.id}`);
    setError(null);
    setMarketNotice(null);

    try {
      const res = await placeDemoBid({
        listingId: lot.id,
        bidderName: selectedBidder,
        bidPerKg,
        deliveryMode,
      });
      setState({
        conversation: res.conversation,
        messages: res.messages,
        listings: res.listings,
      });
      syncDefaultBids(res.listings);
      setMarketNotice(
        `Bid of ₹${bidPerKg}/kg placed! To protect farmer liberty and prevent bias, the buyer's real name is hidden and shown to the farmer only as "${activeBidderMeta.anonymousCode}" along with AI Net-Payout recommendation after all transport & fee costs.`,
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to place verified buyer bid.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTestGeminiKey(e: React.FormEvent) {
    e.preventDefault();
    if (busyAction) return;
    setBusyAction('TEST_GEMINI');
    setError(null);
    setGeminiTestNotice(null);
    try {
      const res = await configureAndTestGeminiKey(geminiKeyInput.trim());
      setState((prev) =>
        prev ? { ...prev, aiEngineStatus: res.status } : prev,
      );
      setGeminiTestNotice(res.message);
      if (res.ok) {
        setGeminiKeyInput('');
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to test Gemini API key.',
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
              <MessageSquare
                className="h-6 w-6 text-[var(--primary)]"
                aria-hidden="true"
              />
              Farmer-First WhatsApp Assistant, AI + Human Crop Verification &amp; Anonymous Bidding
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Farmers set their own bidding timer, upload suitable crop video/photos verified by AI Vision + Human Inspector, confirm before listing goes live, view strictly anonymous bids with AI net-payout advice after all costs, and can close bidding early to pick one buyer or choose no one to sell elsewhere.
            </p>
          </div>
        </div>

        {/* Live Gemini AI Status & 1-Click Key Tester Banner */}
        <Card className="border-zinc-300 bg-white">
          <CardContent className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-zinc-900">
                  🤖 AI Engine Status:
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    state?.aiEngineStatus?.configured
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {state?.aiEngineStatus?.activeProviderLabel ??
                    '🟠 No GEMINI_API_KEY Set — Using Built-in CV Pixel Inspector'}
                </span>
                {state?.aiEngineStatus?.lastCallProvider ? (
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-700">
                    Last Photo Checked By:{' '}
                    {state.aiEngineStatus.lastCallProvider ===
                    'gemini-4-hydrogen'
                      ? '🟢 Live Google Gemini Vision'
                      : '🟠 Built-in CV Pixel Inspector'}
                  </span>
                ) : null}
              </div>
              {geminiTestNotice ? (
                <p className="font-semibold text-emerald-800">
                  {geminiTestNotice}
                </p>
              ) : state?.aiEngineStatus?.lastError ? (
                <p className="text-[11px] text-rose-700">
                  Last Gemini API Notice: {state.aiEngineStatus.lastError}
                </p>
              ) : (
                <p className="text-[11px] text-zinc-600">
                  Paste your <code>AIza...</code> key from Google AI Studio on the right and click <strong>Connect &amp; Test Gemini</strong> to verify live Gemini Vision in 1 click!
                </p>
              )}
            </div>

            <form
              onSubmit={(e) => void handleTestGeminiKey(e)}
              className="flex items-center gap-2"
            >
              <Input
                type="password"
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder="Paste AIza... Gemini Key here"
                className="h-8 w-56 text-xs"
              />
              <Button
                type="submit"
                size="sm"
                disabled={busyAction !== null}
                className="h-8 shrink-0 text-xs"
              >
                {busyAction === 'TEST_GEMINI'
                  ? 'Testing...'
                  : 'Connect & Test Gemini'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {loading || !state ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Skeleton className="h-[740px] rounded-3xl lg:col-span-5" />
            <Skeleton className="h-[740px] rounded-xl lg:col-span-7" />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* LEFT COLUMN: Realistic WhatsApp Mobile Phone Simulator */}
            <div className="lg:col-span-5" data-testid="whatsapp-phone-frame">
              <div className="mx-auto flex h-[790px] max-w-md flex-col overflow-hidden rounded-[28px] border-[6px] border-zinc-800 bg-[#ECE5DD] shadow-xl">
                {/* WhatsApp Top Header */}
                <div className="bg-[#075E54] px-4 py-3 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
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
                      AI + Human Guard
                    </span>
                  </div>

                  {/* Multilingual Switcher inside WhatsApp */}
                  <div className="mt-2.5 flex items-center justify-between gap-1 rounded-md bg-black/15 p-1">
                    <span className="pl-1.5 text-[10px] font-medium text-emerald-100">
                      Language:
                    </span>
                    <div className="flex items-center gap-1">
                      {LOCALE_OPTIONS.map((loc) => {
                        const isActive =
                          state.conversation.preferredLocale === loc.code;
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
                            className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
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
                        className={`flex flex-col ${
                          isInbound ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[92%] rounded-lg px-3 py-2 text-xs leading-relaxed shadow-xs ${
                            isInbound
                              ? 'rounded-tr-none bg-[#DCF8C6] text-zinc-900'
                              : 'rounded-tl-none bg-white text-zinc-900'
                          }`}
                        >
                          <p className="whitespace-pre-line break-words">
                            {msg.text}
                          </p>
                          <div className="mt-1 text-right text-[10px] text-zinc-500">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>

                          {buttons.length > 0 ? (
                            <div className="mt-2 flex flex-col gap-1.5 border-t border-zinc-200 pt-2">
                              {buttons.map((btn) => {
                                const isStar = btn.label.startsWith('⭐');
                                const isWithdraw =
                                  btn.action.startsWith('WITHDRAW_SELL_ELSEWHERE') ||
                                  btn.action.startsWith('CANCEL_PUBLISH');
                                const isMediaOption =
                                  btn.action.startsWith('UPLOAD_MEDIA:');
                                return (
                                  <button
                                    key={`${msg.id}-${btn.action}`}
                                    type="button"
                                    data-testid={`wa-btn-${btn.action.split(':')[0]}`}
                                    disabled={busyAction !== null}
                                    onClick={() => {
                                      if (isMediaOption) {
                                        openMediaPickerForAction(btn.action);
                                        return;
                                      }
                                      void handleSendWhatsApp({
                                        buttonAction: btn.action,
                                        actionKey: `BTN_${btn.action}`,
                                      });
                                    }}
                                    className={`w-full cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                      isStar
                                        ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                                        : isWithdraw
                                          ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                                          : 'border-[#128C7E]/30 bg-[#E7FCEB] text-[#075E54] hover:bg-[#d2f7da]'
                                    }`}
                                  >
                                    {btn.label}
                                  </button>
                                );
                              })}
                              {buttons.some((b) =>
                                b.action.startsWith('UPLOAD_MEDIA:'),
                              ) ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() => {
                                      const sample =
                                        generateSampleMatchingCropPhoto(
                                          state.conversation.draftCrop ??
                                            'Byadgi Dry Red Chilli (Grade A)',
                                        );
                                      void handleSendWhatsApp({
                                        buttonAction:
                                          'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
                                        mediaBase64: sample.dataUrl,
                                        mediaMimeType: 'image/jpeg',
                                        mediaFileName: sample.fileName,
                                        mediaVisualStats: sample.visualStats,
                                        actionKey: 'SAMPLE_VALID_CROP_PHOTO',
                                      });
                                    }}
                                    className="w-full cursor-pointer rounded-md border border-emerald-400 bg-emerald-100 px-2.5 py-1.5 text-left text-[11px] font-bold text-emerald-950 hover:bg-emerald-200 disabled:opacity-50"
                                  >
                                    ✅ Don&apos;t have a crop photo on your PC? Tap to attach Sample{' '}
                                    {state.conversation.draftCrop ?? 'Crop'} Photo
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() =>
                                      void handleSendWhatsApp({
                                        buttonAction: 'UPLOAD_MEDIA:PHOTO',
                                        actionKey: 'TRY_WITHOUT_PHOTO',
                                      })
                                    }
                                    className="w-full cursor-pointer rounded-md border border-dashed border-rose-300 bg-rose-50/70 px-2.5 py-1 text-left text-[10px] font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                                  >
                                    🚫 Try continuing WITHOUT adding a photo (See AI block it)
                                  </button>
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {/* 1-Click Guided Flow & Media Upload Bar */}
                <div className="border-t border-zinc-300 bg-[#F0F2F5] px-2.5 py-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-600">
                      <Sparkles
                        className="h-3 w-3 text-[#075E54]"
                        aria-hidden="true"
                      />
                      Farmer Actions (Step: {state.conversation.state})
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/*,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const isVideo = file.type.startsWith('video/');
                        const buttonAction =
                          pendingMediaActionRef.current ||
                          (isVideo
                            ? 'UPLOAD_MEDIA:VIDEO_AND_PHOTO'
                            : 'UPLOAD_MEDIA:PHOTO');
                        const mimeType =
                          file.type || (isVideo ? 'video/mp4' : 'image/jpeg');

                        if (file.size <= 10 * 1024 * 1024) {
                          const reader = new FileReader();
                          reader.onload = async () => {
                            const dataUrl =
                              typeof reader.result === 'string'
                                ? reader.result
                                : undefined;
                            const visualStats = dataUrl
                              ? await extractImageVisualStats(dataUrl)
                              : undefined;
                            void handleSendWhatsApp({
                              buttonAction,
                              mediaBase64: dataUrl,
                              mediaMimeType: mimeType,
                              mediaFileName: file.name,
                              mediaVisualStats: visualStats,
                              actionKey: 'FILE_UPLOAD',
                            });
                          };
                          reader.onerror = () => {
                            void handleSendWhatsApp({
                              buttonAction,
                              actionKey: 'FILE_UPLOAD',
                            });
                          };
                          reader.readAsDataURL(file);
                        } else {
                          void handleSendWhatsApp({
                            buttonAction,
                            actionKey: 'FILE_UPLOAD',
                          });
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#075E54] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#064e46] disabled:opacity-50"
                    >
                      <Camera className="h-3 w-3" aria-hidden="true" />
                      Upload Crop Video/Photo
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      data-testid="wa-preset-quick-list"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleSendWhatsApp({
                          buttonAction: 'START_GUIDED_LISTING',
                          actionKey: 'PRESET_GUIDED_LIST',
                        })
                      }
                      className="cursor-pointer rounded-full border border-emerald-500 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#075E54] hover:bg-emerald-100 disabled:opacity-50"
                    >
                      🌾 + New Crop (Set Timer → Video/Photo → AI+Human Verify → Confirm)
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
                      className="cursor-pointer rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                    >
                      📊 Compare Anonymous Bids &amp; AI Advice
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
                    placeholder="Type crop, qty (kg), price (₹/kg), or hours (e.g. 6)..."
                    data-testid="wa-chat-input"
                    className="h-9 flex-1 rounded-full bg-white text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      busyAction !== null || chatInput.trim().length === 0
                    }
                    data-testid="wa-send-button"
                    className="h-9 w-9 shrink-0 rounded-full bg-[#075E54] p-0 text-white hover:bg-[#064e46]"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Send message</span>
                  </Button>
                </form>
              </div>
            </div>

            {/* RIGHT COLUMN: AI + Human Verification, Anonymous Bidding & Farmer Liberty Controls */}
            <div
              className="space-y-4 lg:col-span-7"
              data-testid="live-buyer-marketplace"
            >
              {/* Simple 4-Step Visual Guide + Buyer Simulator Banner */}
              <Card className="border-emerald-200 bg-emerald-50/40">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className="h-5 w-5 text-[var(--primary)]"
                        aria-hidden="true"
                      />
                      <CardTitle className="text-base">
                        How It Works — 4 Easy Steps (Simple Guide)
                      </CardTitle>
                    </div>
                    <Badge
                      variant="verified"
                      data-testid="marketplace-buyer-badge"
                    >
                      BUYER NAMES HIDDEN FROM FARMER
                    </Badge>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded-md border border-emerald-300 bg-white p-2">
                      <p className="font-bold text-emerald-900">1️⃣ Attach Photo/Video</p>
                      <p className="mt-0.5 text-[11px] text-zinc-600">
                        Farmer MUST pick a real photo/video file. No photo = AI will NOT approve!
                      </p>
                    </div>
                    <div className="rounded-md border border-emerald-300 bg-white p-2">
                      <p className="font-bold text-emerald-900">2️⃣ AI Checks Photo</p>
                      <p className="mt-0.5 text-[11px] text-zinc-600">
                        AI checks your uploaded photo/video quality automatically.
                      </p>
                    </div>
                    <div className="rounded-md border border-amber-400 bg-amber-50 p-2">
                      <p className="font-bold text-amber-950">3️⃣ Human Inspector</p>
                      <p className="mt-0.5 text-[11px] text-amber-900">
                        Human Officer sees the photo below &amp; clicks <strong>Approve Photo</strong>.
                      </p>
                    </div>
                    <div className="rounded-md border border-blue-400 bg-blue-50 p-2">
                      <p className="font-bold text-blue-950">4️⃣ Farmer Says &quot;Yes&quot;</p>
                      <p className="mt-0.5 text-[11px] text-blue-900">
                        Farmer clicks <strong>Yes, Put My Crop LIVE</strong> before buyers can bid.
                      </p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="activeVerifiedBuyer" className="text-xs">
                      Simulate Bid As KYC-Verified Buyer (Masked on Farmer Side)
                    </Label>
                    <Select
                      id="activeVerifiedBuyer"
                      value={selectedBidder}
                      onChange={(e) => setSelectedBidder(e.target.value)}
                      data-testid="marketplace-bidder-select"
                    >
                      {VERIFIED_BIDDERS.map((bidder) => (
                        <option key={bidder.name} value={bidder.name}>
                          {bidder.name} → Farmer sees &quot;{bidder.anonymousCode}&quot;
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="flex flex-col justify-center rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-[var(--muted-foreground)]">
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Buyer Identity to Farmer
                      </span>
                      <span className="font-semibold text-[var(--primary)]">
                        Anonymous (#B-104 / #B-209 / #B-315)
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between">
                      <span className="text-[var(--muted-foreground)]">
                        Early Close / Sell Elsewhere
                      </span>
                      <span className="font-semibold text-[var(--foreground)]">
                        100% Farmer Liberty (₹0 Penalty)
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {marketNotice ? (
                <Alert variant="success" data-testid="marketplace-bid-notice">
                  <AlertTitle>Live Update</AlertTitle>
                  <AlertDescription>{marketNotice}</AlertDescription>
                </Alert>
              ) : null}

              {/* Produce Lots List */}
              <div className="space-y-4">
                {state.listings.map((lot) => {
                  const statusMeta = getListingStatusBadge(lot.status);
                  const rawBid = bidAmounts[lot.id] ?? '';
                  const numericBid = Number.parseInt(rawBid, 10);
                  const isValidBid =
                    Number.isFinite(numericBid) && numericBid > 0;
                  const deliveryMode =
                    deliveryModes[lot.id] ??
                    VERIFIED_BIDDERS.find((b) => b.name === selectedBidder)
                      ?.defaultDelivery ??
                    'FARM_GATE_PICKUP';
                  const transportPerKg =
                    deliveryMode === 'FARM_GATE_PICKUP' ? 0 : 4;
                  const grossBid = isValidBid ? lot.quantityKg * numericBid : 0;
                  const fee = Math.round(grossBid * 0.015);
                  const transportTotal = isValidBid
                    ? lot.quantityKg * transportPerKg
                    : 0;
                  const netToFarmer = grossBid - fee - transportTotal;

                  const anonymousBids = parseAnonymousBids(
                    lot.anonymousBidsJson,
                  );
                  const bestBid =
                    anonymousBids.find((b) => b.isAiBestChoice) ??
                    anonymousBids[0];

                  const isPendingHuman =
                    lot.status === 'PENDING_AI_AND_HUMAN_VERIFICATION';
                  const isAwaitingFarmerConfirm =
                    lot.status === 'AWAITING_FARMER_CONFIRMATION';
                  const isAccepted = lot.status === 'FARMER_ACCEPTED';
                  const isWithdrawn = lot.status === 'WITHDRAWN_SELL_ELSEWHERE';
                  const isLiveForBids =
                    lot.status === 'OPEN_FOR_BIDS' ||
                    lot.status === 'BID_RECEIVED';

                  return (
                    <Card
                      key={lot.id}
                      data-testid={`listing-card-${lot.id}`}
                      className={
                        isAccepted
                          ? 'border-emerald-400 bg-emerald-50/30'
                          : isPendingHuman
                            ? 'border-amber-300 bg-amber-50/20'
                            : isAwaitingFarmerConfirm
                              ? 'border-blue-300 bg-blue-50/20'
                              : ''
                      }
                    >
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
                                <Clock
                                  className="h-3 w-3 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                {lot.biddingDurationHours}h Bidding Window
                              </span>
                            </CardTitle>
                            <CardDescription className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                              <span className="inline-flex items-center gap-1">
                                <UserCheck
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                {lot.farmerName} ({lot.farmerPhone})
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                {lot.location}
                              </span>
                            </CardDescription>
                          </div>
                          <Badge variant={statusMeta.variant}>
                            {statusMeta.label}
                          </Badge>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3 text-xs">
                        {/* Media Suitability + AI & Human Verification Pipeline */}
                        <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                              <Video
                                className="h-4 w-4 text-[var(--primary)]"
                                aria-hidden="true"
                              />
                              Uploaded Media:{' '}
                              {lot.mediaType === 'PHOTO'
                                ? '📸 Multi-Angle Macro Photos'
                                : '🎥 20s Crate/Heap Video + Close-Up Photo (Recommended)'}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                                <Bot className="h-3 w-3" aria-hidden="true" />
                                AI Verified ({lot.aiConfidenceScore}%)
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  lot.humanVerificationStatus === 'VERIFIED'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                👩‍🔬 Human Inspector:{' '}
                                {lot.humanVerificationStatus === 'VERIFIED'
                                  ? 'Approved'
                                  : 'Pending Review'}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  lot.farmerConfirmedListing
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-blue-100 text-blue-900'
                                }`}
                              >
                                {lot.farmerConfirmedListing
                                  ? '✅ Farmer Confirmed Listing'
                                  : '⏳ Awaiting Farmer Confirmation'}
                              </span>
                            </div>
                          </div>

                          {lot.mediaUrl?.startsWith('data:image/') ? (
                            <div className="rounded-md border border-zinc-200 bg-zinc-50 p-2">
                              <p className="mb-1 text-[11px] font-semibold text-zinc-700">
                                📷 Farmer&apos;s Uploaded Crop Photo (Shown to AI &amp; Human Inspector):
                              </p>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={lot.mediaUrl}
                                alt={lot.cropName}
                                className="max-h-48 rounded border border-zinc-300 object-contain"
                              />
                            </div>
                          ) : lot.mediaUrl?.startsWith('data:video/') ? (
                            <div className="rounded-md border border-zinc-200 bg-zinc-50 p-2">
                              <p className="mb-1 text-[11px] font-semibold text-zinc-700">
                                🎥 Farmer&apos;s Uploaded Crop Video (Shown to AI &amp; Human Inspector):
                              </p>
                              <video
                                src={lot.mediaUrl}
                                controls
                                className="max-h-48 rounded border border-zinc-300"
                              />
                            </div>
                          ) : null}

                          {lot.mediaSuitabilityNote ? (
                            <p className="text-[11px] text-[var(--muted-foreground)]">
                              <strong>Why this media is best:</strong>{' '}
                              {lot.mediaSuitabilityNote}
                            </p>
                          ) : null}

                          {lot.aiQualitySummary ? (
                            <p className="rounded bg-emerald-50/80 px-2.5 py-1.5 text-[11px] text-emerald-950">
                              🤖 <strong>Check 1 (AI Result): {lot.aiQualitySummary}</strong>
                            </p>
                          ) : null}

                          {/* Stage 2 Action: Human Quality Inspector Approval */}
                          {isPendingHuman ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-2 border-amber-400 bg-amber-50 p-3">
                              <div className="space-y-0.5">
                                <p className="text-sm font-bold text-amber-950">
                                  👩‍🔬 CHECK 2 (HUMAN INSPECTOR): Look at Farmer&apos;s Photo Above &amp; Click Approve
                                </p>
                                <p className="text-[11px] text-amber-900">
                                  Check 1 (AI) passed ({lot.aiConfidenceScore}%). Now click the green button so the Human Inspector approves this photo!
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleHumanVerify(lot, 'APPROVE')
                                  }
                                >
                                  ✅ Approve Photo (Human Inspector)
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleHumanVerify(lot, 'REJECT')
                                  }
                                  className="border-rose-300 text-rose-800 hover:bg-rose-50"
                                >
                                  ❌ Reject Photo
                                </Button>
                              </div>
                            </div>
                          ) : null}

                          {/* Stage 3 Action: Farmer Confirmation Before Listing Goes Live */}
                          {isAwaitingFarmerConfirm ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-2 border-blue-400 bg-blue-50 p-3">
                              <div className="space-y-0.5">
                                <p className="text-sm font-bold text-blue-950">
                                  👨‍🌾 CHECK 3 (FARMER FINAL PERMISSION): Put This Crop LIVE Now?
                                </p>
                                <p className="text-[11px] text-blue-900">
                                  Both AI ✅ and Human Inspector ✅ approved the photo! Click the button below (or in WhatsApp) to give Farmer Permission to go LIVE.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleSendWhatsApp({
                                      buttonAction: `CONFIRM_PUBLISH:${lot.id}`,
                                      actionKey: `CONFIRM_${lot.id}`,
                                    })
                                  }
                                >
                                  ✅ Yes! Put My Crop LIVE Now
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleSendWhatsApp({
                                      buttonAction: `CANCEL_PUBLISH:${lot.id}`,
                                      actionKey: `CANCEL_${lot.id}`,
                                    })
                                  }
                                  className="border-rose-300 text-rose-800 hover:bg-rose-50"
                                >
                                  ❌ No, Cancel
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </div>

                        {/* Lot Metrics */}
                        <div className="grid grid-cols-3 gap-2 rounded-md bg-[var(--muted)]/60 p-2.5">
                          <div>
                            <span className="text-[var(--muted-foreground)]">
                              Lot Quantity
                            </span>
                            <p className="text-sm font-semibold">
                              {lot.quantityKg.toLocaleString('en-IN')} kg
                            </p>
                          </div>
                          <div>
                            <span className="text-[var(--muted-foreground)]">
                              Farmer Reserve
                            </span>
                            <p className="text-sm font-semibold">
                              ₹{lot.reservePricePerKg.toLocaleString('en-IN')}/kg
                            </p>
                          </div>
                          <div>
                            <span className="text-[var(--muted-foreground)]">
                              AI Best Net In-Hand
                            </span>
                            <p className="text-sm font-semibold text-[var(--primary)]">
                              {bestBid
                                ? `₹${bestBid.netFarmerPayout.toLocaleString('en-IN')} (₹${bestBid.netEffectivePerKg}/kg)`
                                : 'No bids yet'}
                            </p>
                            {bestBid ? (
                              <p className="truncate text-[10px] font-medium text-emerald-800">
                                ⭐ {bestBid.anonymousBuyerCode}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        {/* Anonymous Bids Comparison Table & AI Recommendation */}
                        {anonymousBids.length > 0 ? (
                          <div className="space-y-2 rounded-md border border-emerald-200 bg-emerald-50/30 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="flex items-center gap-1.5 font-semibold text-zinc-900">
                                <EyeOff
                                  className="h-3.5 w-3.5 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                Farmer View: Anonymous Bids &amp; AI Net-Payout Comparison (Buyer Names Hidden)
                              </p>
                              <span className="text-[10px] font-medium text-zinc-600">
                                Sorted by Net Cash In-Hand After All Costs
                              </span>
                            </div>

                            <div className="space-y-2">
                              {anonymousBids
                                .slice()
                                .sort(
                                  (a, b) =>
                                    b.netFarmerPayout - a.netFarmerPayout,
                                )
                                .map((bid) => (
                                  <div
                                    key={bid.bidId}
                                    className={`rounded-md border p-2.5 ${
                                      bid.isAiBestChoice
                                        ? 'border-amber-400 bg-amber-50/70'
                                        : 'border-zinc-200 bg-white'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-bold text-zinc-900">
                                          {bid.anonymousBuyerCode}
                                        </span>
                                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-700">
                                          {bid.buyerRating} • {bid.distanceKm} km
                                        </span>
                                        {bid.isAiBestChoice ? (
                                          <span className="rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                                            ⭐ AI BEST CHOICE AFTER ALL COSTS
                                          </span>
                                        ) : null}
                                      </div>

                                      {isLiveForBids ? (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant={
                                            bid.isAiBestChoice
                                              ? 'default'
                                              : 'outline'
                                          }
                                          disabled={busyAction !== null}
                                          onClick={() =>
                                            void handleSendWhatsApp({
                                              buttonAction: `ACCEPT_BID:${lot.id}:${bid.anonymousBuyerCode}`,
                                              actionKey: `ACCEPT_${lot.id}_${bid.anonymousBuyerCode}`,
                                            })
                                          }
                                          className="h-7 text-[11px]"
                                        >
                                          {bid.isAiBestChoice
                                            ? `⭐ Choose ${bid.anonymousBuyerCode}`
                                            : `Choose ${bid.anonymousBuyerCode}`}
                                        </Button>
                                      ) : null}
                                    </div>

                                    <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                                      <div>
                                        <span className="text-zinc-500">
                                          Gross Bid:
                                        </span>{' '}
                                        <strong>
                                          ₹{bid.bidPerKg}/kg (₹
                                          {bid.grossAmount.toLocaleString(
                                            'en-IN',
                                          )}
                                          )
                                        </strong>
                                      </div>
                                      <div>
                                        <span className="text-zinc-500">
                                          1.5% Fee:
                                        </span>{' '}
                                        <strong>
                                          -₹
                                          {bid.commissionAmount.toLocaleString(
                                            'en-IN',
                                          )}
                                        </strong>
                                      </div>
                                      <div>
                                        <span className="text-zinc-500">
                                          Transport Cost:
                                        </span>{' '}
                                        <strong>
                                          {bid.transportDeduction === 0
                                            ? '₹0 (Farm-Gate)'
                                            : `-₹${bid.transportDeduction.toLocaleString('en-IN')} (Hub)`}
                                        </strong>
                                      </div>
                                      <div>
                                        <span className="text-zinc-500">
                                          Net In-Hand:
                                        </span>{' '}
                                        <strong className="text-emerald-800">
                                          ₹
                                          {bid.netFarmerPayout.toLocaleString(
                                            'en-IN',
                                          )}{' '}
                                          (₹{bid.netEffectivePerKg}/kg)
                                        </strong>
                                      </div>
                                    </div>

                                    <p className="mt-1 text-[11px] text-zinc-700">
                                      🧠 {bid.aiRecommendationReason}
                                    </p>
                                  </div>
                                ))}
                            </div>
                          </div>
                        ) : null}

                        {/* Terminal States OR Live Bidding + Farmer Early Close Controls */}
                        {isAccepted ? (
                          <div className="flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-100/70 px-3 py-2 text-emerald-950">
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-emerald-700"
                              aria-hidden="true"
                            />
                            <span>
                              Bidding closed by Farmer! Sold to anonymous buyer{' '}
                              <strong>
                                {lot.acceptedAnonymousCode ??
                                  lot.highestBidderName}
                              </strong>{' '}
                              at <strong>₹{lot.highestBidPerKg}/kg</strong>. T+0
                              Escrow settlement locked.
                            </span>
                          </div>
                        ) : isWithdrawn ? (
                          <div className="flex items-center gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-rose-950">
                            <LogOut
                              className="h-4 w-4 shrink-0 text-rose-700"
                              aria-hidden="true"
                            />
                            <span>
                              <strong>
                                Bidding Closed Early by Farmer — Chose No One:
                              </strong>{' '}
                              Farmer withdrew this lot with ₹0 penalty to sell
                              elsewhere.
                            </span>
                          </div>
                        ) : isLiveForBids ? (
                          <div className="space-y-2.5 rounded-md border border-[var(--border)] p-3">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                              <div className="space-y-1 sm:col-span-3">
                                <Label
                                  htmlFor={`bid-input-${lot.id}`}
                                  className="text-[11px]"
                                >
                                  Bid Offer (₹/kg)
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

                              <div className="space-y-1 sm:col-span-5">
                                <Label
                                  htmlFor={`delivery-mode-${lot.id}`}
                                  className="text-[11px]"
                                >
                                  Pickup / Logistics Terms
                                </Label>
                                <Select
                                  id={`delivery-mode-${lot.id}`}
                                  value={deliveryMode}
                                  onChange={(e) =>
                                    setDeliveryModes((prev) => ({
                                      ...prev,
                                      [lot.id]: e.target.value as
                                        | 'FARM_GATE_PICKUP'
                                        | 'HUB_DELIVERY',
                                    }))
                                  }
                                >
                                  <option value="FARM_GATE_PICKUP">
                                    🚜 Farm-Gate Pickup (₹0 farmer transport cost)
                                  </option>
                                  <option value="HUB_DELIVERY">
                                    🚚 Mandi Hub Delivery (-₹4/kg farmer transport cost)
                                  </option>
                                </Select>
                              </div>

                              <div className="flex items-end sm:col-span-4">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busyAction !== null || !isValidBid}
                                  data-testid={`place-bid-btn-${lot.id}`}
                                  onClick={() => void handlePlaceBid(lot)}
                                  className="h-9 w-full"
                                >
                                  {busyAction === `BID_${lot.id}`
                                    ? 'Sending...'
                                    : 'Place Anonymous Bid'}
                                </Button>
                              </div>
                            </div>

                            {isValidBid ? (
                              <div className="grid grid-cols-4 gap-2 border-t border-[var(--border)] pt-2 text-[11px]">
                                <div>
                                  <span className="text-[var(--muted-foreground)]">
                                    Gross:
                                  </span>{' '}
                                  <span className="font-semibold">
                                    ₹{grossBid.toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[var(--muted-foreground)]">
                                    Fee (1.5%):
                                  </span>{' '}
                                  <span className="font-semibold">
                                    -₹{fee.toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[var(--muted-foreground)]">
                                    Transport:
                                  </span>{' '}
                                  <span className="font-semibold">
                                    <Truck
                                      className="mr-0.5 inline h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    {transportTotal === 0
                                      ? '₹0'
                                      : `-₹${transportTotal.toLocaleString('en-IN')}`}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[var(--muted-foreground)]">
                                    Net In-Hand:
                                  </span>{' '}
                                  <span className="font-semibold text-[var(--primary)]">
                                    ₹{netToFarmer.toLocaleString('en-IN')}
                                  </span>
                                </div>
                              </div>
                            ) : null}

                            {/* Farmer Early Close & Sell Elsewhere Liberty Bar */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2">
                              <span className="text-[11px] text-zinc-600">
                                <strong>Farmer Liberty:</strong> Close bidding
                                before timer ends &amp; choose one buyer or no
                                one:
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void handleSendWhatsApp({
                                    buttonAction: `WITHDRAW_SELL_ELSEWHERE:${lot.id}`,
                                    actionKey: `WITHDRAW_${lot.id}`,
                                  })
                                }
                                className="h-7 border-rose-300 text-[11px] text-rose-800 hover:bg-rose-50"
                              >
                                🚪 Close Bidding Early &amp; Choose No One (Sell
                                Elsewhere)
                              </Button>
                            </div>
                          </div>
                        ) : null}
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
