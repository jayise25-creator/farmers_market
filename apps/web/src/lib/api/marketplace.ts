import { apiRequest } from './client';
import type {
  VerificationCaseDetail,
  VerificationSubjectType,
  VerificationSubmissionStatus,
} from './types';

export type MarketListingStatus =
  | 'PENDING_INSPECTOR_REVIEW'
  | 'INSPECTOR_REJECTED'
  | 'AWAITING_FARMER_CONFIRMATION'
  | 'LIVE_FOR_BIDS'
  | 'SOLD'
  | 'WITHDRAWN_SELL_ELSEWHERE'
  | 'EXPIRED';

export type DeliveryMode = 'FARM_GATE_PICKUP' | 'HUB_DELIVERY';

export interface MetaWhatsAppStatus {
  configured: boolean;
  hasPhoneNumberId: boolean;
  hasAccessToken: boolean;
  hasVerifyToken: boolean;
  hasAppSecret: boolean;
  displayPhoneNumber: string | null;
  graphVersion: string;
  geminiConfigured: boolean;
  webhookPath: string;
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
  lastError: string | null;
}

export interface FarmerMaskedBid {
  id: string;
  aliasCode: string;
  buyerRating: string;
  distanceKm: number;
  amountPerKg: number;
  deliveryMode: DeliveryMode;
  pickupTerms: string;
  transportCostPerKg: number;
  grossAmount: number;
  commissionAmount: number;
  transportDeduction: number;
  netFarmerPayout: number;
  netEffectivePerKg: number;
  isBestChoice: boolean;
  recommendationReason: string;
  status: string;
  createdAt: string;
}

export interface FarmerMarketListing {
  id: string;
  cropName: string;
  quantityKg: number;
  reservePricePerKg: number;
  location: string;
  sourceChannel: 'WEB' | 'WHATSAPP';
  biddingDurationHours: number;
  biddingEndsAt: string | null;
  mediaType: string;
  mediaUrl: string;
  mediaMimeType: string;
  status: MarketListingStatus;
  aiAdvisory: {
    detectedCrop: string | null;
    matchesSelectedCrop: boolean | null;
    grade: string | null;
    confidence: number | null;
    issues: string[];
    explanation: string | null;
    model: string | null;
  };
  inspectorReview: {
    status: string;
    inspectorName: string | null;
    inspectorNotes: string | null;
    verifiedGrade: string | null;
    inspectedAt: string | null;
  };
  farmerConfirmedAt: string | null;
  acceptedAliasCode: string | null;
  closedReason: string | null;
  bids: FarmerMaskedBid[];
  bestBid: FarmerMaskedBid | null;
  createdAt: string;
  updatedAt: string;
}

export interface FarmerOrderItem {
  id: string;
  listingId: string;
  aliasCode: string;
  cropName: string;
  quantityKg: number;
  pricePerKg: number;
  deliveryMode: DeliveryMode;
  grossAmount: number;
  commissionAmount: number;
  transportDeduction: number;
  netFarmerPayout: number;
  status: string;
  createdAt: string;
}

export interface WhatsAppLogMessage {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  messageType?: string;
  mediaMimeType?: string | null;
  text: string;
  buttonsJson: string | null;
  deliveryStatus: string | null;
  createdAt: string;
}

export interface FarmerDashboardResponse {
  farmer: {
    id: string;
    phoneNumber: string;
    displayName: string;
    preferredLocale: string;
  };
  draft: {
    id: string;
    cropName: string | null;
    quantityKg: number | null;
    reservePricePerKg: number | null;
    biddingDurationHours: number | null;
    location: string;
    step: string;
  } | null;
  listings: FarmerMarketListing[];
  orders: FarmerOrderItem[];
  whatsappStatus: MetaWhatsAppStatus;
  recentWhatsAppMessages: WhatsAppLogMessage[];
}

export interface CreateFarmerListingResponse {
  outcome: 'REUPLOAD_REQUESTED' | 'QUEUED_FOR_INSPECTOR';
  aiAdvisory: {
    detectedCrop: string;
    matchesSelectedCrop: boolean | null;
    grade: string;
    issues: string[];
    confidence: number;
    explanation: string;
    autoAction: 'REQUEST_REUPLOAD' | 'FORWARD_TO_INSPECTOR';
  };
  listing?: FarmerMarketListing;
}

export interface BuyerLiveLot {
  id: string;
  cropName: string;
  quantityKg: number;
  reservePricePerKg: number;
  location: string;
  biddingDurationHours: number;
  biddingEndsAt: string | null;
  mediaType: string;
  mediaUrl: string;
  mediaMimeType: string;
  verifiedGrade: string;
  aiGrade: string | null;
  aiConfidence: number | null;
  aiExplanation: string | null;
  inspectorName: string | null;
  inspectorNotes: string | null;
  bidCount: number;
  highestBidPerKg: number | null;
  createdAt: string;
}

export interface BuyerActivityResponse {
  buyer: {
    id: string;
    displayName: string;
    phoneNumber: string;
    eligibilityStatus: string;
    onboardingStatus: string;
  };
  bids: Array<{
    id: string;
    listingId: string;
    cropName: string;
    quantityKg: number;
    listingStatus: MarketListingStatus;
    aliasCode: string;
    amountPerKg: number;
    deliveryMode: DeliveryMode;
    netFarmerPayout: number;
    status: string;
    updatedAt: string;
  }>;
  orders: FarmerOrderItem[];
}

export interface InspectorCropItem {
  id: string;
  farmerPhone: string;
  farmerName: string;
  location: string;
  sourceChannel: 'WEB' | 'WHATSAPP';
  cropName: string;
  quantityKg: number;
  reservePricePerKg: number;
  biddingDurationHours: number;
  mediaType: string;
  mediaUrl: string;
  mediaMimeType: string;
  status: MarketListingStatus;
  aiDetectedCrop: string | null;
  aiMatchesSelectedCrop: boolean | null;
  aiGrade: string | null;
  aiConfidence: number | null;
  aiIssues: string[];
  aiExplanation: string | null;
  aiModel: string | null;
  inspectorStatus: string;
  inspectorName: string | null;
  inspectorNotes: string | null;
  verifiedGrade: string | null;
  inspectedAt: string | null;
  createdAt: string;
}

export interface InspectorQueueResponse {
  cropQueue: InspectorCropItem[];
  recentlyReviewedCrops: InspectorCropItem[];
  kycQueue: VerificationCaseDetail[];
  kycSummary: {
    pendingReview: number;
    moreInfoRequested: number;
    approvedToday: number;
    rejected: number;
  };
  whatsappStatus: MetaWhatsAppStatus;
}

// ================= API FUNCTIONS =================

export function getFarmerDashboard(): Promise<FarmerDashboardResponse> {
  return apiRequest<FarmerDashboardResponse>('/marketplace/farmer/dashboard');
}

export function saveFarmerDraft(payload: {
  cropName?: string;
  quantityKg?: number;
  reservePricePerKg?: number;
  biddingDurationHours?: number;
  location?: string;
  preferredLocale?: 'en' | 'hi' | 'kn';
  step?: string;
}) {
  return apiRequest('/marketplace/farmer/draft', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function submitFarmerListing(payload: {
  cropName: string;
  quantityKg: number;
  reservePricePerKg: number;
  biddingDurationHours: number;
  location?: string;
  mediaBase64: string;
  mediaMimeType?: string;
  forceForwardToInspector?: boolean;
}): Promise<CreateFarmerListingResponse> {
  return apiRequest<CreateFarmerListingResponse>('/marketplace/farmer/listings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function confirmFarmerListingPublish(
  listingId: string,
  decision: 'CONFIRM' | 'CANCEL',
): Promise<FarmerMarketListing> {
  return apiRequest<FarmerMarketListing>(
    `/marketplace/farmer/listings/${encodeURIComponent(listingId)}/confirm-publish`,
    {
      method: 'POST',
      body: JSON.stringify({ decision }),
    },
  );
}

export function decideFarmerBid(
  listingId: string,
  payload: {
    decision: 'ACCEPT_BID' | 'WITHDRAW_SELL_ELSEWHERE';
    bidId?: string;
    aliasCode?: string;
  },
): Promise<{ listing: FarmerMarketListing; order: FarmerOrderItem | null }> {
  return apiRequest<{ listing: FarmerMarketListing; order: FarmerOrderItem | null }>(
    `/marketplace/farmer/listings/${encodeURIComponent(listingId)}/decide`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function getLiveBuyerLots(filters?: {
  crop?: string;
  grade?: string;
}): Promise<BuyerLiveLot[]> {
  const qs = new URLSearchParams();
  if (filters?.crop) qs.set('crop', filters.crop);
  if (filters?.grade) qs.set('grade', filters.grade);
  const query = qs.toString();
  return apiRequest<BuyerLiveLot[]>(
    query ? `/marketplace/buyer/listings?${query}` : '/marketplace/buyer/listings',
    { skipAuthRefresh: true },
  );
}

export function getBuyerActivity(): Promise<BuyerActivityResponse> {
  return apiRequest<BuyerActivityResponse>('/marketplace/buyer/me');
}

export function placeRealBuyerBid(
  listingId: string,
  payload: { amountPerKg: number; deliveryMode: DeliveryMode },
) {
  return apiRequest(`/marketplace/buyer/listings/${encodeURIComponent(listingId)}/bids`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getInspectorQueue(filters?: {
  kycStatus?: VerificationSubmissionStatus | '';
  subjectType?: VerificationSubjectType | '';
}): Promise<InspectorQueueResponse> {
  const qs = new URLSearchParams();
  if (filters?.kycStatus) qs.set('kycStatus', filters.kycStatus);
  if (filters?.subjectType) qs.set('subjectType', filters.subjectType);
  const query = qs.toString();
  return apiRequest<InspectorQueueResponse>(
    query ? `/marketplace/inspector/queue?${query}` : '/marketplace/inspector/queue',
  );
}

export function reviewInspectorCropListing(
  listingId: string,
  payload: {
    decision: 'APPROVE' | 'REJECT';
    verifiedGrade?: string;
    inspectorNotes?: string;
  },
): Promise<FarmerMarketListing> {
  return apiRequest<FarmerMarketListing>(
    `/marketplace/inspector/listings/${encodeURIComponent(listingId)}/review`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function decideInspectorKycCase(
  caseId: string,
  payload: {
    decision: 'APPROVED' | 'MORE_INFO_REQUESTED' | 'REJECTED';
    officerNotes?: string;
  },
): Promise<VerificationCaseDetail> {
  return apiRequest<VerificationCaseDetail>(
    `/marketplace/inspector/kyc/${encodeURIComponent(caseId)}/decision`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function getRealWhatsAppStatus(): Promise<MetaWhatsAppStatus> {
  return apiRequest<MetaWhatsAppStatus>('/whatsapp/status', {
    skipAuthRefresh: true,
  });
}

export function getWhatsAppConversations(): Promise<
  Array<{
    id: string;
    phoneNumber: string;
    farmerName: string;
    preferredLocale: string;
    updatedAt: string;
    messages: WhatsAppLogMessage[];
  }>
> {
  return apiRequest('/whatsapp/conversations');
}

export function sendRealWhatsAppTest(payload: {
  toPhoneNumber: string;
  farmerName?: string;
  locale?: 'en' | 'hi' | 'kn';
}): Promise<{
  deliveredViaCloudApi: boolean;
  providerMessageId?: string;
  error?: string;
  toPhone: string;
  status: MetaWhatsAppStatus;
}> {
  return apiRequest('/whatsapp/test-send', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuthRefresh: true,
  });
}

export function simulateRealWhatsAppInbound(payload: {
  fromPhoneNumber: string;
  profileName?: string;
  text?: string;
  buttonAction?: string;
  mediaBase64?: string;
  mediaMimeType?: string;
}) {
  return apiRequest<{
    conversation: {
      id: string;
      phoneNumber: string;
      farmerName: string;
      messages: WhatsAppLogMessage[];
    } | null;
    status: MetaWhatsAppStatus;
  }>('/whatsapp/simulate-inbound', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuthRefresh: true,
  });
}

export function getFarmerWhatsAppThread(phoneNumber: string) {
  const qs = new URLSearchParams({ phoneNumber });
  return apiRequest<{
    conversation: {
      id: string;
      phoneNumber: string;
      farmerName: string;
      preferredLocale?: string;
      messages: WhatsAppLogMessage[];
    } | null;
    status: MetaWhatsAppStatus;
  }>(`/whatsapp/thread?${qs.toString()}`, {
    skipAuthRefresh: true,
  });
}

export function connectGeminiKeyRuntime(apiKey: string) {
  return apiRequest<{
    ok: boolean;
    latencyMs: number;
    message: string;
    whatsappStatus: MetaWhatsAppStatus;
  }>('/whatsapp/gemini-key', {
    method: 'POST',
    body: JSON.stringify({ apiKey }),
    skipAuthRefresh: true,
  });
}
