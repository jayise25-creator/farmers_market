import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BuyerOnboardingStatus,
  BuyerProfile,
  BuyerType,
  OrganisationMemberRole,
  OrganisationMembershipStatus,
  OrganisationProfile,
  Prisma,
  VerificationAuditAction,
  VerificationStatus,
  VerificationSubjectType,
  VerificationSubmissionStatus,
  VerificationType,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OrganisationScopePolicy } from '../access/organisation-scope.policy';
import { OrganisationsService } from '../organisations/organisations.service';
import {
  SaveIndividualDraftDto,
  SaveOrganisationDraftDto,
  UpdateBuyerProfileDto,
} from './buyer-onboarding.dto';

export interface BuyerOnboardingState {
  buyerProfile: BuyerProfile;
  organisationProfile: OrganisationProfile | null;
}

@Injectable()
export class BuyerOnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopePolicy: OrganisationScopePolicy,
    private readonly organisationsService: OrganisationsService,
  ) {}

  async getOnboarding(actorUserId: string): Promise<BuyerOnboardingState> {
    let buyerProfile = await this.prisma.buyerProfile.findUnique({
      where: { userId: actorUserId },
    });

    if (!buyerProfile) {
      buyerProfile = await this.prisma.buyerProfile.create({
        data: { userId: actorUserId },
      });
    }

    this.scopePolicy.assertOwnedByBuyer(actorUserId, buyerProfile.userId);

    const organisationProfile =
      buyerProfile.buyerType === BuyerType.ORGANISATION && buyerProfile.organisationId
        ? await this.prisma.organisationProfile.findUnique({
            where: { organisationId: buyerProfile.organisationId },
          })
        : null;

    return { buyerProfile, organisationProfile };
  }

  async saveIndividualDraft(
    actorUserId: string,
    dto: SaveIndividualDraftDto,
  ): Promise<BuyerOnboardingState> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actorUserId}))`;

      let existing = await tx.buyerProfile.findUnique({
        where: { userId: actorUserId },
      });
      if (!existing) {
        existing = await tx.buyerProfile.create({ data: { userId: actorUserId } });
      }

      this.scopePolicy.assertOwnedByBuyer(actorUserId, existing.userId);

      if (existing.onboardingStatus === BuyerOnboardingStatus.SUBMITTED) {
        throw new ConflictException('Submitted buyer onboarding cannot be reverted to draft.');
      }

      const buyerProfile = await tx.buyerProfile.update({
        where: { userId: actorUserId },
        data: {
          buyerType: BuyerType.INDIVIDUAL,
          onboardingStatus: BuyerOnboardingStatus.DRAFT,
          submittedAt: null,
          ...(dto.contactName !== undefined ? { contactName: dto.contactName } : {}),
          ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail } : {}),
          ...(dto.operatingState !== undefined ? { operatingState: dto.operatingState } : {}),
          ...(dto.operatingDistrict !== undefined ? { operatingDistrict: dto.operatingDistrict } : {}),
          ...(dto.preferredLocale !== undefined ? { preferredLocale: dto.preferredLocale } : {}),
        },
      });

      return { buyerProfile, organisationProfile: null };
    });
  }

  async submitIndividual(actorUserId: string): Promise<BuyerOnboardingState> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actorUserId}))`;

      const existing = await tx.buyerProfile.findUnique({
        where: { userId: actorUserId },
      });

      if (!existing) {
        throw new BadRequestException('Buyer onboarding profile has not been started.');
      }

      this.scopePolicy.assertOwnedByBuyer(actorUserId, existing.userId);

      if (
        existing.onboardingStatus === BuyerOnboardingStatus.SUBMITTED &&
        existing.buyerType === BuyerType.INDIVIDUAL
      ) {
        return { buyerProfile: existing, organisationProfile: null };
      }

      this.assertRequiredFields(
        {
          contactName: existing.contactName,
          contactEmail: existing.contactEmail,
          operatingState: existing.operatingState,
          operatingDistrict: existing.operatingDistrict,
          preferredLocale: existing.preferredLocale,
        },
        'individual buyer',
      );

      const buyerProfile = await tx.buyerProfile.update({
        where: { userId: actorUserId },
        data: {
          buyerType: BuyerType.INDIVIDUAL,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          submittedAt: new Date(),
        },
      });

      await this.ensureVerificationCaseOnSubmit(tx, {
        actorUserId,
        subjectType: VerificationSubjectType.BUYER_INDIVIDUAL,
        buyerProfileId: buyerProfile.id,
        organisationProfileId: null,
        submittedAt: buyerProfile.submittedAt ?? new Date(),
        applicantName: buyerProfile.contactName,
        location:
          buyerProfile.operatingDistrict && buyerProfile.operatingState
            ? `${buyerProfile.operatingDistrict}, ${buyerProfile.operatingState}`
            : null,
      });

      return { buyerProfile, organisationProfile: null };
    });
  }

  async saveOrganisationDraft(
    actorUserId: string,
    dto: SaveOrganisationDraftDto,
  ): Promise<BuyerOnboardingState> {
    if (dto.organisationId) {
      await this.organisationsService.assertAdmin(dto.organisationId, actorUserId);
      this.scopePolicy.assertSameActiveOrganisation(
        { organisationId: dto.organisationId, isActive: true },
        dto.organisationId,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actorUserId}))`;

      let existingBuyer = await tx.buyerProfile.findUnique({
        where: { userId: actorUserId },
      });
      if (!existingBuyer) {
        existingBuyer = await tx.buyerProfile.create({ data: { userId: actorUserId } });
      }

      this.scopePolicy.assertOwnedByBuyer(actorUserId, existingBuyer.userId);

      if (existingBuyer.onboardingStatus === BuyerOnboardingStatus.SUBMITTED) {
        throw new ConflictException('Submitted buyer onboarding cannot be reverted to draft.');
      }

      let targetOrganisationId = dto.organisationId ?? existingBuyer.organisationId ?? null;

      if (targetOrganisationId && !dto.organisationId) {
        await this.organisationsService.assertAdmin(targetOrganisationId, actorUserId);
        this.scopePolicy.assertSameActiveOrganisation(
          { organisationId: targetOrganisationId, isActive: true },
          targetOrganisationId,
        );
      }

      if (!targetOrganisationId) {
        const legalName = dto.legalName?.trim() || dto.tradeName?.trim() || 'Buyer Organisation';
        const organisation = await tx.organisation.create({
          data: {
            legalName,
            memberships: {
              create: {
                userId: actorUserId,
                memberRole: OrganisationMemberRole.OWNER,
                status: OrganisationMembershipStatus.ACTIVE,
                acceptedAt: new Date(),
              },
            },
          },
        });
        targetOrganisationId = organisation.id;
      }

      const existingOrgProfile = await tx.organisationProfile.findUnique({
        where: { organisationId: targetOrganisationId },
      });

      if (existingOrgProfile?.onboardingStatus === BuyerOnboardingStatus.SUBMITTED) {
        throw new ConflictException('Submitted organisation onboarding cannot be reverted to draft.');
      }

      const orgUpdateData = {
        onboardingStatus: BuyerOnboardingStatus.DRAFT,
        submittedAt: null,
        ...(dto.tradeName !== undefined ? { tradeName: dto.tradeName } : {}),
        ...(dto.organisationType !== undefined ? { organisationType: dto.organisationType } : {}),
        ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail } : {}),
        ...(dto.contactPhone !== undefined ? { contactPhone: dto.contactPhone } : {}),
        ...(dto.businessAddress !== undefined ? { businessAddress: dto.businessAddress } : {}),
        ...(dto.registeredAddress !== undefined ? { registeredAddress: dto.registeredAddress } : {}),
        ...(dto.operatingState !== undefined ? { operatingState: dto.operatingState } : {}),
        ...(dto.operatingDistrict !== undefined ? { operatingDistrict: dto.operatingDistrict } : {}),
      };

      const organisationProfile = await tx.organisationProfile.upsert({
        where: { organisationId: targetOrganisationId },
        create: {
          organisationId: targetOrganisationId,
          ...orgUpdateData,
        },
        update: orgUpdateData,
      });

      const resolvedBuyerEmail =
        dto.buyerContactEmail !== undefined
          ? dto.buyerContactEmail
          : existingBuyer.contactEmail ?? dto.contactEmail;

      const buyerProfile = await tx.buyerProfile.update({
        where: { userId: actorUserId },
        data: {
          buyerType: BuyerType.ORGANISATION,
          organisationId: targetOrganisationId,
          onboardingStatus: BuyerOnboardingStatus.DRAFT,
          submittedAt: null,
          ...(dto.contactName !== undefined ? { contactName: dto.contactName } : {}),
          ...(resolvedBuyerEmail !== undefined ? { contactEmail: resolvedBuyerEmail } : {}),
          ...(dto.operatingState !== undefined ? { operatingState: dto.operatingState } : {}),
          ...(dto.operatingDistrict !== undefined ? { operatingDistrict: dto.operatingDistrict } : {}),
          ...(dto.preferredLocale !== undefined ? { preferredLocale: dto.preferredLocale } : {}),
        },
      });

      return { buyerProfile, organisationProfile };
    });
  }

  async submitOrganisation(actorUserId: string): Promise<BuyerOnboardingState> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actorUserId}))`;

      const existingBuyer = await tx.buyerProfile.findUnique({
        where: { userId: actorUserId },
      });

      if (!existingBuyer || !existingBuyer.organisationId) {
        throw new BadRequestException('Organisation onboarding profile has not been started.');
      }

      this.scopePolicy.assertOwnedByBuyer(actorUserId, existingBuyer.userId);
      await this.organisationsService.assertAdmin(existingBuyer.organisationId, actorUserId);
      this.scopePolicy.assertSameActiveOrganisation(
        { organisationId: existingBuyer.organisationId, isActive: true },
        existingBuyer.organisationId,
      );

      const existingOrgProfile = await tx.organisationProfile.findUnique({
        where: { organisationId: existingBuyer.organisationId },
      });

      if (!existingOrgProfile) {
        throw new BadRequestException('Organisation profile details have not been saved.');
      }

      if (
        existingBuyer.onboardingStatus === BuyerOnboardingStatus.SUBMITTED &&
        existingBuyer.buyerType === BuyerType.ORGANISATION &&
        existingOrgProfile.onboardingStatus === BuyerOnboardingStatus.SUBMITTED
      ) {
        return { buyerProfile: existingBuyer, organisationProfile: existingOrgProfile };
      }

      this.assertRequiredFields(
        {
          contactName: existingBuyer.contactName,
          contactEmail: existingBuyer.contactEmail,
          operatingState: existingBuyer.operatingState,
          operatingDistrict: existingBuyer.operatingDistrict,
          preferredLocale: existingBuyer.preferredLocale,
        },
        'buyer profile',
      );

      this.assertRequiredFields(
        {
          tradeName: existingOrgProfile.tradeName,
          organisationType: existingOrgProfile.organisationType,
          contactEmail: existingOrgProfile.contactEmail,
          contactPhone: existingOrgProfile.contactPhone,
          businessAddress: existingOrgProfile.businessAddress,
          registeredAddress: existingOrgProfile.registeredAddress,
          operatingState: existingOrgProfile.operatingState,
          operatingDistrict: existingOrgProfile.operatingDistrict,
        },
        'organisation profile',
      );

      const submittedAt = new Date();

      const organisationProfile = await tx.organisationProfile.update({
        where: { organisationId: existingBuyer.organisationId },
        data: {
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          submittedAt,
        },
      });

      const buyerProfile = await tx.buyerProfile.update({
        where: { userId: actorUserId },
        data: {
          buyerType: BuyerType.ORGANISATION,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          submittedAt,
        },
      });

      await this.ensureVerificationCaseOnSubmit(tx, {
        actorUserId,
        subjectType: VerificationSubjectType.BUYER_ORGANISATION,
        buyerProfileId: buyerProfile.id,
        organisationProfileId: organisationProfile.id,
        submittedAt,
        applicantName: organisationProfile.tradeName ?? buyerProfile.contactName,
        location:
          (organisationProfile.operatingDistrict ?? buyerProfile.operatingDistrict) &&
          (organisationProfile.operatingState ?? buyerProfile.operatingState)
            ? `${organisationProfile.operatingDistrict ?? buyerProfile.operatingDistrict}, ${
                organisationProfile.operatingState ?? buyerProfile.operatingState
              }`
            : null,
      });

      return { buyerProfile, organisationProfile };
    });
  }

  async updateProfile(
    actorUserId: string,
    dto: UpdateBuyerProfileDto,
  ): Promise<BuyerProfile> {
    const existing = await this.prisma.buyerProfile.findUnique({
      where: { userId: actorUserId },
    });

    if (!existing) {
      throw new NotFoundException('Buyer profile not found.');
    }

    this.scopePolicy.assertOwnedByBuyer(actorUserId, existing.userId);

    return this.prisma.buyerProfile.update({
      where: { userId: actorUserId },
      data: {
        ...(dto.contactName !== undefined ? { contactName: dto.contactName } : {}),
        ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail } : {}),
        ...(dto.preferredLocale !== undefined ? { preferredLocale: dto.preferredLocale } : {}),
      },
    });
  }

  private async ensureVerificationCaseOnSubmit(
    tx: Prisma.TransactionClient,
    params: {
      actorUserId: string;
      subjectType: VerificationSubjectType;
      buyerProfileId: string;
      organisationProfileId: string | null;
      submittedAt: Date;
      applicantName?: string | null;
      location?: string | null;
    },
  ): Promise<void> {
    if (!tx.verificationCase) {
      return;
    }

    const existingCase = await tx.verificationCase.findFirst({
      where: {
        buyerProfileId: params.buyerProfileId,
        type: VerificationType.BUYER_ELIGIBILITY,
      },
      orderBy: { createdAt: 'desc' },
    });

    const verificationCase = existingCase
      ? await tx.verificationCase.update({
          where: { id: existingCase.id },
          data: {
            subjectType: params.subjectType,
            organisationProfileId: params.organisationProfileId,
            subjectUserId: params.actorUserId,
            submittedByUserId: params.actorUserId,
            applicantName: params.applicantName ?? null,
            location: params.location ?? null,
            status: VerificationStatus.PENDING,
            submissionStatus: VerificationSubmissionStatus.PENDING,
            submittedAt: params.submittedAt,
          },
        })
      : await tx.verificationCase.create({
          data: {
            type: VerificationType.BUYER_ELIGIBILITY,
            subjectType: params.subjectType,
            buyerProfileId: params.buyerProfileId,
            organisationProfileId: params.organisationProfileId,
            subjectUserId: params.actorUserId,
            submittedByUserId: params.actorUserId,
            applicantName: params.applicantName ?? null,
            location: params.location ?? null,
            status: VerificationStatus.PENDING,
            submissionStatus: VerificationSubmissionStatus.PENDING,
            submittedAt: params.submittedAt,
          },
        });

    if (tx.verificationAuditEvent) {
      await tx.verificationAuditEvent.create({
        data: {
          verificationCaseId: verificationCase.id,
          actorUserId: params.actorUserId,
          action: VerificationAuditAction.SUBMITTED,
          notes: 'Buyer onboarding profile submitted for verification review.',
        },
      });
    }
  }

  private assertRequiredFields(
    fields: Record<string, string | null | undefined>,
    contextLabel: string,
  ): void {
    const missing = Object.entries(fields)
      .filter(([, value]) => typeof value !== 'string' || value.trim().length === 0)
      .map(([key]) => key);

    if (missing.length > 0) {
      throw new BadRequestException(
        `Missing required ${contextLabel} fields: ${missing.join(', ')}.`,
      );
    }
  }
}
