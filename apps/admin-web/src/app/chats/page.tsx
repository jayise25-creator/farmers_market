'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  Check,
  CheckCheck,
  CornerDownLeft,
  Eye,
  EyeOff,
  LifeBuoy,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Type,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError, getApiBaseUrl } from '@/lib/api/client';
import { clearStoredTokens, getStoredTokens } from '@/lib/api/token-storage';
import {
  type AdminChatMessage,
  type AdminChatThread,
  getAdminChats,
  resetWhatsAppFarmerAccount,
  sendAdminChatMessage,
} from '@/lib/admin-api';

const EXECUTIVE_QUICK_REPLIES = [
  'Hello! Executive Support here — how can we help you today?',
  'Your support ticket is resolved. You can continue listing your crop on WhatsApp now.',
  'Please send a clear, sunlit photo or short video of your crop for quality verification.',
];

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length > 10 && digits.startsWith('91') ? digits : digits;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'FM';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function formatDayLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dt.toDateString() === today.toDateString()) return 'TODAY';
  if (dt.toDateString() === yesterday.toDateString()) return 'YESTERDAY';
  return dt
    .toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    .toUpperCase();
}

function renderInlineFormatting(text: string): React.ReactNode {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950">
          {part.slice(1, -1)}
        </strong>
      );
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
      return (
        <em key={idx} className="text-zinc-600">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function parseButtonLabels(buttonsJson: string | null): string[] {
  if (!buttonsJson) return [];
  try {
    const parsed = JSON.parse(buttonsJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) =>
        item && typeof item === 'object' && 'label' in item
          ? String((item as { label?: unknown }).label ?? '')
          : '',
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

export default function AdminAllChatsPage() {
  const router = useRouter();
  const [chats, setChats] = React.useState<AdminChatThread[]>([]);
  const [selectedPhone, setSelectedPhone] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<'ALL' | 'ONBOARDING' | 'SUPPORT' | 'LISTING'>('ALL');
  const [replyText, setReplyText] = React.useState('');

  // WhatsApp Web Reader ergonomics
  const [comfortableText, setComfortableText] = React.useState(true);
  const [showButtonChips, setShowButtonChips] = React.useState(true);
  const [farmerOnlyFilter, setFarmerOnlyFilter] = React.useState(false);
  const [autoSync, setAutoSync] = React.useState(true);

  const [loading, setLoading] = React.useState(true);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [welcomeVideoSrc, setWelcomeVideoSrc] = React.useState(
    '/api/v1/whatsapp/welcome-video',
  );

  const chatBottomRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setWelcomeVideoSrc(`${getApiBaseUrl()}/whatsapp/welcome-video`);
  }, []);

  const loadChats = React.useCallback(async () => {
    setError(null);
    try {
      if (!getStoredTokens()) {
        router.replace('/login');
        return;
      }
      const res = await getAdminChats({
        search: search.trim() || undefined,
        filter,
      });
      setChats(res.chats);

      setSelectedPhone((prev) => {
        if (prev) {
          const prevDigits = normalizePhoneDigits(prev);
          const matchedPrev = res.chats.find(
            (c) => normalizePhoneDigits(c.phoneNumber) === prevDigits,
          );
          if (matchedPrev) return matchedPrev.phoneNumber;
        }
        if (typeof window !== 'undefined') {
          const fromQuery = new URLSearchParams(window.location.search).get('phone');
          if (fromQuery) {
            const qDigits = normalizePhoneDigits(fromQuery);
            const matchedQuery = res.chats.find(
              (c) =>
                normalizePhoneDigits(c.phoneNumber) === qDigits ||
                normalizePhoneDigits(c.phoneNumber).endsWith(qDigits.slice(-10)),
            );
            if (matchedQuery) return matchedQuery.phoneNumber;
          }
        }
        return res.chats[0]?.phoneNumber ?? null;
      });
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        clearStoredTokens();
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load WhatsApp chats.',
      );
    } finally {
      setLoading(false);
    }
  }, [search, filter, router]);

  React.useEffect(() => {
    void loadChats();
  }, [loadChats]);

  React.useEffect(() => {
    if (!autoSync) return;
    const timer = setInterval(() => {
      void loadChats();
    }, 5000);
    return () => clearInterval(timer);
  }, [autoSync, loadChats]);

  const activeChat =
    chats.find(
      (c) =>
        selectedPhone &&
        normalizePhoneDigits(c.phoneNumber) === normalizePhoneDigits(selectedPhone),
    ) ?? null;

  const visibleMessages: AdminChatMessage[] = React.useMemo(() => {
    if (!activeChat) return [];
    if (!farmerOnlyFilter) return activeChat.messages;
    return activeChat.messages.filter((m) => m.direction === 'INBOUND');
  }, [activeChat, farmerOnlyFilter]);

  React.useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedPhone, visibleMessages.length]);

  async function handleSendDirectReply(event?: React.FormEvent) {
    event?.preventDefault();
    if (!activeChat || !replyText.trim() || busyAction !== null) return;
    setBusyAction('SEND');
    setError(null);
    setNotice(null);
    try {
      const res = await sendAdminChatMessage({
        phoneNumber: activeChat.phoneNumber,
        text: replyText.trim(),
        farmerName: activeChat.farmerName,
        locale:
          activeChat.preferredLocale === 'hi' || activeChat.preferredLocale === 'kn'
            ? activeChat.preferredLocale
            : 'en',
      });
      setReplyText('');
      setNotice(
        res.deliveredViaCloudApi
          ? `Sent WhatsApp message directly to ${res.toPhone} via Meta Cloud API.`
          : `Logged outbound message to ${res.toPhone} (${res.error ?? 'Meta keys pending'}).`,
      );
      await loadChats();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to send message.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResetChatUser() {
    if (!activeChat || busyAction !== null) return;
    setBusyAction('RESET');
    setError(null);
    setNotice(null);
    try {
      await resetWhatsAppFarmerAccount(activeChat.phoneNumber, true);
      setNotice(
        `Reset ${activeChat.phoneNumber} completely and re-sent Welcome Video + Step 1/3 onboarding prompt.`,
      );
      await loadChats();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to reset user.');
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <AppShell
      wide
      rightSlot={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={autoSync ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setAutoSync((v) => !v)}
          >
            {autoSync ? '🟢 Live Sync: ON' : '⏸️ Live Sync: OFF'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadChats()}
            disabled={busyAction !== null}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Sync Now
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Title Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <MessageSquare className="h-6 w-6 text-[#008069]" />
              Farmer WhatsApp Command Center — Per-Number Tabs
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Every unique farmer phone number has its own WhatsApp tab below. Click any tab to open the full live WhatsApp Web conversation, reply directly, or inspect support blockers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">{chats.length} Unique Farmer Numbers</Badge>
            <Link href="/verification?tab=SUPPORT">
              <Button type="button" variant="outline" size="sm">
                <LifeBuoy className="mr-1.5 h-3.5 w-3.5" />
                Support Ticket Desk
              </Button>
            </Link>
          </div>
        </div>

        {/* Dedicated Horizontal Phone Number Tabs Strip */}
        {!loading && chats.length > 0 ? (
          <div
            role="tablist"
            aria-label="Unique farmer phone number tabs"
            data-testid="farmer-phone-tabs"
            className="flex items-center gap-2 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xs"
          >
            {chats.map((chat) => {
              const digits = normalizePhoneDigits(chat.phoneNumber);
              const isActive =
                activeChat !== null &&
                normalizePhoneDigits(activeChat.phoneNumber) === digits;
              return (
                <button
                  key={chat.phoneNumber}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`phone-tab-${digits}`}
                  onClick={() => setSelectedPhone(chat.phoneNumber)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                    isActive
                      ? 'border-[#008069] bg-[#E7FCEB] text-[#075E54] shadow-xs ring-1 ring-[#008069]/30'
                      : 'border-transparent bg-[var(--muted)]/50 text-[var(--foreground)] hover:border-[var(--border)] hover:bg-[var(--muted)]'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isActive
                        ? 'bg-[#008069] text-white'
                        : 'bg-[#1f5e3b]/15 text-[#1f5e3b]'
                    }`}
                  >
                    {getInitials(chat.farmerName)}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <span className="font-mono">{chat.phoneNumber}</span>
                      {chat.hasPendingSupport ? (
                        <span
                          title="Open Support Ticket"
                          className="inline-flex h-4 items-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white"
                        >
                          ☎️ Support
                        </span>
                      ) : null}
                    </span>
                    <span className="block truncate text-[11px] opacity-80">
                      {chat.farmerName} • {chat.messages.length} msgs
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {notice ? (
          <Alert variant="success">
            <AlertTitle>WhatsApp Update</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {loading ? (
          <Skeleton className="h-[640px] w-full rounded-xl" />
        ) : (
          /* Authentic Split WhatsApp Web Container */
          <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm lg:h-[640px] lg:grid-cols-12">
            {/* LEFT PANE: WhatsApp Contacts & Search Sidebar */}
            <aside className="flex flex-col border-b border-zinc-200 bg-white lg:col-span-4 lg:border-b-0 lg:border-r lg:h-[640px]">
              {/* WhatsApp Left Top Header */}
              <div className="flex items-center justify-between bg-[#008069] px-4 py-3 text-white">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-sm font-bold">
                    WA
                  </span>
                  <div>
                    <p className="text-sm font-semibold leading-tight">
                      All Farmer Numbers
                    </p>
                    <p className="text-[11px] text-emerald-100">
                      {chats.length} unique conversations
                    </p>
                  </div>
                </div>
                <Badge className="bg-white/20 text-white hover:bg-white/25 text-[10px]">
                  Live Hub
                </Badge>
              </div>

              {/* Search & Quick Filter Chips */}
              <div className="space-y-2 border-b border-zinc-200 bg-[#F0F2F5] p-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search phone number, farmer name, city..."
                    className="h-9 rounded-lg border-zinc-200 bg-white pl-9 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'ALL', label: 'All' },
                      { id: 'SUPPORT', label: '☎️ Support' },
                      { id: 'ONBOARDING', label: '👤 Onboarding' },
                      { id: 'LISTING', label: '🌾 Crops' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                        filter === tab.id
                          ? 'bg-[#008069] text-white'
                          : 'bg-white text-zinc-700 hover:bg-zinc-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Contact Rows */}
              <div className="max-h-[340px] flex-1 divide-y divide-zinc-100 overflow-y-auto lg:max-h-none">
                {chats.length === 0 ? (
                  <p className="px-4 py-12 text-center text-xs text-zinc-500">
                    No farmer chats match your current search or filter.
                  </p>
                ) : (
                  chats.map((chat) => {
                    const digits = normalizePhoneDigits(chat.phoneNumber);
                    const lastMsg = chat.messages[chat.messages.length - 1];
                    const selected =
                      activeChat !== null &&
                      normalizePhoneDigits(activeChat.phoneNumber) === digits;
                    return (
                      <button
                        key={chat.phoneNumber}
                        type="button"
                        onClick={() => setSelectedPhone(chat.phoneNumber)}
                        className={`flex w-full items-start gap-3 px-3.5 py-3 text-left transition cursor-pointer ${
                          selected ? 'bg-[#F0F2F5]' : 'bg-white hover:bg-[#F5F6F6]'
                        }`}
                      >
                        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#008069]/15 text-xs font-bold text-[#008069]">
                          {getInitials(chat.farmerName)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-zinc-900">
                              {chat.farmerName}
                            </p>
                            <span className="shrink-0 text-[10px] text-zinc-500">
                              {lastMsg
                                ? new Date(lastMsg.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="font-mono text-[11px] font-medium text-[#008069]">
                              {chat.phoneNumber}
                            </p>
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                              {chat.preferredLocale.toUpperCase()}
                            </span>
                          </div>
                          {lastMsg ? (
                            <p className="mt-1 line-clamp-1 text-xs text-zinc-600">
                              {lastMsg.direction === 'OUTBOUND' ? '✓✓ ' : ''}
                              {lastMsg.text.replace(/[*_]/g, '')}
                            </p>
                          ) : null}
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                              {chat.currentStep}
                            </span>
                            {chat.hasPendingSupport ? (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                                ☎️ Open Ticket
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* RIGHT PANE: Real WhatsApp Web Conversation Interface */}
            <section className="flex flex-col lg:col-span-8 lg:h-[640px]">
              {!activeChat ? (
                <div className="flex flex-1 flex-col items-center justify-center bg-[#EFEAE2] p-8 text-center">
                  <div className="max-w-sm rounded-xl bg-white/95 p-6 shadow-xs">
                    <MessageSquare className="mx-auto mb-2 h-8 w-8 text-[#008069]" />
                    <p className="font-semibold text-zinc-900">
                      Select a Phone Number Tab
                    </p>
                    <p className="mt-1 text-xs text-zinc-600">
                      Choose any farmer phone number tab at the top or left to read and reply inside the live WhatsApp interface.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* WhatsApp Emerald Chat Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#008069] px-4 py-2.5 text-white">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-[#008069]">
                        {getInitials(activeChat.farmerName)}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2
                            className="text-sm font-semibold sm:text-base"
                            data-testid="active-whatsapp-header-name"
                          >
                            {activeChat.farmerName}
                          </h2>
                          <span
                            className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-[11px]"
                            data-testid="active-whatsapp-header-phone"
                          >
                            {activeChat.phoneNumber}
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-100">
                          {activeChat.onboardingStatus} • {activeChat.currentStep}
                          {activeChat.location ? ` • ${activeChat.location}` : ''}
                          {activeChat.draftCrop ? ` • Crop: ${activeChat.draftCrop}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <a href={`tel:${activeChat.phoneNumber}`}>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-8 bg-white/15 text-white hover:bg-white/25 border-0"
                        >
                          <PhoneCall className="mr-1 h-3.5 w-3.5" />
                          Call
                        </Button>
                      </a>
                      {activeChat.hasPendingSupport ||
                      activeChat.openSupportCount > 0 ||
                      activeChat.openVerificationCount > 0 ? (
                        <Link
                          href={`/verification?tab=SUPPORT&search=${encodeURIComponent(
                            activeChat.phoneNumber.replace(/^\+91/, ''),
                          )}`}
                        >
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-8 bg-amber-400 text-zinc-950 hover:bg-amber-300 border-0"
                          >
                            <LifeBuoy className="mr-1 h-3.5 w-3.5" />
                            Support Ticket
                          </Button>
                        </Link>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyAction !== null}
                        onClick={() => void handleResetChatUser()}
                        className="h-8 bg-white/15 text-white hover:bg-white/25 border-0"
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" />
                        Reset Step 1/3
                      </Button>
                    </div>
                  </div>

                  {/* Reader Ergonomics Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-[#F0F2F5] px-3 py-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFarmerOnlyFilter((v) => !v)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                          farmerOnlyFilter
                            ? 'bg-[#008069] text-white'
                            : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-50'
                        }`}
                      >
                        {farmerOnlyFilter
                          ? '👤 Farmer Messages Only'
                          : `💬 Full Chat (${activeChat.messages.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowButtonChips((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                      >
                        {showButtonChips ? (
                          <>
                            <Eye className="h-3 w-3" /> Buttons: Shown
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" /> Buttons: Hidden
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setComfortableText((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                      >
                        <Type className="h-3 w-3" />
                        {comfortableText ? 'Large Text' : 'Compact Text'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#008069] hover:bg-white cursor-pointer"
                    >
                      <ArrowDown className="h-3 w-3" />
                      Jump to Bottom
                    </button>
                  </div>

                  {/* Authentic WhatsApp Chat Wallpaper & Messages */}
                  <div
                    className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4 sm:px-6"
                    style={{
                      backgroundColor: '#EFEAE2',
                      backgroundImage:
                        'radial-gradient(rgba(17, 27, 33, 0.06) 1px, transparent 1px)',
                      backgroundSize: '18px 18px',
                    }}
                    data-testid="whatsapp-chat-canvas"
                  >
                    {visibleMessages.length === 0 ? (
                      <div className="flex h-full items-center justify-center">
                        <p className="rounded-lg bg-white/90 px-4 py-2 text-xs text-zinc-600 shadow-xs">
                          {farmerOnlyFilter
                            ? 'No inbound messages from this farmer yet.'
                            : 'No WhatsApp messages recorded for this phone number yet.'}
                        </p>
                      </div>
                    ) : (
                      visibleMessages.map((m, idx) => {
                        const prev = idx > 0 ? visibleMessages[idx - 1] : null;
                        const dayLabel = formatDayLabel(m.createdAt);
                        const prevDayLabel = prev ? formatDayLabel(prev.createdAt) : '';
                        const showDayHeader = dayLabel && dayLabel !== prevDayLabel;
                        const buttonLabels = showButtonChips
                          ? parseButtonLabels(m.buttonsJson)
                          : [];
                        const isInbound = m.direction === 'INBOUND';
                        const statusUpper = (m.deliveryStatus ?? '').toUpperCase();

                        return (
                          <React.Fragment key={m.id}>
                            {showDayHeader ? (
                              <div className="my-3 flex justify-center">
                                <span className="rounded-lg bg-white/95 px-3 py-1 text-[11px] font-medium tracking-wide text-zinc-600 shadow-xs">
                                  {dayLabel}
                                </span>
                              </div>
                            ) : null}

                            <div
                              className={`flex flex-col ${
                                isInbound ? 'items-start' : 'items-end'
                              }`}
                            >
                              <div
                                className={`relative max-w-[85%] rounded-lg px-3.5 py-2 shadow-xs sm:max-w-[75%] ${
                                  isInbound
                                    ? 'rounded-tl-none bg-white text-[#111B21]'
                                    : 'rounded-tr-none bg-[#D9FDD3] text-[#111B21]'
                                } ${comfortableText ? 'text-[14px] leading-relaxed' : 'text-xs leading-normal'}`}
                              >
                                <div className="mb-1 flex items-center justify-between gap-4 text-[10px] font-semibold text-[#54656F]">
                                  <span>
                                    {isInbound
                                      ? activeChat.farmerName
                                      : 'Krishi Saathi / Admin'}
                                  </span>
                                  {m.messageType && m.messageType !== 'TEXT' ? (
                                    <span className="rounded bg-black/5 px-1.5 py-0.5 text-[9px] uppercase">
                                      {m.messageType}
                                    </span>
                                  ) : null}
                                </div>

                                {!isInbound && m.messageType === 'VIDEO' ? (
                                  <video
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="mb-2 max-h-64 w-full rounded-md bg-black"
                                    src={welcomeVideoSrc}
                                  />
                                ) : null}

                                <div className="whitespace-pre-line break-words">
                                  {renderInlineFormatting(m.text)}
                                </div>

                                <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#667781]">
                                  <span>
                                    {new Date(m.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  {!isInbound ? (
                                    statusUpper === 'FAILED' ? (
                                      <span className="font-semibold text-rose-600">
                                        ! Failed
                                      </span>
                                    ) : statusUpper === 'READ' ? (
                                      <CheckCheck className="h-3.5 w-3.5 text-[#53BDEB]" />
                                    ) : statusUpper === 'DELIVERED' ||
                                      statusUpper === 'SENT' ? (
                                      <CheckCheck className="h-3.5 w-3.5 text-[#667781]" />
                                    ) : (
                                      <Check className="h-3.5 w-3.5 text-[#667781]" />
                                    )
                                  ) : null}
                                </div>
                              </div>

                              {/* Interactive WhatsApp Cloud API Buttons under Outbound Bubble */}
                              {!isInbound && buttonLabels.length > 0 ? (
                                <div className="mt-1 flex max-w-[85%] flex-wrap justify-end gap-1 sm:max-w-[75%]">
                                  {buttonLabels.map((label, bIdx) => (
                                    <span
                                      key={bIdx}
                                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-[#008069] shadow-xs"
                                    >
                                      <CornerDownLeft className="h-3 w-3 opacity-70" />
                                      {label}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </React.Fragment>
                        );
                      })
                    )}
                    <div ref={chatBottomRef} />
                  </div>

                  {/* Authentic WhatsApp Bottom Composer Bar */}
                  <form
                    onSubmit={handleSendDirectReply}
                    className="space-y-2 border-t border-zinc-200 bg-[#F0F2F5] px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-zinc-500">
                        Quick Reply:
                      </span>
                      {EXECUTIVE_QUICK_REPLIES.map((snippet) => (
                        <button
                          key={snippet}
                          type="button"
                          onClick={() => setReplyText(snippet)}
                          className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] text-zinc-700 hover:bg-emerald-50 hover:text-[#075E54] cursor-pointer"
                        >
                          + {snippet.slice(0, 38)}…
                        </button>
                      ))}
                    </div>
                    <div className="flex items-end gap-2">
                      <Textarea
                        rows={1}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendDirectReply();
                          }
                        }}
                        placeholder={`Type a WhatsApp message to ${activeChat.farmerName} (${activeChat.phoneNumber})… Press Enter to send`}
                        className="min-h-[42px] flex-1 resize-none rounded-2xl border-zinc-200 bg-white px-4 py-2.5 text-sm shadow-none focus-visible:ring-[#008069]"
                      />
                      <button
                        type="submit"
                        disabled={busyAction !== null || !replyText.trim()}
                        aria-label="Send WhatsApp message"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white shadow-xs transition hover:bg-[#017561] disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    </div>
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
