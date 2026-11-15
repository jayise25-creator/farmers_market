import { Injectable, NotFoundException } from '@nestjs/common';
import {
  BuyerEligibilityStatus,
  DemoProduceListingStatus,
  Prisma,
  VerificationAuditAction,
  VerificationStatus,
  VerificationSubjectType,
  VerificationSubmissionStatus,
  VerificationType,
  WhatsAppConversationState,
  WhatsAppMessageDirection,
} from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { AuthCryptoService } from '../auth/auth-crypto.service';
import {
  DEMO_PERSONAS,
  type DemoPersonaKey,
  seedSystemAndDemoData,
} from './demo-seed.util';
import {
  DemoPlaceBidDto,
  DemoVerificationDecisionDto,
  DemoWhatsAppSendDto,
} from './demo.dto';
import {
  type DemoWhatsAppLocale,
  type WhatsAppActionButton,
  buildAskCropReply,
  buildAskPriceReply,
  buildAskQtyReply,
  buildBidDecisionReply,
  buildBidNotificationReply,
  buildInvalidNumberReply,
  buildListingCreatedReply,
  buildLocaleChangedReply,
  normalizeDemoLocale,
} from './demo-whatsapp.helper';

const DEMO_FARMER_PHONE = '+91 98450 12345';

const CASE_INCLUDE = {
  buyerProfile: true,
  organisationProfile: true,
  documents: { orderBy: { createdAt: 'desc' as const } },
  auditEvents: { orderBy: { createdAt: 'desc' as const } },
} satisfies Prisma.VerificationCaseInclude;

const STATUS_SORT_ORDER: Record<VerificationSubmissionStatus, number> = {
  PENDING: 0,
  UNDER_REVIEW: 1,
  MORE_INFO_REQUESTED: 2,
  APPROVED: 3,
  REJECTED: 4,
};

export interface DemoSwitchResult {
  tokens: {
    accessToken: string;
    refreshToken: string;
    sessionId: string;
  };
  persona: DemoPersonaKey;
  displayName: string;
  email: string;
  redirectPath: string;
}

@Injectable()
export class DemoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly crypto: AuthCryptoService,
  ) {}

  async switchPersona(persona: DemoPersonaKey): Promise<DemoSwitchResult> {
    this.assertDemoEnabled();

    const meta = DEMO_PERSONAS[persona];
    let user = await this.prisma.user.findUnique({
      where: { phoneNumber: meta.phoneNumber },
    });

    if (!user) {
      await seedSystemAndDemoData(this.prisma);
      user = await this.prisma.user.findUniqueOrThrow({
        where: { phoneNumber: meta.phoneNumber },
      });
    }

    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlSeconds * 1000);
    const tokens = await this.prisma.$transaction(async (tx) => {
      const session = await tx.authSession.create({
        data: {
          userId: user.id,
          expiresAt,
          deviceName: 'Presentation Demo Switcher',
        },
      });
      const secret = this.crypto.randomToken();
      const refreshRecord = await tx.refreshTokenRecord.create({
        data: {
          sessionId: session.id,
          expiresAt,
          tokenHash: await this.crypto.hashSecret(secret),
        },
      });

      return {
        accessToken: this.crypto.signAccessToken({
          sub: user.id,
          sid: session.id,
          sv: user.securityVersion,
          jti: this.crypto.randomToken(16),
        }),
        refreshToken: `rt.${refreshRecord.id}.${secret}`,
        sessionId: session.id,
      };
    });

    return {
      tokens,
      persona: meta.key,
      displayName: user.displayName ?? meta.displayName,
      email: user.email ?? meta.email,
      redirectPath: meta.redirectPath,
    };
  }

  async resetDemoData(): Promise<{ reset: true; timestamp: string }> {
    this.assertDemoEnabled();
    await seedSystemAndDemoData(this.prisma);
    return {
      reset: true,
      timestamp: new Date().toISOString(),
    };
  }

  async listVerificationCases(filters?: {
    status?: VerificationSubmissionStatus;
    subjectType?: VerificationSubjectType;
  }) {
    this.assertDemoEnabled();
    await this.ensureDemoSeeded();

    const baseWhere: Prisma.VerificationCaseWhereInput = {
      OR: [
        { subjectType: { not: null } },
        { type: VerificationType.BUYER_ELIGIBILITY },
      ],
    };

    const filteredWhere: Prisma.VerificationCaseWhereInput = {
      ...baseWhere,
      ...(filters?.status ? { submissionStatus: filters.status } : {}),
      ...(filters?.subjectType ? { subjectType: filters.subjectType } : {}),
    };

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [rawItems, pendingReview, moreInfoRequested, approvedToday, rejected] =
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

    const items = [...rawItems].sort((a, b) => {
      const rankDiff =
        STATUS_SORT_ORDER[a.submissionStatus] - STATUS_SORT_ORDER[b.submissionStatus];
      if (rankDiff !== 0) return rankDiff;
      return b.submittedAt.getTime() - a.submittedAt.getTime();
    });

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

  async decideVerificationCase(
    caseId: string,
    dto: DemoVerificationDecisionDto,
    actorUserId?: string | null,
  ) {
    this.assertDemoEnabled();

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.verificationCase.findUnique({
        where: { id: caseId },
      });

      if (!existing) {
        throw new NotFoundException('Verification case not found.');
      }

      const cleanNotes =
        dto.officerNotes?.trim() || dto.notes?.trim() || null;

      const decisionConfig = this.mapVerificationDecision(dto.decision);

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

  async getWhatsAppState() {
    this.assertDemoEnabled();
    await this.ensureWhatsAppSeeded();

    const [conversation, listings] = await Promise.all([
      this.prisma.whatsAppConversation.findUniqueOrThrow({
        where: { phoneNumber: DEMO_FARMER_PHONE },
        include: {
          messages: { orderBy: { createdAt: 'asc' } },
        },
      }),
      this.prisma.demoProduceListing.findMany({
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      conversation: {
        id: conversation.id,
        phoneNumber: conversation.phoneNumber,
        farmerName: conversation.farmerName,
        preferredLocale: normalizeDemoLocale(conversation.preferredLocale),
        state: conversation.state,
        draftCrop: conversation.draftCrop,
        draftQtyKg: conversation.draftQtyKg,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
      messages: conversation.messages,
      listings,
    };
  }

  async sendWhatsAppMessage(dto: DemoWhatsAppSendDto) {
    this.assertDemoEnabled();
    await this.ensureWhatsAppSeeded();

    await this.prisma.$transaction(async (tx) => {
      const convo = await tx.whatsAppConversation.findUniqueOrThrow({
        where: { phoneNumber: DEMO_FARMER_PHONE },
      });

      const activeLocale: DemoWhatsAppLocale = dto.locale
        ? normalizeDemoLocale(dto.locale)
        : normalizeDemoLocale(convo.preferredLocale);

      if (dto.locale && dto.locale !== convo.preferredLocale) {
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: { preferredLocale: activeLocale },
        });
      }

      const rawText = dto.text?.trim() ?? '';
      const rawAction = dto.buttonAction?.trim() ?? '';

      // Pure language switcher update with no inbound message text/action
      if (!rawText && !rawAction) {
        if (dto.locale) {
          const reply = buildLocaleChangedReply(activeLocale);
          await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        }
        return;
      }

      const inboundLabel =
        rawText || this.humanizeActionLabel(rawAction, activeLocale);

      await tx.whatsAppMessage.create({
        data: {
          conversationId: convo.id,
          direction: WhatsAppMessageDirection.INBOUND,
          text: inboundLabel,
        },
      });

      // 1. Handle ACCEPT_BID or REJECT_BID action (button click or explicit text command)
      if (
        rawAction.startsWith('ACCEPT_BID') ||
        rawAction.startsWith('REJECT_BID')
      ) {
        await this.handleFarmerDecisionAction(
          tx,
          convo.id,
          activeLocale,
          rawAction,
        );
        return;
      }

      // 2. Handle Quick-List preset
      const lowerText = rawText.toLowerCase();
      if (
        rawAction === 'QUICK_LIST_CHILLI' ||
        lowerText.includes('quick-list') ||
        lowerText.includes('list byadgi chilli')
      ) {
        await tx.demoProduceListing.create({
          data: {
            farmerPhone: convo.phoneNumber,
            farmerName: convo.farmerName,
            cropName: 'Byadgi Chilli (Fresh Harvest Lot)',
            quantityKg: 1500,
            reservePricePerKg: 180,
            location: 'Haveri, Karnataka',
            status: DemoProduceListingStatus.OPEN_FOR_BIDS,
          },
        });
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.IDLE,
            draftCrop: null,
            draftQtyKg: null,
          },
        });
        const reply = buildListingCreatedReply(
          activeLocale,
          'Byadgi Chilli (Fresh Harvest Lot)',
          1500,
          180,
        );
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      // 3. Handle Check Bids status shortcut
      if (
        rawAction === 'CHECK_BIDS' ||
        lowerText.includes('check my bids') ||
        lowerText === 'bids'
      ) {
        await this.handleCheckBidsSummary(tx, convo.id, activeLocale);
        return;
      }

      // 4. Multi-step conversational state machine
      if (
        convo.state === WhatsAppConversationState.IDLE ||
        convo.state === WhatsAppConversationState.AWAITING_DECISION
      ) {
        const isGreeting =
          lowerText === 'namaste' ||
          lowerText === 'hi' ||
          lowerText === 'hello' ||
          lowerText === 'start' ||
          lowerText.includes('namaste') ||
          lowerText.includes('start listing');

        if (isGreeting) {
          await tx.whatsAppConversation.update({
            where: { id: convo.id },
            data: {
              state: WhatsAppConversationState.ASK_CROP,
              draftCrop: null,
              draftQtyKg: null,
            },
          });
          await this.appendOutbound(
            tx,
            convo.id,
            buildAskCropReply(activeLocale),
          );
          return;
        }

        // Direct crop name typed right away from IDLE -> smoothly advance to ASK_QTY
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_QTY,
            draftCrop: rawText,
            draftQtyKg: null,
          },
        });
        await this.appendOutbound(
          tx,
          convo.id,
          buildAskQtyReply(activeLocale, rawText),
        );
        return;
      }

      if (convo.state === WhatsAppConversationState.ASK_CROP) {
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_QTY,
            draftCrop: rawText,
          },
        });
        await this.appendOutbound(
          tx,
          convo.id,
          buildAskQtyReply(activeLocale, rawText),
        );
        return;
      }

      if (convo.state === WhatsAppConversationState.ASK_QTY) {
        const parsedQty = this.parsePositiveInt(rawText);
        if (!parsedQty) {
          await this.appendOutbound(
            tx,
            convo.id,
            buildInvalidNumberReply(activeLocale, 'kg'),
          );
          return;
        }
        const cropName = convo.draftCrop ?? 'Fresh Produce';
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_PRICE,
            draftQtyKg: parsedQty,
          },
        });
        await this.appendOutbound(
          tx,
          convo.id,
          buildAskPriceReply(activeLocale, cropName, parsedQty),
        );
        return;
      }

      if (convo.state === WhatsAppConversationState.ASK_PRICE) {
        const parsedPrice = this.parsePositiveInt(rawText);
        if (!parsedPrice) {
          await this.appendOutbound(
            tx,
            convo.id,
            buildInvalidNumberReply(activeLocale, '₹/kg'),
          );
          return;
        }
        const cropName = convo.draftCrop ?? 'Fresh Produce';
        const qtyKg = convo.draftQtyKg ?? 1000;

        await tx.demoProduceListing.create({
          data: {
            farmerPhone: convo.phoneNumber,
            farmerName: convo.farmerName,
            cropName,
            quantityKg: qtyKg,
            reservePricePerKg: parsedPrice,
            location: 'Haveri, Karnataka',
            status: DemoProduceListingStatus.OPEN_FOR_BIDS,
          },
        });

        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.IDLE,
            draftCrop: null,
            draftQtyKg: null,
          },
        });

        const reply = buildListingCreatedReply(
          activeLocale,
          cropName,
          qtyKg,
          parsedPrice,
        );
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
      }
    });

    return this.getWhatsAppState();
  }

  async placeBid(dto: DemoPlaceBidDto) {
    this.assertDemoEnabled();
    await this.ensureWhatsAppSeeded();

    const listing = await this.prisma.demoProduceListing.findUnique({
      where: { id: dto.listingId },
    });

    if (!listing) {
      throw new NotFoundException('Produce listing not found.');
    }

    const grossAmount = listing.quantityKg * dto.bidPerKg;
    const commissionAmount = Math.round(grossAmount * 0.015);
    const netFarmerPayout = grossAmount - commissionAmount;

    const updatedListing = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.demoProduceListing.update({
        where: { id: listing.id },
        data: {
          status: DemoProduceListingStatus.BID_RECEIVED,
          highestBidPerKg: dto.bidPerKg,
          highestBidderName: dto.bidderName.trim(),
        },
      });

      const convo = await tx.whatsAppConversation.update({
        where: { phoneNumber: DEMO_FARMER_PHONE },
        data: { state: WhatsAppConversationState.AWAITING_DECISION },
      });

      const activeLocale = normalizeDemoLocale(convo.preferredLocale);
      const notification = buildBidNotificationReply(activeLocale, {
        listingId: updated.id,
        cropName: updated.cropName,
        quantityKg: updated.quantityKg,
        bidderName: dto.bidderName.trim(),
        bidPerKg: dto.bidPerKg,
        grossAmount,
        commissionAmount,
        netFarmerPayout,
      });

      await this.appendOutbound(
        tx,
        convo.id,
        notification.text,
        notification.buttons,
      );

      return updated;
    });

    const state = await this.getWhatsAppState();
    return {
      ...state,
      bidListing: updatedListing,
      breakdown: {
        grossAmount,
        commissionAmount,
        netFarmerPayout,
      },
    };
  }

  private async handleFarmerDecisionAction(
    tx: Prisma.TransactionClient,
    conversationId: string,
    locale: DemoWhatsAppLocale,
    rawAction: string,
  ): Promise<void> {
    const isAccept = rawAction.startsWith('ACCEPT_BID');
    const targetListingId = rawAction.includes(':')
      ? rawAction.split(':')[1]
      : undefined;

    const listing = targetListingId
      ? await tx.demoProduceListing.findUnique({ where: { id: targetListingId } })
      : await tx.demoProduceListing.findFirst({
          where: { status: DemoProduceListingStatus.BID_RECEIVED },
          orderBy: { updatedAt: 'desc' },
        });

    if (!listing || !listing.highestBidPerKg || !listing.highestBidderName) {
      await this.appendOutbound(
        tx,
        conversationId,
        'No pending bid offer is currently awaiting your decision. Ask a buyer on the right to place a live bid!',
      );
      return;
    }

    const nextStatus = isAccept
      ? DemoProduceListingStatus.FARMER_ACCEPTED
      : DemoProduceListingStatus.FARMER_REJECTED;

    await tx.demoProduceListing.update({
      where: { id: listing.id },
      data: { status: nextStatus },
    });

    await tx.whatsAppConversation.update({
      where: { id: conversationId },
      data: { state: WhatsAppConversationState.IDLE },
    });

    const gross = listing.quantityKg * listing.highestBidPerKg;
    const fee = Math.round(gross * 0.015);
    const net = gross - fee;

    const text = buildBidDecisionReply(locale, isAccept, {
      cropName: listing.cropName,
      bidderName: listing.highestBidderName,
      bidPerKg: listing.highestBidPerKg,
      netFarmerPayout: net,
    });

    await this.appendOutbound(tx, conversationId, text, [
      { label: '📊 Check My Active Lots', action: 'CHECK_BIDS' },
    ]);
  }

  private async handleCheckBidsSummary(
    tx: Prisma.TransactionClient,
    conversationId: string,
    locale: DemoWhatsAppLocale,
  ): Promise<void> {
    const lots = await tx.demoProduceListing.findMany({
      orderBy: { createdAt: 'desc' },
      take: 4,
    });

    const lines = lots.map((lot) => {
      const bidText = lot.highestBidPerKg
        ? `Best Bid ₹${lot.highestBidPerKg}/kg (${lot.highestBidderName})`
        : 'Awaiting bids';
      return `• ${lot.cropName} (${lot.quantityKg} kg) — ${lot.status.replace(/_/g, ' ')} • ${bidText}`;
    });

    const header =
      locale === 'hi'
        ? '📊 आपकी सक्रिय फसलों की स्थिति:'
        : locale === 'kn'
          ? '📊 ನಿಮ್ಮ ಸಕ್ರಿಯ ಬೆಳೆಗಳ ಸ್ಥಿತಿ:'
          : '📊 Active Marketplace Produce Lots:';

    await this.appendOutbound(tx, conversationId, `${header}\n\n${lines.join('\n')}`);
  }

  private async appendOutbound(
    tx: Prisma.TransactionClient,
    conversationId: string,
    text: string,
    buttons?: WhatsAppActionButton[],
  ): Promise<void> {
    await tx.whatsAppMessage.create({
      data: {
        conversationId,
        direction: WhatsAppMessageDirection.OUTBOUND,
        text,
        buttonsJson: buttons && buttons.length > 0 ? JSON.stringify(buttons) : null,
      },
    });
  }

  private humanizeActionLabel(
    action: string,
    locale: DemoWhatsAppLocale,
  ): string {
    if (action.startsWith('ACCEPT_BID')) {
      return locale === 'hi'
        ? '✅ प्रस्ताव स्वीकार करें'
        : locale === 'kn'
          ? '✅ ಆಫರ್ ಸ್ವೀಕರಿಸಿ'
          : '✅ Accept Offer';
    }
    if (action.startsWith('REJECT_BID')) {
      return locale === 'hi'
        ? '❌ अस्वीकार करें'
        : locale === 'kn'
          ? '❌ ತಿರಸ್ಕರಿಸಿ'
          : '❌ Reject Offer';
    }
    if (action === 'QUICK_LIST_CHILLI') {
      return '⚡ Quick-List: Byadgi Chilli (1,500 kg @ ₹180/kg)';
    }
    if (action === 'CHECK_BIDS') {
      return '📊 Check My Bids';
    }
    return action;
  }

  private parsePositiveInt(input: string): number | null {
    const digitsOnly = input.replace(/[^\d]/g, '');
    if (!digitsOnly) return null;
    const parsed = Number.parseInt(digitsOnly, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private mapVerificationDecision(
    decision: DemoVerificationDecisionDto['decision'],
  ) {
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

  private async ensureDemoSeeded(): Promise<void> {
    const count = await this.prisma.verificationCase.count();
    if (count === 0) {
      await seedSystemAndDemoData(this.prisma);
    }
  }

  private async ensureWhatsAppSeeded(): Promise<void> {
    const [convo, listingCount] = await Promise.all([
      this.prisma.whatsAppConversation.findUnique({
        where: { phoneNumber: DEMO_FARMER_PHONE },
      }),
      this.prisma.demoProduceListing.count(),
    ]);

    if (!convo || listingCount === 0) {
      await seedSystemAndDemoData(this.prisma);
    }
  }

  private assertDemoEnabled(): void {
    if (process.env.ENABLE_DEMO_MODE === 'false') {
      throw new NotFoundException('Demo endpoints are disabled.');
    }
  }
}
