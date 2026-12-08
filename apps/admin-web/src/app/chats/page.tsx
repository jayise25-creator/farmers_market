'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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

function formatDayLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dt.toDateString() === today.toDateString()) return 'Today';
  if (dt.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return dt.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function renderInlineFormatting(text: string): React.ReactNode {
  // Parse WhatsApp *bold* and _italic_ markers into crisp readable elements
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

  // Reader ergonomics controls
  const [comfortableText, setComfortableText] = React.useState(true);
  const [showButtonChips, setShowButtonChips] = React.useState(false);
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
        if (prev && res.chats.some((c) => c.phoneNumber === prev)) return prev;
        if (typeof window !== 'undefined') {
          const fromQuery = new URLSearchParams(window.location.search).get('phone');
          if (fromQuery && res.chats.some((c) => c.phoneNumber === fromQuery)) {
            return fromQuery;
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

  const activeChat = chats.find((c) => c.phoneNumber === selectedPhone) ?? null;

  const visibleMessages: AdminChatMessage[] = React.useMemo(() => {
    if (!activeChat) return [];
    if (!farmerOnlyFilter) return activeChat.messages;
    return activeChat.messages.filter((m) => m.direction === 'INBOUND');
  }, [activeChat, farmerOnlyFilter]);

  React.useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedPhone, visibleMessages.length]);

  async function handleSendDirectReply(event: React.FormEvent) {
    event.preventDefault();
    if (!activeChat || !replyText.trim()) return;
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
    if (!activeChat) return;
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <MessageSquare className="h-6 w-6 text-[var(--primary)]" />
              All Farmer Chats — Reader &amp; Executive Support Console
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Read clean farmer WhatsApp conversations with formatted text, spot open Support Tickets, call farmers, or reply directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">{chats.length} Conversations</Badge>
            <Link href="/verification?tab=SUPPORT">
              <Button type="button" variant="outline" size="sm">
                <LifeBuoy className="mr-1.5 h-3.5 w-3.5" />
                Support Ticket Desk
              </Button>
            </Link>
          </div>
        </div>

        {/* Search & Filters */}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search farmer name, phone number, city, or message text..."
                className="pl-8 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'All Chats' },
                  { id: 'SUPPORT', label: '☎️ Needs Support' },
                  { id: 'ONBOARDING', label: '👤 Onboarding' },
                  { id: 'LISTING', label: '🌾 Crop Drafts' },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={filter === tab.id ? 'default' : 'outline'}
                  onClick={() => setFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {notice ? (
          <Alert variant="success">
            <AlertTitle>Admin Chat Action</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Skeleton className="h-[580px] rounded-xl lg:col-span-4" />
            <Skeleton className="h-[580px] rounded-xl lg:col-span-8" />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* Left Thread List */}
            <Card className="lg:col-span-4">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">
                  Farmer Conversations ({chats.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Click any farmer to open full readable transcript.
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-[680px] space-y-2 overflow-y-auto text-xs">
                {chats.length === 0 ? (
                  <p className="py-10 text-center text-[var(--muted-foreground)]">
                    No WhatsApp threads match your current filter.
                  </p>
                ) : (
                  chats.map((chat) => {
                    const lastMsg = chat.messages[chat.messages.length - 1];
                    const selected = activeChat?.phoneNumber === chat.phoneNumber;
                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => setSelectedPhone(chat.phoneNumber)}
                        className={`w-full rounded-lg border p-3 text-left transition cursor-pointer ${
                          selected
                            ? 'border-[var(--primary)] bg-[var(--accent)]/60 shadow-xs'
                            : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-sm font-semibold text-[var(--foreground)]">
                            {chat.farmerName}
                          </span>
                          <div className="flex items-center gap-1">
                            <Badge variant="notStarted" className="text-[10px]">
                              {chat.preferredLocale.toUpperCase()}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {chat.messages.length} msg
                            </Badge>
                          </div>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                          {chat.phoneNumber}
                          {chat.location ? ` • ${chat.location}` : ''}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <Badge variant="draft" className="text-[10px]">
                            {chat.currentStep}
                          </Badge>
                          {chat.hasPendingSupport ? (
                            <Badge variant="rejected" className="text-[10px]">
                              <PhoneCall className="mr-1 h-2.5 w-2.5" />
                              {chat.openSupportCount > 0
                                ? `${chat.openSupportCount} Support Ticket`
                                : 'Needs Support'}
                            </Badge>
                          ) : null}
                        </div>
                        {lastMsg ? (
                          <p className="mt-2 line-clamp-2 rounded bg-[var(--muted)]/60 px-2 py-1 text-xs leading-snug text-zinc-700">
                            <span className="font-semibold">
                              {lastMsg.direction === 'INBOUND' ? 'Farmer: ' : 'Bot/Admin: '}
                            </span>
                            {lastMsg.text.replace(/[*_]/g, '')}
                          </p>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Right Active Conversation Detail + Reader Controls */}
            <Card className="flex flex-col lg:col-span-8 lg:h-[750px]">
              {!activeChat ? (
                <CardContent className="flex flex-1 items-center justify-center py-20 text-center text-sm text-[var(--muted-foreground)]">
                  Select any farmer conversation on the left to read its full transcript cleanly.
                </CardContent>
              ) : (
                <>
                  {/* Context & Reader Toolbar Header */}
                  <CardHeader className="space-y-3 border-b border-[var(--border)] pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                          <span>{activeChat.farmerName}</span>
                          <span className="font-mono text-sm font-normal text-[var(--muted-foreground)]">
                            {activeChat.phoneNumber}
                          </span>
                        </CardTitle>
                        <CardDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          <span>
                            Onboarding: <strong>{activeChat.onboardingStatus}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Step: <strong>{activeChat.currentStep}</strong>
                          </span>
                          {activeChat.location ? (
                            <>
                              <span>•</span>
                              <span>Location: {activeChat.location}</span>
                            </>
                          ) : null}
                          {activeChat.draftCrop ? (
                            <>
                              <span>•</span>
                              <span>Crop Draft: {activeChat.draftCrop}</span>
                            </>
                          ) : null}
                        </CardDescription>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <a href={`tel:${activeChat.phoneNumber}`}>
                          <Button type="button" size="sm" variant="outline">
                            <PhoneCall className="mr-1.5 h-3.5 w-3.5" />
                            Call Farmer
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
                            <Button type="button" size="sm" variant="secondary">
                              <LifeBuoy className="mr-1.5 h-3.5 w-3.5" />
                              View Support / KYC Ticket
                            </Button>
                          </Link>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyAction !== null}
                          onClick={() => void handleResetChatUser()}
                        >
                          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                          Reset Step 1/3
                        </Button>
                      </div>
                    </div>

                    {/* Reader Comfort Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--muted)]/50 px-2.5 py-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={farmerOnlyFilter ? 'default' : 'outline'}
                          onClick={() => setFarmerOnlyFilter((v) => !v)}
                        >
                          {farmerOnlyFilter
                            ? '👤 Showing Farmer Messages Only'
                            : `💬 All Messages (${activeChat.messages.length})`}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={showButtonChips ? 'secondary' : 'outline'}
                          onClick={() => setShowButtonChips((v) => !v)}
                        >
                          {showButtonChips ? (
                            <>
                              <Eye className="mr-1 h-3.5 w-3.5" />
                              Bot Buttons: Shown
                            </>
                          ) : (
                            <>
                              <EyeOff className="mr-1 h-3.5 w-3.5" />
                              Bot Buttons: Hidden
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={comfortableText ? 'secondary' : 'outline'}
                          onClick={() => setComfortableText((v) => !v)}
                        >
                          <Type className="mr-1 h-3.5 w-3.5" />
                          {comfortableText ? 'Text: Large' : 'Text: Compact'}
                        </Button>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
                        }
                      >
                        <ArrowDown className="mr-1 h-3.5 w-3.5" />
                        Latest
                      </Button>
                    </div>
                  </CardHeader>

                  {/* Scrollable Readable Message Area */}
                  <CardContent className="flex flex-1 flex-col gap-3 overflow-hidden pt-3">
                    <div className="flex-1 space-y-3 overflow-y-auto rounded-lg border border-[var(--border)] bg-[#ECE5DD]/75 p-4">
                      {visibleMessages.length === 0 ? (
                        <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
                          {farmerOnlyFilter
                            ? 'No inbound messages from the farmer yet.'
                            : 'No messages recorded yet for this farmer.'}
                        </p>
                      ) : (
                        visibleMessages.map((m, idx) => {
                          const prev = idx > 0 ? visibleMessages[idx - 1] : null;
                          const dayLabel = formatDayLabel(m.createdAt);
                          const prevDayLabel = prev ? formatDayLabel(prev.createdAt) : '';
                          const showDayHeader = dayLabel && dayLabel !== prevDayHeaderFallback(prevDayLabel);
                          const buttonLabels = showButtonChips
                            ? parseButtonLabels(m.buttonsJson)
                            : [];
                          const isInbound = m.direction === 'INBOUND';

                          return (
                            <React.Fragment key={m.id}>
                              {showDayHeader ? (
                                <div className="my-2 flex justify-center">
                                  <span className="rounded-full bg-white/90 px-3 py-0.5 text-[11px] font-medium text-zinc-600 shadow-xs">
                                    {dayLabel}
                                  </span>
                                </div>
                              ) : null}

                              <div
                                className={`flex ${isInbound ? 'justify-start' : 'justify-end'}`}
                              >
                                <div
                                  className={`max-w-[85%] rounded-xl px-4 py-2.5 shadow-xs ${
                                    isInbound
                                      ? 'border border-emerald-200 bg-[#DCF8C6] text-zinc-900'
                                      : 'border border-zinc-200 bg-white text-zinc-900'
                                  } ${comfortableText ? 'text-sm leading-relaxed' : 'text-xs leading-normal'}`}
                                >
                                  <div className="mb-1 flex items-center justify-between gap-4 text-[11px] text-zinc-500">
                                    <span className="font-semibold text-zinc-700">
                                      {isInbound
                                        ? `📱 ${activeChat.farmerName}`
                                        : '🤖 Krishi Saathi / Admin'}
                                    </span>
                                    <span>
                                      {new Date(m.createdAt).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                      {!isInbound && m.deliveryStatus
                                        ? ` • ${m.deliveryStatus}`
                                        : ''}
                                    </span>
                                  </div>

                                  {!isInbound && m.messageType === 'VIDEO' ? (
                                    <video
                                      controls
                                      playsInline
                                      preload="metadata"
                                      className="mb-2 max-h-64 w-full rounded-lg bg-black"
                                      src={welcomeVideoSrc}
                                    />
                                  ) : null}

                                  <div className="whitespace-pre-line break-words">
                                    {renderInlineFormatting(m.text)}
                                  </div>

                                  {buttonLabels.length > 0 ? (
                                    <div className="mt-2 flex flex-wrap gap-1 border-t border-zinc-100 pt-1.5">
                                      {buttonLabels.map((label, bIdx) => (
                                        <span
                                          key={bIdx}
                                          className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-900"
                                        >
                                          {label}
                                        </span>
                                      ))}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </React.Fragment>
                          );
                        })
                      )}
                      <div ref={chatBottomRef} />
                    </div>

                    {/* Executive Reply Bar */}
                    <form
                      onSubmit={handleSendDirectReply}
                      className="space-y-2 border-t border-[var(--border)] pt-2"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
                          Quick Replies:
                        </span>
                        {EXECUTIVE_QUICK_REPLIES.map((snippet) => (
                          <button
                            key={snippet}
                            type="button"
                            onClick={() => setReplyText(snippet)}
                            className="rounded border border-[var(--border)] bg-[var(--muted)]/50 px-2 py-0.5 text-[11px] hover:bg-[var(--accent)] cursor-pointer"
                          >
                            + {snippet.slice(0, 42)}…
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                        <Textarea
                          rows={2}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                              e.preventDefault();
                              void handleSendDirectReply(e);
                            }
                          }}
                          placeholder={`Reply directly to ${activeChat.farmerName} (${activeChat.phoneNumber})… (Ctrl+Enter to send)`}
                          className="flex-1 text-sm"
                        />
                        <Button
                          type="submit"
                          disabled={busyAction !== null || !replyText.trim()}
                          className="shrink-0"
                        >
                          <Send className="mr-1.5 h-3.5 w-3.5" />
                          {busyAction === 'SEND' ? 'Sending...' : 'Send WhatsApp'}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </>
              )}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function prevDayHeaderFallback(val: string): string {
  return val;
}
