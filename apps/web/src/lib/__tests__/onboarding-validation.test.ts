import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeResumeStep,
  validateIndividualStep2,
  validateOrganisationStep2,
  validateProfileUpdate,
  validateStep1,
} from '../onboarding-validation.ts';
import type { BuyerOnboardingState, BuyerProfile } from '../api/types.ts';

function makeProfile(overrides: Partial<BuyerProfile> = {}): BuyerProfile {
  return {
    id: 'bp-1',
    userId: 'user-1',
    organisationId: null,
    eligibilityStatus: 'PENDING',
    buyerType: null,
    onboardingStatus: 'NOT_STARTED',
    submittedAt: null,
    preferredLocale: 'en',
    contactName: null,
    contactEmail: null,
    operatingState: null,
    operatingDistrict: null,
    createdAt: '2026-11-15T00:00:00.000Z',
    updatedAt: '2026-11-15T00:00:00.000Z',
    ...overrides,
  };
}

describe('onboarding-validation', () => {
  it('validates Step 1 buyer type, contactName, email, and locale', () => {
    const invalid = validateStep1({
      buyerType: null,
      contactName: '  ',
      contactEmail: 'not-an-email',
      preferredLocale: '',
    });
    assert.ok(invalid.buyerType);
    assert.ok(invalid.contactName);
    assert.ok(invalid.contactEmail);
    assert.ok(invalid.preferredLocale);

    const valid = validateStep1({
      buyerType: 'INDIVIDUAL',
      contactName: 'Asha Devi',
      contactEmail: 'asha@example.com',
      preferredLocale: 'hi',
    });
    assert.deepEqual(valid, {});
  });

  it('validates Individual Step 2 state and district', () => {
    const invalid = validateIndividualStep2({ operatingState: '', operatingDistrict: ' ' });
    assert.ok(invalid.operatingState);
    assert.ok(invalid.operatingDistrict);

    const valid = validateIndividualStep2({
      operatingState: 'Karnataka',
      operatingDistrict: 'Mysuru',
    });
    assert.deepEqual(valid, {});
  });

  it('validates Organisation Step 2 required business fields', () => {
    const invalid = validateOrganisationStep2({
      tradeName: '',
      organisationType: '',
      contactEmail: 'bad',
      contactPhone: '',
      businessAddress: '',
      registeredAddress: '',
      operatingState: '',
      operatingDistrict: '',
    });
    assert.equal(Object.keys(invalid).length, 8);

    const valid = validateOrganisationStep2({
      tradeName: 'Deccan Agro',
      organisationType: 'PRIVATE_LIMITED',
      contactEmail: 'ops@deccanagro.example',
      contactPhone: '+919800000010',
      businessAddress: '12 Market Yard, Pune',
      registeredAddress: '12 Market Yard, Pune',
      operatingState: 'Maharashtra',
      operatingDistrict: 'Pune',
    });
    assert.deepEqual(valid, {});
  });

  it('validates post-submission profile updates', () => {
    const invalid = validateProfileUpdate({
      contactName: '',
      contactEmail: 'bad-email',
      preferredLocale: 'x',
    });
    assert.ok(invalid.contactName);
    assert.ok(invalid.contactEmail);
    assert.ok(invalid.preferredLocale);

    const valid = validateProfileUpdate({
      contactName: 'Asha K',
      contactEmail: 'asha@example.com',
      preferredLocale: 'kn',
    });
    assert.deepEqual(valid, {});
  });

  it('computes resume step accurately for NOT_STARTED and DRAFT states', () => {
    const notStarted: BuyerOnboardingState = {
      buyerProfile: makeProfile({ onboardingStatus: 'NOT_STARTED' }),
      organisationProfile: null,
    };
    assert.equal(computeResumeStep(notStarted), 1);

    const incompleteDraft: BuyerOnboardingState = {
      buyerProfile: makeProfile({
        onboardingStatus: 'DRAFT',
        buyerType: 'INDIVIDUAL',
        contactName: 'Asha',
      }),
      organisationProfile: null,
    };
    assert.equal(computeResumeStep(incompleteDraft), 1);

    const readyStep2Draft: BuyerOnboardingState = {
      buyerProfile: makeProfile({
        onboardingStatus: 'DRAFT',
        buyerType: 'INDIVIDUAL',
        contactName: 'Asha',
        contactEmail: 'asha@example.com',
        preferredLocale: 'en',
      }),
      organisationProfile: null,
    };
    assert.equal(computeResumeStep(readyStep2Draft), 2);
  });
});
