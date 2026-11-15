'use client';

import * as React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileUp,
  History,
  XCircle,
} from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
import { ApiClientError } from '@/lib/api/client';
import type { VerificationCaseDetail, VerificationDocumentType } from '@/lib/api/types';
import { uploadVerificationDocument } from '@/lib/api/verification';
import {
  DOCUMENT_TYPE_OPTIONS,
  formatAuditAction,
  formatDocumentType,
  getCaseStatusBadgeConfig,
  getVerificationBannerMeta,
} from '@/lib/verification-ui';

interface BuyerVerificationPanelProps {
  verificationCase: VerificationCaseDetail | null;
  onCaseUpdated: (updated: VerificationCaseDetail) => void;
  loading?: boolean;
}

export function BuyerVerificationPanel({
  verificationCase,
  onCaseUpdated,
  loading = false,
}: BuyerVerificationPanelProps) {
  const [documentType, setDocumentType] = React.useState<VerificationDocumentType>('IDENTITY_PAN');
  const [documentNumber, setDocumentNumber] = React.useState('');
  const [fileName, setFileName] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const selectedOption = DOCUMENT_TYPE_OPTIONS.find((opt) => opt.value === documentType);

  async function handleUpload(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!documentNumber.trim() || !fileName.trim()) {
      setError('Please enter both a document number and a file name or select a file.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await uploadVerificationDocument({
        documentType,
        documentNumber: documentNumber.trim(),
        fileName: fileName.trim(),
      });
      onCaseUpdated(updated);
      setDocumentNumber('');
      setFileName('');
      setSuccessMsg('KYC document uploaded and logged to your verification case.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to upload document.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSimulatedFilePick(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    if (picked) {
      setFileName(picked.name);
    }
  }

  if (loading || !verificationCase) {
    return null;
  }

  const bannerMeta = getVerificationBannerMeta(verificationCase.submissionStatus);
  const statusBadge = getCaseStatusBadgeConfig(verificationCase.submissionStatus);
  const officerFeedback = verificationCase.decisionReason || verificationCase.reviewNotes;

  const BannerIcon =
    verificationCase.submissionStatus === 'APPROVED'
      ? CheckCircle2
      : verificationCase.submissionStatus === 'REJECTED'
        ? XCircle
        : verificationCase.submissionStatus === 'MORE_INFO_REQUESTED'
          ? AlertCircle
          : Clock;

  return (
    <div className="space-y-6" data-testid="buyer-verification-panel">
      <Alert variant={bannerMeta.alertVariant} data-testid="verification-status-banner">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <AlertTitle className="flex items-center gap-2 text-base">
              <BannerIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{bannerMeta.headline}</span>
            </AlertTitle>
            <AlertDescription>{bannerMeta.description}</AlertDescription>
            {officerFeedback ? (
              <p
                className="mt-2 rounded-md border border-current/20 bg-[var(--card)]/70 px-3 py-2 text-xs font-medium text-[var(--foreground)]"
                data-testid="verification-officer-feedback"
              >
                Officer Notes: {officerFeedback}
              </p>
            ) : null}
          </div>
          <Badge variant={statusBadge.variant} data-testid="verification-case-status-badge">
            {statusBadge.label}
          </Badge>
        </div>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileUp className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
            Add KYC Verification Document
          </CardTitle>
          <CardDescription>
            Submit your PAN Card, GSTIN Certificate, or Mandi / APMC License metadata to complete verification.
            {verificationCase.submissionStatus === 'MORE_INFO_REQUESTED'
              ? ' Uploading a document automatically returns your case to Pending Review.'
              : ''}
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleUpload}>
          <CardContent className="space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {successMsg ? (
              <Alert variant="success" data-testid="kyc-upload-success">
                <AlertDescription>{successMsg}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="kycDocType">Document Type</Label>
                <Select
                  id="kycDocType"
                  data-testid="select-kyc-doc-type"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as VerificationDocumentType)}
                >
                  {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="kycDocNumber">Document / Registration Number</Label>
                <Input
                  id="kycDocNumber"
                  data-testid="input-kyc-doc-number"
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder={selectedOption?.placeholderNumber ?? 'Document reference number'}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="kycFileName">Document File Name</Label>
                <Input
                  id="kycFileName"
                  data-testid="input-kyc-file-name"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="pan-card-verified.pdf"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="kycFilePicker">Attach Local File (Optional)</Label>
                <Input
                  id="kycFilePicker"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={handleSimulatedFilePick}
                  className="cursor-pointer file:mr-3 file:rounded file:border-0 file:bg-[var(--secondary)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--secondary-foreground)]"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={submitting} data-testid="submit-kyc-document">
                {submitting ? 'Uploading...' : 'Submit KYC Document'}
              </Button>
            </div>
          </CardContent>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileCheck2 className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              Submitted Documents ({verificationCase.documents.length})
            </CardTitle>
            <CardDescription>KYC evidence attached to this verification dossier.</CardDescription>
          </CardHeader>
          <CardContent>
            {verificationCase.documents.length === 0 ? (
              <p className="text-sm text-[var(--muted-foreground)]" data-testid="no-kyc-documents">
                No KYC documents uploaded yet.
              </p>
            ) : (
              <div className="space-y-3" data-testid="kyc-documents-list">
                {verificationCase.documents.map((doc) => {
                  const docBadge = getCaseStatusBadgeConfig(doc.status);
                  return (
                    <div
                      key={doc.id}
                      className="flex items-start justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--muted)]/50 p-3 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium text-[var(--foreground)]">
                          {formatDocumentType(doc.documentType)}
                        </p>
                        <p className="font-mono text-xs text-[var(--muted-foreground)]">
                          {doc.documentNumber}
                        </p>
                        <p className="truncate text-xs text-[var(--muted-foreground)]">
                          {doc.fileName}
                        </p>
                      </div>
                      <Badge variant={docBadge.variant}>{docBadge.label}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              Verification Timeline
            </CardTitle>
            <CardDescription>Chronological review and KYC audit events.</CardDescription>
          </CardHeader>
          <CardContent>
            {verificationCase.auditEvents.length === 0 ? (
              <p className="text-sm text-[var(--muted-foreground)]">No audit events recorded yet.</p>
            ) : (
              <ol className="space-y-3" data-testid="verification-audit-timeline">
                {verificationCase.auditEvents.map((ev, index) => (
                  <li key={ev.id} className="text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-[var(--foreground)]">
                        {formatAuditAction(ev.action)}
                      </span>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {ev.notes ? (
                      <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{ev.notes}</p>
                    ) : null}
                    {index < verificationCase.auditEvents.length - 1 ? (
                      <Separator className="mt-3" />
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
