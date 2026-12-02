import { apiRequest } from './client';
import { clearStoredTokens, setStoredTokens } from './token-storage';
import type { AuthTokens, OtpChallengeResponse } from './types';

export type LoginRole = 'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER';

export interface AuthVerifyResponse extends AuthTokens {
  roles?: string[];
  displayName?: string | null;
  phoneNumber?: string;
}

export interface CurrentUserResponse {
  id: string;
  phoneNumber: string;
  displayName: string | null;
  email: string | null;
  roles: string[];
  farmerProfile: { id: string; preferredLocale: string; onboardingStatus: string } | null;
  buyerProfile: {
    id: string;
    eligibilityStatus: string;
    onboardingStatus: string;
    preferredLocale: string;
  } | null;
}

export async function requestOtp(
  phoneNumber: string,
  purpose: 'LOGIN' | 'REGISTRATION' = 'LOGIN',
): Promise<OtpChallengeResponse> {
  return apiRequest<OtpChallengeResponse>('/auth/otp/challenges', {
    method: 'POST',
    body: JSON.stringify({ phoneNumber, purpose }),
    skipAuthRefresh: true,
  });
}

export async function getPilotOtpCode(
  challengeId: string,
): Promise<{ code: string; deliveryMode: string } | null> {
  try {
    return await apiRequest<{ code: string; deliveryMode: string }>(
      `/auth/otp/challenges/${encodeURIComponent(challengeId)}/pilot-code`,
      { skipAuthRefresh: true },
    );
  } catch {
    return null;
  }
}

export async function verifyOtp(input: {
  challengeId: string;
  code: string;
  phoneNumber: string;
  registrationRole?: LoginRole;
  displayName?: string;
}): Promise<AuthVerifyResponse> {
  const result = await apiRequest<AuthVerifyResponse>(
    `/auth/otp/challenges/${encodeURIComponent(input.challengeId)}/verify`,
    {
      method: 'POST',
      body: JSON.stringify({
        challengeId: input.challengeId,
        code: input.code,
        phoneNumber: input.phoneNumber,
        registrationRole: input.registrationRole ?? 'FARMER',
        ...(input.displayName?.trim() ? { displayName: input.displayName.trim() } : {}),
      }),
      skipAuthRefresh: true,
    },
  );
  setStoredTokens({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    sessionId: result.sessionId,
  });
  return result;
}

export async function getCurrentUser(): Promise<CurrentUserResponse> {
  return apiRequest<CurrentUserResponse>('/auth/me');
}

export async function updateCurrentUser(payload: {
  displayName?: string;
  preferredLocale?: 'en' | 'hi' | 'kn';
  location?: string;
}): Promise<CurrentUserResponse> {
  return apiRequest<CurrentUserResponse>('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<void>('/auth/logout', { method: 'POST', skipAuthRefresh: true });
  } finally {
    clearStoredTokens();
  }
}
