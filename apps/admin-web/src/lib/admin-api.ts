import { apiRequest } from '@/lib/api/client';
import type { MetaWhatsAppStatus } from '@/lib/api/marketplace';

export interface AdminDashboardKpis {
  totalUsers: number;
  activeFarmers: number;
  verifiedBuyers: number;
  totalListings: number;
  liveLots: number;
  pendingCropReviews: number;
  lockedOrders: number;
  totalGrossVolumeInr: number;
  pendingKycCount: number;
  supportCallbacksPending: number;
  totalConversations: number;
  totalMessages: number;
}

export interface AdminUserItem {
  id: string;
  phoneNumber: string;
  email: string | null;
  displayName: string;
  status: string;
  roles: string[];
  farmerOnboardingStatus: string | null;
  buyerEligibilityStatus: string | null;
  buyerType: string | null;
  createdAt: string;
}

export interface AdminListingItem {
  id: string;
  cropName: string;
  quantityKg: number;
  reservePricePerKg: number;
  farmerName: string;
  farmerPhone: string;
  location: string;
  sourceChannel: string;
  status: string;
  verifiedGrade: string | null;
  aiGrade: string | null;
  bidCount: number;
  topBidPerKg: number | null;
  orderAmountInr: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrderItem {
  id: string;
  listingId: string;
  farmerPhone: string;
  aliasCode: string;
  cropName: string;
  quantityKg: number;
  pricePerKg: number;
  deliveryMode: string;
  grossAmount: number;
  commissionAmount: number;
  transportDeduction: number;
  netFarmerPayout: number;
  status: string;
  createdAt: string;
}

export interface AdminOverviewResponse {
  kpis: AdminDashboardKpis;
  users: AdminUserItem[];
  listings: AdminListingItem[];
  orders: AdminOrderItem[];
  rolesAvailable: Array<{ code: string; description: string }>;
  whatsappStatus: MetaWhatsAppStatus;
}

export interface AdminChatMessage {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  providerMessageId: string | null;
  messageType: string;
  mediaMimeType: string | null;
  deliveryStatus: string;
  text: string;
  buttonsJson: string | null;
  createdAt: string;
}

export interface AdminChatThread {
  id: string;
  phoneNumber: string;
  farmerName: string;
  preferredLocale: string;
  state: string;
  onboardingStatus: string;
  currentStep: string;
  location: string | null;
  draftCrop: string | null;
  hasPendingSupport: boolean;
  openSupportCount: number;
  openVerificationCount: number;
  updatedAt: string;
  messages: AdminChatMessage[];
}

export interface AdminChatsResponse {
  total: number;
  chats: AdminChatThread[];
  whatsappStatus: MetaWhatsAppStatus;
}

export function getAdminOverview(): Promise<AdminOverviewResponse> {
  return apiRequest<AdminOverviewResponse>('/admin/control/overview');
}

export function getAdminChats(filters?: {
  search?: string;
  filter?: 'ALL' | 'ONBOARDING' | 'SUPPORT' | 'LISTING';
}): Promise<AdminChatsResponse> {
  const params = new URLSearchParams();
  if (filters?.search) params.set('search', filters.search);
  if (filters?.filter) params.set('filter', filters.filter);
  const qs = params.toString();
  return apiRequest<AdminChatsResponse>(`/admin/control/chats${qs ? `?${qs}` : ''}`);
}

export function sendAdminChatMessage(payload: {
  phoneNumber: string;
  text: string;
  farmerName?: string;
  locale?: 'en' | 'hi' | 'kn';
}): Promise<{ toPhone: string; deliveredViaCloudApi: boolean; error?: string }> {
  return apiRequest('/admin/control/chats/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function resetWhatsAppFarmerAccount(
  phoneNumber: string,
  startOnboarding = true,
): Promise<{ phoneNumber: string; step: string }> {
  return apiRequest('/whatsapp/reset-user', {
    method: 'POST',
    body: JSON.stringify({ phoneNumber, startOnboarding }),
  });
}

export function suspendAdminUser(userId: string, reason: string): Promise<void> {
  return apiRequest(`/admin/users/${userId}/suspend`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function reactivateAdminUser(userId: string, reason: string): Promise<void> {
  return apiRequest(`/admin/users/${userId}/reactivate`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function updateAdminUserRoles(
  userId: string,
  roles: string[],
  reason: string,
): Promise<void> {
  return apiRequest(`/admin/users/${userId}/roles`, {
    method: 'POST',
    body: JSON.stringify({ roles, reason }),
  });
}

export function moderateWithdrawAdminListing(
  listingId: string,
  reason?: string,
): Promise<unknown> {
  return apiRequest(`/admin/control/listings/${listingId}/withdraw`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}
