import type { BuyerOnboardingState, BuyerType } from './api/types';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

export function validateStep1(input: {
  buyerType: BuyerType | null;
  contactName: string;
  contactEmail: string;
  preferredLocale: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!input.buyerType) {
    errors.buyerType = 'Select whether you are onboarding as an individual or organisation buyer.';
  }
  if (isBlank(input.contactName)) {
    errors.contactName = 'Full name is required.';
  }
  if (isBlank(input.contactEmail) || !EMAIL_PATTERN.test(input.contactEmail.trim())) {
    errors.contactEmail = 'Enter a valid contact email address.';
  }
  if (isBlank(input.preferredLocale) || input.preferredLocale.trim().length < 2) {
    errors.preferredLocale = 'Select a preferred language.';
  }

  return errors;
}

export function validateIndividualStep2(input: {
  operatingState: string;
  operatingDistrict: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (isBlank(input.operatingState)) {
    errors.operatingState = 'Operating state is required.';
  }
  if (isBlank(input.operatingDistrict)) {
    errors.operatingDistrict = 'Operating district is required.';
  }

  return errors;
}

export function validateOrganisationStep2(input: {
  tradeName: string;
  organisationType: string;
  contactEmail: string;
  contactPhone: string;
  businessAddress: string;
  registeredAddress: string;
  operatingState: string;
  operatingDistrict: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (isBlank(input.tradeName)) {
    errors.tradeName = 'Trade name is required.';
  }
  if (isBlank(input.organisationType)) {
    errors.organisationType = 'Organisation type is required.';
  }
  if (isBlank(input.contactEmail) || !EMAIL_PATTERN.test(input.contactEmail.trim())) {
    errors.orgContactEmail = 'Enter a valid organisation contact email.';
  }
  if (isBlank(input.contactPhone)) {
    errors.contactPhone = 'Organisation contact phone is required.';
  }
  if (isBlank(input.businessAddress)) {
    errors.businessAddress = 'Business address is required.';
  }
  if (isBlank(input.registeredAddress)) {
    errors.registeredAddress = 'Registered address is required.';
  }
  if (isBlank(input.operatingState)) {
    errors.operatingState = 'Operating state is required.';
  }
  if (isBlank(input.operatingDistrict)) {
    errors.operatingDistrict = 'Operating district is required.';
  }

  return errors;
}

export function validateProfileUpdate(input: {
  contactName: string;
  contactEmail: string;
  preferredLocale: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (isBlank(input.contactName)) {
    errors.contactName = 'Full name is required.';
  }
  if (isBlank(input.contactEmail) || !EMAIL_PATTERN.test(input.contactEmail.trim())) {
    errors.contactEmail = 'Enter a valid contact email address.';
  }
  if (isBlank(input.preferredLocale) || input.preferredLocale.trim().length < 2) {
    errors.preferredLocale = 'Select a preferred language.';
  }

  return errors;
}

export function computeResumeStep(state: BuyerOnboardingState): 1 | 2 | 3 {
  const { buyerProfile } = state;
  if (buyerProfile.onboardingStatus !== 'DRAFT') {
    return 1;
  }

  const step1Errors = validateStep1({
    buyerType: buyerProfile.buyerType,
    contactName: buyerProfile.contactName ?? '',
    contactEmail: buyerProfile.contactEmail ?? '',
    preferredLocale: buyerProfile.preferredLocale ?? 'en',
  });

  return Object.keys(step1Errors).length === 0 ? 2 : 1;
}
