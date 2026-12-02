import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import {
  MarketChannel,
  MarketListingStatus,
  WhatsAppMessageDirection,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AiService } from '../ai/ai.service';
import {
  buildAskBidDurationReply,
  buildAskCropReply,
  buildAskPriceReply,
  buildAskQtyReply,
  formatInr,
  normalizeDemoLocale,
  type DemoWhatsAppLocale,
} from '../demo/demo-whatsapp.helper';
import { MarketplaceService } from '../marketplace/marketplace.service';
import { MetaWhatsAppClient } from './meta-whatsapp.client';
import {
  type EngineButton,
  type ParsedInboundMessage,
  toStoredPhone,
  toWhatsAppDigits,
} from './whatsapp-format';

@Injectable()
export class WhatsAppBotService {
  private readonly logger = new Logger(WhatsAppBotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly metaClient: MetaWhatsAppClient,
    @Inject(forwardRef(() => MarketplaceService))
    private readonly marketplace: MarketplaceService,
  ) {}

  async processInboundMessages(messages: ParsedInboundMessage[]): Promise<{
    processed: number;
    skippedDuplicates: number;
  }> {
    let processed = 0;
    let skippedDuplicates = 0;

    for (const msg of messages) {
      if (msg.messageId) {
        const duplicate = await this.prisma.whatsAppMessage.findUnique({
          where: { providerMessageId: msg.messageId },
        });
        if (duplicate) {
          skippedDuplicates++;
          continue;
        }
      }

      try {
        await this.handleSingleInbound(msg);
        processed++;
      } catch (err) {
        this.logger.error(
          `Error handling WhatsApp message ${msg.messageId}: ${
            err instanceof Error ? err.message : 'unknown'
          }`,
        );
      }
    }

    return { processed, skippedDuplicates };
  }

  async handleSingleInbound(
    msg: ParsedInboundMessage & {
      directMediaDataUrl?: string;
    },
  ): Promise<void> {
    this.metaClient.markInboundReceived();

    const digits = toWhatsAppDigits(msg.from);
    if (!digits) return;
    const storedPhone = toStoredPhone(digits);
    const displayName = msg.profileName?.trim() || 'Farmer';

    // Ensure Farmer User + FarmerProfile + WhatsAppConversation + MarketListingDraft exist
    const { farmerUser, convo, draft } = await this.ensureFarmerRecords(
      storedPhone,
      displayName,
    );

    let locale: DemoWhatsAppLocale = normalizeDemoLocale(
      draft.preferredLocale || convo.preferredLocale,
    );

    // Record inbound message with providerMessageId for strict webhook idempotency
    const inboundSummary =
      msg.text ||
      msg.caption ||
      (msg.buttonAction ? `[Button] ${msg.buttonAction}` : `[${msg.kind.toUpperCase()}]`);

    await this.prisma.whatsAppMessage.create({
      data: {
        conversationId: convo.id,
        direction: WhatsAppMessageDirection.INBOUND,
        providerMessageId: msg.messageId || null,
        messageType: msg.kind.toUpperCase(),
        mediaMimeType: msg.mediaMimeType ?? null,
        deliveryStatus: 'RECEIVED',
        text: inboundSummary.slice(0, 4000),
      },
    });

    // 1. Handle Voice Notes (Gemini 3.5 Transcribe -> Conversational Flow)
    let effectiveText = (msg.text ?? msg.caption ?? '').trim();
    if (msg.kind === 'audio' && (msg.mediaId || msg.directMediaDataUrl)) {
      const downloaded = msg.directMediaDataUrl
        ? {
            dataUrl: msg.directMediaDataUrl,
            mimeType: msg.mediaMimeType ?? 'audio/ogg',
            rawBase64: msg.directMediaDataUrl,
          }
        : msg.mediaId
          ? await this.metaClient.downloadMedia(msg.mediaId, msg.mediaMimeType ?? 'audio/ogg')
          : null;

      if (downloaded) {
        const transcript = await this.ai.transcribeVoiceNote({
          audioBase64: downloaded.dataUrl,
          mimeType: downloaded.mimeType,
        });
        if (transcript) {
          effectiveText = transcript.trim();
        } else {
          await this.metaClient.sendAndRecord({
            toPhone: storedPhone,
            farmerName: farmerUser.displayName ?? displayName,
            locale,
            text:
              '🎤 Voice note received! Please type your crop details or tap an option below so we get the exact numbers right:',
            buttons: [
              { label: '🌾 List a Crop', action: 'REAL_START_LISTING' },
              { label: '📊 Check My Bids', action: 'REAL_CHECK_BIDS' },
            ],
          });
          return;
        }
      }
    }

    // 2. Handle Crop Photo / Video Attachment
    if (msg.kind === 'image' || msg.kind === 'video') {
      const downloaded = msg.directMediaDataUrl
        ? {
            dataUrl: msg.directMediaDataUrl,
            mimeType:
              msg.mediaMimeType ??
              (msg.kind === 'video' ? 'video/mp4' : 'image/jpeg'),
          }
        : msg.mediaId
          ? await this.metaClient.downloadMedia(
              msg.mediaId,
              msg.mediaMimeType ??
                (msg.kind === 'video' ? 'video/mp4' : 'image/jpeg'),
            )
          : null;

      if (!downloaded) {
        await this.metaClient.sendAndRecord({
          toPhone: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          locale,
          text:
            '⚠️ Could not download the media attachment from WhatsApp. Please resend a clear crop photo or short video.',
        });
        return;
      }

      // If caption had crop details, extract them first
      let cropName = draft.cropName;
      let quantityKg = draft.quantityKg;
      let reservePricePerKg = draft.reservePricePerKg;
      let biddingDurationHours = draft.biddingDurationHours;

      if (effectiveText) {
        const extracted = await this.ai.extractListingFieldsFromText({
          text: effectiveText,
          currentCrop: cropName,
          preferredLocale: locale,
        });
        cropName = extracted.cropName ?? cropName;
        quantityKg = extracted.quantityKg ?? quantityKg;
        reservePricePerKg = extracted.reservePricePerKg ?? reservePricePerKg;
        biddingDurationHours =
          extracted.biddingDurationHours ?? biddingDurationHours;
      }

      // If farmer sent photo before filling crop/qty/price/timer, save media in draft and ask missing fields!
      if (!cropName || !quantityKg || !reservePricePerKg || !biddingDurationHours) {
        const updatedDraft = await this.prisma.marketListingDraft.update({
          where: { id: draft.id },
          data: {
            cropName,
            quantityKg,
            reservePricePerKg,
            biddingDurationHours,
            mediaUrl: downloaded.dataUrl,
            mediaMimeType: downloaded.mimeType,
            mediaType: msg.kind === 'video' ? 'VIDEO' : 'PHOTO',
          },
        });
        await this.promptNextMissingField(storedPhone, farmerUser.displayName ?? displayName, locale, updatedDraft);
        return;
      }

      const submission = await this.marketplace.createFarmerListing({
        farmerUserId: farmerUser.id,
        farmerPhone: storedPhone,
        farmerName: farmerUser.displayName ?? displayName,
        location: draft.location || 'Karnataka',
        sourceChannel: MarketChannel.WHATSAPP,
        cropName,
        quantityKg,
        reservePricePerKg,
        biddingDurationHours,
        mediaBase64: downloaded.dataUrl,
        mediaMimeType: downloaded.mimeType,
      });

      if (submission.outcome === 'REUPLOAD_REQUESTED') {
        await this.metaClient.sendAndRecord({
          toPhone: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          locale,
          text:
            `🚫 *Photo Does Not Match Selected Crop*\n` +
            `• *Crop Selected:* ${cropName}\n` +
            `• *Detected in Photo:* ${submission.aiAdvisory.detectedCrop}\n\n` +
            `${submission.aiAdvisory.explanation}\n\n` +
            `📎 *Please send a real photo or short video of ${cropName} in this chat.*`,
          buttons: [{ label: '🌾 Change Crop', action: 'REAL_START_LISTING' }],
        });
        return;
      }

      const gradeLine =
        submission.aiAdvisory.grade !== 'UNGRADED'
          ? `• *AI Suggested Grade:* Grade ${submission.aiAdvisory.grade} _(Advisory — Human Inspector decides final grade)_\n`
          : '';

      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName: farmerUser.displayName ?? displayName,
        locale,
        text:
          `📸 *Crop Media Received — Sent to Human Quality Inspector!*\n` +
          `• *Crop:* ${cropName} (${quantityKg.toLocaleString('en-IN')} kg @ ₹${reservePricePerKg}/kg)\n` +
          `• *Bidding Window:* ${biddingDurationHours} Hours\n` +
          `${gradeLine}\n` +
          `👩‍🔬 A *Human Quality Inspector* is now reviewing your uploaded ${msg.kind}. As soon as they approve it, we will message you right here to ask your final permission before going LIVE!`,
        buttons: [
          { label: '📊 Check My Lots', action: 'REAL_CHECK_BIDS' },
          { label: '🌾 List Another Crop', action: 'REAL_START_LISTING' },
        ],
      });
      return;
    }

    // 3. Handle Interactive Button / List Replies
    const action = (msg.buttonAction ?? '').trim();
    if (action) {
      await this.handleButtonAction(
        action,
        storedPhone,
        farmerUser.id,
        farmerUser.displayName ?? displayName,
        locale,
        draft.id,
      );
      return;
    }

    // 4. Handle Free-Form Text Commands & Multilingual AI Assistant
    const lower = effectiveText.toLowerCase();
    if (
      !effectiveText ||
      lower === 'hi' ||
      lower === 'hello' ||
      lower === 'namaste' ||
      lower === 'start' ||
      lower === 'menu' ||
      effectiveText === 'नमस्ते' ||
      effectiveText === 'ನಮಸ್ಕಾರ'
    ) {
      await this.sendWelcomeMenu(
        storedPhone,
        farmerUser.displayName ?? displayName,
        locale,
      );
      return;
    }

    if (lower === 'bids' || lower.includes('check bid') || lower.includes('status')) {
      await this.sendFarmerLotsSummary(
        storedPhone,
        farmerUser.id,
        farmerUser.displayName ?? displayName,
        locale,
      );
      return;
    }

    // Step-aware numeric input + AI NLU extraction
    let nextCrop = draft.cropName;
    let nextQty = draft.quantityKg;
    let nextPrice = draft.reservePricePerKg;
    let nextHours = draft.biddingDurationHours;

    const extracted = await this.ai.extractListingFieldsFromText({
      text: effectiveText,
      currentCrop: nextCrop,
      preferredLocale: locale,
    });

    if (extracted.detectedLocale && extracted.detectedLocale !== locale) {
      locale = extracted.detectedLocale;
      await this.prisma.whatsAppConversation.update({
        where: { id: convo.id },
        data: { preferredLocale: locale },
      });
    }

    if (extracted.cropName) nextCrop = extracted.cropName;
    if (extracted.quantityKg) nextQty = extracted.quantityKg;
    if (extracted.reservePricePerKg) nextPrice = extracted.reservePricePerKg;
    if (extracted.biddingDurationHours) nextHours = extracted.biddingDurationHours;

    // Plain number disambiguation based on current step
    const digitsOnly = effectiveText.replace(/[^\d]/g, '');
    const plainNum = digitsOnly ? Number.parseInt(digitsOnly, 10) : null;
    if (plainNum && plainNum > 0) {
      if (draft.step === 'ASK_QTY' && !extracted.quantityKg) {
        nextQty = plainNum;
      } else if (draft.step === 'ASK_PRICE' && !extracted.reservePricePerKg) {
        nextPrice = plainNum;
      } else if (draft.step === 'ASK_BID_DURATION' && !extracted.biddingDurationHours) {
        nextHours = plainNum;
      }
    } else if (!nextCrop && draft.step === 'ASK_CROP' && effectiveText.length >= 2) {
      nextCrop = effectiveText;
    }

    const updatedDraft = await this.prisma.marketListingDraft.update({
      where: { id: draft.id },
      data: {
        preferredLocale: locale,
        cropName: nextCrop,
        quantityKg: nextQty,
        reservePricePerKg: nextPrice,
        biddingDurationHours: nextHours,
      },
    });

    // If farmer already attached media earlier and just finished answering the last question, submit now!
    if (
      updatedDraft.cropName &&
      updatedDraft.quantityKg &&
      updatedDraft.reservePricePerKg &&
      updatedDraft.biddingDurationHours &&
      updatedDraft.mediaUrl
    ) {
      const submission = await this.marketplace.createFarmerListing({
        farmerUserId: farmerUser.id,
        farmerPhone: storedPhone,
        farmerName: farmerUser.displayName ?? displayName,
        location: updatedDraft.location || 'Karnataka',
        sourceChannel: MarketChannel.WHATSAPP,
        cropName: updatedDraft.cropName,
        quantityKg: updatedDraft.quantityKg,
        reservePricePerKg: updatedDraft.reservePricePerKg,
        biddingDurationHours: updatedDraft.biddingDurationHours,
        mediaBase64: updatedDraft.mediaUrl,
        mediaMimeType: updatedDraft.mediaMimeType ?? 'image/jpeg',
      });

      if (submission.outcome === 'QUEUED_FOR_INSPECTOR') {
        await this.metaClient.sendAndRecord({
          toPhone: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          locale,
          text:
            `✅ *All Details Complete — Sent to Human Quality Inspector!*\n` +
            `• *Crop:* ${updatedDraft.cropName} (${updatedDraft.quantityKg.toLocaleString('en-IN')} kg @ ₹${updatedDraft.reservePricePerKg}/kg • ${updatedDraft.biddingDurationHours}h window)\n\n` +
            `We will message you here as soon as the Human Inspector approves your crop media!`,
          buttons: [{ label: '📊 Check My Lots', action: 'REAL_CHECK_BIDS' }],
        });
        return;
      }
    }

    await this.promptNextMissingField(
      storedPhone,
      farmerUser.displayName ?? displayName,
      locale,
      updatedDraft,
    );
  }

  private async handleButtonAction(
    action: string,
    storedPhone: string,
    farmerUserId: string,
    farmerName: string,
    locale: DemoWhatsAppLocale,
    draftId: string,
  ): Promise<void> {
    if (action.startsWith('LOCALE:')) {
      const nextLoc = normalizeDemoLocale(action.slice('LOCALE:'.length));
      await this.prisma.marketListingDraft.update({
        where: { id: draftId },
        data: { preferredLocale: nextLoc },
      });
      await this.sendWelcomeMenu(storedPhone, farmerName, nextLoc);
      return;
    }

    if (action === 'REAL_START_LISTING' || action === 'START_GUIDED_LISTING') {
      const resetDraft = await this.prisma.marketListingDraft.update({
        where: { id: draftId },
        data: {
          step: 'ASK_CROP',
          cropName: null,
          quantityKg: null,
          reservePricePerKg: null,
          biddingDurationHours: null,
          mediaUrl: null,
        },
      });
      await this.promptNextMissingField(storedPhone, farmerName, locale, resetDraft);
      return;
    }

    if (action === 'REAL_CHECK_BIDS' || action === 'CHECK_BIDS') {
      await this.sendFarmerLotsSummary(storedPhone, farmerUserId, farmerName, locale);
      return;
    }

    if (action.startsWith('SELECT_CROP:')) {
      const cropName = action.slice('SELECT_CROP:'.length).trim();
      const updated = await this.prisma.marketListingDraft.update({
        where: { id: draftId },
        data: { cropName, step: 'ASK_QTY' },
      });
      await this.promptNextMissingField(storedPhone, farmerName, locale, updated);
      return;
    }

    if (action.startsWith('SELECT_QTY:')) {
      const quantityKg = Number.parseInt(action.slice('SELECT_QTY:'.length), 10);
      const updated = await this.prisma.marketListingDraft.update({
        where: { id: draftId },
        data: { quantityKg, step: 'ASK_PRICE' },
      });
      await this.promptNextMissingField(storedPhone, farmerName, locale, updated);
      return;
    }

    if (action.startsWith('SELECT_PRICE:')) {
      const reservePricePerKg = Number.parseInt(action.slice('SELECT_PRICE:'.length), 10);
      const updated = await this.prisma.marketListingDraft.update({
        where: { id: draftId },
        data: { reservePricePerKg, step: 'ASK_BID_DURATION' },
      });
      await this.promptNextMissingField(storedPhone, farmerName, locale, updated);
      return;
    }

    if (action.startsWith('SET_DURATION:')) {
      const biddingDurationHours = Number.parseInt(action.slice('SET_DURATION:'.length), 10);
      const updated = await this.prisma.marketListingDraft.update({
        where: { id: draftId },
        data: { biddingDurationHours, step: 'ASK_MEDIA' },
      });
      await this.promptNextMissingField(storedPhone, farmerName, locale, updated);
      return;
    }

    if (
      action.startsWith('REAL_CONFIRM_PUBLISH:') ||
      action.startsWith('CONFIRM_PUBLISH:')
    ) {
      const listingId = action.split(':')[1]!;
      const published = await this.marketplace.confirmOrCancelFarmerPublish({
        listingId,
        actorPhoneOrUserId: { userId: farmerUserId, phoneNumber: storedPhone },
        decision: 'CONFIRM',
      });
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text:
          `🟢 *Confirmed! Your Lot Is Now LIVE for Buyers!*\n` +
          `• *Crop:* ${published.cropName} (${published.quantityKg.toLocaleString('en-IN')} kg)\n` +
          `• *Reserve Price:* ₹${published.reservePricePerKg}/kg\n` +
          `• *Bidding Timer:* ${published.biddingDurationHours} Hours\n\n` +
          `All buyer bids will arrive here with *Anonymous Buyer IDs* + *Best Net Payout* advice after all transport & fee costs.`,
        buttons: [
          { label: '📊 Check Bids', action: 'REAL_CHECK_BIDS' },
          {
            label: '🚪 Sell Elsewhere (₹0)',
            action: `REAL_WITHDRAW:${published.id}`,
          },
        ],
      });
      return;
    }

    if (
      action.startsWith('REAL_CANCEL_PUBLISH:') ||
      action.startsWith('CANCEL_PUBLISH:')
    ) {
      const listingId = action.split(':')[1]!;
      const cancelled = await this.marketplace.confirmOrCancelFarmerPublish({
        listingId,
        actorPhoneOrUserId: { userId: farmerUserId, phoneNumber: storedPhone },
        decision: 'CANCEL',
      });
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: `🛑 Cancelled before publication (*${cancelled.cropName}*). Your crop was NOT listed and ₹0 fee applies.`,
        buttons: [{ label: '🌾 List New Crop', action: 'REAL_START_LISTING' }],
      });
      return;
    }

    if (action.startsWith('REAL_ACCEPT_BID:')) {
      const [, listingId, bidId] = action.split(':');
      if (!listingId) return;
      const accepted = await this.marketplace.decideFarmerBidOrWithdraw({
        listingId,
        actorPhoneOrUserId: { userId: farmerUserId, phoneNumber: storedPhone },
        decision: 'ACCEPT_BID',
        bidId,
      });
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text:
          `🎉 *Bid Accepted & Bidding Closed!*\n` +
          `• *Crop:* ${accepted.listing.cropName} (${accepted.listing.quantityKg.toLocaleString('en-IN')} kg)\n` +
          `• *Selected Buyer:* ${accepted.order?.aliasCode}\n` +
          `• *Winning Price:* ₹${accepted.order?.pricePerKg}/kg\n` +
          `• *Net Cash In-Hand:* *${formatInr(accepted.order?.netFarmerPayout ?? 0)}*\n\n` +
          `Order #${accepted.order?.id.slice(0, 8)} is now locked for settlement.`,
        buttons: [
          { label: '📊 View My Lots', action: 'REAL_CHECK_BIDS' },
          { label: '🌾 List Another Crop', action: 'REAL_START_LISTING' },
        ],
      });
      return;
    }

    if (action.startsWith('REAL_WITHDRAW:')) {
      const listingId = action.split(':')[1]!;
      const withdrawn = await this.marketplace.decideFarmerBidOrWithdraw({
        listingId,
        actorPhoneOrUserId: { userId: farmerUserId, phoneNumber: storedPhone },
        decision: 'WITHDRAW_SELL_ELSEWHERE',
      });
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text:
          `🚪 *Bidding Closed Early — Chose No One (₹0 Penalty)*\n` +
          `Your lot (*${withdrawn.listing.cropName}*) has been withdrawn so you are 100% free to sell elsewhere.`,
        buttons: [{ label: '🌾 List New Crop', action: 'REAL_START_LISTING' }],
      });
    }
  }

  private async promptNextMissingField(
    storedPhone: string,
    farmerName: string,
    locale: DemoWhatsAppLocale,
    draft: {
      id: string;
      cropName: string | null;
      quantityKg: number | null;
      reservePricePerKg: number | null;
      biddingDurationHours: number | null;
    },
  ): Promise<void> {
    if (!draft.cropName) {
      await this.prisma.marketListingDraft.update({
        where: { id: draft.id },
        data: { step: 'ASK_CROP' },
      });
      const prompt = buildAskCropReply(locale);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text:
          prompt.text +
          '\n\n_(💡 Tip: You can also type or send a voice note in English, Hindi, or Kannada — e.g. "1500 kg Byadgi chilli, ₹185/kg, 6 hours"!)_',
        buttons: prompt.buttons,
      });
      return;
    }

    if (!draft.quantityKg) {
      await this.prisma.marketListingDraft.update({
        where: { id: draft.id },
        data: { step: 'ASK_QTY' },
      });
      const prompt = buildAskQtyReply(locale, draft.cropName);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: prompt.text,
        buttons: prompt.buttons,
      });
      return;
    }

    if (!draft.reservePricePerKg) {
      await this.prisma.marketListingDraft.update({
        where: { id: draft.id },
        data: { step: 'ASK_PRICE' },
      });
      const prompt = buildAskPriceReply(locale, draft.cropName, draft.quantityKg);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: prompt.text,
        buttons: prompt.buttons,
      });
      return;
    }

    if (!draft.biddingDurationHours) {
      await this.prisma.marketListingDraft.update({
        where: { id: draft.id },
        data: { step: 'ASK_BID_DURATION' },
      });
      const prompt = buildAskBidDurationReply(
        locale,
        draft.cropName,
        draft.quantityKg,
        draft.reservePricePerKg,
      );
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: prompt.text,
        buttons: prompt.buttons,
      });
      return;
    }

    await this.prisma.marketListingDraft.update({
      where: { id: draft.id },
      data: { step: 'ASK_MEDIA' },
    });

    await this.metaClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName,
      locale,
      text:
        `📸🎥 *Step 5/5 — Send a Real Photo or Video of Your Crop*\n` +
        `• *Crop:* ${draft.cropName}\n` +
        `• *Quantity:* ${draft.quantityKg.toLocaleString('en-IN')} kg\n` +
        `• *Reserve Price:* ₹${draft.reservePricePerKg}/kg\n` +
        `• *Bidding Window:* ${draft.biddingDurationHours} Hours`,
      buttons: [{ label: 'Upload Media', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' }],
    });
  }

  async sendWelcomeMenu(
    storedPhone: string,
    farmerName: string,
    locale: DemoWhatsAppLocale = 'en',
  ) {
    const text =
      locale === 'hi'
        ? `🌾 *नमस्ते ${farmerName} जी! कृषि साथी (Krishi Saathi) में आपका स्वागत है।*\n\n` +
          `आप यहाँ व्हाट्सएप से अपनी फसल बेच सकते हैं (या वॉइस नोट/मैसेज भेज सकते हैं), मानव अधिकारी (Human Inspector) से जांच करा सकते हैं, और गुप्त खरीदारों की बोलियों में सबसे अधिक शुद्ध नकद (Net Payout) चुन सकते हैं।`
        : locale === 'kn'
          ? `🌾 *ನಮಸ್ಕಾರ ${farmerName} ಅವರೇ! ಕೃಷಿ ಸಾಥಿಗೆ ಸ್ವಾಗತ.*\n\n` +
            `ನೀವು ವಾಟ್ಸಾಪ್ ಮೂಲಕವೇ ನಿಮ್ಮ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಬಹುದು, ಮಾನವ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಪಡೆಯಬಹುದು ಮತ್ತು ಅನಾಮಧೇಯ ಖರೀದಿದಾರರ ಬಿಡ್‌ಗಳಲ್ಲಿ ಅತ್ಯುತ್ತಮ ನಿವ್ವಳ ಬೆಲೆಯನ್ನು ಆಯ್ಕೆ ಮಾಡಬಹುದು.`
          : `🌾 *Namaste ${farmerName}! Welcome to Krishi Saathi Marketplace.*\n\n` +
            `List your harvest directly from WhatsApp (via buttons, text, or voice note in English / हिन्दी / ಕನ್ನಡ), get verified by our *Human Quality Inspector* (with AI grade assistance), confirm before going LIVE, and compare *Anonymous Buyer Bids* ranked by Net Cash In-Hand!`;

    const buttons: EngineButton[] = [
      { label: '🌾 List New Crop', action: 'REAL_START_LISTING' },
      { label: '📊 Check My Bids', action: 'REAL_CHECK_BIDS' },
      {
        label: locale === 'hi' ? '🌐 English' : '🌐 हिन्दी / ಕನ್ನಡ',
        action: locale === 'hi' ? 'LOCALE:en' : locale === 'kn' ? 'LOCALE:en' : 'LOCALE:hi',
      },
    ];

    return this.metaClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName,
      locale,
      text,
      buttons,
    });
  }

  private async sendFarmerLotsSummary(
    storedPhone: string,
    farmerUserId: string,
    farmerName: string,
    locale: DemoWhatsAppLocale,
  ): Promise<void> {
    const rawLots = await this.prisma.marketListing.findMany({
      where: {
        OR: [{ farmerUserId }, { farmerPhone: storedPhone }],
      },
      include: { bids: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    if (rawLots.length === 0) {
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: '📋 You do not have any active crop lots yet. Tap below to list your first harvest!',
        buttons: [{ label: '🌾 List New Crop', action: 'REAL_START_LISTING' }],
      });
      return;
    }

    const buttons: EngineButton[] = [];
    const lines = rawLots.map((raw) => {
      const lot = this.marketplace.formatFarmerListing(raw);
      if (lot.status === MarketListingStatus.AWAITING_FARMER_CONFIRMATION) {
        buttons.push({
          label: `✅ Put ${lot.cropName.split(' ')[0]} LIVE`,
          action: `REAL_CONFIRM_PUBLISH:${lot.id}`,
        });
      } else if (lot.status === MarketListingStatus.LIVE_FOR_BIDS && lot.bestBid) {
        buttons.push({
          label: `⭐ Accept ${lot.bestBid.aliasCode.replace('Verified Buyer ', '')}`,
          action: `REAL_ACCEPT_BID:${lot.id}:${lot.bestBid.id}`,
        });
      }

      const bidInfo = lot.bestBid
        ? `${lot.bids.length} Bid(s) • ⭐ Best: *${lot.bestBid.aliasCode}* → Net *${formatInr(lot.bestBid.netFarmerPayout)}*`
        : lot.status === MarketListingStatus.PENDING_INSPECTOR_REVIEW
          ? '⏳ Pending Human Inspector Review'
          : lot.status === MarketListingStatus.AWAITING_FARMER_CONFIRMATION
            ? '✅ Approved by Inspector — Waiting for Your YES to Go LIVE'
            : 'No bids yet';

      return `• *${lot.cropName}* (${lot.quantityKg} kg) — ${lot.status.replace(/_/g, ' ')}\n  ${bidInfo}`;
    });

    buttons.push({ label: '🌾 List New Crop', action: 'REAL_START_LISTING' });

    await this.metaClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName,
      locale,
      text: `📊 *Your Harvest Lots & Anonymous Bids:*\n\n${lines.join('\n\n')}`,
      buttons: buttons.slice(0, 3),
    });
  }

  private async ensureFarmerRecords(storedPhone: string, displayName: string) {
    return this.prisma.$transaction(async (tx) => {
      const farmerRole = await tx.role.upsert({
        where: { code: 'FARMER' },
        update: {},
        create: {
          code: 'FARMER',
          description: 'Manage a farmer profile, farms, produce, and sale decisions.',
        },
      });

      let farmerUser = await tx.user.findUnique({
        where: { phoneNumber: storedPhone },
      });
      if (!farmerUser) {
        farmerUser = await tx.user.create({
          data: {
            phoneNumber: storedPhone,
            displayName,
            roles: { create: { roleId: farmerRole.id } },
          },
        });
      }

      await tx.farmerProfile.upsert({
        where: { userId: farmerUser.id },
        update: {},
        create: {
          userId: farmerUser.id,
          preferredLocale: 'en',
          onboardingStatus: 'COMPLETE',
        },
      });

      const convo = await tx.whatsAppConversation.upsert({
        where: { phoneNumber: storedPhone },
        update: {},
        create: {
          phoneNumber: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          preferredLocale: 'en',
        },
      });

      const draft = await tx.marketListingDraft.upsert({
        where: { phoneNumber: storedPhone },
        update: { farmerUserId: farmerUser.id },
        create: {
          farmerUserId: farmerUser.id,
          phoneNumber: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          location: 'Karnataka',
          preferredLocale: convo.preferredLocale || 'en',
          channel: MarketChannel.WHATSAPP,
          step: 'ASK_CROP',
        },
      });

      return { farmerUser, convo, draft };
    });
  }
}
