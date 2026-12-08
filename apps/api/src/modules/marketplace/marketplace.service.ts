import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DeliveryMode,
  MarketChannel,
  MarketListing,
  MarketBid,
  MarketListingStatus,
  VerificationSubmissionStatus,
  VerificationSubjectType,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AiService,
  type CropPhotoAdvisoryResult,
  type SupportedFarmerLocale,
} from '../ai/ai.service';
import { DemoService } from '../demo/demo.service';
import {
  formatInr,
  normalizeDemoLocale,
  type DemoWhatsAppLocale,
} from '../demo/demo-whatsapp.helper';
import { MetaWhatsAppClient } from '../whatsapp/meta-whatsapp.client';
import { toStoredPhone, toWhatsAppDigits } from '../whatsapp/whatsapp-format';
import {
  buildFarmerSupportTicketDecisionWhatsAppReply,
  buildFarmerVerificationDecisionWhatsAppReply,
  buildInspectorApprovedWhatsAppReply,
  buildInspectorRejectedWhatsAppReply,
  buildNewAnonymousBidWhatsAppReply,
} from '../whatsapp/whatsapp-i18n';

export interface FarmerMaskedBid {
  id: string;
  aliasCode: string;
  buyerRating: string;
  distanceKm: number;
  amountPerKg: number;
  deliveryMode: DeliveryMode;
  pickupTerms: string;
  transportCostPerKg: number;
  grossAmount: number;
  commissionAmount: number;
  transportDeduction: number;
  netFarmerPayout: number;
  netEffectivePerKg: number;
  isBestChoice: boolean;
  recommendationReason: string;
  status: string;
  createdAt: Date;
}

export function computeRankedMaskedBids(
  bids: MarketBid[],
  quantityKg: number,
): FarmerMaskedBid[] {
  if (bids.length === 0) return [];
  const sorted = [...bids].sort((a, b) => b.netFarmerPayout - a.netFarmerPayout);
  const top = sorted[0]!;
  const runnerUp = sorted[1] ?? null;

  return sorted.map((bid, idx) => {
    const isBestChoice = idx === 0;
    const pickupTerms =
      bid.deliveryMode === 'FARM_GATE_PICKUP'
        ? 'Farm-Gate Pickup (₹0 farmer transport cost)'
        : 'Mandi Hub Delivery (₹4/kg transport & unloading cost)';

    let recommendationReason: string;
    if (isBestChoice) {
      const diff = runnerUp ? top.netFarmerPayout - runnerUp.netFarmerPayout : 0;
      recommendationReason =
        runnerUp && diff > 0
          ? `Best Net Payout: Gives you ${formatInr(diff)} MORE cash in hand (${formatInr(bid.netFarmerPayout)} net / ₹${bid.netEffectivePerKg}/kg) after 1.5% fee and ${
              bid.transportCostPerKg === 0
                ? '₹0 transport (Farm-Gate Pickup)'
                : `₹${bid.transportCostPerKg}/kg Hub Delivery`
            }.`
          : `Best Net Payout: Highest take-home cash (${formatInr(bid.netFarmerPayout)} net / ₹${bid.netEffectivePerKg}/kg) after all costs.`;
    } else {
      const behind = top.netFarmerPayout - bid.netFarmerPayout;
      recommendationReason =
        bid.transportDeduction > 0
          ? `Lower net take-home by ${formatInr(behind)} because Hub Delivery deducts ${formatInr(bid.transportDeduction)} (₹${bid.transportCostPerKg}/kg × ${quantityKg} kg) in transport.`
          : `Lower net take-home by ${formatInr(behind)} compared to ${top.aliasCode}.`;
    }

    // Strict Anonymity Invariant: NEVER include buyerUserId or real buyer name!
    return {
      id: bid.id,
      aliasCode: bid.aliasCode,
      buyerRating: bid.buyerRating,
      distanceKm: bid.distanceKm,
      amountPerKg: bid.amountPerKg,
      deliveryMode: bid.deliveryMode,
      pickupTerms,
      transportCostPerKg: bid.transportCostPerKg,
      grossAmount: bid.grossAmount,
      commissionAmount: bid.commissionAmount,
      transportDeduction: bid.transportDeduction,
      netFarmerPayout: bid.netFarmerPayout,
      netEffectivePerKg: bid.netEffectivePerKg,
      isBestChoice,
      recommendationReason,
      status: bid.status,
      createdAt: bid.createdAt,
    };
  });
}

@Injectable()
export class MarketplaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly whatsappClient: MetaWhatsAppClient,
    private readonly demoService: DemoService,
  ) {}

  private normalizeStoredPhone(raw: string): string {
    const digits = toWhatsAppDigits(raw);
    if (!digits) return raw.trim();
    return toStoredPhone(digits);
  }

  private async resolveFarmerLocale(rawPhone: string): Promise<DemoWhatsAppLocale> {
    const stored = this.normalizeStoredPhone(rawPhone);
    const [convo, draft] = await Promise.all([
      this.prisma.whatsAppConversation.findUnique({
        where: { phoneNumber: stored },
        select: { preferredLocale: true },
      }),
      this.prisma.marketListingDraft.findUnique({
        where: { phoneNumber: stored },
        select: { preferredLocale: true },
      }),
    ]);
    return normalizeDemoLocale(
      draft?.preferredLocale || convo?.preferredLocale || 'en',
    );
  }

  async expireOverdueListings(now = new Date()): Promise<void> {
    if (typeof this.prisma.marketListing?.updateMany !== 'function') {
      return;
    }
    await this.prisma.marketListing.updateMany({
      where: {
        status: MarketListingStatus.LIVE_FOR_BIDS,
        biddingEndsAt: { lte: now },
      },
      data: {
        status: MarketListingStatus.EXPIRED,
        closedReason: 'BIDDING_WINDOW_EXPIRED',
      },
    });
  }

  async getFarmerDashboard(userId: string) {
    await this.expireOverdueListings();
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { farmerProfile: true },
    });
    const phone = this.normalizeStoredPhone(user.phoneNumber);

    const [draft, rawListings, orders, waConvo] = await Promise.all([
      this.prisma.marketListingDraft.findUnique({
        where: { phoneNumber: phone },
      }),
      this.prisma.marketListing.findMany({
        where: {
          OR: [{ farmerUserId: userId }, { farmerPhone: phone }, { farmerPhone: user.phoneNumber }],
        },
        include: { bids: true, order: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.marketOrder.findMany({
        where: {
          OR: [{ farmerPhone: phone }, { farmerPhone: user.phoneNumber }],
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.whatsAppConversation.findFirst({
        where: {
          OR: [{ phoneNumber: phone }, { phoneNumber: user.phoneNumber }],
        },
        include: {
          messages: { orderBy: { createdAt: 'desc' }, take: 25 },
        },
      }),
    ]);

    const listings = rawListings.map((lot) => this.formatFarmerListing(lot));

    return {
      farmer: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        displayName: user.displayName ?? 'Farmer',
        preferredLocale: user.farmerProfile?.preferredLocale ?? 'en',
      },
      draft,
      listings,
      orders: orders.map((o) => ({
        id: o.id,
        listingId: o.listingId,
        aliasCode: o.aliasCode,
        cropName: o.cropName,
        quantityKg: o.quantityKg,
        pricePerKg: o.pricePerKg,
        deliveryMode: o.deliveryMode,
        grossAmount: o.grossAmount,
        commissionAmount: o.commissionAmount,
        transportDeduction: o.transportDeduction,
        netFarmerPayout: o.netFarmerPayout,
        status: o.status,
        createdAt: o.createdAt,
      })),
      whatsappStatus: this.whatsappClient.getStatus(),
      recentWhatsAppMessages: (waConvo?.messages ?? []).reverse(),
    };
  }

  formatFarmerListing(lot: MarketListing & { bids: MarketBid[] }) {
    const maskedBids = computeRankedMaskedBids(lot.bids, lot.quantityKg);
    return {
      id: lot.id,
      cropName: lot.cropName,
      quantityKg: lot.quantityKg,
      reservePricePerKg: lot.reservePricePerKg,
      location: lot.location,
      sourceChannel: lot.sourceChannel,
      biddingDurationHours: lot.biddingDurationHours,
      biddingEndsAt: lot.biddingEndsAt,
      mediaType: lot.mediaType,
      mediaUrl: lot.mediaUrl,
      mediaMimeType: lot.mediaMimeType,
      status: lot.status,
      aiAdvisory: {
        detectedCrop: lot.aiDetectedCrop,
        matchesSelectedCrop: lot.aiMatchesSelectedCrop,
        grade: lot.aiGrade,
        confidence: lot.aiConfidence,
        issues: this.safeParseArray(lot.aiIssuesJson),
        explanation: lot.aiExplanation,
        model: lot.aiModel,
      },
      inspectorReview: {
        status: lot.inspectorStatus,
        inspectorName: lot.inspectorName,
        inspectorNotes: lot.inspectorNotes,
        verifiedGrade: lot.verifiedGrade,
        inspectedAt: lot.inspectedAt,
      },
      farmerConfirmedAt: lot.farmerConfirmedAt,
      acceptedAliasCode: lot.acceptedAliasCode,
      closedReason: lot.closedReason,
      bids: maskedBids,
      bestBid: maskedBids[0] ?? null,
      createdAt: lot.createdAt,
      updatedAt: lot.updatedAt,
    };
  }

  async saveFarmerDraft(
    userId: string,
    input: {
      cropName?: string;
      quantityKg?: number;
      reservePricePerKg?: number;
      biddingDurationHours?: number;
      location?: string;
      preferredLocale?: 'en' | 'hi' | 'kn';
      step?: string;
    },
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const phone = this.normalizeStoredPhone(user.phoneNumber);

    return this.prisma.marketListingDraft.upsert({
      where: { phoneNumber: phone },
      update: {
        farmerUserId: user.id,
        farmerName: user.displayName ?? 'Farmer',
        channel: MarketChannel.WEB,
        ...(input.cropName !== undefined ? { cropName: input.cropName } : {}),
        ...(input.quantityKg !== undefined ? { quantityKg: input.quantityKg } : {}),
        ...(input.reservePricePerKg !== undefined
          ? { reservePricePerKg: input.reservePricePerKg }
          : {}),
        ...(input.biddingDurationHours !== undefined
          ? { biddingDurationHours: input.biddingDurationHours }
          : {}),
        ...(input.location ? { location: input.location } : {}),
        ...(input.preferredLocale ? { preferredLocale: input.preferredLocale } : {}),
        ...(input.step ? { step: input.step } : {}),
      },
      create: {
        farmerUserId: user.id,
        phoneNumber: phone,
        farmerName: user.displayName ?? 'Farmer',
        location: input.location ?? 'Haveri, Karnataka',
        preferredLocale: input.preferredLocale ?? 'en',
        channel: MarketChannel.WEB,
        step: input.step ?? 'ASK_CROP',
        cropName: input.cropName ?? null,
        quantityKg: input.quantityKg ?? null,
        reservePricePerKg: input.reservePricePerKg ?? null,
        biddingDurationHours: input.biddingDurationHours ?? null,
      },
    });
  }

  async createFarmerListing(params: {
    farmerUserId?: string;
    farmerPhone: string;
    farmerName: string;
    location: string;
    sourceChannel: MarketChannel;
    cropName: string;
    quantityKg: number;
    reservePricePerKg: number;
    biddingDurationHours: number;
    mediaBase64: string;
    mediaMimeType?: string;
    preferredLocale?: SupportedFarmerLocale;
    forceForwardToInspector?: boolean;
  }): Promise<{
    outcome: 'REUPLOAD_REQUESTED' | 'QUEUED_FOR_INSPECTOR';
    aiAdvisory: CropPhotoAdvisoryResult;
    listing?: ReturnType<MarketplaceService['formatFarmerListing']>;
  }> {
    if (!params.mediaBase64 || params.mediaBase64.trim().length < 20) {
      throw new BadRequestException(
        'A real crop photo or video must be attached before submitting.',
      );
    }

    const aiAdvisory = await this.ai.analyzeCropPhoto({
      cropName: params.cropName,
      mediaBase64: params.mediaBase64,
      mediaMimeType: params.mediaMimeType,
      preferredLocale: params.preferredLocale,
    });

    if (
      aiAdvisory.autoAction === 'REQUEST_REUPLOAD' &&
      !params.forceForwardToInspector
    ) {
      return {
        outcome: 'REUPLOAD_REQUESTED',
        aiAdvisory,
      };
    }

    const normalizedPhone = this.normalizeStoredPhone(params.farmerPhone);
    const mime = (params.mediaMimeType || 'image/jpeg').trim();
    const mediaType = mime.startsWith('video/') ? 'VIDEO' : 'PHOTO';

    const created = await this.prisma.marketListing.create({
      data: {
        farmerUserId: params.farmerUserId ?? null,
        farmerPhone: normalizedPhone,
        farmerName: params.farmerName,
        location: params.location || 'Karnataka',
        sourceChannel: params.sourceChannel,
        cropName: params.cropName,
        quantityKg: params.quantityKg,
        reservePricePerKg: params.reservePricePerKg,
        biddingDurationHours: params.biddingDurationHours,
        mediaType,
        mediaUrl: params.mediaBase64.startsWith('data:')
          ? params.mediaBase64.trim()
          : `data:${mime};base64,${params.mediaBase64.trim()}`,
        mediaMimeType: mime,
        status: MarketListingStatus.PENDING_INSPECTOR_REVIEW,
        aiDetectedCrop: aiAdvisory.detectedCrop,
        aiMatchesSelectedCrop: aiAdvisory.matchesSelectedCrop,
        aiGrade: aiAdvisory.grade,
        aiConfidence: aiAdvisory.confidence,
        aiIssuesJson: JSON.stringify(aiAdvisory.issues),
        aiExplanation: aiAdvisory.explanation,
        aiModel: aiAdvisory.model,
        inspectorStatus: 'PENDING',
      },
      include: { bids: true },
    });

    await this.prisma.marketListingDraft.upsert({
      where: { phoneNumber: normalizedPhone },
      update: {
        step: 'IDLE',
        cropName: null,
        quantityKg: null,
        reservePricePerKg: null,
        biddingDurationHours: null,
        mediaUrl: null,
        pendingListingId: created.id,
      },
      create: {
        farmerUserId: params.farmerUserId ?? null,
        phoneNumber: normalizedPhone,
        farmerName: params.farmerName,
        location: params.location || 'Karnataka',
        step: 'IDLE',
        pendingListingId: created.id,
      },
    });

    return {
      outcome: 'QUEUED_FOR_INSPECTOR',
      aiAdvisory,
      listing: this.formatFarmerListing(created),
    };
  }

  async confirmOrCancelFarmerPublish(params: {
    listingId: string;
    actorPhoneOrUserId: { userId?: string; phoneNumber?: string };
    decision: 'CONFIRM' | 'CANCEL';
  }) {
    const listing = await this.prisma.marketListing.findUnique({
      where: { id: params.listingId },
      include: { bids: true },
    });
    if (!listing) throw new NotFoundException('Crop listing not found.');

    this.assertFarmerOwnsListing(listing, params.actorPhoneOrUserId);

    if (params.decision === 'CANCEL') {
      const cancelled = await this.prisma.marketListing.update({
        where: { id: listing.id },
        data: {
          status: MarketListingStatus.WITHDRAWN_SELL_ELSEWHERE,
          closedReason: 'CANCELLED_BEFORE_PUBLISH',
        },
        include: { bids: true },
      });
      return this.formatFarmerListing(cancelled);
    }

    if (listing.inspectorStatus !== 'APPROVED') {
      throw new BadRequestException(
        'Human Quality Inspector must approve the crop media before it can go LIVE.',
      );
    }

    const now = new Date();
    const endsAt = new Date(
      now.getTime() + listing.biddingDurationHours * 60 * 60 * 1000,
    );

    const published = await this.prisma.marketListing.update({
      where: { id: listing.id },
      data: {
        status: MarketListingStatus.LIVE_FOR_BIDS,
        farmerConfirmedAt: now,
        biddingEndsAt: endsAt,
      },
      include: { bids: true },
    });

    return this.formatFarmerListing(published);
  }

  async decideFarmerBidOrWithdraw(params: {
    listingId: string;
    actorPhoneOrUserId: { userId?: string; phoneNumber?: string };
    decision: 'ACCEPT_BID' | 'WITHDRAW_SELL_ELSEWHERE';
    bidId?: string;
    aliasCode?: string;
  }) {
    const listing = await this.prisma.marketListing.findUnique({
      where: { id: params.listingId },
      include: { bids: true },
    });
    if (!listing) throw new NotFoundException('Crop listing not found.');

    this.assertFarmerOwnsListing(listing, params.actorPhoneOrUserId);

    if (params.decision === 'WITHDRAW_SELL_ELSEWHERE') {
      const withdrawn = await this.prisma.marketListing.update({
        where: { id: listing.id },
        data: {
          status: MarketListingStatus.WITHDRAWN_SELL_ELSEWHERE,
          closedReason: 'WITHDRAWN_SELL_ELSEWHERE',
          biddingEndsAt: new Date(),
        },
        include: { bids: true },
      });
      return { listing: this.formatFarmerListing(withdrawn), order: null };
    }

    if (listing.bids.length === 0) {
      throw new BadRequestException('No bids have been placed on this lot yet.');
    }

    const ranked = [...listing.bids].sort(
      (a, b) => b.netFarmerPayout - a.netFarmerPayout,
    );
    const chosenBid =
      (params.bidId ? listing.bids.find((b) => b.id === params.bidId) : undefined) ??
      (params.aliasCode
        ? listing.bids.find((b) => b.aliasCode === params.aliasCode)
        : undefined) ??
      ranked[0]!;

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.marketBid.updateMany({
        where: { listingId: listing.id, id: { not: chosenBid.id } },
        data: { status: 'NOT_SELECTED' },
      });
      await tx.marketBid.update({
        where: { id: chosenBid.id },
        data: { status: 'ACCEPTED' },
      });

      const updatedListing = await tx.marketListing.update({
        where: { id: listing.id },
        data: {
          status: MarketListingStatus.SOLD,
          closedReason: 'ACCEPTED',
          acceptedBidId: chosenBid.id,
          acceptedAliasCode: chosenBid.aliasCode,
          biddingEndsAt: new Date(),
        },
        include: { bids: true },
      });

      const order = await tx.marketOrder.upsert({
        where: { listingId: listing.id },
        update: {
          bidId: chosenBid.id,
          buyerUserId: chosenBid.buyerUserId,
          aliasCode: chosenBid.aliasCode,
          pricePerKg: chosenBid.amountPerKg,
          deliveryMode: chosenBid.deliveryMode,
          grossAmount: chosenBid.grossAmount,
          commissionAmount: chosenBid.commissionAmount,
          transportDeduction: chosenBid.transportDeduction,
          netFarmerPayout: chosenBid.netFarmerPayout,
        },
        create: {
          listingId: listing.id,
          bidId: chosenBid.id,
          farmerPhone: listing.farmerPhone,
          buyerUserId: chosenBid.buyerUserId,
          aliasCode: chosenBid.aliasCode,
          cropName: listing.cropName,
          quantityKg: listing.quantityKg,
          pricePerKg: chosenBid.amountPerKg,
          deliveryMode: chosenBid.deliveryMode,
          grossAmount: chosenBid.grossAmount,
          commissionAmount: chosenBid.commissionAmount,
          transportDeduction: chosenBid.transportDeduction,
          netFarmerPayout: chosenBid.netFarmerPayout,
        },
      });

      return { updatedListing, order };
    });

    return {
      listing: this.formatFarmerListing(result.updatedListing),
      order: {
        id: result.order.id,
        aliasCode: result.order.aliasCode,
        cropName: result.order.cropName,
        quantityKg: result.order.quantityKg,
        pricePerKg: result.order.pricePerKg,
        netFarmerPayout: result.order.netFarmerPayout,
        status: result.order.status,
      },
    };
  }

  // =========================================================================
  // BUYER WORKFLOW (Browse Verified LIVE Lots & Place Masked Anonymous Bids)
  // =========================================================================

  async listLiveBuyerLots(filters?: { crop?: string; grade?: string }) {
    const now = new Date();
    await this.expireOverdueListings(now);

    const lots = await this.prisma.marketListing.findMany({
      where: {
        status: MarketListingStatus.LIVE_FOR_BIDS,
        OR: [{ biddingEndsAt: null }, { biddingEndsAt: { gt: now } }],
        ...(filters?.crop
          ? { cropName: { contains: filters.crop, mode: 'insensitive' } }
          : {}),
        ...(filters?.grade
          ? { verifiedGrade: { contains: filters.grade, mode: 'insensitive' } }
          : {}),
      },
      include: { bids: true },
      orderBy: [{ biddingEndsAt: 'asc' }, { createdAt: 'desc' }],
    });

    return lots.map((lot) => {
      const highestBidPerKg =
        lot.bids.length > 0
          ? Math.max(...lot.bids.map((b) => b.amountPerKg))
          : null;
      return {
        id: lot.id,
        cropName: lot.cropName,
        quantityKg: lot.quantityKg,
        reservePricePerKg: lot.reservePricePerKg,
        location: lot.location,
        biddingDurationHours: lot.biddingDurationHours,
        biddingEndsAt: lot.biddingEndsAt,
        mediaType: lot.mediaType,
        mediaUrl: lot.mediaUrl,
        mediaMimeType: lot.mediaMimeType,
        verifiedGrade: lot.verifiedGrade ?? (lot.aiGrade ? `Grade ${lot.aiGrade}` : 'Verified'),
        aiGrade: lot.aiGrade,
        aiConfidence: lot.aiConfidence,
        aiExplanation: lot.aiExplanation,
        inspectorName: lot.inspectorName,
        inspectorNotes: lot.inspectorNotes,
        bidCount: lot.bids.length,
        highestBidPerKg,
        createdAt: lot.createdAt,
      };
    });
  }

  async getBuyerActivity(buyerUserId: string) {
    await this.expireOverdueListings();
    const [user, myBids, myOrders] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: buyerUserId },
        include: { buyerProfile: true },
      }),
      this.prisma.marketBid.findMany({
        where: { buyerUserId },
        include: { listing: true },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.marketOrder.findMany({
        where: { buyerUserId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      buyer: {
        id: user.id,
        displayName: user.displayName ?? 'Buyer',
        phoneNumber: user.phoneNumber,
        eligibilityStatus: user.buyerProfile?.eligibilityStatus ?? 'PENDING',
        onboardingStatus: user.buyerProfile?.onboardingStatus ?? 'NOT_STARTED',
      },
      bids: myBids.map((b) => ({
        id: b.id,
        listingId: b.listingId,
        cropName: b.listing.cropName,
        quantityKg: b.listing.quantityKg,
        listingStatus: b.listing.status,
        aliasCode: b.aliasCode,
        amountPerKg: b.amountPerKg,
        deliveryMode: b.deliveryMode,
        netFarmerPayout: b.netFarmerPayout,
        status: b.status,
        updatedAt: b.updatedAt,
      })),
      orders: myOrders,
    };
  }

  async placeBuyerBid(params: {
    listingId: string;
    buyerUserId: string;
    amountPerKg: number;
    deliveryMode: DeliveryMode;
  }) {
    const listing = await this.prisma.marketListing.findUnique({
      where: { id: params.listingId },
      include: { bids: true, aliases: true },
    });
    if (!listing) throw new NotFoundException('Produce lot not found.');
    if (listing.biddingEndsAt && listing.biddingEndsAt.getTime() <= Date.now()) {
      await this.expireOverdueListings();
      throw new BadRequestException(
        'Bidding window has closed for this harvest lot.',
      );
    }
    if (listing.status !== MarketListingStatus.LIVE_FOR_BIDS) {
      throw new BadRequestException('This produce lot is not currently open for bidding.');
    }
    if (params.amountPerKg <= 0) {
      throw new BadRequestException('Bid amount per kg must be greater than zero.');
    }

    const buyer = await this.prisma.user.findUniqueOrThrow({
      where: { id: params.buyerUserId },
      include: { buyerProfile: true },
    });

    const isKycEligible = buyer.buyerProfile?.eligibilityStatus === 'ELIGIBLE';
    if (!isKycEligible) {
      const onboardingSubmitted =
        buyer.buyerProfile?.onboardingStatus === 'SUBMITTED';
      throw new ForbiddenException(
        onboardingSubmitted
          ? 'Your Buyer KYC verification is pending Inspector approval. You can browse all live listings now, and bidding unlocks once your KYC is verified.'
          : 'Complete Buyer Onboarding and KYC verification before placing bids on harvest lots.',
      );
    }

    const buyerRating = '4.9★ KYC-Verified';
    const distanceKm = 40 + ((buyer.phoneNumber.charCodeAt(buyer.phoneNumber.length - 1) * 13) % 150);

    const transportCostPerKg = params.deliveryMode === 'FARM_GATE_PICKUP' ? 0 : 4;
    const grossAmount = listing.quantityKg * params.amountPerKg;
    const commissionAmount = Math.round(grossAmount * 0.015);
    const transportDeduction = listing.quantityKg * transportCostPerKg;
    const netFarmerPayout = grossAmount - commissionAmount - transportDeduction;
    const netEffectivePerKg =
      Math.round((netFarmerPayout / listing.quantityKg) * 100) / 100;

    const { savedBid, allBids } = await this.prisma.$transaction(async (tx) => {
      let alias = await tx.marketBuyerAlias.findUnique({
        where: {
          listingId_buyerUserId: {
            listingId: listing.id,
            buyerUserId: params.buyerUserId,
          },
        },
      });

      if (!alias) {
        const existingCount = await tx.marketBuyerAlias.count({
          where: { listingId: listing.id },
        });
        const codeNum = 201 + existingCount * 104 + (params.buyerUserId.charCodeAt(0) % 50);
        alias = await tx.marketBuyerAlias.create({
          data: {
            listingId: listing.id,
            buyerUserId: params.buyerUserId,
            aliasCode: `Verified Buyer #B-${codeNum}`,
            buyerRating,
            distanceKm,
          },
        });
      }

      const existingBid = await tx.marketBid.findFirst({
        where: { listingId: listing.id, buyerUserId: params.buyerUserId },
      });

      const upsertedBid = existingBid
        ? await tx.marketBid.update({
            where: { id: existingBid.id },
            data: {
              amountPerKg: params.amountPerKg,
              deliveryMode: params.deliveryMode,
              transportCostPerKg,
              grossAmount,
              commissionAmount,
              transportDeduction,
              netFarmerPayout,
              netEffectivePerKg,
              status: 'ACTIVE',
            },
          })
        : await tx.marketBid.create({
            data: {
              listingId: listing.id,
              buyerUserId: params.buyerUserId,
              aliasCode: alias.aliasCode,
              buyerRating: alias.buyerRating,
              distanceKm: alias.distanceKm,
              amountPerKg: params.amountPerKg,
              deliveryMode: params.deliveryMode,
              transportCostPerKg,
              grossAmount,
              commissionAmount,
              transportDeduction,
              netFarmerPayout,
              netEffectivePerKg,
              status: 'ACTIVE',
            },
          });

      const updatedBids = await tx.marketBid.findMany({
        where: { listingId: listing.id },
      });
      return { savedBid: upsertedBid, allBids: updatedBids };
    });

    const ranked = computeRankedMaskedBids(allBids, listing.quantityKg);
    const farmerLocale = await this.resolveFarmerLocale(listing.farmerPhone);
    const bidNotification = buildNewAnonymousBidWhatsAppReply(farmerLocale, {
      listingId: listing.id,
      cropName: listing.cropName,
      quantityKg: listing.quantityKg,
      ranked,
    });

    await this.whatsappClient.sendAndRecord({
      toPhone: listing.farmerPhone,
      farmerName: listing.farmerName,
      locale: farmerLocale,
      text: bidNotification.text,
      buttons: bidNotification.buttons,
    });

    return {
      bid: {
        id: savedBid.id,
        aliasCode: savedBid.aliasCode,
        amountPerKg: savedBid.amountPerKg,
        deliveryMode: savedBid.deliveryMode,
        grossAmount: savedBid.grossAmount,
        commissionAmount: savedBid.commissionAmount,
        transportDeduction: savedBid.transportDeduction,
        netFarmerPayout: savedBid.netFarmerPayout,
        netEffectivePerKg: savedBid.netEffectivePerKg,
      },
      totalBidsOnLot: ranked.length,
    };
  }

  // =========================================================================
  // HUMAN INSPECTOR & COORDINATOR WORKFLOW (Crop Media + KYC Queues)
  // =========================================================================

  async getInspectorQueue(filters?: {
    kycStatus?: VerificationSubmissionStatus;
    subjectType?: VerificationSubjectType;
  }) {
    const [cropPending, cropReviewed, kycData] = await Promise.all([
      this.prisma.marketListing.findMany({
        where: { status: MarketListingStatus.PENDING_INSPECTOR_REVIEW },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.marketListing.findMany({
        where: {
          status: { not: MarketListingStatus.PENDING_INSPECTOR_REVIEW },
        },
        orderBy: { updatedAt: 'desc' },
        take: 15,
      }),
      this.demoService.listVerificationCases({
        status: filters?.kycStatus,
        subjectType: filters?.subjectType,
      }),
    ]);

    return {
      cropQueue: cropPending.map((lot) => ({
        ...lot,
        aiIssues: this.safeParseArray(lot.aiIssuesJson),
      })),
      recentlyReviewedCrops: cropReviewed.map((lot) => ({
        ...lot,
        aiIssues: this.safeParseArray(lot.aiIssuesJson),
      })),
      kycQueue: kycData.items,
      kycSummary: kycData.summary,
      whatsappStatus: this.whatsappClient.getStatus(),
    };
  }

  async reviewCropListingAsInspector(params: {
    listingId: string;
    inspectorUserId: string;
    decision: 'APPROVE' | 'REJECT';
    verifiedGrade?: string;
    inspectorNotes?: string;
  }) {
    const inspector = await this.prisma.user.findUniqueOrThrow({
      where: { id: params.inspectorUserId },
      include: { roles: { include: { role: true } } },
    });

    const roleCodes = inspector.roles.map((r) => r.role.code);
    const allowed =
      roleCodes.includes('VERIFICATION_OFFICER') ||
      roleCodes.includes('PLATFORM_ADMINISTRATOR');
    if (!allowed) {
      throw new ForbiddenException(
        'Only Human Quality Inspectors or Administrators can verify crop media.',
      );
    }

    const listing = await this.prisma.marketListing.findUnique({
      where: { id: params.listingId },
      include: { bids: true },
    });
    if (!listing) throw new NotFoundException('Crop listing not found.');

    const inspectorName =
      inspector.displayName ?? 'Human Quality Inspector';
    const cleanNotes = params.inspectorNotes?.trim() || null;

    if (params.decision === 'REJECT') {
      const updated = await this.prisma.marketListing.update({
        where: { id: listing.id },
        data: {
          status: MarketListingStatus.INSPECTOR_REJECTED,
          inspectorStatus: 'REJECTED',
          inspectorUserId: inspector.id,
          inspectorName,
          inspectorNotes:
            cleanNotes ??
            `Please upload a clearer, well-lit photo or 20s video of raw ${listing.cropName}.`,
          inspectedAt: new Date(),
        },
        include: { bids: true },
      });

      await this.prisma.marketListingDraft.upsert({
        where: { phoneNumber: this.normalizeStoredPhone(listing.farmerPhone) },
        update: {
          step: 'ASK_MEDIA',
          cropName: listing.cropName,
          quantityKg: listing.quantityKg,
          reservePricePerKg: listing.reservePricePerKg,
          biddingDurationHours: listing.biddingDurationHours,
        },
        create: {
          phoneNumber: this.normalizeStoredPhone(listing.farmerPhone),
          farmerName: listing.farmerName,
          location: listing.location,
          step: 'ASK_MEDIA',
          cropName: listing.cropName,
          quantityKg: listing.quantityKg,
          reservePricePerKg: listing.reservePricePerKg,
          biddingDurationHours: listing.biddingDurationHours,
        },
      });

      const farmerLocale = await this.resolveFarmerLocale(listing.farmerPhone);
      const rejectedMsg = buildInspectorRejectedWhatsAppReply(farmerLocale, {
        cropName: listing.cropName,
        quantityKg: listing.quantityKg,
        inspectorNotes: updated.inspectorNotes ?? '',
      });

      await this.whatsappClient.sendAndRecord({
        toPhone: listing.farmerPhone,
        farmerName: listing.farmerName,
        locale: farmerLocale,
        text: rejectedMsg.text,
        buttons: rejectedMsg.buttons,
      });

      return this.formatFarmerListing(updated);
    }

    const finalGrade =
      params.verifiedGrade?.trim() ||
      (listing.aiGrade && listing.aiGrade !== 'UNGRADED'
        ? `Grade ${listing.aiGrade}`
        : 'Grade A');

    const approved = await this.prisma.marketListing.update({
      where: { id: listing.id },
      data: {
        status: MarketListingStatus.AWAITING_FARMER_CONFIRMATION,
        inspectorStatus: 'APPROVED',
        inspectorUserId: inspector.id,
        inspectorName,
        inspectorNotes:
          cleanNotes ?? `Verified ${finalGrade} quality by Human Inspector.`,
        verifiedGrade: finalGrade,
        inspectedAt: new Date(),
      },
      include: { bids: true },
    });

    const farmerLocale = await this.resolveFarmerLocale(listing.farmerPhone);
    const approvedMsg = buildInspectorApprovedWhatsAppReply(farmerLocale, {
      listingId: approved.id,
      cropName: approved.cropName,
      quantityKg: approved.quantityKg,
      verifiedGrade: finalGrade,
      reservePricePerKg: approved.reservePricePerKg,
      biddingDurationHours: approved.biddingDurationHours,
    });

    await this.whatsappClient.sendAndRecord({
      toPhone: listing.farmerPhone,
      farmerName: listing.farmerName,
      locale: farmerLocale,
      text: approvedMsg.text,
      buttons: approvedMsg.buttons,
    });

    return this.formatFarmerListing(approved);
  }

  async decideKycCaseAsInspector(params: {
    caseId: string;
    decision: 'APPROVED' | 'MORE_INFO_REQUESTED' | 'REJECTED';
    officerNotes?: string;
    notes?: string;
    inspectorUserId: string;
  }) {
    const updated = await this.demoService.decideVerificationCase(
      params.caseId,
      {
        decision: params.decision,
        officerNotes: params.officerNotes,
        notes: params.notes,
      },
      params.inspectorUserId,
    );

    if (updated.subjectType === 'FARMER' && updated.subjectUserId) {
      const farmer = await this.prisma.user.findUnique({
        where: { id: updated.subjectUserId },
      });

      if (farmer?.phoneNumber) {
        const farmerLocale = await this.resolveFarmerLocale(farmer.phoneNumber);
        const isSupportTicket =
          updated.type === 'MOBILE' ||
          Boolean(updated.applicantName?.startsWith('[SUPPORT CALL]'));
        const msg = isSupportTicket
          ? buildFarmerSupportTicketDecisionWhatsAppReply(farmerLocale, {
              ticketId: updated.id,
              farmerName: farmer.displayName ?? 'Farmer',
              decision: params.decision,
              notes: params.officerNotes ?? params.notes ?? updated.officerNotes,
            })
          : buildFarmerVerificationDecisionWhatsAppReply(farmerLocale, {
              farmerName: farmer.displayName ?? 'Farmer',
              decision: params.decision,
              notes: params.officerNotes ?? params.notes ?? updated.officerNotes,
            });

        await this.whatsappClient.sendAndRecord({
          toPhone: farmer.phoneNumber,
          farmerName: farmer.displayName ?? 'Farmer',
          locale: farmerLocale,
          text: msg.text,
          buttons: msg.buttons,
        });
      }
    }

    return updated;
  }

  private assertFarmerOwnsListing(
    listing: MarketListing,
    actor: { userId?: string; phoneNumber?: string },
  ): void {
    if (actor.userId && listing.farmerUserId === actor.userId) return;
    if (actor.phoneNumber) {
      const a = toWhatsAppDigits(actor.phoneNumber);
      const b = toWhatsAppDigits(listing.farmerPhone);
      if (a && a === b) return;
    }
    throw new ForbiddenException('You do not have permission to modify this crop listing.');
  }

  private safeParseArray(raw?: string | null): string[] {
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }
}
