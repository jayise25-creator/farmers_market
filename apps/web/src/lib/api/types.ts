export type BuyerEligibilityStatus = 'PENDING' | 'ELIGIBLE' | 'INELIGIBLE' | 'SUSPENDED';
export type BuyerOnboardingStatus = 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED';
export type BuyerType = 'INDIVIDUAL' | 'ORGANISATION';

export interface BuyerProfile {
  id: string;
  userId: string;
  organisationId: string | null;
  eligibilityStatus: BuyerEligibilityStatus;
  buyerType: BuyerType | null;
  onboardingStatus: BuyerOnboardingStatus;
  submittedAt: string | null;
  preferredLocale: string;
  contactName: string | null;
  contactEmail: string | null;
  operatingState: string | null;
  operatingDistrict: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrganisationProfile {
  id: string;
  organisationId: string;
  tradeName: string | null;
  organisationType: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  businessAddress: string | null;
  registeredAddress: string | null;
  operatingState: string | null;
  operatingDistrict: string | null;
  onboardingStatus: BuyerOnboardingStatus;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BuyerOnboardingState {
  buyerProfile: BuyerProfile;
  organisationProfile: OrganisationProfile | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}

export interface OtpChallengeResponse {
  challengeId: string;
  expiresAt: string;
}

export interface SaveIndividualDraftPayload {
  contactName?: string;
  contactEmail?: string;
  operatingState?: string;
  operatingDistrict?: string;
  preferredLocale?: string;
}

export interface SaveOrganisationDraftPayload {
  organisationId?: string;
  legalName?: string;
  tradeName?: string;
  organisationType?: string;
  contactEmail?: string;
  contactPhone?: string;
  businessAddress?: string;
  registeredAddress?: string;
  operatingState?: string;
  operatingDistrict?: string;
  contactName?: string;
  buyerContactEmail?: string;
  preferredLocale?: string;
}

export interface UpdateBuyerProfilePayload {
  contactName?: string;
  contactEmail?: string;
  preferredLocale?: string;
}

export type VerificationSubmissionStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'MORE_INFO_REQUESTED'
  | 'APPROVED'
  | 'REJECTED';

export type VerificationDocumentType =
  | 'IDENTITY_PAN'
  | 'GST_CERTIFICATE'
  | 'MANDI_APMC_LICENSE'
  | 'FARM_LAND_RECORD'
  | 'BUSINESS_REGISTRATION';

export type VerificationSubjectType = 'BUYER_INDIVIDUAL' | 'BUYER_ORGANISATION' | 'FARMER';

export type VerificationAuditAction =
  | 'SUBMITTED'
  | 'DOCUMENT_ADDED'
  | 'APPROVED'
  | 'REJECTED'
  | 'MORE_INFO_REQUESTED';

export interface VerificationDocument {
  id: string;
  verificationCaseId: string;
  documentType: VerificationDocumentType;
  documentNumber: string;
  fileName: string;
  fileUrl: string;
  status: VerificationSubmissionStatus;
  createdAt: string;
}

export interface VerificationAuditEvent {
  id: string;
  verificationCaseId: string;
  actorUserId: string | null;
  action: VerificationAuditAction;
  notes: string | null;
  createdAt: string;
}

export interface VerificationCaseDetail {
  id: string;
  type: string;
  subjectType: VerificationSubjectType | null;
  status: string;
  submissionStatus: VerificationSubmissionStatus;
  subjectUserId: string | null;
  buyerProfileId: string | null;
  organisationProfileId: string | null;
  submittedByUserId: string | null;
  assignedOfficerId: string | null;
  applicantName?: string | null;
  location?: string | null;
  gstNumber?: string | null;
  mandiLicense?: string | null;
  officerNotes?: string | null;
  reviewNotes: string | null;
  decisionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  buyerProfile: BuyerProfile | null;
  organisationProfile: OrganisationProfile | null;
  documents: VerificationDocument[];
  auditEvents: VerificationAuditEvent[];
}

export interface VerificationQueueSummary {
  pendingReview: number;
  moreInfoRequested: number;
  approvedToday: number;
  rejected: number;
}

export interface VerificationCasesListResponse {
  items: VerificationCaseDetail[];
  summary: VerificationQueueSummary;
}

export interface AddVerificationDocumentPayload {
  documentType: VerificationDocumentType;
  documentNumber: string;
  fileName: string;
  fileUrl?: string;
}

export interface RecordVerificationDecisionPayload {
  decision: 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUESTED';
  notes?: string;
}

export type DemoWhatsAppLocale = 'en' | 'hi' | 'kn';

export type WhatsAppConversationState =
  | 'IDLE'
  | 'ASK_CROP'
  | 'ASK_QTY'
  | 'ASK_PRICE'
  | 'ASK_BID_DURATION'
  | 'ASK_MEDIA'
  | 'AWAITING_VERIFICATION'
  | 'ASK_FINAL_CONFIRMATION'
  | 'AWAITING_DECISION';

export type WhatsAppMessageDirection = 'INBOUND' | 'OUTBOUND';

export type DemoProduceListingStatus =
  | 'PENDING_AI_AND_HUMAN_VERIFICATION'
  | 'AWAITING_FARMER_CONFIRMATION'
  | 'OPEN_FOR_BIDS'
  | 'BID_RECEIVED'
  | 'FARMER_ACCEPTED'
  | 'FARMER_REJECTED'
  | 'WITHDRAWN_SELL_ELSEWHERE';

export interface AnonymousBidEntry {
  bidId: string;
  anonymousBuyerCode: string;
  realBuyerName: string;
  buyerRating: string;
  deliveryMode: 'FARM_GATE_PICKUP' | 'HUB_DELIVERY';
  pickupTerms: string;
  distanceKm: number;
  bidPerKg: number;
  transportCostPerKg: number;
  grossAmount: number;
  commissionAmount: number;
  transportDeduction: number;
  netFarmerPayout: number;
  netEffectivePerKg: number;
  paymentSpeed: string;
  isAiBestChoice: boolean;
  aiRecommendationReason: string;
  createdAt: string;
}

export interface WhatsAppConversation {
  id: string;
  phoneNumber: string;
  farmerName: string;
  preferredLocale: DemoWhatsAppLocale;
  state: WhatsAppConversationState;
  draftCrop: string | null;
  draftQtyKg: number | null;
  draftReservePrice?: number | null;
  draftDurationHours?: number | null;
  draftMediaType?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppMessage {
  id: string;
  conversationId: string;
  direction: WhatsAppMessageDirection;
  text: string;
  buttonsJson: string | null;
  createdAt: string;
}

export interface DemoProduceListing {
  id: string;
  farmerPhone: string;
  farmerName: string;
  cropName: string;
  quantityKg: number;
  reservePricePerKg: number;
  location: string;
  status: DemoProduceListingStatus;
  biddingDurationHours: number;
  biddingEndsAt: string | null;
  mediaType: string;
  mediaSuitabilityNote: string | null;
  mediaUrl: string | null;
  aiVerificationStatus: string;
  aiConfidenceScore: number;
  aiQualitySummary: string | null;
  humanVerificationStatus: string;
  humanVerifierName: string | null;
  humanVerifiedAt: string | null;
  farmerConfirmedListing: boolean;
  anonymousBidsJson: string | null;
  acceptedAnonymousCode: string | null;
  highestBidPerKg: number | null;
  highestBidderName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeminiEngineStatus {
  configured: boolean;
  maskedKey: string | null;
  activeProviderLabel: string;
  lastCallProvider: 'gemini-4-hydrogen' | 'cv-pixel-inspector' | null;
  lastCallAt: string | null;
  lastError: string | null;
}

export interface WhatsAppDemoStateResponse {
  conversation: WhatsAppConversation;
  messages: WhatsAppMessage[];
  listings: DemoProduceListing[];
  aiEngineStatus?: GeminiEngineStatus;
}

export interface PlaceDemoBidResponse extends WhatsAppDemoStateResponse {
  bidListing: DemoProduceListing;
  breakdown: {
    grossAmount: number;
    commissionAmount: number;
    netFarmerPayout: number;
  };
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
  };
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string | string[];
    details?: unknown[];
    requestId?: string;
  };
}
