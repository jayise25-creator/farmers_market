import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  BuyerEligibilityStatus,
  BuyerOnboardingStatus,
  BuyerProfile,
  BuyerType,
} from '@prisma/client';
import { OrganisationScopePolicy } from '../../src/modules/access/organisation-scope.policy';
import { BuyerOnboardingService } from '../../src/modules/buyer-onboarding/buyer-onboarding.service';

function makeBuyerProfile(overrides: Partial<BuyerProfile> = {}): BuyerProfile {
  return {
    id: 'bp-1',
    userId: 'user-1',
    organisationId: null,
    eligibilityStatus: BuyerEligibilityStatus.PENDING,
    buyerType: null,
    onboardingStatus: BuyerOnboardingStatus.NOT_STARTED,
    submittedAt: null,
    preferredLocale: 'en',
    contactName: null,
    contactEmail: null,
    operatingState: null,
    operatingDistrict: null,
    createdAt: new Date('2026-11-15T00:00:00Z'),
    updatedAt: new Date('2026-11-15T00:00:00Z'),
    ...overrides,
  };
}

describe('BuyerOnboardingService', () => {
  const scopePolicy = new OrganisationScopePolicy();

  function createServiceWithStore(initialProfile?: BuyerProfile) {
    let profile: BuyerProfile | null = initialProfile ? { ...initialProfile } : null;
    const verificationCases: Array<Record<string, unknown>> = [];
    const auditEvents: Array<Record<string, unknown>> = [];

    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(undefined),
      buyerProfile: {
        findUnique: jest.fn(async ({ where }: { where: { userId: string } }) =>
          profile && profile.userId === where.userId ? { ...profile } : null,
        ),
        create: jest.fn(async ({ data }: { data: { userId: string } }) => {
          profile = makeBuyerProfile({ userId: data.userId });
          return { ...profile };
        }),
        update: jest.fn(async ({ data }: { data: Partial<BuyerProfile> }) => {
          profile = { ...profile!, ...data, updatedAt: new Date() };
          return { ...profile };
        }),
      },
      organisation: { create: jest.fn() },
      organisationProfile: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
      verificationCase: {
        findFirst: jest.fn(async () => verificationCases[0] ?? null),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = { id: `vc-${verificationCases.length + 1}`, ...data };
          verificationCases.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = verificationCases.findIndex((c) => c.id === where.id);
          verificationCases[idx] = { ...verificationCases[idx], ...data };
          return verificationCases[idx];
        }),
      },
      verificationAuditEvent: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const ev = { id: `ae-${auditEvents.length + 1}`, ...data };
          auditEvents.push(ev);
          return ev;
        }),
      },
    };

    const prisma = {
      buyerProfile: tx.buyerProfile,
      organisationProfile: tx.organisationProfile,
      $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    };

    const organisationsService = {
      assertAdmin: jest.fn().mockResolvedValue(undefined),
    };

    const service = new BuyerOnboardingService(
      prisma as never,
      scopePolicy,
      organisationsService as never,
    );

    return { service, tx, getProfile: () => profile, verificationCases, auditEvents };
  }

  it('transitions NOT_STARTED -> DRAFT -> SUBMITTED with submittedAt populated and creates PENDING VerificationCase', async () => {
    const { service, verificationCases, auditEvents } = createServiceWithStore(makeBuyerProfile());

    const draft = await service.saveIndividualDraft('user-1', {
      contactName: 'Asha Devi',
      contactEmail: 'asha@example.com',
      operatingState: 'Karnataka',
      operatingDistrict: 'Mysuru',
      preferredLocale: 'en',
    });

    expect(draft.buyerProfile.buyerType).toBe(BuyerType.INDIVIDUAL);
    expect(draft.buyerProfile.onboardingStatus).toBe(BuyerOnboardingStatus.DRAFT);
    expect(draft.buyerProfile.submittedAt).toBeNull();

    const submitted = await service.submitIndividual('user-1');

    expect(submitted.buyerProfile.onboardingStatus).toBe(BuyerOnboardingStatus.SUBMITTED);
    expect(submitted.buyerProfile.submittedAt).toBeInstanceOf(Date);
    expect(submitted.buyerProfile.eligibilityStatus).toBe(BuyerEligibilityStatus.PENDING);
    expect(verificationCases).toHaveLength(1);
    expect(verificationCases[0]).toMatchObject({
      subjectType: 'BUYER_INDIVIDUAL',
      buyerProfileId: 'bp-1',
      status: 'PENDING',
      submissionStatus: 'PENDING',
    });
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]).toMatchObject({
      action: 'SUBMITTED',
      actorUserId: 'user-1',
    });
  });

  it('blocks SUBMITTED -> DRAFT regression with ConflictException', async () => {
    const { service } = createServiceWithStore(
      makeBuyerProfile({
        buyerType: BuyerType.INDIVIDUAL,
        onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
        submittedAt: new Date('2026-11-15T10:00:00Z'),
      }),
    );

    await expect(
      service.saveIndividualDraft('user-1', { contactName: 'Attempted Edit' }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects submitIndividual when required fields are missing', async () => {
    const { service } = createServiceWithStore(
      makeBuyerProfile({
        buyerType: BuyerType.INDIVIDUAL,
        onboardingStatus: BuyerOnboardingStatus.DRAFT,
        contactName: 'Asha Devi',
      }),
    );

    await expect(service.submitIndividual('user-1')).rejects.toThrow(BadRequestException);
  });

  it('is idempotent on duplicate submitIndividual and preserves original submittedAt', async () => {
    const originalSubmittedAt = new Date('2026-11-15T10:00:00Z');
    const { service, tx } = createServiceWithStore(
      makeBuyerProfile({
        buyerType: BuyerType.INDIVIDUAL,
        onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
        submittedAt: originalSubmittedAt,
        contactName: 'Asha Devi',
        contactEmail: 'asha@example.com',
        operatingState: 'Karnataka',
        operatingDistrict: 'Mysuru',
      }),
    );

    const result = await service.submitIndividual('user-1');

    expect(result.buyerProfile.submittedAt).toEqual(originalSubmittedAt);
    expect(tx.buyerProfile.update).not.toHaveBeenCalled();
  });

  it('preserves onboardingStatus and eligibilityStatus during post-submission updateProfile', async () => {
    const originalSubmittedAt = new Date('2026-11-15T10:00:00Z');
    const { service, tx } = createServiceWithStore(
      makeBuyerProfile({
        buyerType: BuyerType.INDIVIDUAL,
        onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
        eligibilityStatus: BuyerEligibilityStatus.ELIGIBLE,
        submittedAt: originalSubmittedAt,
        contactName: 'Asha Devi',
        contactEmail: 'asha@example.com',
      }),
    );

    const updated = await service.updateProfile('user-1', {
      contactName: 'Asha K',
      preferredLocale: 'kn',
    });

    expect(updated.contactName).toBe('Asha K');
    expect(updated.preferredLocale).toBe('kn');
    expect(updated.onboardingStatus).toBe(BuyerOnboardingStatus.SUBMITTED);
    expect(updated.eligibilityStatus).toBe(BuyerEligibilityStatus.ELIGIBLE);
    expect(updated.submittedAt).toEqual(originalSubmittedAt);

    const updateCall = tx.buyerProfile.update.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(updateCall.data).not.toHaveProperty('eligibilityStatus');
    expect(updateCall.data).not.toHaveProperty('onboardingStatus');
    expect(updateCall.data).not.toHaveProperty('submittedAt');
  });
});
