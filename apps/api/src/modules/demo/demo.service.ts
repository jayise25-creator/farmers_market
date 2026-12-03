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
  DemoHumanVerifyProduceDto,
  DemoPlaceBidDto,
  DemoVerificationDecisionDto,
  DemoWhatsAppSendDto,
} from './demo.dto';
import {
  type AnonymousBidEntry,
  type DemoWhatsAppLocale,
  type WhatsAppActionButton,
  buildAiRejectedMediaReply,
  buildAiVerifiedPendingHumanReply,
  buildAnonymousBidAndAiAdvisorReply,
  buildAskBidDurationReply,
  buildAskCropReply,
  buildAskFarmerPublishConfirmationReply,
  buildAskMediaReply,
  buildAskPriceReply,
  buildAskQtyReply,
  buildBidDecisionReply,
  buildInvalidNumberReply,
  buildListingCreatedReply,
  buildLocaleChangedReply,
  buildMissingMediaUploadReply,
  formatInr,
  getMediaSuitabilityGuidance,
  normalizeDemoLocale,
  parseAnonymousBids,
  recomputeAiBestChoice,
  resolveAnonymousBuyerMeta,
} from './demo-whatsapp.helper';
import {
  getGeminiEngineStatus,
  testGeminiConnection,
  verifyCropMediaWithGemini,
} from './gemini-crop-verifier';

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
        draftReservePrice: conversation.draftReservePrice,
        draftDurationHours: conversation.draftDurationHours,
        draftMediaType: conversation.draftMediaType,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
      messages: conversation.messages,
      listings,
      aiEngineStatus: getGeminiEngineStatus(),
    };
  }

  async configureAndTestGeminiKey(apiKey?: string) {
    this.assertDemoEnabled();
    return testGeminiConnection(apiKey);
  }

  async humanVerifyProduceListing(
    listingId: string,
    dto: DemoHumanVerifyProduceDto,
  ) {
    this.assertDemoEnabled();
    await this.ensureWhatsAppSeeded();

    await this.prisma.$transaction(async (tx) => {
      const listing = await tx.demoProduceListing.findUnique({
        where: { id: listingId },
      });
      if (!listing) {
        throw new NotFoundException('Produce listing not found.');
      }

      const convo = await tx.whatsAppConversation.findUniqueOrThrow({
        where: { phoneNumber: DEMO_FARMER_PHONE },
      });
      const locale = normalizeDemoLocale(convo.preferredLocale);

      if (dto.decision === 'REJECT') {
        await tx.demoProduceListing.update({
          where: { id: listing.id },
          data: {
            humanVerificationStatus: 'REJECTED',
            humanVerifierName: 'Ananya Deshmukh (Quality & KYC Inspector)',
            humanVerifiedAt: new Date(),
            status: DemoProduceListingStatus.FARMER_REJECTED,
          },
        });
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_MEDIA,
            draftCrop: listing.cropName,
            draftQtyKg: listing.quantityKg,
            draftReservePrice: listing.reservePricePerKg,
            draftDurationHours: listing.biddingDurationHours,
          },
        });
        const rejectedReply = buildAiRejectedMediaReply(locale, {
          cropName: listing.cropName,
          detectedItem: 'Rejected by Human Quality Inspector',
          rejectionReason:
            dto.inspectorNotes ??
            `The uploaded photo/video does not clearly show raw harvested ${listing.cropName}. Please upload a clear crop photo or 20s video.`,
        });
        await this.appendOutbound(
          tx,
          convo.id,
          rejectedReply.text,
          rejectedReply.buttons,
        );
        return;
      }

      const updated = await tx.demoProduceListing.update({
        where: { id: listing.id },
        data: {
          humanVerificationStatus: 'VERIFIED',
          humanVerifierName: 'Ananya Deshmukh (Quality & KYC Inspector)',
          humanVerifiedAt: new Date(),
          status: DemoProduceListingStatus.AWAITING_FARMER_CONFIRMATION,
        },
      });

      await tx.whatsAppConversation.update({
        where: { id: convo.id },
        data: { state: WhatsAppConversationState.ASK_FINAL_CONFIRMATION },
      });

      const confirmPrompt = buildAskFarmerPublishConfirmationReply(locale, {
        listingId: updated.id,
        cropName: updated.cropName,
        quantityKg: updated.quantityKg,
        reservePricePerKg: updated.reservePricePerKg,
        biddingDurationHours: updated.biddingDurationHours,
        aiConfidenceScore: updated.aiConfidenceScore,
        humanVerifierName:
          updated.humanVerifierName ?? 'Ananya Deshmukh (Quality & KYC Inspector)',
      });

      await this.appendOutbound(
        tx,
        convo.id,
        confirmPrompt.text,
        confirmPrompt.buttons,
      );
    });

    return this.getWhatsAppState();
  }

  async sendWhatsAppMessage(dto: DemoWhatsAppSendDto) {
    this.assertDemoEnabled();
    await this.ensureWhatsAppSeeded();

    const hasUploadedMedia = Boolean(
      dto.mediaBase64 && dto.mediaBase64.trim().length > 0,
    );

    const existingConvo = hasUploadedMedia
      ? await this.prisma.whatsAppConversation.findUnique({
          where: { phoneNumber: DEMO_FARMER_PHONE },
        })
      : null;

    const preVerifiedMedia = hasUploadedMedia
      ? await verifyCropMediaWithGemini({
          cropName: existingConvo?.draftCrop ?? 'Byadgi Dry Red Chilli (Grade A)',
          mediaType: dto.mediaMimeType?.startsWith('video/') ? 'VIDEO' : 'PHOTO',
          mediaBase64: dto.mediaBase64,
          mediaMimeType: dto.mediaMimeType,
          mediaFileName: dto.mediaFileName,
          mediaVisualStats: dto.mediaVisualStats,
        })
      : null;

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

      if (!rawText && !rawAction) {
        if (dto.locale) {
          const reply = buildLocaleChangedReply(activeLocale);
          await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        }
        return;
      }

      const inboundLabel =
        rawText ||
        this.humanizeActionLabel(rawAction, activeLocale, hasUploadedMedia);

      await tx.whatsAppMessage.create({
        data: {
          conversationId: convo.id,
          direction: WhatsAppMessageDirection.INBOUND,
          text: inboundLabel,
        },
      });

      // 1. Handle Human Inspector Approve / Reject trigger from WhatsApp shortcut
      if (
        rawAction.startsWith('HUMAN_VERIFY_LOT:') ||
        rawAction.startsWith('HUMAN_REJECT_LOT:')
      ) {
        const isReject = rawAction.startsWith('HUMAN_REJECT_LOT:');
        const targetId = rawAction.split(':')[1];
        const listing = targetId
          ? await tx.demoProduceListing.findUnique({ where: { id: targetId } })
          : await tx.demoProduceListing.findFirst({
              where: {
                status: DemoProduceListingStatus.PENDING_AI_AND_HUMAN_VERIFICATION,
              },
              orderBy: { createdAt: 'desc' },
            });

        if (listing) {
          if (isReject) {
            await tx.demoProduceListing.update({
              where: { id: listing.id },
              data: {
                humanVerificationStatus: 'REJECTED',
                humanVerifierName: 'Ananya Deshmukh (Quality & KYC Inspector)',
                humanVerifiedAt: new Date(),
                status: DemoProduceListingStatus.FARMER_REJECTED,
              },
            });
            await tx.whatsAppConversation.update({
              where: { id: convo.id },
              data: {
                state: WhatsAppConversationState.ASK_MEDIA,
                draftCrop: listing.cropName,
                draftQtyKg: listing.quantityKg,
                draftReservePrice: listing.reservePricePerKg,
                draftDurationHours: listing.biddingDurationHours,
              },
            });
            const rejectedReply = buildAiRejectedMediaReply(activeLocale, {
              cropName: listing.cropName,
              detectedItem: 'Rejected by Human Quality Inspector',
              rejectionReason: `The uploaded photo/video does not clearly show raw harvested ${listing.cropName}. Please upload a clear crop photo or 20s video.`,
            });
            await this.appendOutbound(
              tx,
              convo.id,
              rejectedReply.text,
              rejectedReply.buttons,
            );
            return;
          }

          const updated = await tx.demoProduceListing.update({
            where: { id: listing.id },
            data: {
              humanVerificationStatus: 'VERIFIED',
              humanVerifierName: 'Ananya Deshmukh (Quality & KYC Inspector)',
              humanVerifiedAt: new Date(),
              status: DemoProduceListingStatus.AWAITING_FARMER_CONFIRMATION,
            },
          });
          await tx.whatsAppConversation.update({
            where: { id: convo.id },
            data: { state: WhatsAppConversationState.ASK_FINAL_CONFIRMATION },
          });
          const confirmPrompt = buildAskFarmerPublishConfirmationReply(
            activeLocale,
            {
              listingId: updated.id,
              cropName: updated.cropName,
              quantityKg: updated.quantityKg,
              reservePricePerKg: updated.reservePricePerKg,
              biddingDurationHours: updated.biddingDurationHours,
              aiConfidenceScore: updated.aiConfidenceScore,
              humanVerifierName:
                updated.humanVerifierName ??
                'Ananya Deshmukh (Quality & KYC Inspector)',
            },
          );
          await this.appendOutbound(
            tx,
            convo.id,
            confirmPrompt.text,
            confirmPrompt.buttons,
          );
          return;
        }
      }

      // 2. Handle Farmer Pre-Listing Final Confirmation (CONFIRM_PUBLISH / CANCEL_PUBLISH)
      if (
        rawAction.startsWith('CONFIRM_PUBLISH:') ||
        rawAction.startsWith('CANCEL_PUBLISH:')
      ) {
        const isConfirm = rawAction.startsWith('CONFIRM_PUBLISH:');
        const targetId = rawAction.split(':')[1];
        const listing = targetId
          ? await tx.demoProduceListing.findUnique({ where: { id: targetId } })
          : await tx.demoProduceListing.findFirst({
              where: {
                status: DemoProduceListingStatus.AWAITING_FARMER_CONFIRMATION,
              },
              orderBy: { createdAt: 'desc' },
            });

        if (!listing) {
          await this.appendOutbound(
            tx,
            convo.id,
            'No lot is currently waiting for pre-listing confirmation.',
          );
          return;
        }

        if (!isConfirm) {
          await tx.demoProduceListing.update({
            where: { id: listing.id },
            data: {
              farmerConfirmedListing: false,
              status: DemoProduceListingStatus.WITHDRAWN_SELL_ELSEWHERE,
            },
          });
          await tx.whatsAppConversation.update({
            where: { id: convo.id },
            data: { state: WhatsAppConversationState.IDLE },
          });
          await this.appendOutbound(
            tx,
            convo.id,
            `🛑 Listing cancelled by Farmer before publication (*${listing.cropName}*). Your harvest was NOT published and you retain 100% freedom.`,
            [
              {
                label: '🌾 Start New Guided Crop Listing',
                action: 'START_GUIDED_LISTING',
              },
            ],
          );
          return;
        }

        const endsAt = new Date(
          Date.now() + listing.biddingDurationHours * 60 * 60 * 1000,
        );
        const published = await tx.demoProduceListing.update({
          where: { id: listing.id },
          data: {
            farmerConfirmedListing: true,
            status: DemoProduceListingStatus.OPEN_FOR_BIDS,
            biddingEndsAt: endsAt,
          },
        });
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: { state: WhatsAppConversationState.IDLE },
        });
        const reply = buildListingCreatedReply(
          activeLocale,
          published.cropName,
          published.quantityKg,
          published.reservePricePerKg,
          published.biddingDurationHours,
          published.id,
        );
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      // 3. Handle ACCEPT_BID, REJECT_BID, or WITHDRAW_SELL_ELSEWHERE (Close Bidding Early & Choose One Buyer or No One)
      if (
        rawAction.startsWith('ACCEPT_BID') ||
        rawAction.startsWith('REJECT_BID') ||
        rawAction.startsWith('WITHDRAW_SELL_ELSEWHERE')
      ) {
        await this.handleFarmerDecisionAction(
          tx,
          convo.id,
          activeLocale,
          rawAction,
        );
        return;
      }

      // 4. Handle Guided Listing Start or Quick-List preset
      const lowerText = rawText.toLowerCase();
      if (
        rawAction === 'START_GUIDED_LISTING' ||
        rawAction === 'QUICK_LIST_CHILLI' ||
        lowerText === 'namaste' ||
        lowerText === 'hi' ||
        lowerText === 'hello' ||
        lowerText === 'start'
      ) {
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_CROP,
            draftCrop: null,
            draftQtyKg: null,
            draftReservePrice: null,
            draftDurationHours: null,
            draftMediaType: null,
          },
        });
        const reply = buildAskCropReply(activeLocale);
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      // 5. Handle Check Bids / Anonymous Bid Comparison
      if (
        rawAction === 'CHECK_BIDS' ||
        rawAction.startsWith('COMPARE_BIDS') ||
        lowerText.includes('check my bids') ||
        lowerText === 'bids'
      ) {
        await this.handleCheckBidsSummary(tx, convo.id, activeLocale);
        return;
      }

      // 6. Handle explicit step buttons (SELECT_CROP, SELECT_QTY, SELECT_PRICE, SET_DURATION, UPLOAD_MEDIA)
      if (rawAction.startsWith('SELECT_CROP:') || convo.state === WhatsAppConversationState.ASK_CROP) {
        const cropName = rawAction.startsWith('SELECT_CROP:')
          ? rawAction.slice('SELECT_CROP:'.length)
          : rawText;
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_QTY,
            draftCrop: cropName,
          },
        });
        const reply = buildAskQtyReply(activeLocale, cropName);
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      if (rawAction.startsWith('SELECT_QTY:') || convo.state === WhatsAppConversationState.ASK_QTY) {
        const qtyInput = rawAction.startsWith('SELECT_QTY:')
          ? rawAction.slice('SELECT_QTY:'.length)
          : rawText;
        const parsedQty = this.parsePositiveInt(qtyInput);
        if (!parsedQty) {
          await this.appendOutbound(
            tx,
            convo.id,
            buildInvalidNumberReply(activeLocale, 'kg'),
          );
          return;
        }
        const cropName = convo.draftCrop ?? 'Fresh Produce Lot';
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_PRICE,
            draftQtyKg: parsedQty,
          },
        });
        const reply = buildAskPriceReply(activeLocale, cropName, parsedQty);
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      if (rawAction.startsWith('SELECT_PRICE:') || convo.state === WhatsAppConversationState.ASK_PRICE) {
        const priceInput = rawAction.startsWith('SELECT_PRICE:')
          ? rawAction.slice('SELECT_PRICE:'.length)
          : rawText;
        const parsedPrice = this.parsePositiveInt(priceInput);
        if (!parsedPrice) {
          await this.appendOutbound(
            tx,
            convo.id,
            buildInvalidNumberReply(activeLocale, '₹/kg'),
          );
          return;
        }
        const cropName = convo.draftCrop ?? 'Fresh Produce Lot';
        const qtyKg = convo.draftQtyKg ?? 1500;
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_BID_DURATION,
            draftReservePrice: parsedPrice,
          },
        });
        const reply = buildAskBidDurationReply(
          activeLocale,
          cropName,
          qtyKg,
          parsedPrice,
        );
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      if (
        rawAction.startsWith('SET_DURATION:') ||
        convo.state === WhatsAppConversationState.ASK_BID_DURATION
      ) {
        const durationInput = rawAction.startsWith('SET_DURATION:')
          ? rawAction.slice('SET_DURATION:'.length)
          : rawText;
        const parsedHours = this.parsePositiveInt(durationInput);
        if (!parsedHours) {
          await this.appendOutbound(
            tx,
            convo.id,
            buildInvalidNumberReply(activeLocale, 'hours (e.g. 2, 6, 12, 24)'),
          );
          return;
        }
        const cropName = convo.draftCrop ?? 'Fresh Produce Lot';
        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.ASK_MEDIA,
            draftDurationHours: parsedHours,
          },
        });
        const reply = buildAskMediaReply(activeLocale, cropName, parsedHours);
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      if (
        rawAction.startsWith('UPLOAD_MEDIA:') ||
        convo.state === WhatsAppConversationState.ASK_MEDIA ||
        hasUploadedMedia
      ) {
        const cropName = convo.draftCrop ?? 'Byadgi Dry Red Chilli (Grade A)';

        // Strict Check: Cannot proceed if the farmer did not attach a photo or video file!
        if (!hasUploadedMedia) {
          await tx.whatsAppConversation.update({
            where: { id: convo.id },
            data: {
              state: WhatsAppConversationState.ASK_MEDIA,
              draftCrop: cropName,
            },
          });
          const missingReply = buildMissingMediaUploadReply(
            activeLocale,
            cropName,
          );
          await this.appendOutbound(
            tx,
            convo.id,
            missingReply.text,
            missingReply.buttons,
          );
          return;
        }

        const mediaType = rawAction.startsWith('UPLOAD_MEDIA:')
          ? rawAction.slice('UPLOAD_MEDIA:'.length)
          : dto.mediaMimeType?.startsWith('image/') ||
              lowerText.includes('photo')
            ? 'PHOTO'
            : 'VIDEO_AND_PHOTO';
        const qtyKg = convo.draftQtyKg ?? 1500;
        const reservePrice = convo.draftReservePrice ?? 180;
        const durationHours = convo.draftDurationHours ?? 6;
        const guidance = getMediaSuitabilityGuidance(cropName);

        if (preVerifiedMedia && !preVerifiedMedia.isApproved) {
          await tx.whatsAppConversation.update({
            where: { id: convo.id },
            data: {
              state: WhatsAppConversationState.ASK_MEDIA,
              draftCrop: cropName,
            },
          });
          const rejectedReply = buildAiRejectedMediaReply(activeLocale, {
            cropName,
            detectedItem: preVerifiedMedia.detectedItem,
            rejectionReason:
              preVerifiedMedia.rejectionReason ??
              preVerifiedMedia.aiQualitySummary,
          });
          await this.appendOutbound(
            tx,
            convo.id,
            rejectedReply.text,
            rejectedReply.buttons,
          );
          return;
        }

        const aiScore =
          preVerifiedMedia?.confidenceScore ?? guidance.confidenceScore;
        const aiSummary =
          preVerifiedMedia?.aiQualitySummary ?? guidance.aiQualitySummary;

        const createdLot = await tx.demoProduceListing.create({
          data: {
            farmerPhone: convo.phoneNumber,
            farmerName: convo.farmerName,
            cropName,
            quantityKg: qtyKg,
            reservePricePerKg: reservePrice,
            location: 'Haveri, Karnataka',
            status:
              DemoProduceListingStatus.PENDING_AI_AND_HUMAN_VERIFICATION,
            biddingDurationHours: durationHours,
            biddingEndsAt: new Date(
              Date.now() + durationHours * 60 * 60 * 1000,
            ),
            mediaType,
            mediaSuitabilityNote: guidance.suitabilityNote,
            mediaUrl: dto.mediaBase64!.trim(),
            aiVerificationStatus: 'VERIFIED',
            aiConfidenceScore: aiScore,
            aiQualitySummary: aiSummary,
            humanVerificationStatus: 'PENDING',
            humanVerifierName: null,
            humanVerifiedAt: null,
            farmerConfirmedListing: false,
            anonymousBidsJson: JSON.stringify([]),
          },
        });

        await tx.whatsAppConversation.update({
          where: { id: convo.id },
          data: {
            state: WhatsAppConversationState.AWAITING_VERIFICATION,
            draftCrop: null,
            draftQtyKg: null,
            draftReservePrice: null,
            draftDurationHours: null,
            draftMediaType: null,
          },
        });

        const reply = buildAiVerifiedPendingHumanReply(activeLocale, {
          listingId: createdLot.id,
          cropName: createdLot.cropName,
          quantityKg: createdLot.quantityKg,
          reservePricePerKg: createdLot.reservePricePerKg,
          biddingDurationHours: createdLot.biddingDurationHours,
          mediaType: createdLot.mediaType,
          aiConfidenceScore: createdLot.aiConfidenceScore,
          aiQualitySummary:
            createdLot.aiQualitySummary ?? guidance.aiQualitySummary,
        });
        await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
        return;
      }

      // Fallback from IDLE/AWAITING: treat typed text as a new crop name to start Step 1->2
      await tx.whatsAppConversation.update({
        where: { id: convo.id },
        data: {
          state: WhatsAppConversationState.ASK_QTY,
          draftCrop: rawText,
          draftQtyKg: null,
          draftReservePrice: null,
          draftDurationHours: null,
        },
      });
      const reply = buildAskQtyReply(activeLocale, rawText);
      await this.appendOutbound(tx, convo.id, reply.text, reply.buttons);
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

    const buyerMeta = resolveAnonymousBuyerMeta(dto.bidderName.trim());
    const deliveryMode = dto.deliveryMode ?? buyerMeta.defaultDeliveryMode;
    const transportCostPerKg = deliveryMode === 'FARM_GATE_PICKUP' ? 0 : 4;
    const pickupTerms =
      deliveryMode === 'FARM_GATE_PICKUP'
        ? 'Farm-Gate Pickup (₹0 farmer transport cost)'
        : 'Mandi Hub Delivery (₹4/kg transport & hamali cost)';

    const grossAmount = listing.quantityKg * dto.bidPerKg;
    const commissionAmount = Math.round(grossAmount * 0.015);
    const transportDeduction = listing.quantityKg * transportCostPerKg;
    const netFarmerPayout =
      grossAmount - commissionAmount - transportDeduction;
    const netEffectivePerKg =
      Math.round((netFarmerPayout / listing.quantityKg) * 100) / 100;

    const existingBids = parseAnonymousBids(listing.anonymousBidsJson).filter(
      (b) => b.anonymousBuyerCode !== buyerMeta.code,
    );

    const newBidEntry: AnonymousBidEntry = {
      bidId: `bid-${Date.now()}`,
      anonymousBuyerCode: buyerMeta.code,
      realBuyerName: dto.bidderName.trim(),
      buyerRating: buyerMeta.rating,
      deliveryMode,
      pickupTerms,
      distanceKm: buyerMeta.distanceKm,
      bidPerKg: dto.bidPerKg,
      transportCostPerKg,
      grossAmount,
      commissionAmount,
      transportDeduction,
      netFarmerPayout,
      netEffectivePerKg,
      paymentSpeed: 'Instant T+0 Weighbridge Escrow',
      isAiBestChoice: false,
      aiRecommendationReason: '',
      createdAt: new Date().toISOString(),
    };

    const allBids = recomputeAiBestChoice(
      [...existingBids, newBidEntry],
      listing.quantityKg,
    );
    const bestBid = allBids.find((b) => b.isAiBestChoice) ?? newBidEntry;
    const latestWithAi =
      allBids.find((b) => b.bidId === newBidEntry.bidId) ?? newBidEntry;

    const updatedListing = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.demoProduceListing.update({
        where: { id: listing.id },
        data: {
          status: DemoProduceListingStatus.BID_RECEIVED,
          highestBidPerKg: Math.max(...allBids.map((b) => b.bidPerKg)),
          highestBidderName: `${bestBid.anonymousBuyerCode} (Best Net Payout)`,
          anonymousBidsJson: JSON.stringify(allBids),
        },
      });

      const convo = await tx.whatsAppConversation.update({
        where: { phoneNumber: DEMO_FARMER_PHONE },
        data: { state: WhatsAppConversationState.AWAITING_DECISION },
      });

      const activeLocale = normalizeDemoLocale(convo.preferredLocale);
      const notification = buildAnonymousBidAndAiAdvisorReply(activeLocale, {
        listingId: updated.id,
        cropName: updated.cropName,
        quantityKg: updated.quantityKg,
        biddingDurationHours: updated.biddingDurationHours,
        latestBid: latestWithAi,
        allBids,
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
    const parts = rawAction.split(':');
    const actionType = parts[0];
    const targetListingId = parts[1];
    const selectedBuyerCode = parts.slice(2).join(':') || undefined;

    const listing = targetListingId
      ? await tx.demoProduceListing.findUnique({
          where: { id: targetListingId },
        })
      : await tx.demoProduceListing.findFirst({
          where: {
            status: {
              in: [
                DemoProduceListingStatus.BID_RECEIVED,
                DemoProduceListingStatus.OPEN_FOR_BIDS,
              ],
            },
          },
          orderBy: { updatedAt: 'desc' },
        });

    if (!listing) {
      await this.appendOutbound(
        tx,
        conversationId,
        'No active produce lot found for this decision.',
      );
      return;
    }

    if (actionType === 'WITHDRAW_SELL_ELSEWHERE') {
      await tx.demoProduceListing.update({
        where: { id: listing.id },
        data: {
          status: DemoProduceListingStatus.WITHDRAWN_SELL_ELSEWHERE,
          biddingEndsAt: new Date(),
          acceptedAnonymousCode: null,
        },
      });
      await tx.whatsAppConversation.update({
        where: { id: conversationId },
        data: { state: WhatsAppConversationState.IDLE },
      });
      const text = buildBidDecisionReply(
        locale,
        'WITHDRAWN_SELL_ELSEWHERE',
        { cropName: listing.cropName },
      );
      await this.appendOutbound(tx, conversationId, text, [
        {
          label: '🌾 Start New Guided Crop Listing',
          action: 'START_GUIDED_LISTING',
        },
        { label: '📊 View My Lots', action: 'CHECK_BIDS' },
      ]);
      return;
    }

    if (actionType === 'REJECT_BID') {
      await tx.demoProduceListing.update({
        where: { id: listing.id },
        data: { status: DemoProduceListingStatus.FARMER_REJECTED },
      });
      await tx.whatsAppConversation.update({
        where: { id: conversationId },
        data: { state: WhatsAppConversationState.IDLE },
      });
      const text = buildBidDecisionReply(locale, 'REJECTED', {
        cropName: listing.cropName,
      });
      await this.appendOutbound(tx, conversationId, text, [
        { label: '📊 View My Lots', action: 'CHECK_BIDS' },
      ]);
      return;
    }

    // ACCEPT_BID (closes bidding early and selects the chosen anonymous buyer)
    const bids = parseAnonymousBids(listing.anonymousBidsJson);
    const chosenBid =
      (selectedBuyerCode
        ? bids.find((b) => b.anonymousBuyerCode === selectedBuyerCode)
        : undefined) ??
      bids.find((b) => b.isAiBestChoice) ??
      bids[0];

    const finalCode =
      chosenBid?.anonymousBuyerCode ??
      selectedBuyerCode ??
      'Verified Buyer #B-209';
    const finalBidPerKg =
      chosenBid?.bidPerKg ?? listing.highestBidPerKg ?? listing.reservePricePerKg;
    const finalNetPayout =
      chosenBid?.netFarmerPayout ??
      Math.round(listing.quantityKg * finalBidPerKg * 0.985);

    await tx.demoProduceListing.update({
      where: { id: listing.id },
      data: {
        status: DemoProduceListingStatus.FARMER_ACCEPTED,
        acceptedAnonymousCode: finalCode,
        highestBidPerKg: finalBidPerKg,
        highestBidderName: finalCode,
        biddingEndsAt: new Date(),
      },
    });

    await tx.whatsAppConversation.update({
      where: { id: conversationId },
      data: { state: WhatsAppConversationState.IDLE },
    });

    const text = buildBidDecisionReply(locale, 'ACCEPTED', {
      cropName: listing.cropName,
      anonymousBuyerCode: finalCode,
      bidPerKg: finalBidPerKg,
      netFarmerPayout: finalNetPayout,
    });

    await this.appendOutbound(tx, conversationId, text, [
      { label: '📊 View My Active Lots', action: 'CHECK_BIDS' },
      {
        label: '🌾 List Another Crop Lot',
        action: 'START_GUIDED_LISTING',
      },
    ]);
  }

  private async handleCheckBidsSummary(
    tx: Prisma.TransactionClient,
    conversationId: string,
    locale: DemoWhatsAppLocale,
  ): Promise<void> {
    const lots = await tx.demoProduceListing.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    const buttons: WhatsAppActionButton[] = [];
    const lines = lots.map((lot) => {
      const bids = parseAnonymousBids(lot.anonymousBidsJson);
      const bestBid = bids.find((b) => b.isAiBestChoice) ?? bids[0];
      if (
        (lot.status === DemoProduceListingStatus.BID_RECEIVED ||
          lot.status === DemoProduceListingStatus.OPEN_FOR_BIDS) &&
        bestBid
      ) {
        buttons.push({
          label: `⭐ Accept AI Best Choice on ${lot.cropName.split(' ')[0]}: ${bestBid.anonymousBuyerCode} (Net ${formatInr(bestBid.netFarmerPayout)})`,
          action: `ACCEPT_BID:${lot.id}:${bestBid.anonymousBuyerCode}`,
        });
        buttons.push({
          label: `🚪 Close ${lot.cropName.split(' ')[0]} Early & Sell Elsewhere (Choose No One)`,
          action: `WITHDRAW_SELL_ELSEWHERE:${lot.id}`,
        });
      }
      const bidSummary = bestBid
        ? `${bids.length} Anonymous Bid(s) • ⭐ AI Best Choice: *${bestBid.anonymousBuyerCode}* → Net In-Hand *${formatInr(bestBid.netFarmerPayout)}* (₹${bestBid.netEffectivePerKg}/kg after all costs)`
        : lot.status ===
            DemoProduceListingStatus.PENDING_AI_AND_HUMAN_VERIFICATION
          ? '🤖 AI Verified • ⏳ Waiting for Human Inspector'
          : lot.status === DemoProduceListingStatus.AWAITING_FARMER_CONFIRMATION
            ? '✅ AI + Human Verified • Waiting for Your Confirmation to List'
            : 'No bids yet';
      return `• *${lot.cropName}* (${lot.quantityKg} kg • ${lot.biddingDurationHours}h window) — ${lot.status.replace(/_/g, ' ')}\n  ${bidSummary}`;
    });

    buttons.push({
      label: '🌾 Start New Guided Crop Listing',
      action: 'START_GUIDED_LISTING',
    });

    const header =
      locale === 'hi'
        ? '📊 *आपकी फसलों की गुप्त बोलियां और AI शुद्ध-आय तुलना:*'
        : locale === 'kn'
          ? '📊 *ನಿಮ್ಮ ಬೆಳೆಗಳ ಅನಾಮಧೇಯ ಬಿಡ್‌ಗಳು ಮತ್ತು AI ನಿವ್ವಳ ಆದಾಯ ಹೋಲಿಕೆ:*'
          : '📊 *Your Lots — Anonymous Bids & AI Net-Payout Comparison:*';

    await this.appendOutbound(
      tx,
      conversationId,
      `${header}\n\n${lines.join('\n\n')}`,
      buttons.slice(0, 5),
    );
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
        buttonsJson:
          buttons && buttons.length > 0 ? JSON.stringify(buttons) : null,
      },
    });
  }

  private humanizeActionLabel(
    action: string,
    locale: DemoWhatsAppLocale,
    hasUploadedMedia = false,
  ): string {
    if (action.startsWith('SELECT_CROP:')) {
      return `🌾 Crop: ${action.slice('SELECT_CROP:'.length)}`;
    }
    if (action.startsWith('SELECT_QTY:')) {
      return `📦 Quantity: ${action.slice('SELECT_QTY:'.length)} kg`;
    }
    if (action.startsWith('SELECT_PRICE:')) {
      return `💰 Reserve Price: ₹${action.slice('SELECT_PRICE:'.length)}/kg`;
    }
    if (action.startsWith('SET_DURATION:')) {
      return `⏱️ Set Bidding Time Window: ${action.slice('SET_DURATION:'.length)} Hours`;
    }
    if (action.startsWith('UPLOAD_MEDIA:')) {
      if (!hasUploadedMedia) {
        return '⚠️ Selected media option without attaching a photo or video file';
      }
      const m = action.slice('UPLOAD_MEDIA:'.length);
      return m === 'PHOTO'
        ? '📸 Attached & Uploaded Crop Photo from Device'
        : '🎥 Attached & Uploaded Crop Video/Photo from Device';
    }
    if (action.startsWith('HUMAN_VERIFY_LOT:')) {
      return '👩‍🔬 Human Quality Inspector Approved Crop Photo/Video';
    }
    if (action.startsWith('HUMAN_REJECT_LOT:')) {
      return '❌ Human Quality Inspector Rejected Photo (Requested Real Crop Photo)';
    }
    if (action.startsWith('CONFIRM_PUBLISH:')) {
      return '✅ I Confirm — Publish My Verified Lot Live for Bidding';
    }
    if (action.startsWith('CANCEL_PUBLISH:')) {
      return '❌ Cancel — Do Not Publish Listing';
    }
    if (action.startsWith('ACCEPT_BID')) {
      const parts = action.split(':');
      const buyerCode = parts.slice(2).join(':') || 'Anonymous Buyer';
      return locale === 'hi'
        ? `✅ बोली बंद करें और ${buyerCode} को चुनें`
        : locale === 'kn'
          ? `✅ ಬಿಡ್ಡಿಂಗ್ ಮುಚ್ಚಿ ಮತ್ತು ${buyerCode} ಆಯ್ಕೆಮಾಡಿ`
          : `✅ Close Bidding & Accept ${buyerCode}`;
    }
    if (action.startsWith('WITHDRAW_SELL_ELSEWHERE')) {
      return '🚪 Close Bidding Early & Choose No One (Sell Elsewhere — ₹0 Penalty)';
    }
    if (action.startsWith('REJECT_BID')) {
      return '❌ Decline Offer';
    }
    if (action === 'START_GUIDED_LISTING' || action === 'QUICK_LIST_CHILLI') {
      return '🌾 Start New Guided Crop Listing';
    }
    if (action === 'CHECK_BIDS') {
      return '📊 View Anonymous Bids & AI Best Choice';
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
