'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Clock,
  KeyRound,
  MessageSquare,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
  Sprout,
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
import { ApiClientError, getApiBaseUrl } from '@/lib/api/client';
import {
  connectGeminiKeyRuntime,
  getFarmerWhatsAppThread,
  type MetaWhatsAppStatus,
  sendRealWhatsAppTest,
  simulateRealWhatsAppInbound,
  type WhatsAppLogMessage,
} from '@/lib/api/marketplace';

interface ParsedButton {
  label: string;
  action: string;
}

function parseButtons(buttonsJson: string | null): ParsedButton[] {
  if (!buttonsJson) return [];
  try {
    const arr = JSON.parse(buttonsJson) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (b): b is ParsedButton =>
        Boolean(b) &&
        typeof b === 'object' &&
        typeof (b as ParsedButton).label === 'string' &&
        typeof (b as ParsedButton).action === 'string',
    );
  } catch {
    return [];
  }
}

function normalizeFarmerPhone(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  return `+${cleaned.replace(/[^\d]/g, '') || '919845012345'}`;
}

async function fileToOptimizedDataUrl(file: File): Promise<{
  dataUrl: string;
  mimeType: string;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return { dataUrl: rawDataUrl, mimeType: file.type || 'application/octet-stream' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 768;
        const scale = Math.min(
          1,
          maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim),
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        canvas.height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve({
            dataUrl: canvas.toDataURL('image/jpeg', 0.82),
            mimeType: 'image/jpeg',
          });
          return;
        }
      } catch {
        // Fallback to raw image
      }
      resolve({ dataUrl: rawDataUrl, mimeType: file.type });
    };
    img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType: file.type });
    img.src = rawDataUrl;
  });
}

function cleanInboundDisplayText(raw: string): string {
  const t = raw.trim();
  if (t === '[IMAGE]') return '📷 Crop Photo Attached';
  if (t === '[VIDEO]') return '🎥 Crop Video Attached';
  if (t === '[AUDIO]') return '🎤 Voice Note Sent';
  if (t.startsWith('[Button] ')) {
    const act = t.slice('[Button] '.length).trim();
    if (act === 'LOCALE:en') return '🌐 English';
    if (act === 'LOCALE:hi') return '🌐 हिन्दी';
    if (act === 'LOCALE:kn') return '🌐 ಕನ್ನಡ';
    if (act === 'REAL_START_LISTING' || act === 'START_GUIDED_LISTING') {
      return '🌾 List New Crop';
    }
    if (act === 'REAL_CHECK_BIDS' || act === 'CHECK_BIDS') {
      return '📊 Check My Bids';
    }
    if (act.startsWith('SELECT_CROP:')) return `🌾 ${act.slice('SELECT_CROP:'.length)}`;
    if (act.startsWith('SELECT_QTY:')) return `📦 ${act.slice('SELECT_QTY:'.length)} kg`;
    if (act.startsWith('SELECT_PRICE:')) return `💰 ₹${act.slice('SELECT_PRICE:'.length)}/kg`;
    if (act.startsWith('SET_DURATION:')) return `⏱️ ${act.slice('SET_DURATION:'.length)} Hours`;
    return act;
  }
  return raw;
}

export default function FarmerWhatsAppHandoffPage() {
  const [farmerPhone, setFarmerPhone] = React.useState('+919845012345');
  const [farmerName, setFarmerName] = React.useState('Basavaraj Patil');
  const [messages, setMessages] = React.useState<WhatsAppLogMessage[]>([]);
  const [waStatus, setWaStatus] = React.useState<MetaWhatsAppStatus | null>(null);
  const [chatText, setChatText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const busyRef = React.useRef(false);
  const [geminiKeyInput, setGeminiKeyInput] = React.useState('');
  const [connectingKey, setConnectingKey] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [welcomeVideoSrc, setWelcomeVideoSrc] = React.useState(
    '/api/v1/whatsapp/welcome-video',
  );

  React.useEffect(() => {
    setWelcomeVideoSrc(`${getApiBaseUrl()}/whatsapp/welcome-video`);
  }, []);

  const mediaInputRef = React.useRef<HTMLInputElement | null>(null);
  const audioInputRef = React.useRef<HTMLInputElement | null>(null);
  const chatBottomRef = React.useRef<HTMLDivElement | null>(null);

  const loadThread = React.useCallback(
    async (targetPhone?: string, allowWhileBusy = false) => {
      if (busyRef.current && !allowWhileBusy) return;
      const normalized = normalizeFarmerPhone(targetPhone ?? farmerPhone);
      try {
        const res = await getFarmerWhatsAppThread(normalized);
        if (!busyRef.current || allowWhileBusy) {
          setMessages(res.conversation?.messages ?? []);
          setWaStatus(res.status);
        }
      } catch {
        // Silent background poll retry
      }
    },
    [farmerPhone],
  );

  React.useEffect(() => {
    void loadThread();
    const timer = setInterval(() => {
      void loadThread();
    }, 5000);
    return () => clearInterval(timer);
  }, [loadThread]);

  React.useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleConnectGeminiKey(e: React.FormEvent) {
    e.preventDefault();
    if (!geminiKeyInput.trim()) return;
    setConnectingKey(true);
    setError(null);
    setNotice(null);
    try {
      const res = await connectGeminiKeyRuntime(geminiKeyInput.trim());
      setWaStatus(res.whatsappStatus);
      if (res.ok) {
        setGeminiKeyInput('');
        setNotice(
          `${res.message} Gemini 4 Hydrogen (crop vision + multilingual NLU) & Gemini 3.5 Transcribe (voice notes) are now LIVE! (Tip: Also add GEMINI_API_KEY in Railway Variables to persist across redeploys.)`,
        );
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to connect Gemini API key.',
      );
    } finally {
      setConnectingKey(false);
    }
  }

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!chatText.trim() || busy) return;
    const outboundText = chatText.trim();
    setChatText('');
    setBusy(true);
    busyRef.current = true;
    setError(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `optimistic-${Date.now()}`,
        direction: 'INBOUND',
        text: outboundText,
        buttonsJson: null,
        deliveryStatus: 'SENDING',
        createdAt: new Date().toISOString(),
      },
    ]);
    try {
      const res = await simulateRealWhatsAppInbound({
        fromPhoneNumber: normalizeFarmerPhone(farmerPhone),
        profileName: farmerName.trim() || 'Farmer',
        text: outboundText,
      });
      setMessages(res.conversation?.messages ?? []);
      setWaStatus(res.status);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to send WhatsApp message.',
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleButtonTap(action: string, label?: string) {
    if (action.startsWith('UPLOAD_MEDIA:')) {
      mediaInputRef.current?.click();
      return;
    }
    if (busy) return;
    setBusy(true);
    busyRef.current = true;
    setError(null);
    if (label) {
      setMessages((prev) => [
        ...prev,
        {
          id: `optimistic-btn-${Date.now()}`,
          direction: 'INBOUND',
          text: label,
          buttonsJson: null,
          deliveryStatus: 'SENDING',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    try {
      const res = await simulateRealWhatsAppInbound({
        fromPhoneNumber: normalizeFarmerPhone(farmerPhone),
        profileName: farmerName.trim() || 'Farmer',
        buttonAction: action,
        ...(label ? { text: label } : {}),
      });
      setMessages(res.conversation?.messages ?? []);
      setWaStatus(res.status);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to process WhatsApp button tap.',
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleFileSelected(
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'media' | 'audio',
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    busyRef.current = true;
    setError(null);
    setNotice(
      kind === 'audio'
        ? 'Transcribing voice note with Gemini 3.5 Transcribe...'
        : 'Analyzing crop media with Gemini Vision...',
    );
    setMessages((prev) => [
      ...prev,
      {
        id: `optimistic-file-${Date.now()}`,
        direction: 'INBOUND',
        text: kind === 'audio' ? `🎤 ${file.name}` : `📷 ${file.name}`,
        buttonsJson: null,
        deliveryStatus: 'SENDING',
        createdAt: new Date().toISOString(),
      },
    ]);

    try {
      const prepared = await fileToOptimizedDataUrl(file);
      const res = await simulateRealWhatsAppInbound({
        fromPhoneNumber: normalizeFarmerPhone(farmerPhone),
        profileName: farmerName.trim() || 'Farmer',
        mediaBase64: prepared.dataUrl,
        mediaMimeType: prepared.mimeType,
      });
      setMessages(res.conversation?.messages ?? []);
      setWaStatus(res.status);
      setNotice(null);
    } catch (err) {
      setNotice(null);
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to upload media to WhatsApp bot.',
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleSendToPhysicalWhatsApp() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const formatted = normalizeFarmerPhone(farmerPhone);
    try {
      const res = await sendRealWhatsAppTest({
        toPhoneNumber: formatted,
        farmerName: farmerName.trim() || 'Farmer',
        locale: 'en',
      });
      setWaStatus(res.status);
      await loadThread(formatted);
      setNotice(
        res.deliveredViaCloudApi
          ? `Sent Krishi Saathi menu directly to physical WhatsApp (${res.toPhone})!`
          : `Welcome menu loaded in live WhatsApp chat below for ${res.toPhone}! (Add WHATSAPP_PHONE_NUMBER_ID & WHATSAPP_ACCESS_TOKEN in Railway Variables whenever you want physical phone delivery too.)`,
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Please enter a valid 10-digit Indian mobile number.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Header & Live Status Badges */}
        <Card className="border-emerald-300 bg-emerald-50/40">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="verified">
                  <MessageSquare className="mr-1 h-3 w-3" />
                  REAL WHATSAPP BOT + LIVE DB
                </Badge>
                <Badge
                  variant={
                    waStatus?.geminiConfigured ? 'verified' : 'pendingVerification'
                  }
                >
                  <Sparkles className="mr-1 h-3 w-3" />
                  {waStatus?.geminiConfigured
                    ? 'Gemini AI Active (Vision + Voice + NLU)'
                    : 'Gemini AI Key Needed'}
                </Badge>
              </div>
              <Badge variant="draft">
                <Clock className="mr-1 h-3 w-3" />
                FARMER WEB PORTAL — FUTURE PHASE
              </Badge>
            </div>
            <CardTitle className="mt-2 flex items-center gap-2 text-xl sm:text-2xl">
              <Sprout className="h-6 w-6 text-[var(--primary)]" />
              Farmer WhatsApp Channel (Synced Live with Inspector &amp; Buyer Portals)
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Every message, photo/video, and voice note below runs through the <strong>real production WhatsAppBotService &amp; Gemini AI</strong> — lots created here appear immediately in{' '}
              <Link href="/inspector" className="font-semibold text-emerald-800 underline">
                /inspector
              </Link>{' '}
              for Human Quality Verification and go live on{' '}
              <Link href="/buyer" className="font-semibold text-emerald-800 underline">
                /buyer
              </Link>{' '}
              once you tap <strong>Put LIVE</strong>!
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 pt-0">
            {!waStatus?.geminiConfigured ? (
              <form
                onSubmit={handleConnectGeminiKey}
                className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50/90 p-3 sm:flex-row sm:items-end"
              >
                <div className="flex-1 space-y-1">
                  <Label htmlFor="geminiApiKey" className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                    <KeyRound className="h-3.5 w-3.5" />
                    Enable Gemini AI Features Now (Paste Google AI Studio `GEMINI_API_KEY`)
                  </Label>
                  <Input
                    id="geminiApiKey"
                    type="password"
                    placeholder="AIzaSy... (from https://aistudio.google.com/apikey)"
                    value={geminiKeyInput}
                    onChange={(e) => setGeminiKeyInput(e.target.value)}
                    className="bg-white text-xs"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={connectingKey || geminiKeyInput.trim().length < 10}
                >
                  {connectingKey ? 'Testing Gemini...' : 'Connect Gemini AI'}
                </Button>
              </form>
            ) : null}

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            {notice ? (
              <Alert variant="success">
                <AlertTitle>Status</AlertTitle>
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            ) : null}

            {/* Farmer Identity Bar */}
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-emerald-200 bg-white p-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="waName" className="text-[11px]">
                  Farmer Name
                </Label>
                <Input
                  id="waName"
                  value={farmerName}
                  onChange={(e) => setFarmerName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="waPhone" className="text-[11px]">
                  Farmer WhatsApp Number
                </Label>
                <Input
                  id="waPhone"
                  value={farmerPhone}
                  onChange={(e) => setFarmerPhone(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex items-end gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 flex-1 text-xs"
                  disabled={busy}
                  onClick={() => void loadThread(farmerPhone)}
                >
                  <RefreshCw className="mr-1 h-3.5 w-3.5" />
                  Load Chat
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-8 flex-1 text-xs"
                  disabled={busy}
                  onClick={handleSendToPhysicalWhatsApp}
                >
                  Send &quot;Hi&quot; Menu
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Live WhatsApp Phone Window */}
        <Card className="overflow-hidden border-zinc-300 shadow-md">
          <div className="flex items-center justify-between bg-[#075E54] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 font-bold text-white">
                KS
              </div>
              <div>
                <p className="text-sm font-bold leading-tight">
                  Krishi Saathi Official Bot
                </p>
                <p className="text-[11px] text-emerald-100">
                  {waStatus?.geminiConfigured
                    ? '🟢 Gemini 4 Hydrogen Vision + Voice AI Online'
                    : '🟡 Guided Flow Online (Connect GEMINI_API_KEY above for AI Vision & Voice)'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="mr-1 flex items-center rounded-md bg-emerald-950/50 p-0.5 text-[11px]">
                {(
                  [
                    { code: 'en', label: 'EN' },
                    { code: 'hi', label: 'हिन्दी' },
                    { code: 'kn', label: 'ಕನ್ನಡ' },
                  ] as const
                ).map((loc) => (
                  <button
                    key={loc.code}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleButtonTap(`LOCALE:${loc.code}`, `🌐 ${loc.label}`)
                    }
                    className="rounded px-2 py-0.5 font-semibold text-emerald-50 hover:bg-emerald-700/80 disabled:opacity-50 cursor-pointer"
                  >
                    {loc.label}
                  </button>
                ))}
              </div>
              <Link href="/inspector">
                <Button size="sm" variant="secondary" className="h-7 text-[11px]">
                  Open /inspector
                </Button>
              </Link>
              <Link href="/buyer">
                <Button size="sm" variant="secondary" className="h-7 text-[11px]">
                  Open /buyer
                </Button>
              </Link>
            </div>
          </div>

          {/* Messages Area */}
          <div className="max-h-[460px] min-h-[340px] space-y-3 overflow-y-auto bg-[#ECE5DD] p-4">
            {messages.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-600">
                Type <strong>Hi</strong> or tap <strong>Send &quot;Hi&quot; Menu</strong> above to start listing your crop.
              </div>
            ) : (
              messages.map((msg) => {
                const isInbound = msg.direction === 'INBOUND';
                const buttons = parseButtons(msg.buttonsJson);
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isInbound ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs shadow-xs sm:text-sm ${
                        isInbound
                          ? 'bg-[#DCF8C6] text-zinc-900'
                          : 'bg-white text-zinc-900'
                      }`}
                    >
                      {!isInbound && msg.messageType === 'VIDEO' ? (
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          className="mb-2 max-h-72 w-full rounded-lg bg-black"
                          src={welcomeVideoSrc}
                        />
                      ) : null}
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {isInbound ? cleanInboundDisplayText(msg.text) : msg.text}
                      </p>
                      <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-zinc-500">
                        <span>
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {isInbound ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        ) : null}
                      </div>
                    </div>

                    {buttons.length > 0 ? (
                      <div className="mt-1.5 flex max-w-[85%] flex-wrap gap-1.5">
                        {buttons.map((btn) => (
                          <button
                            key={`${msg.id}-${btn.action}`}
                            type="button"
                            disabled={busy}
                            onClick={() => void handleButtonTap(btn.action, btn.label)}
                            className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#075E54] shadow-xs transition hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Composer Bar */}
          <form
            onSubmit={handleSendText}
            className="flex flex-wrap items-center gap-2 border-t border-zinc-200 bg-[#F0F0F0] p-3"
          >
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => void handleFileSelected(e, 'media')}
            />
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => void handleFileSelected(e, 'audio')}
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => mediaInputRef.current?.click()}
              title="Upload Crop Photo or Video for Gemini Vision + Human Inspector"
              className="bg-white text-xs"
            >
              <Camera className="mr-1 h-3.5 w-3.5 text-emerald-700" />
              Photo / Video
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => audioInputRef.current?.click()}
              title="Upload Voice Note for Gemini 3.5 Transcribe"
              className="bg-white text-xs"
            >
              <Mic className="mr-1 h-3.5 w-3.5 text-amber-700" />
              Voice Note
            </Button>

            <Input
              placeholder='Type in English, हिन्दी, or ಕನ್ನಡ (e.g. "15 quintal Byadgi chilli ₹185/kg 6 hours")...'
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              disabled={busy}
              className="min-w-[200px] flex-1 bg-white text-xs sm:text-sm"
            />

            <Button type="submit" size="sm" disabled={busy || !chatText.trim()}>
              <Send className="mr-1 h-3.5 w-3.5" />
              {busy ? 'Working...' : 'Send'}
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
