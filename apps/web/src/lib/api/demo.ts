import { apiRequest } from './client';
import { getStoredTokens, setStoredTokens } from './token-storage';
import type {
  AuthTokens,
  DemoWhatsAppLocale,
  GeminiEngineStatus,
  PlaceDemoBidResponse,
  VerificationCaseDetail,
  VerificationCasesListResponse,
  VerificationSubjectType,
  VerificationSubmissionStatus,
  WhatsAppDemoStateResponse,
} from './types';

const ACTIVE_PERSONA_KEY = 'fm_demo_active_persona';

export async function ensureDemoSession(
  defaultPersona: DemoPersonaKey,
  forceRefresh = false,
): Promise<AuthTokens | null> {
  const existing = getStoredTokens();
  if (existing && !forceRefresh) {
    return existing;
  }

  const isDemoEnabled = process.env.NEXT_PUBLIC_DEMO_MODE !== 'false';
  if (!isDemoEnabled) {
    return null;
  }

  try {
    const result = await switchDemoPersona(defaultPersona);
    setStoredTokens(result.tokens);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(ACTIVE_PERSONA_KEY, result.persona);
        window.dispatchEvent(new Event('fm-demo-persona-changed'));
      } catch {
        // Ignore storage failures
      }
    }
    return result.tokens;
  } catch {
    return null;
  }
}

export type DemoPersonaKey =
  | 'FARMER_VERIFIED'
  | 'BUYER_DRAFT'
  | 'BUYER_PENDING_KYC'
  | 'BUYER_MORE_INFO'
  | 'BUYER_VERIFIED'
  | 'VERIFICATION_OFFICER';

export interface DemoSwitchResponse {
  tokens: AuthTokens;
  persona: DemoPersonaKey;
  displayName: string;
  email: string;
  redirectPath: string;
}

export interface DemoResetResponse {
  reset: boolean;
  timestamp: string;
}

export function switchDemoPersona(persona: DemoPersonaKey): Promise<DemoSwitchResponse> {
  return apiRequest<DemoSwitchResponse>('/demo/switch', {
    method: 'POST',
    skipAuthRefresh: true,
    body: JSON.stringify({ persona }),
  });
}

export function resetDemoData(): Promise<DemoResetResponse> {
  return apiRequest<DemoResetResponse>('/demo/reset', {
    method: 'POST',
    skipAuthRefresh: true,
  });
}

export function getDemoVerificationCases(filters?: {
  status?: VerificationSubmissionStatus | '';
  subjectType?: VerificationSubjectType | '';
}): Promise<VerificationCasesListResponse> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.subjectType) params.set('subjectType', filters.subjectType);
  const qs = params.toString();
  return apiRequest<VerificationCasesListResponse>(
    qs ? `/demo/verification-cases?${qs}` : '/demo/verification-cases',
    { skipAuthRefresh: true },
  );
}

export function decideDemoVerificationCase(
  id: string,
  payload: {
    decision: 'APPROVED' | 'MORE_INFO_REQUESTED' | 'REJECTED';
    officerNotes?: string;
    notes?: string;
  },
): Promise<VerificationCaseDetail> {
  return apiRequest<VerificationCaseDetail>(`/demo/verification-cases/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getWhatsAppDemoState(): Promise<WhatsAppDemoStateResponse> {
  return apiRequest<WhatsAppDemoStateResponse>('/demo/whatsapp-state', {
    skipAuthRefresh: true,
  });
}

export function sendWhatsAppDemoMessage(payload: {
  text?: string;
  buttonAction?: string;
  locale?: DemoWhatsAppLocale;
  mediaBase64?: string;
  mediaMimeType?: string;
  mediaFileName?: string;
  mediaVisualStats?: string;
}): Promise<WhatsAppDemoStateResponse> {
  return apiRequest<WhatsAppDemoStateResponse>('/demo/whatsapp-send', {
    method: 'POST',
    skipAuthRefresh: true,
    body: JSON.stringify(payload),
  });
}

export function placeDemoBid(payload: {
  listingId: string;
  bidderName: string;
  bidPerKg: number;
  deliveryMode?: 'FARM_GATE_PICKUP' | 'HUB_DELIVERY';
}): Promise<PlaceDemoBidResponse> {
  return apiRequest<PlaceDemoBidResponse>('/demo/place-bid', {
    method: 'POST',
    skipAuthRefresh: true,
    body: JSON.stringify(payload),
  });
}

export function humanVerifyDemoProduceListing(
  listingId: string,
  payload: {
    decision: 'APPROVE' | 'REJECT';
    inspectorNotes?: string;
  },
): Promise<WhatsAppDemoStateResponse> {
  return apiRequest<WhatsAppDemoStateResponse>(
    `/demo/produce-listings/${listingId}/human-verify`,
    {
      method: 'POST',
      skipAuthRefresh: true,
      body: JSON.stringify(payload),
    },
  );
}

export function configureAndTestGeminiKey(apiKey: string): Promise<{
  ok: boolean;
  status: GeminiEngineStatus;
  latencyMs: number;
  message: string;
}> {
  return apiRequest('/demo/gemini-key', {
    method: 'POST',
    skipAuthRefresh: true,
    body: JSON.stringify({ apiKey }),
  });
}
