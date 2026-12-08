'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  Copy,
  FileCheck2,
  LifeBuoy,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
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
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError, getApiBaseUrl } from '@/lib/api/client';
import { clearStoredTokens, getStoredTokens } from '@/lib/api/token-storage';
import {
  decideInspectorKycCase,
  getInspectorQueue,
  getWhatsAppConversations,
  type InspectorCropItem,
  type InspectorQueueResponse,
  reviewInspectorCropListing,
  sendRealWhatsAppTest,
  simulateRealWhatsAppInbound,
  type WhatsAppLogMessage,
} from '@/lib/api/marketplace';

type InspectorTab = 'CROP_QUEUE' | 'KYC_QUEUE' | 'WHATSAPP_LIVE';

export default function InspectorAndCoordinatorPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<InspectorTab>('CROP_QUEUE');
  const [data, setData] = React.useState<InspectorQueueResponse | null>(null);
  const [conversations, setConversations] = React.useState<
    Array<{
      id: string;
      phoneNumber: string;
      farmerName: string;
      preferredLocale: string;
      updatedAt: string;
      messages: WhatsAppLogMessage[];
    }>
  >([]);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [selectedGrades, setSelectedGrades] = React.useState<
    Record<string, string>
  >({});
  const [cropNotes, setCropNotes] = React.useState<Record<string, string>>({});
  const [kycNotes, setKycNotes] = React.useState<Record<string, string>>({});
  const [kycSubFilter, setKycSubFilter] = React.useState<'ALL' | 'SUPPORT' | 'KYC'>('ALL');

  // Real WhatsApp Tester State
  const [testPhone, setTestPhone] = React.useState('+919845012345');
  const [testName, setTestName] = React.useState('Basavaraj Patil');
  const [simMessage, setSimMessage] = React.useState(
    '1200 kg Byadgi chilli, ₹185/kg, 6 hours',
  );
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const webhookOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://farmersmarket-production-806d3e58.up.railway.app';

  const loadAll = React.useCallback(async () => {
    setError(null);
    try {
      if (!getStoredTokens()) {
        router.replace('/login');
        return;
      }
      const [queueRes, convosRes] = await Promise.all([
        getInspectorQueue(),
        getWhatsAppConversations().catch(() => []),
      ]);
      setData(queueRes);
      setConversations(convosRes);

      setSelectedGrades((prev) => {
        const next = { ...prev };
        for (const item of queueRes.cropQueue) {
          if (!next[item.id]) {
            next[item.id] =
              item.aiGrade && item.aiGrade !== 'UNGRADED'
                ? `Grade ${item.aiGrade}`
                : 'Grade A';
          }
        }
        return next;
      });
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        clearStoredTokens();
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load Human Inspector & KYC queue.',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCropDecision(
    lot: InspectorCropItem,
    decision: 'APPROVE' | 'REJECT',
  ) {
    setBusyId(lot.id);
    setError(null);
    setNotice(null);
    try {
      await reviewInspectorCropListing(lot.id, {
        decision,
        verifiedGrade: selectedGrades[lot.id] ?? 'Grade A',
        inspectorNotes: cropNotes[lot.id]?.trim() || undefined,
      });
      setNotice(
        decision === 'APPROVE'
          ? `Approved "${lot.cropName}" as ${selectedGrades[lot.id] ?? 'Grade A'}! Sent real WhatsApp confirmation prompt ("Put My Crop LIVE? Yes / No") to farmer ${lot.farmerPhone}.`
          : `Rejected "${lot.cropName}" and notified farmer ${lot.farmerPhone} on WhatsApp to upload a clearer crop photo/video.`,
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to save crop inspection decision.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleKycDecision(
    caseId: string,
    decision: 'APPROVED' | 'MORE_INFO_REQUESTED' | 'REJECTED',
  ) {
    setBusyId(caseId);
    setError(null);
    setNotice(null);
    try {
      await decideInspectorKycCase(caseId, {
        decision,
        officerNotes: kycNotes[caseId]?.trim() || undefined,
      });
      setNotice(`KYC decision (${decision}) recorded and audit-logged.`);
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to record KYC decision.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendRealWhatsAppGreeting() {
    setBusyId('WA_TEST');
    setError(null);
    setNotice(null);
    try {
      const res = await sendRealWhatsAppTest({
        toPhoneNumber: testPhone.trim(),
        farmerName: testName.trim() || 'Farmer',
        locale: 'en',
      });
      if (res.deliveredViaCloudApi) {
        setNotice(
          `Sent LIVE WhatsApp message to ${res.toPhone} via Meta Cloud API (Message ID: ${res.providerMessageId ?? 'sent'})! Check your WhatsApp phone.`,
        );
      } else {
        setNotice(
          res.error
            ? `Meta Cloud API returned: ${res.error}. Message was logged to the conversation monitor below.`
            : `Message logged for ${res.toPhone}. Add WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN in Railway Variables to deliver to physical phones.`,
        );
      }
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to send WhatsApp test message.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSimulateInboundText(buttonAction?: string) {
    setBusyId('WA_SIM');
    setError(null);
    setNotice(null);
    try {
      await simulateRealWhatsAppInbound({
        fromPhoneNumber: testPhone.trim(),
        profileName: testName.trim() || 'Farmer',
        text: buttonAction ? undefined : simMessage.trim(),
        buttonAction,
      });
      setNotice(
        `Processed inbound Farmer WhatsApp event from ${testPhone.trim()} through the live AI + Marketplace engine!`,
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to process WhatsApp message.',
      );
    } finally {
      setBusyId(null);
    }
  }

  const rightSlot = (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => void loadAll()}
      disabled={busyId !== null}
    >
      <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
      Refresh Queues
    </Button>
  );

  return (
    <AppShell wide rightSlot={rightSlot}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <ShieldCheck
                className="h-6 w-6 text-[var(--primary)]"
                aria-hidden="true"
              />
              Human Quality Inspector, KYC Officer &amp; WhatsApp Coordinator Portal
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              AI advises crop match &amp; grade, while the <strong>Human Inspector makes every final decision</strong> on crop media and Buyer/Farmer KYC. Approving or rejecting immediately updates the farmer on WhatsApp.
            </p>
          </div>
          {data ? (
            <Badge
              variant={
                data.whatsappStatus.configured ? 'verified' : 'pendingVerification'
              }
            >
              {data.whatsappStatus.configured
                ? '🟢 Meta WhatsApp Cloud API Connected'
                : '⚙️ Meta WhatsApp Cloud API Ready for Keys'}
            </Badge>
          ) : null}
        </div>

        {/* 3 Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
          <Button
            type="button"
            variant={activeTab === 'CROP_QUEUE' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('CROP_QUEUE')}
          >
            🌾 1. Crop Media &amp; AI Grade Queue ({data?.cropQueue.length ?? 0})
          </Button>
          <Button
            type="button"
            variant={activeTab === 'KYC_QUEUE' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('KYC_QUEUE')}
          >
            <FileCheck2 className="mr-1.5 h-4 w-4" />
            2. Farmer &amp; Buyer Verification Queue ({data?.kycSummary.pendingReview ?? 0} Pending)
          </Button>
          <Button
            type="button"
            variant={activeTab === 'WHATSAPP_LIVE' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('WHATSAPP_LIVE')}
          >
            <MessageSquare className="mr-1.5 h-4 w-4" />
            3. Real Meta WhatsApp Cloud API Setup &amp; Live Monitor
          </Button>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {notice ? (
          <Alert variant="success">
            <AlertTitle>Coordinator Update</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {loading || !data ? (
          <div className="space-y-4">
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        ) : activeTab === 'CROP_QUEUE' ? (
          <div className="space-y-6">
            {data.cropQueue.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                  All farmer crop media uploads have been reviewed! Have a farmer send a crop photo on WhatsApp (or test in Tab 3) to see new items arrive with Gemini AI grade analysis.
                </CardContent>
              </Card>
            ) : (
              data.cropQueue.map((lot) => (
                <Card
                  key={lot.id}
                  className="border-amber-300 bg-amber-50/20"
                  data-testid={`inspector-crop-${lot.id}`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-lg">
                          {lot.cropName} — {lot.quantityKg.toLocaleString('en-IN')} kg
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Farmer: <strong>{lot.farmerName}</strong> ({lot.farmerPhone}) •{' '}
                          {lot.location} • Reserve: ₹{lot.reservePricePerKg}/kg • Timer:{' '}
                          {lot.biddingDurationHours}h • Via {lot.sourceChannel}
                        </CardDescription>
                      </div>
                      <Badge variant="pendingVerification">
                        PENDING HUMAN INSPECTOR DECISION
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-12 text-xs">
                    {/* Farmer's Uploaded Photo/Video */}
                    <div className="space-y-2 lg:col-span-5">
                      <p className="font-semibold text-zinc-800">
                        📷 Farmer&apos;s Uploaded Crop Media:
                      </p>
                      {lot.mediaUrl?.startsWith('data:video/') ? (
                        <video
                          src={lot.mediaUrl}
                          controls
                          className="max-h-60 w-full rounded-lg border border-zinc-300 bg-black"
                        />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={
                            lot.mediaUrl?.startsWith('/api/v1/')
                              ? `${getApiBaseUrl()}${lot.mediaUrl.slice('/api/v1'.length)}`
                              : lot.mediaUrl
                          }
                          alt={lot.cropName}
                          className="max-h-60 w-full rounded-lg border border-zinc-300 bg-white object-cover"
                        />
                      )}
                    </div>

                    {/* Gemini AI Advisory + Human Decision Form */}
                    <div className="space-y-3 lg:col-span-7">
                      <div className="rounded-lg border border-emerald-200 bg-white p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-950">
                            <Sparkles className="h-4 w-4 text-emerald-600" />
                            Gemini AI Crop &amp; Grade Advisory (Human Decides Final)
                          </span>
                          {lot.aiGrade && lot.aiGrade !== 'UNGRADED' ? (
                            <Badge variant="verified">
                              Suggested Grade {lot.aiGrade}
                              {lot.aiConfidence ? ` (${lot.aiConfidence}%)` : ''}
                            </Badge>
                          ) : (
                            <Badge variant="draft">Manual Visual Grading</Badge>
                          )}
                        </div>
                        {lot.aiDetectedCrop ? (
                          <p className="text-zinc-700">
                            <strong>Detected Item:</strong> {lot.aiDetectedCrop}
                          </p>
                        ) : null}
                        {lot.aiExplanation ? (
                          <p className="text-zinc-700">{lot.aiExplanation}</p>
                        ) : null}
                        {lot.aiIssues.length > 0 ? (
                          <ul className="list-disc pl-4 text-[11px] text-amber-900">
                            {lot.aiIssues.map((iss, i) => (
                              <li key={i}>{iss}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label htmlFor={`grade-${lot.id}`} className="text-xs">
                            Final Verified Grade
                          </Label>
                          <Select
                            id={`grade-${lot.id}`}
                            value={selectedGrades[lot.id] ?? 'Grade A'}
                            onChange={(e) =>
                              setSelectedGrades((prev) => ({
                                ...prev,
                                [lot.id]: e.target.value,
                              }))
                            }
                            className="bg-white text-xs"
                          >
                            <option value="Grade A">Grade A (Export / Prime)</option>
                            <option value="Grade B">Grade B (Standard Fair)</option>
                            <option value="Grade C">Grade C (Commercial)</option>
                          </Select>
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor={`notes-${lot.id}`} className="text-xs">
                            Inspector Notes (Sent to Farmer on WhatsApp)
                          </Label>
                          <Input
                            id={`notes-${lot.id}`}
                            placeholder="e.g. Clean dry pods, uniform size, approved for auction."
                            value={cropNotes[lot.id] ?? ''}
                            onChange={(e) =>
                              setCropNotes((prev) => ({
                                ...prev,
                                [lot.id]: e.target.value,
                              }))
                            }
                            className="bg-white text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleCropDecision(lot, 'APPROVE')}
                        >
                          <CheckCircle2 className="mr-1.5 h-4 w-4" />
                          Approve &amp; Ask Farmer Permission on WhatsApp
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busyId !== null}
                          onClick={() => void handleCropDecision(lot, 'REJECT')}
                          className="border-rose-300 text-rose-800 hover:bg-rose-50"
                        >
                          <XCircle className="mr-1.5 h-4 w-4" />
                          Reject &amp; Request New Photo on WhatsApp
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}

            {/* Recently Reviewed Lots */}
            {data.recentlyReviewedCrops.length > 0 ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    Recently Inspected Crop Lots ({data.recentlyReviewedCrops.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {data.recentlyReviewedCrops.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] p-2.5"
                    >
                      <div>
                        <p className="font-semibold">
                          {item.cropName} ({item.quantityKg.toLocaleString('en-IN')} kg) —{' '}
                          {item.farmerName} ({item.farmerPhone})
                        </p>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {item.verifiedGrade ?? 'Reviewed'} • {item.inspectorNotes}
                        </p>
                      </div>
                      <Badge
                        variant={
                          item.inspectorStatus === 'APPROVED'
                            ? 'verified'
                            : 'rejected'
                        }
                      >
                        {item.status.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : activeTab === 'KYC_QUEUE' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card>
                <CardContent className="p-3">
                  <p className="text-xs text-[var(--muted-foreground)]">Pending KYC</p>
                  <p className="text-xl font-bold">{data.kycSummary.pendingReview}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <p className="text-xs text-[var(--muted-foreground)]">More Info Req.</p>
                  <p className="text-xl font-bold">{data.kycSummary.moreInfoRequested}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <p className="text-xs text-[var(--muted-foreground)]">Approved Today</p>
                  <p className="text-xl font-bold text-emerald-700">
                    {data.kycSummary.approvedToday}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <p className="text-xs text-[var(--muted-foreground)]">Rejected</p>
                  <p className="text-xl font-bold text-rose-700">
                    {data.kycSummary.rejected}
                  </p>
                </CardContent>
              </Card>
            </div>

            {data.kycQueue.filter((item) => {
              const isSupport =
                item.type === 'MOBILE' ||
                Boolean(item.applicantName?.startsWith('[SUPPORT CALL]'));
              if (kycSubFilter === 'SUPPORT') return isSupport;
              if (kycSubFilter === 'KYC') return !isSupport;
              return true;
            }).length > 0 || data.kycQueue.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={kycSubFilter === 'ALL' ? 'default' : 'outline'}
                    onClick={() => setKycSubFilter('ALL')}
                  >
                    All ({data.kycQueue.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={kycSubFilter === 'SUPPORT' ? 'default' : 'outline'}
                    onClick={() => setKycSubFilter('SUPPORT')}
                  >
                    <LifeBuoy className="mr-1.5 h-3.5 w-3.5" />
                    Support Tickets (
                    {
                      data.kycQueue.filter(
                        (k) =>
                          k.type === 'MOBILE' ||
                          Boolean(k.applicantName?.startsWith('[SUPPORT CALL]')),
                      ).length
                    }
                    )
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={kycSubFilter === 'KYC' ? 'default' : 'outline'}
                    onClick={() => setKycSubFilter('KYC')}
                  >
                    KYC Verifications (
                    {
                      data.kycQueue.filter(
                        (k) =>
                          k.type !== 'MOBILE' &&
                          !k.applicantName?.startsWith('[SUPPORT CALL]'),
                      ).length
                    }
                    )
                  </Button>
                </div>
                <Link href="/verification?tab=SUPPORT">
                  <Button type="button" size="sm" variant="outline">
                    Open Full Verification &amp; Ticket Desk
                  </Button>
                </Link>
              </div>
            ) : null}

            {data.kycQueue
              .filter((kyc) => {
                const isSupport =
                  kyc.type === 'MOBILE' ||
                  Boolean(kyc.applicantName?.startsWith('[SUPPORT CALL]'));
                if (kycSubFilter === 'SUPPORT') return isSupport;
                if (kycSubFilter === 'KYC') return !isSupport;
                return true;
              })
              .map((kyc) => {
              const isSupport =
                kyc.type === 'MOBILE' ||
                Boolean(kyc.applicantName?.startsWith('[SUPPORT CALL]'));
              const ticketCode = `#SUP-${kyc.id.slice(-6).toUpperCase()}`;
              const phoneMatch = (kyc.applicantName ?? '').match(/(\+?\d{10,14})/)?.[1] ??
                kyc.documents.find((d) => /^\+?\d{10,15}$/.test(d.documentNumber ?? ''))?.documentNumber;
              return (
              <Card key={kyc.id} className={isSupport ? 'border-amber-300 bg-amber-50/20' : undefined}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                        <UserCheck className="h-4 w-4 text-[var(--primary)]" />
                        <span>{(kyc.applicantName ?? 'Buyer / Farmer Applicant').replace('[SUPPORT CALL] ', '')}</span>
                        {kyc.subjectType === 'FARMER' ? (
                          <Badge variant={isSupport ? 'rejected' : 'secondary'} className="text-[10px]">
                            {isSupport
                              ? `☎️ Support Ticket ${ticketCode}`
                              : 'WhatsApp Farmer Verification'}
                          </Badge>
                        ) : null}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {kyc.subjectType ?? kyc.type} • {kyc.location ?? 'India'}
                        {kyc.gstNumber ? ` • GST: ${kyc.gstNumber}` : ''}
                        {kyc.mandiLicense ? ` • Mandi Lic: ${kyc.mandiLicense}` : ''}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {phoneMatch ? (
                        <Link href={`/chats?phone=${encodeURIComponent(phoneMatch)}`}>
                          <Button type="button" size="sm" variant="outline">
                            <MessageSquare className="mr-1 h-3 w-3" />
                            Read Chat
                          </Button>
                        </Link>
                      ) : null}
                      {phoneMatch ? (
                        <a href={`tel:${phoneMatch}`}>
                          <Button type="button" size="sm" variant="outline">
                            <PhoneCall className="mr-1 h-3 w-3" />
                            Call
                          </Button>
                        </a>
                      ) : null}
                      <Badge
                        variant={
                          kyc.submissionStatus === 'APPROVED'
                            ? 'verified'
                            : kyc.submissionStatus === 'REJECTED'
                              ? 'rejected'
                              : 'pendingVerification'
                        }
                      >
                        {kyc.submissionStatus}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {kyc.documents.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {kyc.documents.map((doc) => (
                        <span
                          key={doc.id}
                          className="rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px]"
                        >
                          📄 <strong>{doc.documentType}</strong>: {doc.documentNumber} (
                          {doc.fileName})
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <Label htmlFor={`kyc-note-${kyc.id}`} className="text-xs">
                      {isSupport
                        ? 'Support Ticket Resolution Notes (Sent to Farmer on WhatsApp)'
                        : 'Coordinator / KYC Officer Notes'}
                    </Label>
                    <Textarea
                      id={`kyc-note-${kyc.id}`}
                      rows={2}
                      placeholder={
                        isSupport
                          ? 'Describe how you helped the farmer or next steps...'
                          : 'Add verification notes or specify documents required...'
                      }
                      value={kycNotes[kyc.id] ?? kyc.officerNotes ?? ''}
                      onChange={(e) =>
                        setKycNotes((prev) => ({
                          ...prev,
                          [kyc.id]: e.target.value,
                        }))
                      }
                      className="text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busyId !== null}
                      onClick={() => void handleKycDecision(kyc.id, 'APPROVED')}
                    >
                      {isSupport
                        ? 'Resolve Ticket & Notify Farmer on WhatsApp'
                        : kyc.subjectType === 'FARMER'
                          ? 'Approve Farmer & Notify WhatsApp'
                          : 'Approve KYC'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId !== null}
                      onClick={() =>
                        void handleKycDecision(kyc.id, 'MORE_INFO_REQUESTED')
                      }
                    >
                      {isSupport ? 'Ask Follow-Up' : 'Request More Info'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId !== null}
                      onClick={() => void handleKycDecision(kyc.id, 'REJECTED')}
                      className="border-rose-300 text-rose-800 hover:bg-rose-50"
                    >
                      {isSupport ? 'Close Ticket' : 'Reject'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
            })}
          </div>
        ) : (
          /* TAB 3: REAL META WHATSAPP CLOUD API SETUP & LIVE MONITOR */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <Card className="border-emerald-300">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    Meta WhatsApp Cloud API — Live Webhook &amp; Setup Checklist
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Connect Meta&apos;s free WhatsApp Test Number (or verified Business Number) in 2 minutes using the webhook below.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded-md border border-zinc-200 bg-zinc-50 p-2.5 space-y-1.5">
                    <p className="font-semibold text-zinc-800">
                      1. Meta Webhook Callback URL (Paste in Meta App → WhatsApp → Configuration):
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 overflow-x-auto rounded bg-white px-2 py-1.5 font-mono text-[11px] border border-zinc-300">
                        {`${webhookOrigin}/api/v1/webhooks/whatsapp`}
                      </code>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void navigator.clipboard?.writeText(
                            `${webhookOrigin}/api/v1/webhooks/whatsapp`,
                          );
                          setNotice('Copied Webhook URL to clipboard!');
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <p className="text-[11px] text-zinc-600">
                      Default Verify Token (if env unset):{' '}
                      <code className="font-mono font-bold">
                        krishi_saathi_verify_token
                      </code>{' '}
                      • Subscribe to webhook field: <strong>messages</strong>
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="font-semibold text-zinc-800">
                      2. Railway / Environment Variables Status:
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded border p-2">
                        <span className="font-mono text-[10px]">
                          WHATSAPP_PHONE_NUMBER_ID
                        </span>
                        <p className="font-bold">
                          {data.whatsappStatus.hasPhoneNumberId
                            ? '✅ Configured'
                            : '⏳ Not Set Yet'}
                        </p>
                      </div>
                      <div className="rounded border p-2">
                        <span className="font-mono text-[10px]">
                          WHATSAPP_ACCESS_TOKEN
                        </span>
                        <p className="font-bold">
                          {data.whatsappStatus.hasAccessToken
                            ? '✅ Configured'
                            : '⏳ Not Set Yet'}
                        </p>
                      </div>
                      <div className="rounded border p-2">
                        <span className="font-mono text-[10px]">
                          WHATSAPP_APP_SECRET
                        </span>
                        <p className="font-bold">
                          {data.whatsappStatus.hasAppSecret
                            ? '✅ HMAC Enforced'
                            : '⚙️ Optional in Sandbox'}
                        </p>
                      </div>
                      <div className="rounded border p-2">
                        <span className="font-mono text-[10px]">GEMINI_API_KEY</span>
                        <p className="font-bold">
                          {data.whatsappStatus.geminiConfigured
                            ? '✅ AI Grading Active'
                            : '⚙️ Human-Only Fallback'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Send Real Test Message */}
                  <div className="border-t border-[var(--border)] pt-3 space-y-2">
                    <p className="font-semibold text-zinc-900">
                      3. Send Real Outbound WhatsApp Welcome Menu to Phone:
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input
                        placeholder="+919845012345"
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        className="text-xs"
                      />
                      <Input
                        placeholder="Farmer Name"
                        value={testName}
                        onChange={(e) => setTestName(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="w-full"
                      disabled={busyId !== null}
                      onClick={() => void handleSendRealWhatsAppGreeting()}
                    >
                      <Send className="mr-1.5 h-3.5 w-3.5" />
                      Send Live Krishi Saathi Menu via Meta Cloud API
                    </Button>
                  </div>

                  {/* Test Inbound Farmer Message / Photo into Real Pipeline */}
                  <div className="border-t border-[var(--border)] pt-3 space-y-2">
                    <p className="font-semibold text-zinc-900">
                      4. Test Farmer Inbound Message / Crop Photo into Real Inspector Queue:
                    </p>
                    <div className="flex gap-2">
                      <Input
                        value={simMessage}
                        onChange={(e) => setSimMessage(e.target.value)}
                        placeholder='e.g. "1500 kg Byadgi chilli, ₹185/kg, 6 hours"'
                        className="text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyId !== null || !simMessage.trim()}
                        onClick={() => void handleSimulateInboundText()}
                      >
                        Send Text
                      </Button>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = async () => {
                          if (typeof reader.result === 'string') {
                            setBusyId('WA_PHOTO');
                            try {
                              await simulateRealWhatsAppInbound({
                                fromPhoneNumber: testPhone.trim(),
                                profileName: testName.trim() || 'Farmer',
                                mediaBase64: reader.result,
                                mediaMimeType: file.type || 'image/jpeg',
                              });
                              setNotice(
                                'Farmer crop photo processed! Switch to Tab 1 (Crop Media Queue) to inspect AI grade & approve.',
                              );
                              await loadAll();
                            } finally {
                              setBusyId(null);
                            }
                          }
                        };
                        reader.readAsDataURL(file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full"
                      disabled={busyId !== null}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Camera className="mr-1.5 h-3.5 w-3.5" />
                      Attach Farmer Crop Photo/Video into Real WhatsApp Pipeline
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Right 6 Cols: Live WhatsApp Conversations Feed */}
            <div className="space-y-4 lg:col-span-6">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    Live Farmer WhatsApp Conversations ({conversations.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Real-time log of inbound &amp; outbound farmer WhatsApp threads.
                  </CardDescription>
                </CardHeader>
                <CardContent className="max-h-[620px] space-y-4 overflow-y-auto text-xs">
                  {conversations.map((convo) => (
                    <div
                      key={convo.id}
                      className="rounded-lg border border-zinc-200 bg-[#ECE5DD]/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between border-b border-zinc-300 pb-1.5">
                        <span className="font-bold text-[#075E54]">
                          {convo.farmerName} ({convo.phoneNumber})
                        </span>
                        <Badge variant="draft">{convo.preferredLocale.toUpperCase()}</Badge>
                      </div>
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {convo.messages.slice(-8).map((m) => (
                          <div
                            key={m.id}
                            className={`rounded px-2.5 py-1.5 text-[11px] whitespace-pre-line ${
                              m.direction === 'INBOUND'
                                ? 'ml-6 bg-[#DCF8C6] text-zinc-900'
                                : 'mr-6 bg-white text-zinc-900'
                            }`}
                          >
                            {m.text}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
