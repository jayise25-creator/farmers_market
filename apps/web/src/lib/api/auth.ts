import { apiRequest } from './client';
import { clearStoredTokens, setStoredTokens } from './token-storage';
import type { AuthTokens, OtpChallengeResponse } from './types';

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
  registrationRole?: 'FARMER' | 'BUYER';
}): Promise<AuthTokens> {
  const tokens = await apiRequest<AuthTokens>(
    `/auth/otp/challenges/${encodeURIComponent(input.challengeId)}/verify`,
    {
      method: 'POST',
      body: JSON.stringify({
        challengeId: input.challengeId,
        code: input.code,
        phoneNumber: input.phoneNumber,
        registrationRole: input.registrationRole ?? 'BUYER',
      }),
      skipAuthRefresh: true,
    },
  );
  setStoredTokens(tokens);
  return tokens;
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<void>('/auth/logout', { method: 'POST', skipAuthRefresh: true });
  } finally {
    clearStoredTokens();
  }
}
