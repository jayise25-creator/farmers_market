'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  RefreshCw,
  ShieldAlert,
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
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api/client';
import { getDemoVerificationCases } from '@/lib/api/demo';
import { decideInspectorKycCase } from '@/lib/api/marketplace';
import { clearStoredTokens, getStoredTokens } from '@/lib/api/token-storage';
import type {
  VerificationCaseDetail,
  VerificationCasesListResponse,
  VerificationSubjectType,
  VerificationSubmissionStatus,
} from '@/lib/api/types';
import { getVerificationCase } from '@/lib/api/verification';
import {
  formatAuditAction,
  formatDocumentType,
  formatSubjectType,
  getCaseStatusBadgeConfig,
  getEligibilityBadgeConfig,
} from '@/lib/verification-ui';

export default function VerificationOfficerDashboardPage() {
  const router = useRouter();
  const [queue, setQueue] = React.useState<VerificationCasesListResponse>({
    items: [],
    summary: {
      pendingReview: 0,
      moreInfoRequested: 0,
      approvedToday: 0,
      rejected: 0,
    },
  });
  const [selectedCase, setSelectedCase] = React.useState<VerificationCaseDetail | null>(null);
  const [statusFilter, setStatusFilter] = React.useState<VerificationSubmissionStatus | ''>('');
  const [subjectFilter, setSubjectFilter] = React.useState<VerificationSubjectType | ''>('');
  const [notes, setNotes] = React.useState('');

  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [deciding, setDeciding] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [decisionNotice, setDecisionNotice] = React.useState<string | null>(null);

  const fetchQueue = React.useCallback(
    async (
      nextStatus: VerificationSubmissionStatus | '',
      nextSubject: VerificationSubjectType | '',
      preserveSelectionId?: string | null,
      showRefreshSpinner = false,
    ) => {
      if (showRefreshSpinner) setRefreshing(true);
      setError(null);
      try {
        if (!getStoredTokens()) {
          router.replace('/login');
          return;
        }
        const res = await getDemoVerificationCases({
          status: nextStatus,
          subjectType: nextSubject,
        });
        setQueue(res);

        const preferredId = preserveSelectionId ?? selectedCase?.id ?? null;
        const matched = preferredId
          ? res.items.find((item) => item.id === preferredId) ?? res.items[0] ?? null
          : res.items[0] ?? null;

        setSelectedCase(matched);
        if (matched && (!selectedCase || selectedCase.id !== matched.id)) {
          setNotes(matched.officerNotes ?? matched.reviewNotes ?? '');
        }
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          clearStoredTokens();
          router.replace('/login');
          return;
        }
        setError(
          err instanceof ApiClientError ? err.message : 'Unable to load verification queue.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedCase, router],
  );

  React.useEffect(() => {
    void fetchQueue(statusFilter, subjectFilter, null, false);
    // Re-fetch when filters change cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, subjectFilter]);

  async function handleSelectCase(item: VerificationCaseDetail) {
    setDecisionNotice(null);
    setError(null);
    setSelectedCase(item);
    setNotes(item.officerNotes ?? item.reviewNotes ?? '');
    try {
      const fresh = await getVerificationCase(item.id);
      setSelectedCase(fresh);
      setNotes(fresh.officerNotes ?? fresh.reviewNotes ?? '');
    } catch {
      // Keep list snapshot if detail fetch fails transiently
    }
  }

  async function handleDecision(decision: 'APPROVED' | 'MORE_INFO_REQUESTED' | 'REJECTED') {
    if (!selectedCase || deciding) return;
    setError(null);
    setDecisionNotice(null);
    setDeciding(true);

    try {
      if (!getStoredTokens()) {
        router.replace('/login');
        return;
      }
      const updated = await decideInspectorKycCase(selectedCase.id, {
        decision,
        officerNotes: notes.trim() || undefined,
      });
      setSelectedCase(updated);
      setNotes(updated.officerNotes ?? updated.reviewNotes ?? '');
      setDecisionNotice(
        decision === 'APPROVED'
          ? `APPROVED — ${
              updated.applicantName ??
              updated.organisationProfile?.tradeName ??
              updated.buyerProfile?.contactName ??
              'Applicant'
            }${updated.subjectType === 'FARMER' ? ' (Farmer notified on WhatsApp!)' : ' is now eligible to bid.'}`
          : `Decision recorded: ${decision.replace(/_/g, ' ')}.${updated.subjectType === 'FARMER' ? ' Farmer notified on WhatsApp.' : ''}`,
      );
      await fetchQueue(statusFilter, subjectFilter, updated.id, false);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to record verification decision.',
      );
    } finally {
      setDeciding(false);
    }
  }

  const rightSlot = (
    <div className="flex items-center gap-2">
      <Link href="/chats">
        <Button size="sm">All WhatsApp Chats</Button>
      </Link>
      <Link href="/controls">
        <Button variant="outline" size="sm">
          Admin Controls
        </Button>
      </Link>
    </div>
  );

  const selectedStatusBadge = selectedCase
    ? getCaseStatusBadgeConfig(selectedCase.submissionStatus)
    : null;
  const selectedEligibilityBadge = selectedCase
    ? getEligibilityBadgeConfig(selectedCase.buyerProfile?.eligibilityStatus)
    : null;

  return (
    <AppShell rightSlot={rightSlot}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <ClipboardCheck className="h-6 w-6 text-[var(--primary)]" aria-hidden="true" />
              Verification Officer Dashboard
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Review submitted buyer and farmer KYC dossiers, request supporting evidence, and approve marketplace eligibility.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchQueue(statusFilter, subjectFilter, selectedCase?.id, true)}
            disabled={refreshing}
            data-testid="officer-refresh-queue"
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh Queue
          </Button>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="officer-kpi-cards">
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-[var(--muted-foreground)]">Pending Review</p>
                <p className="mt-1 text-2xl font-bold" data-testid="kpi-pending-review">
                  {queue.summary.pendingReview}
                </p>
              </div>
              <Clock className="h-6 w-6 text-[var(--status-pending-verification-fg)]" aria-hidden="true" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-[var(--muted-foreground)]">More Info Requested</p>
                <p className="mt-1 text-2xl font-bold" data-testid="kpi-more-info">
                  {queue.summary.moreInfoRequested}
                </p>
              </div>
              <AlertCircle className="h-6 w-6 text-[var(--status-draft-fg)]" aria-hidden="true" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-[var(--muted-foreground)]">Approved Today</p>
                <p className="mt-1 text-2xl font-bold" data-testid="kpi-approved-today">
                  {queue.summary.approvedToday}
                </p>
              </div>
              <CheckCircle2 className="h-6 w-6 text-[var(--status-verified-fg)]" aria-hidden="true" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-[var(--muted-foreground)]">Rejected</p>
                <p className="mt-1 text-2xl font-bold" data-testid="kpi-rejected">
                  {queue.summary.rejected}
                </p>
              </div>
              <XCircle className="h-6 w-6 text-[var(--status-rejected-fg)]" aria-hidden="true" />
            </CardContent>
          </Card>
        </div>

        {/* Filter Controls */}
        <Card>
          <CardContent className="flex flex-wrap items-end gap-4 p-4">
            <div className="w-full space-y-1.5 sm:w-52">
              <Label htmlFor="filterStatus">Filter by Status</Label>
              <Select
                id="filterStatus"
                data-testid="filter-status-select"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as VerificationSubmissionStatus | '')
                }
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending Review</option>
                <option value="MORE_INFO_REQUESTED">More Info Requested</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>

            <div className="w-full space-y-1.5 sm:w-56">
              <Label htmlFor="filterSubjectType">Filter by Applicant Type</Label>
              <Select
                id="filterSubjectType"
                data-testid="filter-subject-select"
                value={subjectFilter}
                onChange={(e) =>
                  setSubjectFilter(e.target.value as VerificationSubjectType | '')
                }
              >
                <option value="">All Applicant Types</option>
                <option value="BUYER_INDIVIDUAL">Individual Buyer</option>
                <option value="BUYER_ORGANISATION">Organisation Buyer</option>
                <option value="FARMER">Farmer</option>
              </Select>
            </div>

            {statusFilter || subjectFilter ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStatusFilter('');
                  setSubjectFilter('');
                }}
              >
                Clear Filters
              </Button>
            ) : null}
          </CardContent>
        </Card>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {decisionNotice ? (
          <Alert variant="success" data-testid="officer-decision-notice">
            <AlertTitle>{decisionNotice}</AlertTitle>
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Queue Table */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base">Verification Queue ({queue.items.length})</CardTitle>
              <CardDescription>Select any submission row to inspect profile details and record a decision.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="space-y-3 p-4">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : queue.items.length === 0 ? (
                <div className="p-6 text-center text-sm text-[var(--muted-foreground)]" data-testid="empty-queue-message">
                  No verification cases match the selected filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm" data-testid="verification-queue-table">
                    <thead className="border-b border-[var(--border)] bg-[var(--muted)]/60 text-xs text-[var(--muted-foreground)]">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Applicant</th>
                        <th className="px-3 py-2.5 font-medium">Type</th>
                        <th className="px-3 py-2.5 font-medium">Docs</th>
                        <th className="px-3 py-2.5 font-medium">Case Status</th>
                        <th className="px-3 py-2.5 font-medium">Eligibility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {queue.items.map((item) => {
                        const caseBadge = getCaseStatusBadgeConfig(item.submissionStatus);
                        const eligBadge = getEligibilityBadgeConfig(
                          item.buyerProfile?.eligibilityStatus,
                        );
                        const displayName =
                          item.applicantName ||
                          item.organisationProfile?.tradeName ||
                          item.buyerProfile?.contactName ||
                          'Unnamed Applicant';
                        const location =
                          item.location ||
                          (item.buyerProfile?.operatingDistrict && item.buyerProfile?.operatingState
                            ? `${item.buyerProfile.operatingDistrict}, ${item.buyerProfile.operatingState}`
                            : '—');
                        const isSelected = selectedCase?.id === item.id;

                        return (
                          <tr
                            key={item.id}
                            data-testid={`queue-row-${item.id}`}
                            onClick={() => void handleSelectCase(item)}
                            className={`cursor-pointer transition-colors hover:bg-[var(--muted)]/50 ${
                              isSelected ? 'bg-[var(--accent)]/70' : ''
                            }`}
                          >
                            <td className="px-4 py-3">
                              <p className="font-medium text-[var(--foreground)]">{displayName}</p>
                              <p className="text-xs text-[var(--muted-foreground)]">{location}</p>
                            </td>
                            <td className="px-3 py-3 text-xs text-[var(--muted-foreground)]">
                              {formatSubjectType(item.subjectType)}
                            </td>
                            <td className="px-3 py-3 text-xs font-medium">{item.documents.length}</td>
                            <td className="px-3 py-3">
                              <Badge variant={caseBadge.variant}>{caseBadge.label}</Badge>
                            </td>
                            <td className="px-3 py-3">
                              <Badge variant={eligBadge.variant}>{eligBadge.label}</Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Inspection & Decision Panel */}
          <Card className="lg:col-span-5" data-testid="officer-detail-panel">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    {selectedCase
                      ? selectedCase.applicantName ||
                        selectedCase.organisationProfile?.tradeName ||
                        selectedCase.buyerProfile?.contactName ||
                        'Applicant Dossier'
                      : 'Case Inspector'}
                  </CardTitle>
                  <CardDescription>
                    {selectedCase
                      ? `${formatSubjectType(selectedCase.subjectType)} • Submitted ${new Date(
                          selectedCase.submittedAt,
                        ).toLocaleString()}`
                      : 'Select a verification case from the queue.'}
                  </CardDescription>
                </div>
                {selectedStatusBadge && selectedEligibilityBadge ? (
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={selectedStatusBadge.variant} data-testid="detail-case-status">
                      {selectedStatusBadge.label}
                    </Badge>
                    <Badge
                      variant={selectedEligibilityBadge.variant}
                      data-testid="detail-eligibility-status"
                    >
                      {selectedEligibilityBadge.label}
                    </Badge>
                  </div>
                ) : null}
              </div>
            </CardHeader>

            <CardContent className="space-y-5 text-sm">
              {!selectedCase ? (
                <p className="text-sm text-[var(--muted-foreground)]">
                  No case selected.
                </p>
              ) : (
                <>
                  {/* Buyer Profile Details */}
                  {selectedCase.buyerProfile ? (
                    <div className="space-y-2 rounded-md bg-[var(--muted)]/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Buyer Profile
                      </p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[var(--muted-foreground)]">Contact Name</span>
                          <p className="font-medium">{selectedCase.buyerProfile.contactName ?? '—'}</p>
                        </div>
                        <div>
                          <span className="text-[var(--muted-foreground)]">Email</span>
                          <p className="truncate font-medium">
                            {selectedCase.buyerProfile.contactEmail ?? '—'}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--muted-foreground)]">Location</span>
                          <p className="font-medium">
                            {selectedCase.buyerProfile.operatingDistrict &&
                            selectedCase.buyerProfile.operatingState
                              ? `${selectedCase.buyerProfile.operatingDistrict}, ${selectedCase.buyerProfile.operatingState}`
                              : '—'}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--muted-foreground)]">Onboarding</span>
                          <p className="font-medium">{selectedCase.buyerProfile.onboardingStatus}</p>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Organisation Profile Details */}
                  {selectedCase.organisationProfile ? (
                    <div className="space-y-2 rounded-md bg-[var(--muted)]/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Organisation Profile
                      </p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[var(--muted-foreground)]">Trade Name</span>
                          <p className="font-medium">{selectedCase.organisationProfile.tradeName ?? '—'}</p>
                        </div>
                        <div>
                          <span className="text-[var(--muted-foreground)]">Org Type</span>
                          <p className="font-medium">
                            {selectedCase.organisationProfile.organisationType ?? '—'}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--muted-foreground)]">Phone</span>
                          <p className="font-medium">
                            {selectedCase.organisationProfile.contactPhone ?? '—'}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--muted-foreground)]">Org Email</span>
                          <p className="truncate font-medium">
                            {selectedCase.organisationProfile.contactEmail ?? '—'}
                          </p>
                        </div>
                        <div className="col-span-2">
                          <span className="text-[var(--muted-foreground)]">Business Address</span>
                          <p className="font-medium">
                            {selectedCase.organisationProfile.businessAddress ?? '—'}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Verified KYC Registry Identifiers */}
                  {selectedCase.gstNumber || selectedCase.mandiLicense ? (
                    <div className="grid grid-cols-1 gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] p-3 text-xs sm:grid-cols-2">
                      <div>
                        <span className="text-[var(--muted-foreground)]">GSTIN Registration</span>
                        <p className="font-mono font-semibold text-[var(--foreground)]">
                          {selectedCase.gstNumber ?? '—'}
                        </p>
                      </div>
                      <div>
                        <span className="text-[var(--muted-foreground)]">APMC / Mandi License</span>
                        <p className="font-mono font-semibold text-[var(--foreground)]">
                          {selectedCase.mandiLicense ?? '—'}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* Submitted KYC Documents */}
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      KYC Documents ({selectedCase.documents.length})
                    </p>
                    {selectedCase.documents.length === 0 ? (
                      <p className="text-xs text-[var(--muted-foreground)]">
                        No documents attached yet.
                      </p>
                    ) : (
                      <div className="space-y-2" data-testid="detail-documents-list">
                        {selectedCase.documents.map((doc) => {
                          const docBadge = getCaseStatusBadgeConfig(doc.status);
                          return (
                            <div
                              key={doc.id}
                              className="flex items-center justify-between gap-2 rounded border border-[var(--border)] p-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium">{formatDocumentType(doc.documentType)}</p>
                                <p className="font-mono text-[var(--muted-foreground)]">
                                  {doc.documentNumber} • {doc.fileName}
                                </p>
                              </div>
                              <Badge variant={docBadge.variant}>{docBadge.label}</Badge>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <Separator />

                  {/* Officer Decision Form */}
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="officerReviewNotes" className="flex items-center gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                        Officer Review Notes / Decision Reason
                      </Label>
                      <textarea
                        id="officerReviewNotes"
                        data-testid="officer-review-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Add verification observations, missing document instructions, or rejection reason..."
                        className="w-full rounded-md border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <Button
                        type="button"
                        disabled={deciding}
                        data-testid="approve-case-button"
                        onClick={() => void handleDecision('APPROVED')}
                      >
                        Approve Buyer
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={deciding}
                        data-testid="request-info-case-button"
                        onClick={() => void handleDecision('MORE_INFO_REQUESTED')}
                      >
                        Request More Info
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={deciding}
                        data-testid="reject-case-button"
                        onClick={() => void handleDecision('REJECTED')}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>

                  <Separator />

                  {/* Audit Trail */}
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      Audit Trail ({selectedCase.auditEvents.length})
                    </p>
                    <ol className="space-y-2 text-xs" data-testid="detail-audit-trail">
                      {selectedCase.auditEvents.map((ev) => (
                        <li key={ev.id} className="rounded bg-[var(--muted)]/50 px-2.5 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">{formatAuditAction(ev.action)}</span>
                            <span className="text-[11px] text-[var(--muted-foreground)]">
                              {new Date(ev.createdAt).toLocaleString()}
                            </span>
                          </div>
                          {ev.notes ? (
                            <p className="mt-0.5 text-[var(--muted-foreground)]">{ev.notes}</p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
