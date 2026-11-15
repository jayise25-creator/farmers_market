import { apiRequest } from './client';
import type {
  BuyerOnboardingState,
  BuyerProfile,
  SaveIndividualDraftPayload,
  SaveOrganisationDraftPayload,
  UpdateBuyerProfilePayload,
} from './types';

export function getBuyerOnboarding(): Promise<BuyerOnboardingState> {
  return apiRequest<BuyerOnboardingState>('/buyer/onboarding', { method: 'GET' });
}

export function saveIndividualDraft(
  payload: SaveIndividualDraftPayload,
): Promise<BuyerOnboardingState> {
  return apiRequest<BuyerOnboardingState>('/buyer/onboarding/individual', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function submitIndividualOnboarding(): Promise<BuyerOnboardingState> {
  return apiRequest<BuyerOnboardingState>('/buyer/onboarding/individual/submit', {
    method: 'POST',
  });
}

export function saveOrganisationDraft(
  payload: SaveOrganisationDraftPayload,
): Promise<BuyerOnboardingState> {
  return apiRequest<BuyerOnboardingState>('/buyer/onboarding/organisation', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function submitOrganisationOnboarding(): Promise<BuyerOnboardingState> {
  return apiRequest<BuyerOnboardingState>('/buyer/onboarding/organisation/submit', {
    method: 'POST',
  });
}

export function updateBuyerProfile(payload: UpdateBuyerProfilePayload): Promise<BuyerProfile> {
  return apiRequest<BuyerProfile>('/buyer/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}
