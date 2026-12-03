import { apiRequest } from './client';
import { clearStoredTokens, setStoredTokens } from './token-storage';
import type { AuthTokens, OtpChallengeResponse } from './types';

export type LoginRole = 'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER';

export interface AuthVerifyResponse extends AuthTokens {
  roles?: string[];
  displayName?: string | null;
  phoneNumber?: string;
  email?: string | null;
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

export async function requestEmailOtp(
  email: string,
  purpose: 'LOGIN' | 'REGISTRATION' = 'REGISTRATION',
): Promise<OtpChallengeResponse> {
  return apiRequest<OtpChallengeResponse>('/auth/email-otp/challenges', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), purpose }),
    skipAuthRefresh: true,
  });
}

export async function verifyEmailOtp(input: {
  challengeId: string;
  code: string;
  email: string;
  registrationRole?: LoginRole;
  displayName?: string;
  phoneNumber?: string;
}): Promise<AuthVerifyResponse> {
  const result = await apiRequest<AuthVerifyResponse>(
    `/auth/email-otp/challenges/${encodeURIComponent(input.challengeId)}/verify`,
    {
      method: 'POST',
      body: JSON.stringify({
        challengeId: input.challengeId,
        code: input.code,
        email: input.email.trim().toLowerCase(),
        registrationRole: input.registrationRole ?? 'BUYER',
        ...(input.displayName?.trim() ? { displayName: input.displayName.trim() } : {}),
        ...(input.phoneNumber?.trim() ? { phoneNumber: input.phoneNumber.trim() } : {}),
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
