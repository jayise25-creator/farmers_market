import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  MarketListingStatus,
  VerificationSubmissionStatus,
  VerificationSubjectType,
  VerificationType,
} from '@prisma/client';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../../database/prisma.service';
import { AuthGuard } from '../auth/auth.guard';
import { AuthRequest } from '../auth/auth.types';
import { SecurityAuditService } from '../auth/security-audit.service';
import { normalizeDemoLocale } from '../demo/demo-whatsapp.helper';
import { MetaWhatsAppClient } from '../whatsapp/meta-whatsapp.client';
import { toStoredPhone, toWhatsAppDigits } from '../whatsapp/whatsapp-format';

class SendAdminChatDto {
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  phoneNumber!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  farmerName?: string;

  @IsOptional()
  @IsIn(['en', 'hi', 'kn'])
  locale?: 'en' | 'hi' | 'kn';
}

class AdminListingActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

@Controller('admin/control')
@UseGuards(AuthGuard)
export class AdminControlController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsappClient: MetaWhatsAppClient,
    private readonly audit: SecurityAuditService,
  ) {}

  private assertOperatorOrAdmin(request: AuthRequest): void {
    const roles = request.auth?.roles ?? [];
    if (
      !roles.includes('PLATFORM_ADMINISTRATOR') &&
      !roles.includes('VERIFICATION_OFFICER')
    ) {
      throw new ForbiddenException(
        'Administrator or Verification Officer role required.',
      );
    }
  }

  @Get('overview')
  async getOverview(@Req() request: AuthRequest) {
    this.assertOperatorOrAdmin(request);

    if (typeof this.prisma.marketListing?.updateMany === 'function') {
      await this.prisma.marketListing.updateMany({
        where: {
          status: MarketListingStatus.LIVE_FOR_BIDS,
          biddingEndsAt: { lte: new Date() },
        },
        data: {
          status: MarketListingStatus.EXPIRED,
          closedReason: 'BIDDING_WINDOW_EXPIRED',
        },
      });
    }

    const [
      totalUsers,
      activeFarmers,
      verifiedBuyers,
      totalListings,
      liveLots,
      pendingCropReviews,
      pendingKycCount,
      supportCallbacksPending,
      totalConversations,
      totalMessages,
      usersRaw,
      listingsRaw,
      ordersRaw,
      rolesRaw,
      whatsappStatus,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.farmerProfile.count(),
      this.prisma.buyerProfile.count({ where: { eligibilityStatus: 'ELIGIBLE' } }),
      this.prisma.marketListing.count(),
      this.prisma.marketListing.count({
        where: { status: MarketListingStatus.LIVE_FOR_BIDS },
      }),
      this.prisma.marketListing.count({
        where: { status: MarketListingStatus.PENDING_INSPECTOR_REVIEW },
      }),
      this.prisma.verificationCase.count({
        where: {
          submissionStatus: {
            in: [
              VerificationSubmissionStatus.PENDING,
              VerificationSubmissionStatus.UNDER_REVIEW,
            ],
          },
          NOT: { type: VerificationType.MOBILE },
        },
      }),
      this.prisma.verificationCase.count({
        where: {
          type: VerificationType.MOBILE,
          subjectType: VerificationSubjectType.FARMER,
          submissionStatus: {
            in: [
              VerificationSubmissionStatus.PENDING,
              VerificationSubmissionStatus.UNDER_REVIEW,
            ],
          },
        },
      }),
      this.prisma.whatsAppConversation.count(),
      this.prisma.whatsAppMessage.count(),
      this.prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          roles: { include: { role: true } },
          farmerProfile: true,
          buyerProfile: true,
        },
      }),
      this.prisma.marketListing.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 60,
        include: { bids: true, order: true },
      }),
      this.prisma.marketOrder.findMany({
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      this.prisma.role.findMany({
        orderBy: { code: 'asc' },
        select: { code: true, description: true },
      }),
      this.whatsappClient.getStatusAsync(),
    ]);

    const totalGrossVolumeInr = ordersRaw.reduce(
      (sum, o) => sum + o.grossAmount,
      0,
    );

    return {
      kpis: {
        totalUsers,
        activeFarmers,
        verifiedBuyers,
        totalListings,
        liveLots,
        pendingCropReviews,
        lockedOrders: ordersRaw.length,
        totalGrossVolumeInr,
        pendingKycCount,
        supportCallbacksPending,
        totalConversations,
        totalMessages,
      },
      users: usersRaw.map((u) => ({
        id: u.id,
        phoneNumber: u.phoneNumber,
        email: u.email,
        displayName: u.displayName ?? 'User',
        status: u.status,
        roles: u.roles.map((r) => r.role.code),
        farmerOnboardingStatus: u.farmerProfile?.onboardingStatus ?? null,
        buyerEligibilityStatus: u.buyerProfile?.eligibilityStatus ?? null,
        buyerType: u.buyerProfile?.buyerType ?? null,
        createdAt: u.createdAt,
      })),
      listings: listingsRaw.map((l) => {
        const sortedBids = [...l.bids].sort(
          (a, b) => b.netFarmerPayout - a.netFarmerPayout,
        );
        return {
          id: l.id,
          cropName: l.cropName,
          quantityKg: l.quantityKg,
          reservePricePerKg: l.reservePricePerKg,
          farmerName: l.farmerName,
          farmerPhone: l.farmerPhone,
          location: l.location,
          sourceChannel: l.sourceChannel,
          status: l.status,
          verifiedGrade: l.verifiedGrade,
          aiGrade: l.aiGrade,
          bidCount: l.bids.length,
          topBidPerKg: sortedBids[0]?.amountPerKg ?? null,
          orderAmountInr: l.order?.grossAmount ?? null,
          createdAt: l.createdAt,
          updatedAt: l.updatedAt,
        };
      }),
      orders: ordersRaw,
      rolesAvailable: rolesRaw,
      whatsappStatus,
    };
  }

  @Get('chats')
  async getAllChats(
    @Req() request: AuthRequest,
    @Query('search') search?: string,
    @Query('filter') filter?: 'ALL' | 'ONBOARDING' | 'SUPPORT' | 'LISTING',
  ) {
    this.assertOperatorOrAdmin(request);

    const [conversations, drafts, users, openCases] = await Promise.all([
      this.prisma.whatsAppConversation.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 200,
        include: {
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 100,
          },
        },
      }),
      this.prisma.marketListingDraft.findMany({
        select: {
          phoneNumber: true,
          farmerUserId: true,
          step: true,
          cropName: true,
          location: true,
          preferredLocale: true,
        },
      }),
      this.prisma.user.findMany({
        where: { farmerProfile: { isNot: null } },
        select: {
          id: true,
          phoneNumber: true,
          displayName: true,
          farmerProfile: { select: { onboardingStatus: true } },
        },
      }),
      this.prisma.verificationCase.findMany({
        where: {
          subjectType: VerificationSubjectType.FARMER,
          submissionStatus: {
            in: [
              VerificationSubmissionStatus.PENDING,
              VerificationSubmissionStatus.UNDER_REVIEW,
              VerificationSubmissionStatus.MORE_INFO_REQUESTED,
            ],
          },
        },
        select: {
          id: true,
          type: true,
          subjectUserId: true,
          submissionStatus: true,
        },
      }),
    ]);

    const draftByDigits = new Map<string, (typeof drafts)[number]>();
    for (const d of drafts) {
      const k = toWhatsAppDigits(d.phoneNumber) || d.phoneNumber;
      if (!draftByDigits.has(k)) draftByDigits.set(k, d);
    }

    const userByDigits = new Map<string, (typeof users)[number]>();
    for (const u of users) {
      const k = toWhatsAppDigits(u.phoneNumber) || u.phoneNumber;
      if (!userByDigits.has(k)) userByDigits.set(k, u);
    }

    // Group conversations strictly by normalized canonical phone digits so every
    // unique farmer phone number appears as exactly ONE tab/thread.
    const groupedByDigits = new Map<
      string,
      {
        canonicalPhone: string;
        ids: string[];
        farmerNameCandidates: string[];
        preferredLocale: string;
        state: (typeof conversations)[number]['state'];
        draftCrop: string | null;
        updatedAt: Date;
        messages: (typeof conversations)[number]['messages'];
      }
    >();

    for (const convo of conversations) {
      const digits = toWhatsAppDigits(convo.phoneNumber) || convo.phoneNumber;
      const canonicalPhone = digits ? toStoredPhone(digits) : convo.phoneNumber;
      const existing = groupedByDigits.get(digits);
      if (!existing) {
        groupedByDigits.set(digits, {
          canonicalPhone,
          ids: [convo.id],
          farmerNameCandidates: [convo.farmerName],
          preferredLocale: convo.preferredLocale,
          state: convo.state,
          draftCrop: convo.draftCrop,
          updatedAt: convo.updatedAt,
          messages: [...convo.messages],
        });
      } else {
        existing.ids.push(convo.id);
        existing.farmerNameCandidates.push(convo.farmerName);
        if (convo.updatedAt > existing.updatedAt) {
          existing.updatedAt = convo.updatedAt;
          existing.preferredLocale = convo.preferredLocale;
          existing.state = convo.state;
          existing.draftCrop = convo.draftCrop ?? existing.draftCrop;
        }
        existing.messages.push(...convo.messages);
      }
    }

    const q = search?.trim().toLowerCase() ?? '';
    const enriched = Array.from(groupedByDigits.entries())
      .map(([digits, group]) => {
        const draft = draftByDigits.get(digits);
        const user = userByDigits.get(digits);
        const userCases = user
          ? openCases.filter((c) => c.subjectUserId === user.id)
          : [];
        const hasPendingSupport =
          Boolean(draft?.step?.startsWith('SUPPORT:')) ||
          userCases.some((c) => c.type === VerificationType.MOBILE);
        const onboardingStatus =
          user?.farmerProfile?.onboardingStatus ?? 'NOT_STARTED';
        const step = draft?.step ?? 'ASK_CROP';

        const seenMsgIds = new Set<string>();
        const orderedMessages = [...group.messages]
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .filter((m) => {
            if (seenMsgIds.has(m.id)) return false;
            seenMsgIds.add(m.id);
            return true;
          });

        const bestFarmerName =
          (user?.displayName && user.displayName.toLowerCase() !== 'farmer'
            ? user.displayName
            : undefined) ??
          group.farmerNameCandidates.find(
            (n) => Boolean(n?.trim()) && n.trim().toLowerCase() !== 'farmer',
          ) ??
          user?.displayName ??
          group.farmerNameCandidates[0] ??
          'Farmer';

        const latestMsgAt = orderedMessages[orderedMessages.length - 1]?.createdAt;
        const effectiveUpdatedAt =
          latestMsgAt && latestMsgAt > group.updatedAt
            ? latestMsgAt
            : group.updatedAt;

        return {
          id: group.ids[0]!,
          phoneNumber: group.canonicalPhone,
          farmerName: bestFarmerName,
          preferredLocale: draft?.preferredLocale || group.preferredLocale,
          state: group.state,
          onboardingStatus,
          currentStep: step,
          location: draft?.location ?? null,
          draftCrop: draft?.cropName ?? group.draftCrop,
          hasPendingSupport,
          openSupportCount: userCases.filter(
            (c) => c.type === VerificationType.MOBILE,
          ).length,
          openVerificationCount: userCases.filter(
            (c) => c.type !== VerificationType.MOBILE,
          ).length,
          updatedAt: effectiveUpdatedAt,
          messages: orderedMessages,
        };
      })
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .filter((c) => {
        if (filter === 'SUPPORT' && !c.hasPendingSupport) return false;
        if (filter === 'ONBOARDING' && c.onboardingStatus === 'COMPLETE') {
          return false;
        }
        if (filter === 'LISTING' && !c.draftCrop && !c.currentStep.startsWith('ASK_')) {
          return false;
        }
        if (!q) return true;
        return (
          c.farmerName.toLowerCase().includes(q) ||
          c.phoneNumber.toLowerCase().includes(q) ||
          (c.location ?? '').toLowerCase().includes(q) ||
          c.messages.some((m) => m.text.toLowerCase().includes(q))
        );
      });

    return {
      total: enriched.length,
      chats: enriched,
      whatsappStatus: await this.whatsappClient.getStatusAsync(),
    };
  }

  @Post('chats/send')
  @HttpCode(HttpStatus.OK)
  async sendAdminChatReply(
    @Body() body: SendAdminChatDto,
    @Req() request: AuthRequest & { requestId?: string },
  ) {
    this.assertOperatorOrAdmin(request);
    const storedPhone = toStoredPhone(toWhatsAppDigits(body.phoneNumber));
    const locale = normalizeDemoLocale(body.locale ?? 'en');
    const result = await this.whatsappClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName: body.farmerName?.trim() || undefined,
      text: body.text.trim(),
      locale,
    });

    const convo = await this.prisma.whatsAppConversation.findUnique({
      where: { phoneNumber: storedPhone },
      select: { id: true },
    });

    await this.audit.record({
      actorUserId: request.auth!.userId,
      action: 'ADMIN_WHATSAPP_MESSAGE_SENT',
      targetType: 'WhatsAppConversation',
      ...(convo?.id ? { targetId: convo.id } : {}),
      reason: `Sent to ${storedPhone}`,
      requestId: request.requestId,
      outcome: 'SUCCESS',
    });

    return {
      toPhone: storedPhone,
      ...result,
    };
  }

  @Post('listings/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  async moderateWithdrawListing(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AdminListingActionDto,
    @Req() request: AuthRequest & { requestId?: string },
  ) {
    this.assertOperatorOrAdmin(request);
    const reason =
      body.reason?.trim() || 'Withdrawn by Platform Administrator.';

    const updated = await this.prisma.marketListing.update({
      where: { id },
      data: {
        status: MarketListingStatus.WITHDRAWN_SELL_ELSEWHERE,
        inspectorNotes: reason,
      },
    });

    await this.audit.record({
      actorUserId: request.auth!.userId,
      action: 'ADMIN_LISTING_WITHDRAWN',
      targetType: 'MarketListing',
      targetId: id,
      requestId: request.requestId,
      reason,
      outcome: 'SUCCESS',
    });

    return updated;
  }
}
