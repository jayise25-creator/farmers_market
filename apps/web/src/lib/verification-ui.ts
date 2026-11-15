import type {
  BuyerEligibilityStatus,
  VerificationAuditAction,
  VerificationDocumentType,
  VerificationSubjectType,
  VerificationSubmissionStatus,
} from './api/types';

export const DOCUMENT_TYPE_OPTIONS: Array<{
  value: VerificationDocumentType;
  label: string;
  placeholderNumber: string;
}> = [
  {
    value: 'IDENTITY_PAN',
    label: 'Identity PAN Card',
    placeholderNumber: 'ABCDE1234F',
  },
  {
    value: 'GST_CERTIFICATE',
    label: 'GST Certificate (GSTIN)',
    placeholderNumber: '29ABCDE1234F1Z5',
  },
  {
    value: 'MANDI_APMC_LICENSE',
    label: 'Mandi / APMC License',
    placeholderNumber: 'APMC/KAR/2026/00421',
  },
  {
    value: 'BUSINESS_REGISTRATION',
    label: 'Business Registration / COI',
    placeholderNumber: 'CIN-U01100KA2024PTC123456',
  },
  {
    value: 'FARM_LAND_RECORD',
    label: 'Farm Land Record (RTC / 7-12)',
    placeholderNumber: 'RTC-MYS-88412',
  },
];

export function formatDocumentType(docType: VerificationDocumentType): string {
  return DOCUMENT_TYPE_OPTIONS.find((item) => item.value === docType)?.label ?? docType;
}

export function formatSubjectType(subjectType: VerificationSubjectType | null): string {
  switch (subjectType) {
    case 'BUYER_INDIVIDUAL':
      return 'Individual Buyer';
    case 'BUYER_ORGANISATION':
      return 'Organisation Buyer';
    case 'FARMER':
      return 'Farmer';
    default:
      return 'Verification Case';
  }
}

export function formatAuditAction(action: VerificationAuditAction): string {
  switch (action) {
    case 'SUBMITTED':
      return 'Submitted for Review';
    case 'DOCUMENT_ADDED':
      return 'KYC Document Uploaded';
    case 'APPROVED':
      return 'Verified & Approved';
    case 'MORE_INFO_REQUESTED':
      return 'More Info Requested';
    case 'REJECTED':
      return 'Rejected';
  }
}

export function getCaseStatusBadgeConfig(status: VerificationSubmissionStatus) {
  switch (status) {
    case 'APPROVED':
      return { variant: 'verified' as const, label: 'Approved' };
    case 'MORE_INFO_REQUESTED':
      return { variant: 'draft' as const, label: 'More Info Requested' };
    case 'REJECTED':
      return { variant: 'rejected' as const, label: 'Rejected' };
    case 'UNDER_REVIEW':
      return { variant: 'pendingVerification' as const, label: 'Under Review' };
    default:
      return { variant: 'pendingVerification' as const, label: 'Pending Review' };
  }
}

export function getVerificationBannerMeta(status: VerificationSubmissionStatus) {
  switch (status) {
    case 'APPROVED':
      return {
        alertVariant: 'success' as const,
        headline: 'Verified — Eligible to Bid',
        description:
          'Your buyer KYC dossier has been approved by a verification officer. You are cleared to place bids and participate in live lots.',
      };
    case 'MORE_INFO_REQUESTED':
      return {
        alertVariant: 'warning' as const,
        headline: 'Action Required: More Info Requested',
        description:
          'A verification officer requested supporting clarification or updated KYC documents. Upload a document below to resubmit for review.',
      };
    case 'REJECTED':
      return {
        alertVariant: 'destructive' as const,
        headline: 'Rejected',
        description:
          'Your verification submission was rejected. Review the officer feedback below and upload corrected documents to appeal.',
      };
    default:
      return {
        alertVariant: 'default' as const,
        headline: 'Pending Review',
        description:
          'Your buyer dossier is queued for verification review. You can upload additional KYC documents while it is reviewed.',
      };
  }
}

export function getEligibilityBadgeConfig(status?: BuyerEligibilityStatus | null) {
  switch (status) {
    case 'ELIGIBLE':
      return { variant: 'verified' as const, label: 'APPROVED (ELIGIBLE TO BID)' };
    case 'INELIGIBLE':
    case 'SUSPENDED':
      return { variant: 'rejected' as const, label: status };
    default:
      return { variant: 'pendingVerification' as const, label: status ?? 'PENDING' };
  }
}
