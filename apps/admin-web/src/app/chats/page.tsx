'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  MessageSquare,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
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
  type AdminChatThread,
  getAdminChats,
  resetWhatsAppFarmerAccount,
  sendAdminChatMessage,
} from '@/lib/admin-api';

export default function AdminAllChatsPage() {
  const router = useRouter();
  const [chats, setChats] = React.useState<AdminChatThread[]>([]);
  const [selectedPhone, setSelectedPhone] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<'ALL' | 'ONBOARDING' | 'SUPPORT' | 'LISTING'>('ALL');
  const [replyText, setReplyText] = React.useState('');

  const [loading, setLoading] = React.useState(true);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [welcomeVideoSrc, setWelcomeVideoSrc] = React.useState(
    '/api/v1/whatsapp/welcome-video',
  );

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

  const activeChat = chats.find((c) => c.phoneNumber === selectedPhone) ?? null;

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
        `Reset ${activeChat.phoneNumber} completely and re-sent Step 1/3 onboarding prompt.`,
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
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadChats()}
          disabled={busyAction !== null}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Sync Chats
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <MessageSquare className="h-6 w-6 text-[var(--primary)]" />
              All Chats Explorer — Multi-Thread WhatsApp Console
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Inspect every farmer WhatsApp conversation side-by-side, spot Customer Support blockers, reply as Executive, or reset a session cleanly.
            </p>
          </div>
          <Badge variant="verified">{chats.length} Conversations Shown</Badge>
        </div>

        {/* Search & Filters */}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by farmer name, phone number, city, or message text..."
                className="pl-8 text-xs"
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
            <Skeleton className="h-[520px] rounded-xl lg:col-span-4" />
            <Skeleton className="h-[520px] rounded-xl lg:col-span-8" />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* Left Thread List */}
            <Card className="lg:col-span-4">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Farmer Threads ({chats.length})</CardTitle>
              </CardHeader>
              <CardContent className="max-h-[640px] space-y-2 overflow-y-auto text-xs">
                {chats.length === 0 ? (
                  <p className="py-8 text-center text-[var(--muted-foreground)]">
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
                        className={`w-full rounded-lg border p-2.5 text-left transition ${
                          selected
                            ? 'border-[var(--primary)] bg-[var(--accent)]/60'
                            : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="font-semibold text-[var(--foreground)]">
                            {chat.farmerName}
                          </span>
                          <Badge variant="notStarted" className="text-[10px]">
                            {chat.preferredLocale.toUpperCase()}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {chat.phoneNumber}
                          {chat.location ? ` • ${chat.location}` : ''}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <Badge variant="draft" className="text-[10px]">
                            {chat.currentStep}
                          </Badge>
                          {chat.hasPendingSupport ? (
                            <Badge variant="rejected" className="text-[10px]">
                              <PhoneCall className="mr-1 h-2.5 w-2.5" />
                              Support
                            </Badge>
                          ) : null}
                        </div>
                        {lastMsg ? (
                          <p className="mt-1 line-clamp-1 text-[11px] text-zinc-700">
                            {lastMsg.direction === 'INBOUND' ? '⬅️ ' : '➡️ '}
                            {lastMsg.text}
                          </p>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Right Active Conversation Detail + Executive Controls */}
            <Card className="lg:col-span-8">
              {!activeChat ? (
                <CardContent className="py-16 text-center text-sm text-[var(--muted-foreground)]">
                  Select any WhatsApp chat on the left to read its full transcript and send executive messages.
                </CardContent>
              ) : (
                <>
                  <CardHeader className="border-b border-[var(--border)] pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">
                          {activeChat.farmerName} ({activeChat.phoneNumber})
                        </CardTitle>
                        <CardDescription className="mt-0.5 text-xs">
                          Onboarding: <strong>{activeChat.onboardingStatus}</strong> • Step:{' '}
                          <strong>{activeChat.currentStep}</strong>
                          {activeChat.location ? ` • Location: ${activeChat.location}` : ''}
                          {activeChat.draftCrop ? ` • Crop Draft: ${activeChat.draftCrop}` : ''}
                        </CardDescription>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyAction !== null}
                        onClick={() => void handleResetChatUser()}
                      >
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Reset &amp; Restart Step 1/3
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4 pt-4">
                    <div className="max-h-[430px] space-y-2.5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[#ECE5DD]/65 p-3 text-xs">
                      {activeChat.messages.length === 0 ? (
                        <p className="py-8 text-center text-[var(--muted-foreground)]">
                          No messages recorded yet for this farmer.
                        </p>
                      ) : (
                        activeChat.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-lg px-3 py-2 shadow-xs ${
                              m.direction === 'INBOUND'
                                ? 'ml-10 bg-[#DCF8C6] text-zinc-900'
                                : 'mr-10 bg-white text-zinc-900'
                            }`}
                          >
                            <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                              <span className="font-semibold">
                                {m.direction === 'INBOUND'
                                  ? `📱 ${activeChat.farmerName}`
                                  : '🤖 Krishi Saathi / Admin'}
                              </span>
                              <span>
                                {m.deliveryStatus} •{' '}
                                {new Date(m.createdAt).toLocaleTimeString()}
                              </span>
                            </div>
                            {m.direction === 'OUTBOUND' && m.messageType === 'VIDEO' ? (
                              <video
                                controls
                                playsInline
                                preload="metadata"
                                className="mb-2 max-h-64 w-full rounded-lg bg-black"
                                src={welcomeVideoSrc}
                              />
                            ) : null}
                            <p className="whitespace-pre-line">{m.text}</p>
                            {m.buttonsJson ? (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {(JSON.parse(m.buttonsJson) as Array<{ label: string }>).map(
                                  (b, idx) => (
                                    <span
                                      key={idx}
                                      className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-900"
                                    >
                                      {b.label}
                                    </span>
                                  ),
                                )}
                              </div>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleSendDirectReply} className="space-y-2 border-t border-[var(--border)] pt-3">
                      <p className="text-xs font-semibold">
                        Send Direct Admin / Support Message to {activeChat.phoneNumber}
                      </p>
                      <Textarea
                        rows={2}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Type a direct message (delivered via Meta WhatsApp Cloud API if within 24h window)..."
                        className="text-xs"
                      />
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={busyAction !== null || !replyText.trim()}
                        >
                          <Send className="mr-1.5 h-3.5 w-3.5" />
                          {busyAction === 'SEND' ? 'Sending...' : 'Send WhatsApp Message'}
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
