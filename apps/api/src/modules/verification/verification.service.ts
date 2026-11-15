import { Injectable, NotFoundException } from '@nestjs/common';
import {
  BuyerEligibilityStatus,
  BuyerType,
  Prisma,
  VerificationAuditAction,
  VerificationStatus,
  VerificationSubjectType,
  VerificationSubmissionStatus,
  VerificationType,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AddVerificationDocumentDto,
  ListVerificationCasesQueryDto,
  RecordVerificationDecisionDto,
} from './verification.dto';

const CASE_INCLUDE = {
  buyerProfile: true,
  organisationProfile: true,
  documents: { orderBy: { createdAt: 'desc' as const } },
  auditEvents: { orderBy: { createdAt: 'desc' as const } },
} satisfies Prisma.VerificationCaseInclude;

export type VerificationCaseDetail = Prisma.VerificationCaseGetPayload<{
  include: typeof CASE_INCLUDE;
}>;

export interface VerificationQueueSummary {
  pendingReview: number;
  moreInfoRequested: number;
  approvedToday: number;
  rejected: number;
}

export interface VerificationCasesListResult {
  items: VerificationCaseDetail[];
  summary: VerificationQueueSummary;
}

@Injectable()
export class VerificationService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyCase(actorUserId: string): Promise<VerificationCaseDetail> {
    return this.prisma.$transaction(async (tx) => {
      return this.ensureBuyerVerificationCase(tx, actorUserId);
    });
  }

  async addDocumentToMyCase(
    actorUserId: string,
    dto: AddVerificationDocumentDto,
  ): Promise<VerificationCaseDetail> {
    return this.prisma.$transaction(async (tx) => {
      const activeCase = await this.ensureBuyerVerificationCase(tx, actorUserId);

      const trimmedNumber = dto.documentNumber.trim();
      const trimmedFileName = dto.fileName.trim();
      const resolvedUrl =
        dto.fileUrl && dto.fileUrl.trim().length > 0
          ? dto.fileUrl.trim()
          : `/uploads/kyc/${encodeURIComponent(trimmedFileName)}`;

      await tx.verificationDocument.create({
        data: {
          verificationCaseId: activeCase.id,
          documentType: dto.documentType,
          documentNumber: trimmedNumber,
          fileName: trimmedFileName,
          fileUrl: resolvedUrl,
          status: VerificationSubmissionStatus.PENDING,
        },
      });

      if (
        activeCase.submissionStatus === VerificationSubmissionStatus.MORE_INFO_REQUESTED ||
        activeCase.submissionStatus === VerificationSubmissionStatus.REJECTED
      ) {
        await tx.verificationCase.update({
          where: { id: activeCase.id },
          data: {
            status: VerificationStatus.PENDING,
            submissionStatus: VerificationSubmissionStatus.PENDING,
          },
        });

        if (
          activeCase.buyerProfileId &&
          activeCase.buyerProfile?.eligibilityStatus === BuyerEligibilityStatus.INELIGIBLE
        ) {
          await tx.buyerProfile.update({
            where: { id: activeCase.buyerProfileId },
            data: { eligibilityStatus: BuyerEligibilityStatus.PENDING },
          });
        }
      }

      await tx.verificationAuditEvent.create({
        data: {
          verificationCaseId: activeCase.id,
          actorUserId,
          action: VerificationAuditAction.DOCUMENT_ADDED,
          notes: `Uploaded ${dto.documentType} (${trimmedNumber})`,
        },
      });

      return tx.verificationCase.findUniqueOrThrow({
        where: { id: activeCase.id },
        include: CASE_INCLUDE,
      });
    });
  }

  async listCases(query: ListVerificationCasesQueryDto): Promise<VerificationCasesListResult> {
    const baseWhere: Prisma.VerificationCaseWhereInput = {
      OR: [
        { subjectType: { not: null } },
        { type: VerificationType.BUYER_ELIGIBILITY },
      ],
    };

    const filteredWhere: Prisma.VerificationCaseWhereInput = {
      ...baseWhere,
      ...(query.status ? { submissionStatus: query.status } : {}),
      ...(query.subjectType ? { subjectType: query.subjectType } : {}),
    };

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [items, pendingReview, moreInfoRequested, approvedToday, rejected] =
      await Promise.all([
        this.prisma.verificationCase.findMany({
          where: filteredWhere,
          include: CASE_INCLUDE,
          orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
        }),
        this.prisma.verificationCase.count({
          where: {
            ...baseWhere,
            submissionStatus: {
              in: [
                VerificationSubmissionStatus.PENDING,
                VerificationSubmissionStatus.UNDER_REVIEW,
              ],
            },
          },
        }),
        this.prisma.verificationCase.count({
          where: {
            ...baseWhere,
            submissionStatus: VerificationSubmissionStatus.MORE_INFO_REQUESTED,
          },
        }),
        this.prisma.verificationCase.count({
          where: {
            ...baseWhere,
            submissionStatus: VerificationSubmissionStatus.APPROVED,
            reviewedAt: { gte: startOfToday },
          },
        }),
        this.prisma.verificationCase.count({
          where: {
            ...baseWhere,
            submissionStatus: VerificationSubmissionStatus.REJECTED,
          },
        }),
      ]);

    return {
      items,
      summary: {
        pendingReview,
        moreInfoRequested,
        approvedToday,
        rejected,
      },
    };
  }

  async getCaseById(caseId: string): Promise<VerificationCaseDetail> {
    const found = await this.prisma.verificationCase.findUnique({
      where: { id: caseId },
      include: CASE_INCLUDE,
    });

    if (!found) {
      throw new NotFoundException('Verification case not found.');
    }

    return found;
  }

  async recordDecision(
    caseId: string,
    dto: RecordVerificationDecisionDto,
    actorUserId?: string | null,
  ): Promise<VerificationCaseDetail> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.verificationCase.findUnique({
        where: { id: caseId },
      });

      if (!existing) {
        throw new NotFoundException('Verification case not found.');
      }

      const decisionConfig = this.mapDecision(dto.decision);
      const cleanNotes = dto.notes?.trim() || null;

      await tx.verificationCase.update({
        where: { id: caseId },
        data: {
          status: decisionConfig.caseStatus,
          submissionStatus: decisionConfig.submissionStatus,
          assignedOfficerId: actorUserId ?? existing.assignedOfficerId,
          officerNotes: cleanNotes,
          reviewNotes: cleanNotes,
          decisionReason: cleanNotes,
          reviewedAt: new Date(),
        },
      });

      await tx.verificationDocument.updateMany({
        where: { verificationCaseId: caseId },
        data: { status: decisionConfig.documentStatus },
      });

      if (existing.buyerProfileId) {
        await tx.buyerProfile.update({
          where: { id: existing.buyerProfileId },
          data: { eligibilityStatus: decisionConfig.eligibilityStatus },
        });
      }

      await tx.verificationAuditEvent.create({
        data: {
          verificationCaseId: caseId,
          actorUserId: actorUserId ?? null,
          action: decisionConfig.auditAction,
          notes: cleanNotes ?? `Decision recorded: ${dto.decision}`,
        },
      });

      return tx.verificationCase.findUniqueOrThrow({
        where: { id: caseId },
        include: CASE_INCLUDE,
      });
    });
  }

  private mapDecision(decision: RecordVerificationDecisionDto['decision']) {
    switch (decision) {
      case 'APPROVED':
        return {
          caseStatus: VerificationStatus.APPROVED,
          submissionStatus: VerificationSubmissionStatus.APPROVED,
          documentStatus: VerificationSubmissionStatus.APPROVED,
          eligibilityStatus: BuyerEligibilityStatus.ELIGIBLE,
          auditAction: VerificationAuditAction.APPROVED,
        };
      case 'REJECTED':
        return {
          caseStatus: VerificationStatus.REJECTED,
          submissionStatus: VerificationSubmissionStatus.REJECTED,
          documentStatus: VerificationSubmissionStatus.REJECTED,
          eligibilityStatus: BuyerEligibilityStatus.INELIGIBLE,
          auditAction: VerificationAuditAction.REJECTED,
        };
      case 'MORE_INFO_REQUESTED':
        return {
          caseStatus: VerificationStatus.MORE_INFO_REQUESTED,
          submissionStatus: VerificationSubmissionStatus.MORE_INFO_REQUESTED,
          documentStatus: VerificationSubmissionStatus.MORE_INFO_REQUESTED,
          eligibilityStatus: BuyerEligibilityStatus.PENDING,
          auditAction: VerificationAuditAction.MORE_INFO_REQUESTED,
        };
    }
  }

  private async ensureBuyerVerificationCase(
    tx: Prisma.TransactionClient,
    actorUserId: string,
  ): Promise<VerificationCaseDetail> {
    let buyerProfile = await tx.buyerProfile.findUnique({
      where: { userId: actorUserId },
    });

    if (!buyerProfile) {
      buyerProfile = await tx.buyerProfile.create({
        data: { userId: actorUserId },
      });
    }

    const existing = await tx.verificationCase.findFirst({
      where: {
        OR: [
          { buyerProfileId: buyerProfile.id },
          { subjectUserId: actorUserId, type: VerificationType.BUYER_ELIGIBILITY },
        ],
      },
      include: CASE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });

    if (existing) {
      return existing;
    }

    const organisationProfile =
      buyerProfile.buyerType === BuyerType.ORGANISATION && buyerProfile.organisationId
        ? await tx.organisationProfile.findUnique({
            where: { organisationId: buyerProfile.organisationId },
          })
        : null;

    const subjectType =
      buyerProfile.buyerType === BuyerType.ORGANISATION
        ? VerificationSubjectType.BUYER_ORGANISATION
        : VerificationSubjectType.BUYER_INDIVIDUAL;

    const created = await tx.verificationCase.create({
      data: {
        type: VerificationType.BUYER_ELIGIBILITY,
        subjectType,
        buyerProfileId: buyerProfile.id,
        organisationProfileId: organisationProfile?.id ?? null,
        subjectUserId: actorUserId,
        submittedByUserId: actorUserId,
        status: VerificationStatus.PENDING,
        submissionStatus: VerificationSubmissionStatus.PENDING,
        submittedAt: buyerProfile.submittedAt ?? new Date(),
      },
    });

    await tx.verificationAuditEvent.create({
      data: {
        verificationCaseId: created.id,
        actorUserId,
        action: VerificationAuditAction.SUBMITTED,
        notes: 'Verification case initialized for buyer KYC review.',
      },
    });

    return tx.verificationCase.findUniqueOrThrow({
      where: { id: created.id },
      include: CASE_INCLUDE,
    });
  }
}
