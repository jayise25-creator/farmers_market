export type DemoWhatsAppLocale = 'en' | 'hi' | 'kn';

export interface WhatsAppActionButton {
  label: string;
  action: string;
}

export function normalizeDemoLocale(locale?: string | null): DemoWhatsAppLocale {
  if (locale === 'hi' || locale === 'kn') {
    return locale;
  }
  return 'en';
}

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function buildLocaleChangedReply(locale: DemoWhatsAppLocale): {
  text: string;
  buttons: WhatsAppActionButton[];
} {
  switch (locale) {
    case 'hi':
      return {
        text:
          '🌐 भाषा हिन्दी में बदल दी गई है।\n' +
          'नमस्ते बसवराज पाटिल जी! फसल सूचीबद्ध करने के लिए फसल का नाम भेजें या नीचे दिए गए त्वरित विकल्प का उपयोग करें।',
        buttons: [
          { label: '⚡ ब्याडगी मिर्च सूचीबद्ध करें (1500 kg)', action: 'QUICK_LIST_CHILLI' },
          { label: '📊 मेरी बोलियां देखें', action: 'CHECK_BIDS' },
        ],
      };
    case 'kn':
      return {
        text:
          '🌐 ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.\n' +
          'ನಮಸ್ಕಾರ ಬಸವರಾಜ ಪಾಟೀಲ್ ಅವರೆ! ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಲು ಬೆಳೆಯ ಹೆಸರನ್ನು ಕಳುಹಿಸಿ ಅಥವಾ ಕೆಳಗಿನ ತ್ವರಿತ ಬಟನ್ ಒತ್ತಿ.',
        buttons: [
          { label: '⚡ ಬ್ಯಾಡಗಿ ಮೆಣಸಿನಕಾಯಿ ಪಟ್ಟಿ ಮಾಡಿ (1500 kg)', action: 'QUICK_LIST_CHILLI' },
          { label: '📊 ನನ್ನ ಬಿಡ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ', action: 'CHECK_BIDS' },
        ],
      };
    default:
      return {
        text:
          '🌐 Language switched to English.\n' +
          'Namaste Basavaraj Patil ji! Send a crop name to list fresh harvest, or tap a quick action below.',
        buttons: [
          { label: '⚡ List Byadgi Chilli (1500 kg)', action: 'QUICK_LIST_CHILLI' },
          { label: '📊 Check My Active Lots', action: 'CHECK_BIDS' },
        ],
      };
  }
}

export function buildAskCropReply(locale: DemoWhatsAppLocale): string {
  switch (locale) {
    case 'hi':
      return '🌾 कृपया बताएं कि आप कौन सी फसल बेचना चाहते हैं? (उदाहरण: ब्याडगी लाल मिर्च, अरहर दाल, हल्दी)';
    case 'kn':
      return '🌾 ನೀವು ಯಾವ ಬೆಳೆಯನ್ನು ಮಾರಾಟ ಮಾಡಲು ಬಯಸುತ್ತೀರಿ? (ಉದಾ: ಬ್ಯಾಡಗಿ ಒಣ ಮೆಣಸಿನಕಾಯಿ, ತೊಗರಿ ಬೇಳೆ, ಅರಿಶಿನ)';
    default:
      return '🌾 Great! Which crop would you like to list for verified buyers? (e.g. Byadgi Chilli, Tur Dal, Turmeric)';
  }
}

export function buildAskQtyReply(locale: DemoWhatsAppLocale, cropName: string): string {
  switch (locale) {
    case 'hi':
      return `📦 "${cropName}" के लिए आपके पास कुल कितनी मात्रा (किलोग्राम / kg में) उपलब्ध है? (उदाहरण: 1500)`;
    case 'kn':
      return `📦 "${cropName}" ಬೆಳೆಯ ಎಷ್ಟು ಪ್ರಮಾಣ (ಕೆಜಿ / kg ನಲ್ಲಿ) ಲಭ್ಯವಿದೆ? (ಉದಾ: 1500)`;
    default:
      return `📦 Got it — *${cropName}*.\nHow many kilograms (kg) are available in this harvest lot? (e.g. 1500)`;
  }
}

export function buildAskPriceReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
  qtyKg: number,
): string {
  switch (locale) {
    case 'hi':
      return `💰 ${qtyKg.toLocaleString('en-IN')} kg ${cropName} के लिए आपका न्यूनतम आरक्षित मूल्य (₹ प्रति kg) क्या है? (उदाहरण: 180)`;
    case 'kn':
      return `💰 ${qtyKg.toLocaleString('en-IN')} kg ${cropName} ಗಾಗಿ ನಿಮ್ಮ ಕನಿಷ್ಠ ಮೀಸಲು ಬೆಲೆ (₹ ಪ್ರತಿ kg) ಎಷ್ಟು? (ಉದಾ: 180)`;
    default:
      return `💰 Noted: *${qtyKg.toLocaleString('en-IN')} kg of ${cropName}*.\nWhat is your private minimum reserve price (₹ per kg)? (e.g. 180)`;
  }
}

export function buildInvalidNumberReply(locale: DemoWhatsAppLocale, unitLabel: string): string {
  switch (locale) {
    case 'hi':
      return `कृपया केवल मान्य संख्या (${unitLabel}) दर्ज करें, जैसे 1500 या 180।`;
    case 'kn':
      return `ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಸಂಖ್ಯೆಯನ್ನು (${unitLabel}) ನಮೂದಿಸಿ, ಉದಾಹರಣೆಗೆ 1500 ಅಥವಾ 180.`;
    default:
      return `Please enter a whole number (${unitLabel}), for example 1500 or 180.`;
  }
}

export function buildListingCreatedReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
  qtyKg: number,
  reservePerKg: number,
): { text: string; buttons: WhatsAppActionButton[] } {
  const qtyText = qtyKg.toLocaleString('en-IN');
  switch (locale) {
    case 'hi':
      return {
        text:
          `✅ आपका लॉट अब सत्यापित खरीदारों के लिए लाइव है!\n` +
          `• फसल: ${cropName}\n` +
          `• मात्रा: ${qtyText} kg\n` +
          `• किसान का आरक्षित मूल्य: ₹${reservePerKg}/kg (गोपनीय)\n\n` +
          `सत्यापित खरीदार दाईं ओर लाइव मार्केटप्लेस से बोली लगा सकते हैं।`,
        buttons: [{ label: '📊 मेरी बोलियां देखें', action: 'CHECK_BIDS' }],
      };
    case 'kn':
      return {
        text:
          `✅ ನಿಮ್ಮ ಬೆಳೆ ಪಟ್ಟಿ ಪರಿಶೀಲಿತ ಖರೀದಿದಾರರಿಗೆ ಲೈವ್ ಆಗಿದೆ!\n` +
          `• ಬೆಳೆ: ${cropName}\n` +
          `• ಪ್ರಮಾಣ: ${qtyText} kg\n` +
          `• ರೈತರ ಮೀಸಲು ಬೆಲೆ: ₹${reservePerKg}/kg (ಗೌಪ್ಯ)\n\n` +
          `ಪರಿಶೀಲಿತ ಖರೀದಿದಾರರು ಬಲಭಾಗದ ಮಾರುಕಟ್ಟೆಯಿಂದ ಬಿಡ್ ಮಾಡಬಹುದು.`,
        buttons: [{ label: '📊 ನನ್ನ ಬಿಡ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ', action: 'CHECK_BIDS' }],
      };
    default:
      return {
        text:
          `✅ Your produce lot is now LIVE for KYC-verified buyers!\n` +
          `• Crop: *${cropName}*\n` +
          `• Quantity: *${qtyText} kg*\n` +
          `• Reserve Price: *₹${reservePerKg}/kg* (protected)\n\n` +
          `Watch the Verified Buyer Marketplace on the right — any new bid will notify you here immediately.`,
        buttons: [{ label: '📊 Check My Active Lots', action: 'CHECK_BIDS' }],
      };
  }
}

export function buildBidNotificationReply(
  locale: DemoWhatsAppLocale,
  params: {
    listingId: string;
    cropName: string;
    quantityKg: number;
    bidderName: string;
    bidPerKg: number;
    grossAmount: number;
    commissionAmount: number;
    netFarmerPayout: number;
  },
): { text: string; buttons: WhatsAppActionButton[] } {
  const qty = params.quantityKg.toLocaleString('en-IN');
  const gross = formatInr(params.grossAmount);
  const fee = formatInr(params.commissionAmount);
  const net = formatInr(params.netFarmerPayout);

  switch (locale) {
    case 'hi':
      return {
        text:
          `🔔 नया सत्यापित खरीदार प्रस्ताव प्राप्त हुआ!\n\n` +
          `• फसल: ${params.cropName} (${qty} kg)\n` +
          `• खरीदार: ${params.bidderName} (KYC सत्यापित)\n` +
          `• बोली मूल्य: ₹${params.bidPerKg}/kg\n` +
          `━━━━━━━━━━━━━━━━\n` +
          `• कुल सकल बोली राशि: ${gross}\n` +
          `• पारदर्शी प्लेटफ़ॉर्म शुल्क (1.5% कैप): -${fee}\n` +
          `• किसान को शुद्ध प्राप्ति (98.5%): ${net}\n\n` +
          `अंतिम निर्णय पूरी तरह आपका है। क्या आप यह प्रस्ताव स्वीकार करते हैं?`,
        buttons: [
          { label: '✅ प्रस्ताव स्वीकार करें', action: `ACCEPT_BID:${params.listingId}` },
          { label: '❌ अस्वीकार करें', action: `REJECT_BID:${params.listingId}` },
        ],
      };
    case 'kn':
      return {
        text:
          `🔔 ಪರಿಶೀಲಿತ ಖರೀದಿದಾರರಿಂದ ಹೊಸ ಬಿಡ್ ಬಂದಿದೆ!\n\n` +
          `• ಬೆಳೆ: ${params.cropName} (${qty} kg)\n` +
          `• ಖರೀದಿದಾರರು: ${params.bidderName} (KYC ಪರಿಶೀಲಿತ)\n` +
          `• ಬಿಡ್ ದರ: ₹${params.bidPerKg}/kg\n` +
          `━━━━━━━━━━━━━━━━\n` +
          `• ಒಟ್ಟು ಬಿಡ್ ಮೊತ್ತ: ${gross}\n` +
          `• ಪಾರದರ್ಶಕ ಶುಲ್ಕ (1.5% ಮಿತಿ): -${fee}\n` +
          `• ರೈತರಿಗೆ ನಿವ್ವಳ ಪಾವತಿ (98.5%): ${net}\n\n` +
          `ಅಂತಿಮ ನಿರ್ಧಾರ ನಿಮ್ಮದಾಗಿದೆ. ಈ ಆಫರ್ ಸ್ವೀಕರಿಸುತ್ತೀರಾ?`,
        buttons: [
          { label: '✅ ಆಫರ್ ಸ್ವೀಕರಿಸಿ', action: `ACCEPT_BID:${params.listingId}` },
          { label: '❌ ತಿರಸ್ಕರಿಸಿ', action: `REJECT_BID:${params.listingId}` },
        ],
      };
    default:
      return {
        text:
          `🔔 *New Verified Buyer Bid Received!*\n\n` +
          `• Crop Lot: *${params.cropName}* (${qty} kg)\n` +
          `• Verified Buyer: *${params.bidderName}*\n` +
          `• Bid Offer: *₹${params.bidPerKg}/kg*\n` +
          `━━━━━━━━━━━━━━━━\n` +
          `• Gross Bid Amount: *${gross}*\n` +
          `• Transparent Capped Commission (1.5%): *-${fee}*\n` +
          `• Net Realisation to Farmer (98.5%): *${net}*\n\n` +
          `You hold 100% final sale authority. Accept this offer?`,
        buttons: [
          { label: '✅ Accept Offer', action: `ACCEPT_BID:${params.listingId}` },
          { label: '❌ Reject Offer', action: `REJECT_BID:${params.listingId}` },
        ],
      };
  }
}

export function buildBidDecisionReply(
  locale: DemoWhatsAppLocale,
  accepted: boolean,
  params: {
    cropName: string;
    bidderName: string;
    bidPerKg: number;
    netFarmerPayout: number;
  },
): string {
  const net = formatInr(params.netFarmerPayout);
  if (accepted) {
    switch (locale) {
      case 'hi':
        return (
          `🎉 सौदा पक्का हुआ! किसान की अंतिम स्वीकृति दर्ज की गई।\n\n` +
          `• फसल: ${params.cropName}\n` +
          `• स्वीकृत खरीदार: ${params.bidderName} @ ₹${params.bidPerKg}/kg\n` +
          `• किसान को शुद्ध भुगतान: ${net}\n\n` +
          `खरीदार को पिकअप और एस्क्रो भुगतान निर्देश भेज दिए गए हैं।`
        );
      case 'kn':
        return (
          `🎉 ಮಾರಾಟ ಖಚಿತವಾಗಿದೆ! ರೈತರ ಅಂತಿಮ ಒಪ್ಪಿಗೆ ದಾಖಲಾಗಿದೆ.\n\n` +
          `• ಬೆಳೆ: ${params.cropName}\n` +
          `• ಖರೀದಿದಾರರು: ${params.bidderName} @ ₹${params.bidPerKg}/kg\n` +
          `• ರೈತರಿಗೆ ನಿವ್ವಳ ಮೊತ್ತ: ${net}\n\n` +
          `ಖರೀದಿದಾರರಿಗೆ ಎಸ್ಕ್ರೋ ಪಾವತಿ ಮತ್ತು ಪಿಕಪ್ ಸೂಚನೆ ಕಳುಹಿಸಲಾಗಿದೆ.`
        );
      default:
        return (
          `🎉 *Sale Confirmed — Farmer Final Authority Executed!*\n\n` +
          `• Crop: *${params.cropName}*\n` +
          `• Accepted Buyer: *${params.bidderName}* @ *₹${params.bidPerKg}/kg*\n` +
          `• Locked Net Farmer Payout: *${net}*\n\n` +
          `Buyer escrow settlement and APMC pickup dispatch notice sent to ${params.bidderName}.`
        );
    }
  }

  switch (locale) {
    case 'hi':
      return (
        `↩️ प्रस्ताव अस्वीकार किया गया (${params.cropName} - ${params.bidderName} @ ₹${params.bidPerKg}/kg)।\n` +
        `आपकी फसल अभी भी खुले बाज़ार में अन्य सत्यापित बोलियों के लिए उपलब्ध है।`
      );
    case 'kn':
      return (
        `↩️ ಆಫರ್ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ (${params.cropName} - ${params.bidderName} @ ₹${params.bidPerKg}/kg).\n` +
        `ನಿಮ್ಮ ಬೆಳೆ ಇತರ ಪರಿಶೀಲಿತ ಖರೀದಿದಾರರ ಬಿಡ್‌ಗಳಿಗಾಗಿ ಮುಕ್ತವಾಗಿದೆ.`
      );
    default:
      return (
        `↩️ *Offer Declined by Farmer.*\n` +
        `You declined ${params.bidderName}'s offer of ₹${params.bidPerKg}/kg for *${params.cropName}*.\n` +
        `You retain full crop custody and buyers can still submit improved bids.`
      );
  }
}
