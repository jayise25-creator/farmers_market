import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import {
  MarketChannel,
  MarketListingStatus,
  VerificationAuditAction,
  VerificationDocumentType,
  VerificationStatus,
  VerificationSubjectType,
  VerificationSubmissionStatus,
  VerificationType,
  WhatsAppMessageDirection,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AiService,
  buildOffTopicPoliteReply,
  detectMessageLocale,
  isFarmerQuestionOrDoubt,
  isUnrelatedOffTopicMessage,
  normalizeIndicDigits,
} from '../ai/ai.service';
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
import {
  buildAskCropTipSuffix,
  buildBidAcceptedReply,
  buildCustomerSupportMenuReply,
  buildFarmerOnboardCropsFollowUpReply,
  buildFarmerOnboardLocationFollowUpReply,
  buildFarmerOnboardQueuedReply,
  buildFarmerOnboardStep1NameReply,
  buildFarmerOnboardStep2LocationReply,
  buildFarmerOnboardStep3CropsReply,
  buildLotCancelledBeforePublishReply,
  buildLotPublishedLiveReply,
  buildLotWithdrawnReply,
  buildMediaDownloadFailedReply,
  buildMediaQueuedReply,
  buildPhotoMismatchReply,
  buildRealAskMediaReply,
  buildSupportCallbackLoggedReply,
  buildVoiceFallbackReply,
  formatStepLabelForSupport,
  withCustomerSupportButton,
} from './whatsapp-i18n';

function formatInboundSummary(msg: ParsedInboundMessage): string {
  if (msg.text?.trim()) return msg.text.trim();
  if (msg.caption?.trim()) return msg.caption.trim();
  const act = (msg.buttonAction ?? '').trim();
  if (act) {
    if (act === 'LOCALE:en') return '🌐 English';
    if (act === 'LOCALE:hi') return '🌐 हिन्दी';
    if (act === 'LOCALE:kn') return '🌐 ಕನ್ನಡ';
    if (act === 'REAL_START_LISTING' || act === 'START_GUIDED_LISTING') {
      return '🌾 List New Crop';
    }
    if (act === 'REAL_CHECK_BIDS' || act === 'CHECK_BIDS') {
      return '📊 Check My Bids';
    }
    if (act === 'REAL_CONTINUE_DRAFT') return '🌾 Continue Listing';
    if (act === 'ONBOARD_USE_NAME') return '✅ Confirm My Name';
    if (act === 'ONBOARD_SKIP_FOLLOWUP') return '⏭️ Skip & Continue';
    if (act === 'SUPPORT_MENU') return '☎️ Customer Support';
    if (act === 'SUPPORT_REQUEST_CALL') return '📞 Request Executive Callback';
    if (act === 'SUPPORT_RESUME') return '↩️ Resume Previous Step';
    if (act === 'SUPPORT_MAIN_MENU') return '🌾 Main Menu';
    if (act.startsWith('ONBOARD_CROPS:')) return `🌱 ${act.slice('ONBOARD_CROPS:'.length)}`;
    if (act.startsWith('SELECT_CROP:')) return `🌾 ${act.slice('SELECT_CROP:'.length)}`;
    if (act.startsWith('SELECT_QTY:')) return `📦 ${act.slice('SELECT_QTY:'.length)} kg`;
    if (act.startsWith('SELECT_PRICE:')) return `💰 ₹${act.slice('SELECT_PRICE:'.length)}/kg`;
    if (act.startsWith('SET_DURATION:')) return `⏱️ ${act.slice('SET_DURATION:'.length)} Hours`;
    if (act.startsWith('REAL_CONFIRM_PUBLISH:') || act.startsWith('CONFIRM_PUBLISH:')) {
      return '✅ Yes, Put LIVE';
    }
    if (act.startsWith('REAL_CANCEL_PUBLISH:') || act.startsWith('CANCEL_PUBLISH:')) {
      return '❌ Cancel Listing';
    }
    if (act.startsWith('REAL_ACCEPT_BID:')) return '⭐ Accept Selected Bid';
    if (act.startsWith('REAL_WITHDRAW:')) return '🚪 Sell Elsewhere (₹0)';
    return act;
  }
  if (msg.kind === 'image') return '📷 Crop Photo Attached';
  if (msg.kind === 'video') return '🎥 Crop Video Attached';
  if (msg.kind === 'audio') return '🎤 Voice Note Sent';
  return `[${msg.kind.toUpperCase()}]`;
}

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

    // 0. Master Command: "reset" -> wipe all DB data for this farmer & restart from Step 1/3
    const rawCommand = (msg.text ?? msg.caption ?? '').trim();
    if (/^\/?(reset|रीसेट|ರೀಸೆಟ್)$/i.test(rawCommand) && !msg.buttonAction) {
      await this.resetFarmerAndStartOnboarding({
        phoneNumber: digits,
        startOnboarding: true,
        notifyResetComplete: true,
      });
      return;
    }

    const { farmerUser, farmerProfile, convo, draft } = await this.ensureFarmerRecords(
      storedPhone,
      displayName,
    );

    let locale: DemoWhatsAppLocale = normalizeDemoLocale(
      draft.preferredLocale || convo.preferredLocale,
    );

    const inboundSummary = formatInboundSummary(msg);

    const shouldSendSeededFirstVideo =
      farmerProfile.onboardingStatus === 'COMPLETE' &&
      typeof this.metaClient.sendWelcomeVideo === 'function' &&
      typeof this.prisma.whatsAppMessage?.findFirst === 'function'
        ? !(await this.prisma.whatsAppMessage.findFirst({
            where: {
              conversationId: convo.id,
              OR: [
                { direction: WhatsAppMessageDirection.INBOUND },
                {
                  direction: WhatsAppMessageDirection.OUTBOUND,
                  messageType: 'VIDEO',
                },
              ],
            },
            select: { id: true },
          }))
        : false;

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

    if (shouldSendSeededFirstVideo) {
      await this.sendWelcomeVideoSafely({
        toPhone: storedPhone,
        farmerName: farmerUser.displayName ?? displayName,
        locale,
      });
    }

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
          const fallback = buildVoiceFallbackReply(locale);
          await this.metaClient.sendAndRecord({
            toPhone: storedPhone,
            farmerName: farmerUser.displayName ?? displayName,
            locale,
            text: fallback.text,
            buttons: fallback.buttons,
          });
          return;
        }
      }
    }

    // Auto-switch locale immediately to match whichever language the farmer typed/spoke in
    // (Skip on button clicks so tapping a button preserves the active language unless LOCALE:* is tapped)
    if (effectiveText && !msg.buttonAction) {
      const quickLoc = detectMessageLocale(effectiveText);
      if (quickLoc && quickLoc !== locale) {
        locale = quickLoc;
        await Promise.all([
          this.prisma.whatsAppConversation.update({
            where: { id: convo.id },
            data: { preferredLocale: locale },
          }),
          this.prisma.marketListingDraft.update({
            where: { id: draft.id },
            data: { preferredLocale: locale },
          }),
        ]);
      }
    }

    // 1.4 Customer Support Service (accessible from ANY step or menu without losing progress)
    const actionTrimmed = (msg.buttonAction ?? '').trim();
    if (actionTrimmed.startsWith('LOCALE:')) {
      const nextLoc = normalizeDemoLocale(actionTrimmed.slice('LOCALE:'.length));
      locale = nextLoc;
      await Promise.all([
        this.prisma.marketListingDraft.update({
          where: { id: draft.id },
          data: { preferredLocale: nextLoc },
        }),
        this.prisma.whatsAppConversation.updateMany({
          where: { phoneNumber: storedPhone },
          data: { preferredLocale: nextLoc },
        }),
        this.prisma.farmerProfile.updateMany({
          where: { userId: farmerUser.id },
          data: { preferredLocale: nextLoc },
        }),
      ]);
      if (draft.step.startsWith('SUPPORT:')) {
        await this.metaClient.sendAndRecord({
          toPhone: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          locale: nextLoc,
          ...buildCustomerSupportMenuReply(nextLoc, {
            stepLabel: formatStepLabelForSupport(draft.step, nextLoc),
            supportPhone: process.env.SUPPORT_EXECUTIVE_PHONE?.trim() || '+918867483330',
          }),
        });
        return;
      }
      if (farmerProfile.onboardingStatus !== 'COMPLETE') {
        await this.sendOnboardingPromptForStep(
          draft.step,
          storedPhone,
          farmerUser.displayName ?? displayName,
          draft.location,
          nextLoc,
          draft.cropName,
        );
        return;
      }
      await this.sendWelcomeMenu(storedPhone, farmerUser.displayName ?? displayName, nextLoc);
      return;
    }

    const handledSupport = await this.handleCustomerSupportFlow({
      action: actionTrimmed,
      text: effectiveText,
      storedPhone,
      farmerUserId: farmerUser.id,
      farmerName: farmerUser.displayName ?? displayName,
      locale,
      onboardingStatus: farmerProfile.onboardingStatus,
      draft,
    });
    if (handledSupport) return;

    // 1.5 First-Time Farmer Onboarding Flow (Collect Basic Details + Optional AI Follow-Up -> Human Inspector Queue)
    if (farmerProfile.onboardingStatus !== 'COMPLETE') {
      const handled = await this.handleFirstTimeFarmerOnboarding({
        farmerUserId: farmerUser.id,
        profileId: farmerProfile.id,
        onboardingStatus: farmerProfile.onboardingStatus,
        storedPhone,
        profileDisplayName: msg.profileName?.trim() || farmerUser.displayName || displayName,
        locale,
        draft,
        text: effectiveText,
        buttonAction: actionTrimmed,
      });
      if (handled) return;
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
          text: buildMediaDownloadFailedReply(locale),
        });
        return;
      }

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
        if (extracted.detectedLocale && extracted.detectedLocale !== locale) {
          locale = extracted.detectedLocale;
        }
        cropName = extracted.cropName ?? cropName;
        quantityKg = extracted.quantityKg ?? quantityKg;
        reservePricePerKg = extracted.reservePricePerKg ?? reservePricePerKg;
        biddingDurationHours =
          extracted.biddingDurationHours ?? biddingDurationHours;
      }

      if (!cropName || !quantityKg || !reservePricePerKg || !biddingDurationHours) {
        const updatedDraft = await this.prisma.marketListingDraft.update({
          where: { id: draft.id },
          data: {
            preferredLocale: locale,
            cropName,
            quantityKg,
            reservePricePerKg,
            biddingDurationHours,
            mediaUrl: downloaded.dataUrl,
            mediaMimeType: downloaded.mimeType,
            mediaType: msg.kind === 'video' ? 'VIDEO' : 'PHOTO',
          },
        });
        await this.promptNextMissingField(
          storedPhone,
          farmerUser.displayName ?? displayName,
          locale,
          updatedDraft,
        );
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
        preferredLocale: locale,
      });

      if (submission.outcome === 'REUPLOAD_REQUESTED') {
        const mismatchReply = buildPhotoMismatchReply(locale, {
          cropName,
          detectedCrop: submission.aiAdvisory.detectedCrop,
          farmerExplanation: submission.aiAdvisory.farmerExplanation,
        });
        await this.metaClient.sendAndRecord({
          toPhone: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          locale,
          text: mismatchReply.text,
          buttons: mismatchReply.buttons,
        });
        return;
      }

      const queuedReply = buildMediaQueuedReply(locale, {
        cropName,
        quantityKg,
        reservePricePerKg,
        biddingDurationHours,
        aiGrade: submission.aiAdvisory.grade,
        farmerExplanation: submission.aiAdvisory.farmerExplanation,
        mediaKind: msg.kind,
      });

      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName: farmerUser.displayName ?? displayName,
        locale,
        text: queuedReply.text,
        buttons: queuedReply.buttons,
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

    // 4. Handle Greetings & Menu Commands (EN / HI / KN)
    const normalizedText = normalizeIndicDigits(effectiveText).trim();
    const lower = normalizedText.toLowerCase();
    if (
      !normalizedText ||
      lower === 'hi' ||
      lower === 'hello' ||
      lower === 'namaste' ||
      lower === 'namaskara' ||
      lower === 'start' ||
      lower === 'menu' ||
      normalizedText === 'नमस्ते' ||
      normalizedText === 'नमस्कार' ||
      normalizedText === 'ನಮಸ್ಕಾರ'
    ) {
      await this.sendWelcomeMenu(
        storedPhone,
        farmerUser.displayName ?? displayName,
        locale,
      );
      return;
    }

    if (
      lower === 'bids' ||
      lower.includes('check bid') ||
      lower.includes('my bid') ||
      lower === 'status' ||
      normalizedText.includes('बोली') ||
      normalizedText.includes('बोलियां') ||
      normalizedText.includes('ಬಿಡ್')
    ) {
      // Only jump to bids summary if not asking a question like "what if I don't like bids?"
      if (!isFarmerQuestionOrDoubt(normalizedText)) {
        await this.sendFarmerLotsSummary(
          storedPhone,
          farmerUser.id,
          farmerUser.displayName ?? displayName,
          locale,
        );
        return;
      }
    }

    // 5. Handle Unrelated Off-Topic Queries OR Marketplace Questions (0 Gemini Credits Used!)
    if (
      isUnrelatedOffTopicMessage(normalizedText) ||
      isFarmerQuestionOrDoubt(normalizedText)
    ) {
      const answer = isUnrelatedOffTopicMessage(normalizedText)
        ? buildOffTopicPoliteReply(locale)
        : await this.ai.answerFarmerQuestion({
            question: normalizedText,
            locale,
            currentCrop: draft.cropName,
            currentStep: draft.step,
          });

      const buttons: EngineButton[] = draft.cropName
        ? [
            {
              label:
                locale === 'hi'
                  ? '🌾 सूची जारी रखें'
                  : locale === 'kn'
                    ? '🌾 ಮುಂದುವರಿಸಿ'
                    : '🌾 Continue Listing',
              action: 'REAL_CONTINUE_DRAFT',
            },
            {
              label:
                locale === 'hi'
                  ? '📊 मेरी लॉट देखें'
                  : locale === 'kn'
                    ? '📊 ನನ್ನ ಲಾಟ್‌ಗಳು'
                    : '📊 Check My Lots',
              action: 'REAL_CHECK_BIDS',
            },
          ]
        : [
            {
              label:
                locale === 'hi'
                  ? '🌾 नई फसल बेचें'
                  : locale === 'kn'
                    ? '🌾 ಹೊಸ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಿ'
                    : '🌾 List New Crop',
              action: 'REAL_START_LISTING',
            },
            {
              label:
                locale === 'hi'
                  ? '📊 मेरी बोलियां देखें'
                  : locale === 'kn'
                    ? '📊 ನನ್ನ ಬಿಡ್‌ಗಳು'
                    : '📊 Check My Bids',
              action: 'REAL_CHECK_BIDS',
            },
          ];

      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName: farmerUser.displayName ?? displayName,
        locale,
        text: answer,
        buttons,
      });
      return;
    }

    // 6. Step-aware numeric input + Multilingual AI NLU extraction
    let nextCrop = draft.cropName;
    let nextQty = draft.quantityKg;
    let nextPrice = draft.reservePricePerKg;
    let nextHours = draft.biddingDurationHours;

    const extracted = await this.ai.extractListingFieldsFromText({
      text: normalizedText,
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

    // Plain number disambiguation (including converted Indic digits!) based on current step
    const digitsOnly = normalizedText.replace(/[^\d]/g, '');
    const plainNum =
      digitsOnly && /^[\d,\s]+$/.test(normalizedText)
        ? Number.parseInt(digitsOnly, 10)
        : null;

    if (plainNum && plainNum > 0) {
      if (draft.step === 'ASK_QTY' && !extracted.quantityKg) {
        nextQty = plainNum;
      } else if (draft.step === 'ASK_PRICE' && !extracted.reservePricePerKg) {
        nextPrice = plainNum;
      } else if (draft.step === 'ASK_BID_DURATION' && !extracted.biddingDurationHours) {
        nextHours = plainNum;
      }
    } else if (
      !nextCrop &&
      draft.step === 'ASK_CROP' &&
      normalizedText.length >= 2 &&
      normalizedText.length <= 45 &&
      normalizedText.split(/\s+/).length <= 5 &&
      !isFarmerQuestionOrDoubt(normalizedText) &&
      !isUnrelatedOffTopicMessage(normalizedText)
    ) {
      nextCrop = normalizedText;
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
        preferredLocale: locale,
      });

      if (submission.outcome === 'QUEUED_FOR_INSPECTOR') {
        const queuedReply = buildMediaQueuedReply(locale, {
          cropName: updatedDraft.cropName,
          quantityKg: updatedDraft.quantityKg,
          reservePricePerKg: updatedDraft.reservePricePerKg,
          biddingDurationHours: updatedDraft.biddingDurationHours,
          aiGrade: submission.aiAdvisory.grade,
          farmerExplanation: submission.aiAdvisory.farmerExplanation,
          mediaKind: updatedDraft.mediaType === 'VIDEO' ? 'video' : 'photo',
        });
        await this.metaClient.sendAndRecord({
          toPhone: storedPhone,
          farmerName: farmerUser.displayName ?? displayName,
          locale,
          text: queuedReply.text,
          buttons: queuedReply.buttons,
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
      await Promise.all([
        this.prisma.marketListingDraft.update({
          where: { id: draftId },
          data: { preferredLocale: nextLoc },
        }),
        this.prisma.whatsAppConversation.updateMany({
          where: { phoneNumber: storedPhone },
          data: { preferredLocale: nextLoc },
        }),
      ]);
      await this.sendWelcomeMenu(storedPhone, farmerName, nextLoc);
      return;
    }

    if (action === 'REAL_CONTINUE_DRAFT') {
      const currentDraft = await this.prisma.marketListingDraft.findUniqueOrThrow({
        where: { id: draftId },
      });
      await this.promptNextMissingField(storedPhone, farmerName, locale, currentDraft);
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
      const reply = buildLotPublishedLiveReply(locale, published);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: reply.text,
        buttons: reply.buttons,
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
      const reply = buildLotCancelledBeforePublishReply(locale, cancelled.cropName);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: reply.text,
        buttons: reply.buttons,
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
      const reply = buildBidAcceptedReply(locale, {
        cropName: accepted.listing.cropName,
        quantityKg: accepted.listing.quantityKg,
        aliasCode: accepted.order?.aliasCode ?? 'Verified Buyer',
        pricePerKg: accepted.order?.pricePerKg ?? 0,
        netFarmerPayout: accepted.order?.netFarmerPayout ?? 0,
        orderId: accepted.order?.id ?? 'order',
      });
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: reply.text,
        buttons: reply.buttons,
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
      const reply = buildLotWithdrawnReply(locale, withdrawn.listing.cropName);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: reply.text,
        buttons: reply.buttons,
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
        text: prompt.text + buildAskCropTipSuffix(locale),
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

    const mediaPrompt = buildRealAskMediaReply(locale, {
      cropName: draft.cropName,
      quantityKg: draft.quantityKg,
      reservePricePerKg: draft.reservePricePerKg,
      biddingDurationHours: draft.biddingDurationHours,
    });
    await this.metaClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName,
      locale,
      text: mediaPrompt.text,
      buttons: mediaPrompt.buttons,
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

    // Cycle cleanly EN -> HI -> KN -> EN OR use language switcher bar on /farmer
    const nextLocaleButton: EngineButton =
      locale === 'en'
        ? { label: '🌐 हिन्दी', action: 'LOCALE:hi' }
        : locale === 'hi'
          ? { label: '🌐 ಕನ್ನಡ', action: 'LOCALE:kn' }
          : { label: '🌐 English', action: 'LOCALE:en' };

    const buttons: EngineButton[] = [
      {
        label:
          locale === 'hi'
            ? '🌾 नई फसल बेचें'
            : locale === 'kn'
              ? '🌾 ಹೊಸ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಿ'
              : '🌾 List New Crop',
        action: 'REAL_START_LISTING',
      },
      {
        label:
          locale === 'hi'
            ? '📊 मेरी बोलियां देखें'
            : locale === 'kn'
              ? '📊 ನನ್ನ ಬಿಡ್‌ಗಳು'
              : '📊 Check My Bids',
        action: 'REAL_CHECK_BIDS',
      },
      nextLocaleButton,
    ];

    return this.metaClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName,
      locale,
      text,
      buttons: withCustomerSupportButton(buttons, locale),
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
      const emptyText =
        locale === 'hi'
          ? '📋 अभी आपकी कोई सक्रिय फसल लॉट नहीं है। अपनी पहली फसल बेचने के लिए नीचे दबाएं!'
          : locale === 'kn'
            ? '📋 ನಿಮ್ಮ ಯಾವುದೇ ಸಕ್ರಿಯ ಬೆಳೆ ಲಾಟ್‌ಗಳಿಲ್ಲ. ಮೊದಲ ಬೆಳೆ ಸೇರಿಸಲು ಕೆಳಗೆ ಒತ್ತಿ!'
            : '📋 You do not have any active crop lots yet. Tap below to list your first harvest!';
      const btnLabel =
        locale === 'hi'
          ? '🌾 नई फसल बेचें'
          : locale === 'kn'
            ? '🌾 ಹೊಸ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಿ'
            : '🌾 List New Crop';

      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: emptyText,
        buttons: [{ label: btnLabel, action: 'REAL_START_LISTING' }],
      });
      return;
    }

    const buttons: EngineButton[] = [];
    const lines = rawLots.map((raw) => {
      const lot = this.marketplace.formatFarmerListing(raw);
      if (lot.status === MarketListingStatus.AWAITING_FARMER_CONFIRMATION) {
        buttons.push({
          label:
            locale === 'hi'
              ? `✅ ${lot.cropName.split(' ')[0]} LIVE करें`
              : locale === 'kn'
                ? `✅ ${lot.cropName.split(' ')[0]} LIVE ಮಾಡಿ`
                : `✅ Put ${lot.cropName.split(' ')[0]} LIVE`,
          action: `REAL_CONFIRM_PUBLISH:${lot.id}`,
        });
      } else if (lot.status === MarketListingStatus.LIVE_FOR_BIDS && lot.bestBid) {
        buttons.push({
          label:
            locale === 'hi'
              ? `⭐ स्वीकारें ${lot.bestBid.aliasCode.replace('Verified Buyer ', '')}`
              : locale === 'kn'
                ? `⭐ ಒಪ್ಪಿ ${lot.bestBid.aliasCode.replace('Verified Buyer ', '')}`
                : `⭐ Accept ${lot.bestBid.aliasCode.replace('Verified Buyer ', '')}`,
          action: `REAL_ACCEPT_BID:${lot.id}:${lot.bestBid.id}`,
        });
      }

      const bidInfo = lot.bestBid
        ? locale === 'hi'
          ? `${lot.bids.length} बोली • ⭐ सर्वोत्तम: *${lot.bestBid.aliasCode}* → शुद्ध *${formatInr(lot.bestBid.netFarmerPayout)}*`
          : locale === 'kn'
            ? `${lot.bids.length} ಬಿಡ್ • ⭐ ಉತ್ತಮ: *${lot.bestBid.aliasCode}* → ನಿವ್ವಳ *${formatInr(lot.bestBid.netFarmerPayout)}*`
            : `${lot.bids.length} Bid(s) • ⭐ Best: *${lot.bestBid.aliasCode}* → Net *${formatInr(lot.bestBid.netFarmerPayout)}*`
        : lot.status === MarketListingStatus.PENDING_INSPECTOR_REVIEW
          ? locale === 'hi'
            ? '⏳ मानव निरीक्षक की जांच लंबित'
            : locale === 'kn'
              ? '⏳ ಮಾನವ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ'
              : '⏳ Pending Human Inspector Review'
          : lot.status === MarketListingStatus.AWAITING_FARMER_CONFIRMATION
            ? locale === 'hi'
              ? '✅ निरीक्षक द्वारा पास — LIVE करने की आपकी अनुमति बाकी'
              : locale === 'kn'
                ? '✅ ಅಧಿಕಾರಿ ಅನುಮೋದಿಸಿದ್ದಾರೆ — LIVE ಮಾಡಲು ನಿಮ್ಮ ಒಪ್ಪಿಗೆ ಬಾಕಿ'
                : '✅ Approved by Inspector — Waiting for Your YES to Go LIVE'
            : locale === 'hi'
              ? 'अभी कोई बोली नहीं'
              : locale === 'kn'
                ? 'ಇನ್ನೂ ಯಾವುದೇ ಬಿಡ್ ಇಲ್ಲ'
                : 'No bids yet';

      return `• *${lot.cropName}* (${lot.quantityKg} kg) — ${lot.status.replace(/_/g, ' ')}\n  ${bidInfo}`;
    });

    buttons.push({
      label:
        locale === 'hi'
          ? '🌾 नई फसल बेचें'
          : locale === 'kn'
            ? '🌾 ಹೊಸ ಬೆಳೆ ಸೇರಿಸಿ'
            : '🌾 List New Crop',
      action: 'REAL_START_LISTING',
    });

    const header =
      locale === 'hi'
        ? '📊 *आपकी फसल लॉट और गुप्त बोलियां:*'
        : locale === 'kn'
          ? '📊 *ನಿಮ್ಮ ಬೆಳೆ ಲಾಟ್‌ಗಳು ಮತ್ತು ಅನಾಮಧೇಯ ಬಿಡ್‌ಗಳು:*'
          : '📊 *Your Harvest Lots & Anonymous Bids:*';

    await this.metaClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName,
      locale,
      text: `${header}\n\n${lines.join('\n\n')}`,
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

      const farmerProfile = await tx.farmerProfile.upsert({
        where: { userId: farmerUser.id },
        update: {},
        create: {
          userId: farmerUser.id,
          preferredLocale: 'en',
          onboardingStatus: 'NOT_STARTED',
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

      return { farmerUser, farmerProfile, convo, draft };
    });
  }

  private async sendOnboardingPromptForStep(
    step: string,
    storedPhone: string,
    farmerName: string,
    location: string,
    locale: DemoWhatsAppLocale,
    savedCrops?: string | null,
  ): Promise<void> {
    if (step === 'ONBOARD_LOCATION_FOLLOWUP') {
      const analysis =
        typeof this.ai?.analyzeOnboardingDetail === 'function'
          ? await this.ai.analyzeOnboardingDetail({
              kind: 'location',
              value: location,
              farmerName,
              locale,
            })
          : {
              needsFollowUp: true,
              normalizedSummary: location,
              followUpQuestion: `✅ *${location}* is saved! Could you optionally add your Village / Taluk / Pincode?`,
            };
      const prompt = buildFarmerOnboardLocationFollowUpReply(locale, {
        savedLocation: location,
        aiPrompt:
          analysis.followUpQuestion ??
          `✅ *${location}* is saved! Add Village / Taluk or skip.`,
      });
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: prompt.text,
        buttons: withCustomerSupportButton(prompt.buttons, locale),
      });
      return;
    }
    if (step === 'ONBOARD_LOCATION') {
      const prompt = buildFarmerOnboardStep2LocationReply(locale, farmerName);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: prompt.text,
        buttons: withCustomerSupportButton(prompt.buttons, locale),
      });
      return;
    }
    if (step === 'ONBOARD_CROPS_FOLLOWUP') {
      const cropsVal = savedCrops?.trim() || 'Farm Produce';
      const analysis =
        typeof this.ai?.analyzeOnboardingDetail === 'function'
          ? await this.ai.analyzeOnboardingDetail({
              kind: 'crops',
              value: cropsVal,
              farmerName,
              location,
              locale,
            })
          : {
              needsFollowUp: true,
              normalizedSummary: cropsVal,
              followUpQuestion: `✅ *${cropsVal}* is saved! Optionally add acres or variety, or skip.`,
            };
      const prompt = buildFarmerOnboardCropsFollowUpReply(locale, {
        savedCrops: cropsVal,
        aiPrompt:
          analysis.followUpQuestion ??
          `✅ *${cropsVal}* is saved! Add acres/variety or skip to submit.`,
      });
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: prompt.text,
        buttons: withCustomerSupportButton(prompt.buttons, locale),
      });
      return;
    }
    if (step === 'ONBOARD_CROPS') {
      const prompt = buildFarmerOnboardStep3CropsReply(locale, location);
      await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName,
        locale,
        text: prompt.text,
        buttons: withCustomerSupportButton(prompt.buttons, locale),
      });
      return;
    }
    const prompt = buildFarmerOnboardStep1NameReply(locale, farmerName);
    await this.metaClient.sendAndRecord({
      toPhone: storedPhone,
      farmerName,
      locale,
      text: prompt.text,
      buttons: withCustomerSupportButton(prompt.buttons, locale),
    });
  }

  private async handleCustomerSupportFlow(params: {
    action: string;
    text: string;
    storedPhone: string;
    farmerUserId: string;
    farmerName: string;
    locale: DemoWhatsAppLocale;
    onboardingStatus: string;
    draft: {
      id: string;
      farmerName: string;
      location: string;
      step: string;
      cropName: string | null;
      quantityKg: number | null;
      reservePricePerKg: number | null;
      biddingDurationHours: number | null;
    };
  }): Promise<boolean> {
    const supportPhone = process.env.SUPPORT_EXECUTIVE_PHONE?.trim() || '+918867483330';
    const cleanText = params.text.trim();
    const isExplicitHelpText =
      !params.action &&
      Boolean(cleanText) &&
      (/^\s*(help|support|customer\s*support|customer\s*care|helpline)\s*$/i.test(cleanText) ||
        /\b(customer\s*support|customer\s*care|call\s+executive|talk\s+to\s+(someone|human|executive|agent)|facing\s+difficulty)\b/i.test(
          cleanText,
        ) ||
        /ग्राहक\s*सहायता|कॉल\s*करें|मदद\s*चाहिए|ಗ್ರಾಹಕ\s*ಸಹಾಯ|ಕರೆ\s*ಮಾಡಿ|ಸಹಾಯ\s*ಬೇಕು/.test(
          cleanText,
        ));

    const prevStep = params.draft.step.startsWith('SUPPORT:')
      ? params.draft.step.slice('SUPPORT:'.length) || 'ASK_CROP'
      : params.draft.step;

    if (params.action === 'SUPPORT_MENU' || isExplicitHelpText) {
      if (!params.draft.step.startsWith('SUPPORT:')) {
        await this.prisma.marketListingDraft.update({
          where: { id: params.draft.id },
          data: { step: `SUPPORT:${prevStep.slice(0, 31)}` },
        });
      }
      const reply = buildCustomerSupportMenuReply(params.locale, {
        stepLabel: formatStepLabelForSupport(prevStep, params.locale),
        supportPhone,
      });
      await this.metaClient.sendAndRecord({
        toPhone: params.storedPhone,
        farmerName: params.farmerName,
        locale: params.locale,
        text: reply.text,
        buttons: reply.buttons,
      });
      return true;
    }

    if (params.action === 'SUPPORT_RESUME') {
      await this.prisma.marketListingDraft.update({
        where: { id: params.draft.id },
        data: { step: prevStep },
      });
      if (params.onboardingStatus !== 'COMPLETE' || prevStep.startsWith('ONBOARD_')) {
        await this.sendOnboardingPromptForStep(
          prevStep,
          params.storedPhone,
          params.farmerName,
          params.draft.location,
          params.locale,
          params.draft.cropName,
        );
        return true;
      }
      if (prevStep.startsWith('ASK_')) {
        await this.promptNextMissingField(
          params.storedPhone,
          params.farmerName,
          params.locale,
          params.draft,
        );
        return true;
      }
      await this.sendWelcomeMenu(params.storedPhone, params.farmerName, params.locale);
      return true;
    }

    if (params.action === 'SUPPORT_MAIN_MENU') {
      const targetStep =
        params.onboardingStatus !== 'COMPLETE' ? prevStep : 'ASK_CROP';
      await this.prisma.marketListingDraft.update({
        where: { id: params.draft.id },
        data: { step: targetStep },
      });
      if (params.onboardingStatus !== 'COMPLETE') {
        await this.sendOnboardingPromptForStep(
          targetStep,
          params.storedPhone,
          params.farmerName,
          params.draft.location,
          params.locale,
          params.draft.cropName,
        );
      } else {
        await this.sendWelcomeMenu(params.storedPhone, params.farmerName, params.locale);
      }
      return true;
    }

    const isSubmittingDifficulty =
      params.action === 'SUPPORT_REQUEST_CALL' ||
      (params.draft.step.startsWith('SUPPORT:') && !params.action && Boolean(cleanText));

    if (isSubmittingDifficulty) {
      const stepDesc = formatStepLabelForSupport(prevStep, 'en');
      const issueNote =
        params.action === 'SUPPORT_REQUEST_CALL'
          ? `Executive call requested while on ${stepDesc}`
          : cleanText.slice(0, 180);

      const ticket = await this.prisma.$transaction(async (tx) => {
        const supportCase = await tx.verificationCase.create({
          data: {
            type: VerificationType.MOBILE,
            subjectType: VerificationSubjectType.FARMER,
            status: VerificationStatus.PENDING,
            submissionStatus: VerificationSubmissionStatus.PENDING,
            subjectUserId: params.farmerUserId,
            submittedByUserId: params.farmerUserId,
            applicantName: `[SUPPORT CALL] ${params.farmerName} (${params.storedPhone})`,
            location: params.draft.location,
            officerNotes: `Difficulty at ${stepDesc}: ${issueNote}`,
          },
        });

        await tx.verificationDocument.create({
          data: {
            verificationCaseId: supportCase.id,
            documentType: VerificationDocumentType.FARM_LAND_RECORD,
            documentNumber: params.storedPhone,
            fileName: `Support Call (${stepDesc}): ${issueNote}`.slice(0, 200),
            fileUrl: 'whatsapp://customer-support',
            status: VerificationSubmissionStatus.PENDING,
          },
        });

        await tx.verificationAuditEvent.create({
          data: {
            verificationCaseId: supportCase.id,
            actorUserId: params.farmerUserId,
            action: VerificationAuditAction.SUBMITTED,
            notes: `Farmer requested executive call at ${stepDesc}: ${issueNote}`,
          },
        });

        return supportCase;
      });

      const loggedMsg = buildSupportCallbackLoggedReply(params.locale, {
        ticketId: ticket.id,
        stepLabel: formatStepLabelForSupport(prevStep, params.locale),
        supportPhone,
        issueNote,
      });
      await this.metaClient.sendAndRecord({
        toPhone: params.storedPhone,
        farmerName: params.farmerName,
        locale: params.locale,
        text: loggedMsg.text,
        buttons: loggedMsg.buttons,
      });
      return true;
    }

    return false;
  }

  private async sendWelcomeVideoSafely(params: {
    toPhone: string;
    farmerName?: string;
    locale: DemoWhatsAppLocale;
  }): Promise<void> {
    if (typeof this.metaClient.sendWelcomeVideo !== 'function') {
      return;
    }
    try {
      await this.metaClient.sendWelcomeVideo({
        toPhone: params.toPhone,
        farmerName: params.farmerName,
        locale: params.locale,
      });
    } catch (err) {
      this.logger.warn(
        `Non-blocking welcome video dispatch failed: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }
  }

  private async handleFirstTimeFarmerOnboarding(params: {
    farmerUserId: string;
    profileId: string;
    onboardingStatus: string;
    storedPhone: string;
    profileDisplayName: string;
    locale: DemoWhatsAppLocale;
    draft: {
      id: string;
      farmerName: string;
      location: string;
      step: string;
      cropName?: string | null;
    };
    text: string;
    buttonAction: string;
  }): Promise<boolean> {
    const cleanText = normalizeIndicDigits(params.text).trim();
    const lower = cleanText.toLowerCase();
    const isGreeting =
      !cleanText ||
      lower === 'hi' ||
      lower === 'hello' ||
      lower === 'namaste' ||
      lower === 'namaskara' ||
      lower === 'start' ||
      lower === 'menu' ||
      cleanText === 'नमस्ते' ||
      cleanText === 'नमस्कार' ||
      cleanText === 'ನಮಸ್ಕಾರ';

    // Very first message ever from this farmer -> move to ONBOARD_NAME & ask Step 1/3
    if (
      params.onboardingStatus === 'NOT_STARTED' ||
      !params.draft.step.startsWith('ONBOARD_')
    ) {
      await Promise.all([
        this.prisma.farmerProfile.update({
          where: { id: params.profileId },
          data: {
            onboardingStatus: 'PROFILE_IN_PROGRESS',
            preferredLocale: params.locale,
          },
        }),
        this.prisma.marketListingDraft.update({
          where: { id: params.draft.id },
          data: {
            step: 'ONBOARD_NAME',
            preferredLocale: params.locale,
          },
        }),
      ]);
      const step1 = buildFarmerOnboardStep1NameReply(
        params.locale,
        params.profileDisplayName,
      );
      await this.sendWelcomeVideoSafely({
        toPhone: params.storedPhone,
        farmerName: params.profileDisplayName,
        locale: params.locale,
      });
      await this.metaClient.sendAndRecord({
        toPhone: params.storedPhone,
        farmerName: params.profileDisplayName,
        locale: params.locale,
        text: step1.text,
        buttons: withCustomerSupportButton(step1.buttons, params.locale),
      });
      return true;
    }

    const isSkipFollowUp =
      params.buttonAction === 'ONBOARD_SKIP_FOLLOWUP' ||
      /^(skip|no|nope|na|n\/a|none|next|continue|done|submit|ok|later|not now|don'?t know|dont know|नहीं|आगे|छोड़ें|स्किप|ಬೇಡ|ಮುಂದೆ)$/i.test(
        cleanText,
      );

    // Step 1/3: Capture Farmer Full Name -> ask Step 2/3 Location
    if (params.draft.step === 'ONBOARD_NAME') {
      const candidateName =
        params.buttonAction === 'ONBOARD_USE_NAME'
          ? params.profileDisplayName
          : cleanText;

      if (
        !candidateName ||
        candidateName.length < 2 ||
        isGreeting ||
        isUnrelatedOffTopicMessage(candidateName) ||
        isFarmerQuestionOrDoubt(candidateName)
      ) {
        const prefix = isUnrelatedOffTopicMessage(candidateName)
          ? `${buildOffTopicPoliteReply(params.locale)}\n\n`
          : '';
        const step1 = buildFarmerOnboardStep1NameReply(
          params.locale,
          params.profileDisplayName,
        );
        await this.metaClient.sendAndRecord({
          toPhone: params.storedPhone,
          farmerName: params.profileDisplayName,
          locale: params.locale,
          text: `${prefix}${step1.text}`,
          buttons: withCustomerSupportButton(step1.buttons, params.locale),
        });
        return true;
      }

      const safeName = candidateName.slice(0, 120);
      await Promise.all([
        this.prisma.user.update({
          where: { id: params.farmerUserId },
          data: { displayName: safeName },
        }),
        this.prisma.whatsAppConversation.updateMany({
          where: { phoneNumber: params.storedPhone },
          data: { farmerName: safeName },
        }),
        this.prisma.marketListingDraft.update({
          where: { id: params.draft.id },
          data: { farmerName: safeName, step: 'ONBOARD_LOCATION' },
        }),
      ]);

      const step2 = buildFarmerOnboardStep2LocationReply(params.locale, safeName);
      await this.metaClient.sendAndRecord({
        toPhone: params.storedPhone,
        farmerName: safeName,
        locale: params.locale,
        text: step2.text,
        buttons: withCustomerSupportButton(step2.buttons, params.locale),
      });
      return true;
    }

    // Step 2/3: Save Location Immediately -> Optional AI Follow-Up if broad (never blocking!)
    if (params.draft.step === 'ONBOARD_LOCATION') {
      if (!cleanText || cleanText.length < 2 || isGreeting) {
        const step2 = buildFarmerOnboardStep2LocationReply(
          params.locale,
          params.draft.farmerName,
        );
        await this.metaClient.sendAndRecord({
          toPhone: params.storedPhone,
          farmerName: params.draft.farmerName,
          locale: params.locale,
          text: step2.text,
          buttons: withCustomerSupportButton(step2.buttons, params.locale),
        });
        return true;
      }

      const safeLocation = cleanText.slice(0, 140);
      const analysis =
        typeof this.ai?.analyzeOnboardingDetail === 'function'
          ? await this.ai.analyzeOnboardingDetail({
              kind: 'location',
              value: safeLocation,
              farmerName: params.draft.farmerName,
              locale: params.locale,
            })
          : { needsFollowUp: false, normalizedSummary: safeLocation };

      if (analysis.needsFollowUp && analysis.followUpQuestion) {
        await this.prisma.marketListingDraft.update({
          where: { id: params.draft.id },
          data: { location: safeLocation, step: 'ONBOARD_LOCATION_FOLLOWUP' },
        });
        const followUp = buildFarmerOnboardLocationFollowUpReply(params.locale, {
          savedLocation: safeLocation,
          aiPrompt: analysis.followUpQuestion,
        });
        await this.metaClient.sendAndRecord({
          toPhone: params.storedPhone,
          farmerName: params.draft.farmerName,
          locale: params.locale,
          text: followUp.text,
          buttons: followUp.buttons,
        });
        return true;
      }

      await this.prisma.marketListingDraft.update({
        where: { id: params.draft.id },
        data: { location: safeLocation, step: 'ONBOARD_CROPS' },
      });

      const step3 = buildFarmerOnboardStep3CropsReply(params.locale, safeLocation);
      await this.metaClient.sendAndRecord({
        toPhone: params.storedPhone,
        farmerName: params.draft.farmerName,
        locale: params.locale,
        text: step3.text,
        buttons: withCustomerSupportButton(step3.buttons, params.locale),
      });
      return true;
    }

    // Step 2b (Optional Non-Blocking Follow-Up): Enrich saved location OR proceed as-is on skip
    if (params.draft.step === 'ONBOARD_LOCATION_FOLLOWUP') {
      const enrichedLocation =
        isSkipFollowUp || !cleanText || cleanText.length < 2 || isGreeting
          ? params.draft.location
          : `${params.draft.location} — ${cleanText}`.slice(0, 180);

      await this.prisma.marketListingDraft.update({
        where: { id: params.draft.id },
        data: { location: enrichedLocation, step: 'ONBOARD_CROPS' },
      });

      const step3 = buildFarmerOnboardStep3CropsReply(params.locale, enrichedLocation);
      await this.metaClient.sendAndRecord({
        toPhone: params.storedPhone,
        farmerName: params.draft.farmerName,
        locale: params.locale,
        text: step3.text,
        buttons: withCustomerSupportButton(step3.buttons, params.locale),
      });
      return true;
    }

    // Step 3/3: Save Crops Immediately -> Optional AI Follow-Up if brief OR finalize cleanly
    if (params.draft.step === 'ONBOARD_CROPS') {
      const cropsAnswer = params.buttonAction.startsWith('ONBOARD_CROPS:')
        ? params.buttonAction.slice('ONBOARD_CROPS:'.length).trim()
        : cleanText;

      if (!cropsAnswer || cropsAnswer.length < 2 || isGreeting) {
        const step3 = buildFarmerOnboardStep3CropsReply(
          params.locale,
          params.draft.location,
        );
        await this.metaClient.sendAndRecord({
          toPhone: params.storedPhone,
          farmerName: params.draft.farmerName,
          locale: params.locale,
          text: step3.text,
          buttons: withCustomerSupportButton(step3.buttons, params.locale),
        });
        return true;
      }

      const analysis =
        typeof this.ai?.analyzeOnboardingDetail === 'function'
          ? await this.ai.analyzeOnboardingDetail({
              kind: 'crops',
              value: cropsAnswer,
              farmerName: params.draft.farmerName,
              location: params.draft.location,
              locale: params.locale,
            })
          : { needsFollowUp: false, normalizedSummary: cropsAnswer };

      if (analysis.needsFollowUp && analysis.followUpQuestion) {
        const savedCrops = cropsAnswer.slice(0, 160);
        await this.prisma.marketListingDraft.update({
          where: { id: params.draft.id },
          data: { cropName: savedCrops, step: 'ONBOARD_CROPS_FOLLOWUP' },
        });
        const followUp = buildFarmerOnboardCropsFollowUpReply(params.locale, {
          savedCrops,
          aiPrompt: analysis.followUpQuestion,
        });
        await this.metaClient.sendAndRecord({
          toPhone: params.storedPhone,
          farmerName: params.draft.farmerName,
          locale: params.locale,
          text: followUp.text,
          buttons: followUp.buttons,
        });
        return true;
      }

      await this.finalizeFarmerOnboardingToQueue({
        farmerUserId: params.farmerUserId,
        profileId: params.profileId,
        draftId: params.draft.id,
        farmerName: params.draft.farmerName,
        location: params.draft.location,
        cropsSummary: cropsAnswer,
        storedPhone: params.storedPhone,
        locale: params.locale,
      });
      return true;
    }

    // Step 3b (Optional Non-Blocking Follow-Up): Merge extra crop detail OR finalize immediately on skip
    if (params.draft.step === 'ONBOARD_CROPS_FOLLOWUP') {
      const baseCrops = params.draft.cropName?.trim() || 'Farm Crops';
      const finalCrops =
        isSkipFollowUp || !cleanText || cleanText.length < 2 || isGreeting
          ? baseCrops
          : `${baseCrops} — ${cleanText}`.slice(0, 180);

      await this.finalizeFarmerOnboardingToQueue({
        farmerUserId: params.farmerUserId,
        profileId: params.profileId,
        draftId: params.draft.id,
        farmerName: params.draft.farmerName,
        location: params.draft.location,
        cropsSummary: finalCrops,
        storedPhone: params.storedPhone,
        locale: params.locale,
      });
      return true;
    }

    return false;
  }

  private async finalizeFarmerOnboardingToQueue(params: {
    farmerUserId: string;
    profileId: string;
    draftId: string;
    farmerName: string;
    location: string;
    cropsSummary: string;
    storedPhone: string;
    locale: DemoWhatsAppLocale;
  }): Promise<void> {
    const verificationCase = await this.prisma.$transaction(async (tx) => {
      const existingPending = await tx.verificationCase.findFirst({
        where: {
          subjectUserId: params.farmerUserId,
          subjectType: VerificationSubjectType.FARMER,
          type: VerificationType.IDENTITY,
          submissionStatus: {
            in: [
              VerificationSubmissionStatus.PENDING,
              VerificationSubmissionStatus.UNDER_REVIEW,
              VerificationSubmissionStatus.MORE_INFO_REQUESTED,
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      const vCase = existingPending
        ? await tx.verificationCase.update({
            where: { id: existingPending.id },
            data: {
              status: VerificationStatus.PENDING,
              submissionStatus: VerificationSubmissionStatus.PENDING,
              applicantName: `${params.farmerName} (${params.storedPhone})`,
              location: params.location,
              submittedAt: new Date(),
            },
          })
        : await tx.verificationCase.create({
            data: {
              type: VerificationType.IDENTITY,
              subjectType: VerificationSubjectType.FARMER,
              status: VerificationStatus.PENDING,
              submissionStatus: VerificationSubmissionStatus.PENDING,
              subjectUserId: params.farmerUserId,
              submittedByUserId: params.farmerUserId,
              applicantName: `${params.farmerName} (${params.storedPhone})`,
              location: params.location,
            },
          });

      await tx.verificationDocument.create({
        data: {
          verificationCaseId: vCase.id,
          documentType: VerificationDocumentType.FARM_LAND_RECORD,
          documentNumber: params.storedPhone,
          fileName: `WhatsApp Farm & Crops: ${params.cropsSummary.slice(0, 180)}`,
          fileUrl: 'whatsapp://farmer-onboarding',
          status: VerificationSubmissionStatus.PENDING,
        },
      });

      await tx.verificationAuditEvent.create({
        data: {
          verificationCaseId: vCase.id,
          actorUserId: params.farmerUserId,
          action: VerificationAuditAction.SUBMITTED,
          notes: `First-time WhatsApp farmer onboarding submitted (${params.location} | ${params.cropsSummary.slice(0, 120)})`,
        },
      });

      await tx.farmerProfile.update({
        where: { id: params.profileId },
        data: { onboardingStatus: 'COMPLETE' },
      });

      await tx.marketListingDraft.update({
        where: { id: params.draftId },
        data: { step: 'ASK_CROP', cropName: null },
      });

      return vCase;
    });

    const queuedMsg = buildFarmerOnboardQueuedReply(params.locale, {
      farmerName: params.farmerName,
      location: params.location,
      crops: params.cropsSummary,
      storedPhone: params.storedPhone,
      caseId: verificationCase.id,
    });

    await this.metaClient.sendAndRecord({
      toPhone: params.storedPhone,
      farmerName: params.farmerName,
      locale: params.locale,
      text: queuedMsg.text,
      buttons: withCustomerSupportButton(queuedMsg.buttons, params.locale),
    });
  }

  /**
   * Completely erases all database records belonging to a farmer (listings, bids, orders,
   * verification cases, drafts, messages, profiles, sessions, and user record), then
   * re-initialises them as a brand-new user and optionally immediately starts Step 1/3 onboarding.
   */
  async resetFarmerAndStartOnboarding(params: {
    phoneNumber: string;
    startOnboarding?: boolean;
    notifyResetComplete?: boolean;
  }) {
    const digits = toWhatsAppDigits(params.phoneNumber);
    const storedPhone = toStoredPhone(digits);
    const barePhone =
      digits.startsWith('91') && digits.length === 12
        ? `+${digits.slice(2)}`
        : null;
    const spacedPhone =
      digits.startsWith('91') && digits.length === 12
        ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
        : null;
    const phoneVariants = Array.from(
      new Set([
        storedPhone,
        ...(barePhone ? [barePhone] : []),
        ...(spacedPhone ? [spacedPhone] : []),
      ]),
    );

    await this.prisma.$transaction(async (tx) => {
      const users = await tx.user.findMany({
        where: { phoneNumber: { in: phoneVariants } },
        select: { id: true },
      });
      const userIds = users.map((u) => u.id);

      // 1. Delete Marketplace orders, bids, buyer aliases, AI analyses, and listings for this farmer
      if (tx.marketListing?.findMany) {
        const listings = await tx.marketListing.findMany({
          where: {
            OR: [
              ...(userIds.length > 0 ? [{ farmerUserId: { in: userIds } }] : []),
              { farmerPhone: { in: phoneVariants } },
            ],
          },
          select: { id: true },
        });
        const listingIds = listings.map((l) => l.id);

        if (tx.marketOrder?.deleteMany) {
          await tx.marketOrder.deleteMany({
            where: {
              OR: [
                { farmerPhone: { in: phoneVariants } },
                ...(listingIds.length > 0 ? [{ listingId: { in: listingIds } }] : []),
              ],
            },
          });
        }
        if (listingIds.length > 0) {
          if (tx.marketBid?.deleteMany) {
            await tx.marketBid.deleteMany({
              where: { listingId: { in: listingIds } },
            });
          }
          if (tx.marketBuyerAlias?.deleteMany) {
            await tx.marketBuyerAlias.deleteMany({
              where: { listingId: { in: listingIds } },
            });
          }
          if (tx.aiCropAnalysis?.deleteMany) {
            await tx.aiCropAnalysis.deleteMany({
              where: { listingId: { in: listingIds } },
            });
          }
          if (tx.marketListing?.deleteMany) {
            await tx.marketListing.deleteMany({
              where: { id: { in: listingIds } },
            });
          }
        }
      }

      if (tx.demoProduceListing?.deleteMany) {
        await tx.demoProduceListing.deleteMany({
          where: { farmerPhone: { in: phoneVariants } },
        });
      }

      // 2. Delete Verification Cases & child verification/media records for this farmer
      if (userIds.length > 0 && tx.verificationCase?.findMany) {
        const cases = await tx.verificationCase.findMany({
          where: {
            OR: [
              { subjectUserId: { in: userIds } },
              { submittedByUserId: { in: userIds } },
            ],
          },
          select: { id: true },
        });
        const caseIds = cases.map((c) => c.id);

        if (tx.verificationReview?.deleteMany) {
          await tx.verificationReview.deleteMany({
            where: {
              OR: [
                { reviewerUserId: { in: userIds } },
                ...(caseIds.length > 0 ? [{ verificationCaseId: { in: caseIds } }] : []),
              ],
            },
          });
        }
        if (caseIds.length > 0) {
          if (tx.verificationCheck?.deleteMany) {
            await tx.verificationCheck.deleteMany({
              where: { verificationCaseId: { in: caseIds } },
            });
          }
          await tx.verificationAuditEvent.deleteMany({
            where: { verificationCaseId: { in: caseIds } },
          });
          await tx.verificationDocument.deleteMany({
            where: { verificationCaseId: { in: caseIds } },
          });
        }
        if (tx.mediaAsset?.deleteMany) {
          await tx.mediaAsset.deleteMany({
            where: {
              OR: [
                { ownerUserId: { in: userIds } },
                ...(caseIds.length > 0 ? [{ verificationCaseId: { in: caseIds } }] : []),
              ],
            },
          });
        }
        if (caseIds.length > 0) {
          await tx.verificationCase.deleteMany({
            where: { id: { in: caseIds } },
          });
        }
      }

      // 3. Delete WhatsApp messages, conversations, and listing drafts
      if (tx.whatsAppConversation?.findMany) {
        const convos = await tx.whatsAppConversation.findMany({
          where: { phoneNumber: { in: phoneVariants } },
          select: { id: true },
        });
        const convoIds = convos.map((c) => c.id);
        if (convoIds.length > 0 && tx.whatsAppMessage?.deleteMany) {
          await tx.whatsAppMessage.deleteMany({
            where: { conversationId: { in: convoIds } },
          });
        }
      }
      if (tx.marketListingDraft?.deleteMany) {
        await tx.marketListingDraft.deleteMany({
          where: {
            OR: [
              ...(userIds.length > 0 ? [{ farmerUserId: { in: userIds } }] : []),
              { phoneNumber: { in: phoneVariants } },
            ],
          },
        });
      }
      if (tx.whatsAppConversation?.deleteMany) {
        await tx.whatsAppConversation.deleteMany({
          where: { phoneNumber: { in: phoneVariants } },
        });
      }

      // 4. Delete farm/produce domain hierarchy, auth sessions, roles, and User row
      if (userIds.length > 0) {
        if (tx.farmerProfile?.findMany) {
          const fps = await tx.farmerProfile.findMany({
            where: { userId: { in: userIds } },
            select: { id: true },
          });
          const fpIds = fps.map((fp) => fp.id);
          if (fpIds.length > 0) {
            if (tx.listing?.findMany) {
              const coreListings = await tx.listing.findMany({
                where: { farmerProfileId: { in: fpIds } },
                select: { id: true },
              });
              const coreListingIds = coreListings.map((l) => l.id);
              if (coreListingIds.length > 0 && tx.listingReserveTerms?.deleteMany) {
                await tx.listingReserveTerms.deleteMany({
                  where: { listingId: { in: coreListingIds } },
                });
              }
              if (tx.listing?.deleteMany) {
                await tx.listing.deleteMany({
                  where: { farmerProfileId: { in: fpIds } },
                });
              }
            }
            if (tx.produceLot?.deleteMany) {
              await tx.produceLot.deleteMany({
                where: { farmerProfileId: { in: fpIds } },
              });
            }
            if (tx.farm?.findMany) {
              const farms = await tx.farm.findMany({
                where: { farmerProfileId: { in: fpIds } },
                select: { id: true },
              });
              const farmIds = farms.map((f) => f.id);
              if (farmIds.length > 0 && tx.farmAddress?.deleteMany) {
                await tx.farmAddress.deleteMany({
                  where: { farmId: { in: farmIds } },
                });
              }
              if (tx.farm?.deleteMany) {
                await tx.farm.deleteMany({
                  where: { farmerProfileId: { in: fpIds } },
                });
              }
            }
          }
          if (tx.farmerProfile?.deleteMany) {
            await tx.farmerProfile.deleteMany({
              where: { userId: { in: userIds } },
            });
          } else if (tx.farmerProfile?.updateMany) {
            await tx.farmerProfile.updateMany({
              where: { userId: { in: userIds } },
              data: { onboardingStatus: 'NOT_STARTED', preferredLocale: 'en' },
            });
          }
        }

        if (tx.authSession?.findMany) {
          const sessions = await tx.authSession.findMany({
            where: { userId: { in: userIds } },
            select: { id: true },
          });
          const sessionIds = sessions.map((s) => s.id);
          if (sessionIds.length > 0 && tx.refreshTokenRecord?.deleteMany) {
            await tx.refreshTokenRecord.deleteMany({
              where: { sessionId: { in: sessionIds } },
            });
          }
          if (tx.authSession?.deleteMany) {
            await tx.authSession.deleteMany({
              where: { userId: { in: userIds } },
            });
          }
        }
        if (tx.otpChallenge?.deleteMany) {
          await tx.otpChallenge.deleteMany({
            where: { userId: { in: userIds } },
          });
        }
        if (tx.notification?.deleteMany) {
          await tx.notification.deleteMany({
            where: { userId: { in: userIds } },
          });
        }
        if (tx.consentRecord?.deleteMany) {
          await tx.consentRecord.deleteMany({
            where: { userId: { in: userIds } },
          });
        }
        if (tx.auditLog?.deleteMany) {
          await tx.auditLog.deleteMany({
            where: { actorUserId: { in: userIds } },
          });
        }
        if (tx.organisationInvitation?.deleteMany) {
          await tx.organisationInvitation.deleteMany({
            where: {
              OR: [
                { createdByUserId: { in: userIds } },
                { acceptedByUserId: { in: userIds } },
              ],
            },
          });
        }
        if (tx.organisationMember?.deleteMany) {
          await tx.organisationMember.deleteMany({
            where: { userId: { in: userIds } },
          });
        }
        if (tx.userRole?.deleteMany) {
          await tx.userRole.deleteMany({
            where: { userId: { in: userIds } },
          });
        }

        const hasBuyerProfile = tx.buyerProfile?.findFirst
          ? await tx.buyerProfile.findFirst({
              where: { userId: { in: userIds } },
              select: { id: true },
            })
          : null;

        if (!hasBuyerProfile && tx.user?.deleteMany) {
          await tx.user.deleteMany({
            where: { id: { in: userIds } },
          });
        } else if (tx.user?.updateMany) {
          await tx.user.updateMany({
            where: { id: { in: userIds } },
            data: { displayName: 'Farmer' },
          });
        }
      }
    });

    const records = await this.ensureFarmerRecords(storedPhone, 'Farmer');

    let delivery: Record<string, unknown> | null = null;
    if (params.startOnboarding !== false) {
      await Promise.all([
        this.prisma.farmerProfile.update({
          where: { id: records.farmerProfile.id },
          data: { onboardingStatus: 'PROFILE_IN_PROGRESS', preferredLocale: 'en' },
        }),
        this.prisma.marketListingDraft.update({
          where: { id: records.draft.id },
          data: { step: 'ONBOARD_NAME', preferredLocale: 'en' },
        }),
      ]);

      const step1 = buildFarmerOnboardStep1NameReply('en', '');
      const prefix = params.notifyResetComplete
        ? '🔄 *Reset Complete!* All your previous records have been erased cleanly from our database. Starting fresh from Step 1:\n\n'
        : '';
      await this.sendWelcomeVideoSafely({
        toPhone: storedPhone,
        farmerName: 'Farmer',
        locale: 'en',
      });
      delivery = (await this.metaClient.sendAndRecord({
        toPhone: storedPhone,
        farmerName: 'Farmer',
        locale: 'en',
        text: `${prefix}${step1.text}`,
        buttons: withCustomerSupportButton(step1.buttons, 'en'),
      })) as Record<string, unknown>;
    }

    return {
      phoneNumber: storedPhone,
      onboardingStatus: params.startOnboarding !== false ? 'PROFILE_IN_PROGRESS' : 'NOT_STARTED',
      step: 'ONBOARD_NAME',
      delivery,
    };
  }
}
