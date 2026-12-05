import { formatInr, type DemoWhatsAppLocale } from '../demo/demo-whatsapp.helper';
import type { FarmerMaskedBid } from '../marketplace/marketplace.service';
import type { EngineButton } from './whatsapp-format';

export function buildAskCropTipSuffix(locale: DemoWhatsAppLocale): string {
  if (locale === 'hi') {
    return '\n\n_(💡 सुझाव: आप एक ही संदेश या वॉइस नोट में पूरी जानकारी भेज सकते हैं — जैसे: "15 क्विंटल ब्याडगी मिर्च भाव 185 रुपये 6 घंटे"!)_';
  }
  if (locale === 'kn') {
    return '\n\n_(💡 ಸಲಹೆ: ನೀವು ಒಂದೇ ಸಂದೇಶ ಅಥವಾ ವಾಯ್ಸ್ ನೋಟ್ ಮೂಲಕ ವಿವರ ಕಳುಹಿಸಬಹುದು — ಉದಾ: "1200 ಕೆಜಿ ನಾಸಿಕ್ ಈರುಳ್ಳಿ ಬೆಲೆ 38 ರೂ 12 ಗಂಟೆ"!)_';
  }
  return '\n\n_(💡 Tip: You can also type or send a voice note in English, हिन्दी, or ಕನ್ನಡ — e.g. "1500 kg Byadgi chilli, ₹185/kg, 6 hours"!)_';
}

export function buildVoiceFallbackReply(locale: DemoWhatsAppLocale): {
  text: string;
  buttons: EngineButton[];
} {
  if (locale === 'hi') {
    return {
      text: '🎤 वॉइस नोट प्राप्त हुआ! सटीक संख्या दर्ज करने के लिए कृपया अपनी फसल का विवरण टाइप करें या नीचे बटन चुनें:',
      buttons: [
        { label: '🌾 नई फसल बेचें', action: 'REAL_START_LISTING' },
        { label: '📊 मेरी बोलियां देखें', action: 'REAL_CHECK_BIDS' },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text: '🎤 ವಾಯ್ಸ್ ನೋಟ್ ಸ್ವೀಕರಿಸಲಾಗಿದೆ! ನಿಖರ ವಿವರಕ್ಕಾಗಿ ದಯವಿಟ್ಟು ನಿಮ್ಮ ಬೆಳೆ ವಿವರ ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ:',
      buttons: [
        { label: '🌾 ಹೊಸ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಿ', action: 'REAL_START_LISTING' },
        { label: '📊 ನನ್ನ ಬಿಡ್‌ಗಳು', action: 'REAL_CHECK_BIDS' },
      ],
    };
  }
  return {
    text: '🎤 Voice note received! Please type your crop details or tap an option below so we get the exact numbers right:',
    buttons: [
      { label: '🌾 List a Crop', action: 'REAL_START_LISTING' },
      { label: '📊 Check My Bids', action: 'REAL_CHECK_BIDS' },
    ],
  };
}

export function buildMediaDownloadFailedReply(locale: DemoWhatsAppLocale): string {
  if (locale === 'hi') {
    return '⚠️ व्हाट्सएप से फोटो/वीडियो डाउनलोड नहीं हो सका। कृपया अपनी फसल का साफ़ फोटो या छोटा वीडियो दोबारा भेजें।';
  }
  if (locale === 'kn') {
    return '⚠️ ವಾಟ್ಸಾಪ್‌ನಿಂದ ಫೋಟೋ/ವಿಡಿಯೋ ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೆಳೆಯ ಸ್ಪಷ್ಟ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ ಮತ್ತೆ ಕಳುಹಿಸಿ.';
  }
  return '⚠️ Could not download the media attachment from WhatsApp. Please resend a clear crop photo or short video.';
}

export function buildRealAskMediaReply(
  locale: DemoWhatsAppLocale,
  draft: {
    cropName: string;
    quantityKg: number;
    reservePricePerKg: number;
    biddingDurationHours: number;
  },
): { text: string; buttons: EngineButton[] } {
  const qty = draft.quantityKg.toLocaleString('en-IN');
  if (locale === 'hi') {
    return {
      text:
        `📸🎥 *चरण 5/5 — अपनी फसल का असली फोटो या वीडियो भेजें*\n` +
        `• *फसल:* ${draft.cropName}\n` +
        `• *मात्रा:* ${qty} kg\n` +
        `• *न्यूनतम भाव:* ₹${draft.reservePricePerKg}/kg\n` +
        `• *नीलामी समय:* ${draft.biddingDurationHours} घंटे\n\n` +
        `👇 नीचे बटन दबाकर या चैट में अपनी फसल का असली फोटो/वीडियो जोड़ें:`,
      buttons: [{ label: '📷 फोटो / वीडियो जोड़ें', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' }],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `📸🎥 *ಹಂತ 5/5 — ನಿಮ್ಮ ಬೆಳೆಯ ನಿಜವಾದ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ ಕಳುಹಿಸಿ*\n` +
        `• *ಬೆಳೆ:* ${draft.cropName}\n` +
        `• *ಪ್ರಮಾಣ:* ${qty} kg\n` +
        `• *ಕನಿಷ್ಠ ಬೆಲೆ:* ₹${draft.reservePricePerKg}/kg\n` +
        `• *ಬಿಡ್ಡಿಂಗ್ ಸಮಯ:* ${draft.biddingDurationHours} ಗಂಟೆಗಳು\n\n` +
        `👇 ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ ನಿಮ್ಮ ಬೆಳೆಯ ಸ್ಪಷ್ಟ ಫೋಟೋ/ವಿಡಿಯೋ ಸೇರಿಸಿ:`,
      buttons: [{ label: '📷 ಫೋಟೋ / ವಿಡಿಯೋ ಸೇರಿಸಿ', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' }],
    };
  }
  return {
    text:
      `📸🎥 *Step 5/5 — Send a Real Photo or Video of Your Crop*\n` +
      `• *Crop:* ${draft.cropName}\n` +
      `• *Quantity:* ${qty} kg\n` +
      `• *Reserve Price:* ₹${draft.reservePricePerKg}/kg\n` +
      `• *Bidding Window:* ${draft.biddingDurationHours} Hours`,
    buttons: [{ label: '📷 Upload Media', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' }],
  };
}

export function buildPhotoMismatchReply(
  locale: DemoWhatsAppLocale,
  params: {
    cropName: string;
    detectedCrop: string;
    farmerExplanation: string;
  },
): { text: string; buttons: EngineButton[] } {
  if (locale === 'hi') {
    return {
      text:
        `🚫 *फोटो चुनी हुई फसल से मेल नहीं खाता*\n` +
        `• *चुनी हुई फसल:* ${params.cropName}\n` +
        `• *फोटो में दिखा:* ${params.detectedCrop}\n\n` +
        `${params.farmerExplanation}\n\n` +
        `📎 *कृपया इस चैट में "${params.cropName}" का असली फोटो या वीडियो भेजें।*`,
      buttons: [
        { label: '📷 असली फोटो भेजें', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' },
        { label: '🌾 फसल बदलें', action: 'REAL_START_LISTING' },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `🚫 *ಫೋಟೋ ಆಯ್ಕೆಮಾಡಿದ ಬೆಳೆಗೆ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ*\n` +
        `• *ಆಯ್ಕೆಮಾಡಿದ ಬೆಳೆ:* ${params.cropName}\n` +
        `• *ಫೋಟೋದಲ್ಲಿ ಕಂಡುಬಂದಿದ್ದು:* ${params.detectedCrop}\n\n` +
        `${params.farmerExplanation}\n\n` +
        `📎 *ದಯವಿಟ್ಟು "${params.cropName}" ಬೆಳೆಯ ನಿಜವಾದ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ ಕಳುಹಿಸಿ.*`,
      buttons: [
        { label: '📷 ನಿಜವಾದ ಫೋಟೋ ಸೇರಿಸಿ', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' },
        { label: '🌾 ಬೆಳೆ ಬದಲಾಯಿಸಿ', action: 'REAL_START_LISTING' },
      ],
    };
  }
  return {
    text:
      `🚫 *Photo Does Not Match Selected Crop*\n` +
      `• *Crop Selected:* ${params.cropName}\n` +
      `• *Detected in Photo:* ${params.detectedCrop}\n\n` +
      `${params.farmerExplanation}\n\n` +
      `📎 *Please send a real photo or short video of ${params.cropName} in this chat.*`,
    buttons: [
      { label: '📷 Upload Real Crop Photo', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' },
      { label: '🌾 Change Crop', action: 'REAL_START_LISTING' },
    ],
  };
}

export function buildMediaQueuedReply(
  locale: DemoWhatsAppLocale,
  params: {
    cropName: string;
    quantityKg: number;
    reservePricePerKg: number;
    biddingDurationHours: number;
    aiGrade: string;
    farmerExplanation?: string;
    mediaKind: string;
  },
): { text: string; buttons: EngineButton[] } {
  const qty = params.quantityKg.toLocaleString('en-IN');
  const hasGrade = params.aiGrade && params.aiGrade !== 'UNGRADED';

  if (locale === 'hi') {
    const gradeLine = hasGrade
      ? `• *AI सुझाया ग्रेड:* ग्रेड ${params.aiGrade} _(सलाह — अंतिम निर्णय मानव निरीक्षक करेंगे)_\n`
      : '';
    return {
      text:
        `📸 *फोटो प्राप्त हुआ — मानव गुणवत्ता निरीक्षक (Human Inspector) को भेजा गया!*\n` +
        `• *फसल:* ${params.cropName} (${qty} kg @ ₹${params.reservePricePerKg}/kg)\n` +
        `• *नीलामी समय:* ${params.biddingDurationHours} घंटे\n` +
        `${gradeLine}` +
        (params.farmerExplanation ? `\n💬 ${params.farmerExplanation}\n` : '') +
        `\n👩‍🔬 *मानव गुणवत्ता निरीक्षक* अब आपकी फसल की जांच कर रहे हैं। उनकी मंजूरी मिलते ही हम आपसे LIVE करने की अंतिम अनुमति पूछेंगे!`,
      buttons: [
        { label: '📊 मेरी लॉट देखें', action: 'REAL_CHECK_BIDS' },
        { label: '🌾 दूसरी फसल बेचें', action: 'REAL_START_LISTING' },
      ],
    };
  }

  if (locale === 'kn') {
    const gradeLine = hasGrade
      ? `• *AI ಸಲಹೆಯ ಗ್ರೇಡ್:* ಗ್ರೇಡ್ ${params.aiGrade} _(ಸಲಹೆ ಮಾತ್ರ — ಮಾನವ ಅಧಿಕಾರಿ ಅಂತಿಮ ನಿರ್ಧಾರ ಮಾಡುತ್ತಾರೆ)_\n`
      : '';
    return {
      text:
        `📸 *ಬೆಳೆ ಫೋಟೋ ಸ್ವೀಕರಿಸಲಾಗಿದೆ — ಮಾನವ ಗುಣಮಟ್ಟದ ಅಧಿಕಾರಿಗೆ ಕಳುಹಿಸಲಾಗಿದೆ!*\n` +
        `• *ಬೆಳೆ:* ${params.cropName} (${qty} kg @ ₹${params.reservePricePerKg}/kg)\n` +
        `• *ಬಿಡ್ಡಿಂಗ್ ಸಮಯ:* ${params.biddingDurationHours} ಗಂಟೆಗಳು\n` +
        `${gradeLine}` +
        (params.farmerExplanation ? `\n💬 ${params.farmerExplanation}\n` : '') +
        `\n👩‍🔬 *ಮಾನವ ಗುಣಮಟ್ಟದ ಅಧಿಕಾರಿ (Human Inspector)* ಈಗ ನಿಮ್ಮ ಬೆಳೆಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದಾರೆ. ಅವರು ಅನುಮೋದಿಸಿದ ತಕ್ಷಣ LIVE ಮಾಡಲು ನಿಮ್ಮ ಅಂತಿಮ ಒಪ್ಪಿಗೆ ಕೇಳುತ್ತೇವೆ!`,
      buttons: [
        { label: '📊 ನನ್ನ ಲಾಟ್‌ಗಳು', action: 'REAL_CHECK_BIDS' },
        { label: '🌾 ಮತ್ತೊಂದು ಬೆಳೆ ಸೇರಿಸಿ', action: 'REAL_START_LISTING' },
      ],
    };
  }

  const gradeLine = hasGrade
    ? `• *AI Suggested Grade:* Grade ${params.aiGrade} _(Advisory — Human Inspector decides final grade)_\n`
    : '';
  return {
    text:
      `📸 *Crop Media Received — Sent to Human Quality Inspector!*\n` +
      `• *Crop:* ${params.cropName} (${qty} kg @ ₹${params.reservePricePerKg}/kg)\n` +
      `• *Bidding Window:* ${params.biddingDurationHours} Hours\n` +
      `${gradeLine}` +
      (params.farmerExplanation ? `\n💬 ${params.farmerExplanation}\n` : '') +
      `\n👩‍🔬 A *Human Quality Inspector* is now reviewing your uploaded ${params.mediaKind}. As soon as they approve it, we will message you right here to ask your final permission before going LIVE!`,
    buttons: [
      { label: '📊 Check My Lots', action: 'REAL_CHECK_BIDS' },
      { label: '🌾 List Another Crop', action: 'REAL_START_LISTING' },
    ],
  };
}

export function buildLotPublishedLiveReply(
  locale: DemoWhatsAppLocale,
  published: {
    id: string;
    cropName: string;
    quantityKg: number;
    reservePricePerKg: number;
    biddingDurationHours: number;
  },
): { text: string; buttons: EngineButton[] } {
  const qty = published.quantityKg.toLocaleString('en-IN');
  if (locale === 'hi') {
    return {
      text:
        `🟢 *बधाई हो! आपकी फसल अब खरीदारों के लिए LIVE है!*\n` +
        `• *फसल:* ${published.cropName} (${qty} kg)\n` +
        `• *न्यूनतम भाव:* ₹${published.reservePricePerKg}/kg\n` +
        `• *नीलामी समय:* ${published.biddingDurationHours} घंटे\n\n` +
        `सभी बोलियां यहाँ *गुप्त खरीदार कोड (Verified Buyer #B-xxx)* और सभी खर्च घटाकर *सबसे अधिक शुद्ध नकद (Best Net Payout)* सलाह के साथ आएंगी।`,
      buttons: [
        { label: '📊 बोलियां देखें', action: 'REAL_CHECK_BIDS' },
        { label: '🚪 कहीं और बेचें (₹0)', action: `REAL_WITHDRAW:${published.id}` },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `🟢 *ದೃಢೀಕರಿಸಲಾಗಿದೆ! ನಿಮ್ಮ ಬೆಳೆ ಈಗ ಖರೀದಿದಾರರಿಗೆ LIVE ಆಗಿದೆ!*\n` +
        `• *ಬೆಳೆ:* ${published.cropName} (${qty} kg)\n` +
        `• *ಕನಿಷ್ಠ ಬೆಲೆ:* ₹${published.reservePricePerKg}/kg\n` +
        `• *ಬಿಡ್ಡಿಂಗ್ ಸಮಯ:* ${published.biddingDurationHours} ಗಂಟೆಗಳು\n\n` +
        `ಎಲ್ಲಾ ಖರೀದಿದಾರರ ಬಿಡ್‌ಗಳು *ಅನಾಮಧೇಯ ಗುರುತು (Verified Buyer #B-xxx)* ಮತ್ತು *ಅತ್ಯುತ್ತಮ ನಿವ್ವಳ ಪಾವತಿ (Best Net Payout)* ಸಲಹೆಯೊಂದಿಗೆ ಇಲ್ಲಿಗೆ ಬರುತ್ತವೆ.`,
      buttons: [
        { label: '📊 ಬಿಡ್‌ಗಳನ್ನು ನೋಡಿ', action: 'REAL_CHECK_BIDS' },
        { label: '🚪 ಬೇರೆಡೆ ಮಾರಾಟ (₹0)', action: `REAL_WITHDRAW:${published.id}` },
      ],
    };
  }
  return {
    text:
      `🟢 *Confirmed! Your Lot Is Now LIVE for Buyers!*\n` +
      `• *Crop:* ${published.cropName} (${qty} kg)\n` +
      `• *Reserve Price:* ₹${published.reservePricePerKg}/kg\n` +
      `• *Bidding Timer:* ${published.biddingDurationHours} Hours\n\n` +
      `All buyer bids will arrive here with *Anonymous Buyer IDs* + *Best Net Payout* advice after all transport & fee costs.`,
    buttons: [
      { label: '📊 Check Bids', action: 'REAL_CHECK_BIDS' },
      { label: '🚪 Sell Elsewhere (₹0)', action: `REAL_WITHDRAW:${published.id}` },
    ],
  };
}

export function buildLotCancelledBeforePublishReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
): { text: string; buttons: EngineButton[] } {
  if (locale === 'hi') {
    return {
      text: `🛑 प्रकाशन से पहले रद्द किया गया (*${cropName}*)। आपकी फसल LIVE नहीं की गई और *₹0 शुल्क* लागू है।`,
      buttons: [{ label: '🌾 नई फसल बेचें', action: 'REAL_START_LISTING' }],
    };
  }
  if (locale === 'kn') {
    return {
      text: `🛑 ಪ್ರಕಟಿಸುವ ಮೊದಲು ರದ್ದುಪಡಿಸಲಾಗಿದೆ (*${cropName}*). ನಿಮ್ಮ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಲಾಗಿಲ್ಲ ಮತ್ತು *₹0 ಶುಲ್ಕ* ಅನ್ವಯಿಸುತ್ತದೆ.`,
      buttons: [{ label: '🌾 ಹೊಸ ಬೆಳೆ ಸೇರಿಸಿ', action: 'REAL_START_LISTING' }],
    };
  }
  return {
    text: `🛑 Cancelled before publication (*${cropName}*). Your crop was NOT listed and ₹0 fee applies.`,
    buttons: [{ label: '🌾 List New Crop', action: 'REAL_START_LISTING' }],
  };
}

export function buildBidAcceptedReply(
  locale: DemoWhatsAppLocale,
  params: {
    cropName: string;
    quantityKg: number;
    aliasCode: string;
    pricePerKg: number;
    netFarmerPayout: number;
    orderId: string;
  },
): { text: string; buttons: EngineButton[] } {
  const qty = params.quantityKg.toLocaleString('en-IN');
  const net = formatInr(params.netFarmerPayout);
  const shortOrder = params.orderId.slice(0, 8);

  if (locale === 'hi') {
    return {
      text:
        `🎉 *बोली स्वीकार की गई और नीलामी पूर्ण हुई!*\n` +
        `• *फसल:* ${params.cropName} (${qty} kg)\n` +
        `• *चयनित खरीदार:* ${params.aliasCode}\n` +
        `• *स्वीकृत भाव:* ₹${params.pricePerKg}/kg\n` +
        `• *शुद्ध नकद (Net In-Hand):* *${net}*\n\n` +
        `ऑर्डर #${shortOrder} अब भुगतान निपटान के लिए लॉक हो गया है।`,
      buttons: [
        { label: '📊 मेरी लॉट देखें', action: 'REAL_CHECK_BIDS' },
        { label: '🌾 दूसरी फसल बेचें', action: 'REAL_START_LISTING' },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `🎉 *ಬಿಡ್ ಒಪ್ಪಿಕೊಳ್ಳಲಾಗಿದೆ ಮತ್ತು ಬಿಡ್ಡಿಂಗ್ ಮುಕ್ತಾಯವಾಗಿದೆ!*\n` +
        `• *ಬೆಳೆ:* ${params.cropName} (${qty} kg)\n` +
        `• *ಆಯ್ಕೆಮಾಡಿದ ಖರೀದಿದಾರ:* ${params.aliasCode}\n` +
        `• *ಗೆದ್ದ ಬೆಲೆ:* ₹${params.pricePerKg}/kg\n` +
        `• *ನಿಮ್ಮ ಕೈಗೆ ಸಿಗುವ ನಿವ್ವಳ ಮೊತ್ತ:* *${net}*\n\n` +
        `ಆರ್ಡರ್ #${shortOrder} ಈಗ ಪಾವತಿಗೆ ಲಾಕ್ ಆಗಿದೆ.`,
      buttons: [
        { label: '📊 ನನ್ನ ಲಾಟ್‌ಗಳು', action: 'REAL_CHECK_BIDS' },
        { label: '🌾 ಮತ್ತೊಂದು ಬೆಳೆ ಸೇರಿಸಿ', action: 'REAL_START_LISTING' },
      ],
    };
  }
  return {
    text:
      `🎉 *Bid Accepted & Bidding Closed!*\n` +
      `• *Crop:* ${params.cropName} (${qty} kg)\n` +
      `• *Selected Buyer:* ${params.aliasCode}\n` +
      `• *Winning Price:* ₹${params.pricePerKg}/kg\n` +
      `• *Net Cash In-Hand:* *${net}*\n\n` +
      `Order #${shortOrder} is now locked for settlement.`,
    buttons: [
      { label: '📊 View My Lots', action: 'REAL_CHECK_BIDS' },
      { label: '🌾 List Another Crop', action: 'REAL_START_LISTING' },
    ],
  };
}

export function buildLotWithdrawnReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
): { text: string; buttons: EngineButton[] } {
  if (locale === 'hi') {
    return {
      text:
        `🚪 *नीलामी बंद — किसी को नहीं चुना (₹0 जुर्माना)*\n` +
        `आपकी फसल (*${cropName}*) हटा ली गई है। आप बिना किसी शुल्क के अपनी फसल कहीं भी बेचने के लिए 100% स्वतंत्र हैं।`,
      buttons: [{ label: '🌾 नई फसल बेचें', action: 'REAL_START_LISTING' }],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `🚪 *ಬಿಡ್ಡಿಂಗ್ ಮುಕ್ತಾಯ — ಯಾರನ್ನೂ ಆಯ್ಕೆ ಮಾಡಿಲ್ಲ (₹0 ದಂಡ)*\n` +
        `ನಿಮ್ಮ ಬೆಳೆ (*${cropName}*) ಹಿಂಪಡೆಯಲಾಗಿದೆ. ಯಾವುದೇ ಶುಲ್ಕವಿಲ್ಲದೆ ಬೇರೆಡೆ ಮಾರಾಟ ಮಾಡಲು ನೀವು 100% ಸ್ವತಂತ್ರರು.`,
      buttons: [{ label: '🌾 ಹೊಸ ಬೆಳೆ ಸೇರಿಸಿ', action: 'REAL_START_LISTING' }],
    };
  }
  return {
    text:
      `🚪 *Bidding Closed Early — Chose No One (₹0 Penalty)*\n` +
      `Your lot (*${cropName}*) has been withdrawn so you are 100% free to sell elsewhere.`,
    buttons: [{ label: '🌾 List New Crop', action: 'REAL_START_LISTING' }],
  };
}

export function buildInspectorApprovedWhatsAppReply(
  locale: DemoWhatsAppLocale,
  params: {
    listingId: string;
    cropName: string;
    quantityKg: number;
    verifiedGrade: string;
    reservePricePerKg: number;
    biddingDurationHours: number;
  },
): { text: string; buttons: EngineButton[] } {
  const qty = params.quantityKg.toLocaleString('en-IN');
  if (locale === 'hi') {
    return {
      text:
        `🎉 *मानव गुणवत्ता निरीक्षक (Human Inspector) ने आपकी फसल पास कर दी!*\n` +
        `• *फसल:* ${params.cropName} (${qty} kg)\n` +
        `• *प्रमाणित ग्रेड:* ${params.verifiedGrade}\n` +
        `• *न्यूनतम भाव:* ₹${params.reservePricePerKg}/kg\n` +
        `• *नीलामी समय:* ${params.biddingDurationHours} घंटे\n\n` +
        `❓ *क्या हम आपकी अनुमति से इस फसल को खरीदारों के लिए LIVE कर दें?*`,
      buttons: [
        { label: '✅ हाँ, LIVE करें', action: `REAL_CONFIRM_PUBLISH:${params.listingId}` },
        { label: '❌ नहीं, रद्द करें', action: `REAL_CANCEL_PUBLISH:${params.listingId}` },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `🎉 *ಮಾನವ ಗುಣಮಟ್ಟದ ಅಧಿಕಾರಿ (Human Inspector) ನಿಮ್ಮ ಬೆಳೆಯನ್ನು ಅನುಮೋದಿಸಿದ್ದಾರೆ!*\n` +
        `• *ಬೆಳೆ:* ${params.cropName} (${qty} kg)\n` +
        `• *ದೃಢೀಕೃತ ಗ್ರೇಡ್:* ${params.verifiedGrade}\n` +
        `• *ಕನಿಷ್ಠ ಬೆಲೆ:* ₹${params.reservePricePerKg}/kg\n` +
        `• *ಬಿಡ್ಡಿಂಗ್ ಸಮಯ:* ${params.biddingDurationHours} ಗಂಟೆಗಳು\n\n` +
        `❓ *ಈಗ ಖರೀದಿದಾರರ ಬಿಡ್ಡಿಂಗ್‌ಗಾಗಿ ನಿಮ್ಮ ಬೆಳೆಯನ್ನು LIVE ಮಾಡಲು ನಿಮ್ಮ ಒಪ್ಪಿಗೆ ಇದೆಯೇ?*`,
      buttons: [
        { label: '✅ ಹೌದು, LIVE ಮಾಡಿ', action: `REAL_CONFIRM_PUBLISH:${params.listingId}` },
        { label: '❌ ಬೇಡ, ರದ್ದುಮಾಡಿ', action: `REAL_CANCEL_PUBLISH:${params.listingId}` },
      ],
    };
  }
  return {
    text:
      `🎉 *Human Quality Inspector Approved Your Crop!*\n` +
      `• *Crop:* ${params.cropName} (${qty} kg)\n` +
      `• *Verified Grade:* ${params.verifiedGrade}\n` +
      `• *Reserve Price:* ₹${params.reservePricePerKg}/kg\n` +
      `• *Bidding Window:* ${params.biddingDurationHours} Hours\n\n` +
      `❓ *Do we have your permission to put your crop LIVE for buyers now?*`,
    buttons: [
      { label: '✅ Yes, Put LIVE', action: `REAL_CONFIRM_PUBLISH:${params.listingId}` },
      { label: '❌ No, Cancel', action: `REAL_CANCEL_PUBLISH:${params.listingId}` },
    ],
  };
}

export function buildInspectorRejectedWhatsAppReply(
  locale: DemoWhatsAppLocale,
  params: {
    cropName: string;
    quantityKg: number;
    inspectorNotes: string;
  },
): { text: string; buttons: EngineButton[] } {
  const qty = params.quantityKg.toLocaleString('en-IN');
  if (locale === 'hi') {
    return {
      text:
        `⚠️ *मानव गुणवत्ता निरीक्षक ने नया फोटो/वीडियो मांगा है*\n` +
        `• *फसल:* ${params.cropName} (${qty} kg)\n` +
        `• *निरीक्षक टिप्पणी:* ${params.inspectorNotes}\n\n` +
        `📎 कृपया इसी व्हाट्सएप चैट में अपनी ${params.cropName} का साफ़ फोटो या वीडियो भेजें।`,
      buttons: [
        { label: '📷 नया फोटो भेजें', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' },
        { label: '🌾 शुरू से करें', action: 'REAL_START_LISTING' },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `⚠️ *ಮಾನವ ಗುಣಮಟ್ಟದ ಅಧಿಕಾರಿ ಹೊಸ ಫೋಟೋ/ವಿಡಿಯೋ ಕೇಳಿದ್ದಾರೆ*\n` +
        `• *ಬೆಳೆ:* ${params.cropName} (${qty} kg)\n` +
        `• *ಅಧಿಕಾರಿ ಟಿಪ್ಪಣಿ:* ${params.inspectorNotes}\n\n` +
        `📎 ದಯವಿಟ್ಟು ಈ ಚಾಟ್‌ನಲ್ಲಿ ನಿಮ್ಮ ${params.cropName} ಬೆಳೆಯ ಸ್ಪಷ್ಟ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ ಕಳುಹಿಸಿ.`,
      buttons: [
        { label: '📷 ಹೊಸ ಫೋಟೋ ಸೇರಿಸಿ', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' },
        { label: '🌾 ಹೊಸದಾಗಿ ಪ್ರಾರಂಭಿಸಿ', action: 'REAL_START_LISTING' },
      ],
    };
  }
  return {
    text:
      `⚠️ *Human Quality Inspector Requested a New Photo/Video*\n` +
      `• *Crop:* ${params.cropName} (${qty} kg)\n` +
      `• *Inspector Note:* ${params.inspectorNotes}\n\n` +
      `📎 Please attach and send a clear photo or video of your ${params.cropName} in this WhatsApp chat.`,
    buttons: [
      { label: '📷 Upload New Photo', action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO' },
      { label: '🌾 Start Fresh', action: 'REAL_START_LISTING' },
    ],
  };
}

export function buildNewAnonymousBidWhatsAppReply(
  locale: DemoWhatsAppLocale,
  params: {
    listingId: string;
    cropName: string;
    quantityKg: number;
    ranked: FarmerMaskedBid[];
  },
): { text: string; buttons: EngineButton[] } {
  const best = params.ranked[0]!;
  const qty = params.quantityKg.toLocaleString('en-IN');
  const shortAlias = best.aliasCode.replace('Verified Buyer ', '');

  if (locale === 'hi') {
    const bidLines = params.ranked
      .slice(0, 4)
      .map(
        (b) =>
          `${b.isBestChoice ? '⭐ *सर्वोत्तम विकल्प* ' : '• '}*${b.aliasCode}* — ₹${b.amountPerKg}/kg (${
            b.transportCostPerKg === 0 ? 'फार्म-गेट ₹0 किराया' : 'मंडी हब -₹4/kg'
          })\n  👉 *शुद्ध नकद (Net In-Hand): ${formatInr(b.netFarmerPayout)} (₹${b.netEffectivePerKg}/kg)*`,
      )
      .join('\n\n');

    return {
      text:
        `🔔 *${params.cropName} (${qty} kg) पर नई गुप्त बोली प्राप्त हुई!*\n` +
        `_(आपकी स्वतंत्रता की रक्षा के लिए खरीदारों के असली नाम छिपाए गए हैं)_\n\n` +
        `${bidLines}\n\n` +
        `💡 सभी खर्च घटाकर *${best.aliasCode}* आपको सबसे अधिक *${formatInr(best.netFarmerPayout)}* शुद्ध राशि देता है।`,
      buttons: [
        {
          label: `⭐ स्वीकारें ${shortAlias}`,
          action: `REAL_ACCEPT_BID:${params.listingId}:${best.id}`,
        },
        {
          label: '🚪 कहीं और बेचें (₹0)',
          action: `REAL_WITHDRAW:${params.listingId}`,
        },
      ],
    };
  }

  if (locale === 'kn') {
    const bidLines = params.ranked
      .slice(0, 4)
      .map(
        (b) =>
          `${b.isBestChoice ? '⭐ *ಅತ್ಯುತ್ತಮ ಆಯ್ಕೆ* ' : '• '}*${b.aliasCode}* — ₹${b.amountPerKg}/kg (${
            b.transportCostPerKg === 0 ? 'ಫಾರ್ಮ್-ಗೇಟ್ ₹0 ಸಾರಿಗೆ' : 'ಮಂಡಿ ಹಬ್ -₹4/kg'
          })\n  👉 *ನಿವ್ವಳ ಕೈಗೆ ಸಿಗುವ ಮೊತ್ತ: ${formatInr(b.netFarmerPayout)} (₹${b.netEffectivePerKg}/kg)*`,
      )
      .join('\n\n');

    return {
      text:
        `🔔 *${params.cropName} (${qty} kg) ಮೇಲೆ ಹೊಸ ಅನಾಮಧೇಯ ಬಿಡ್ ಬಂದಿದೆ!*\n` +
        `_(ನಿಮ್ಮ ಸ್ವಾತಂತ್ರ್ಯಕ್ಕಾಗಿ ಖರೀದಿದಾರರ ಹೆಸರುಗಳನ್ನು ಮರೆಮಾಚಲಾಗಿದೆ)_\n\n` +
        `${bidLines}\n\n` +
        `💡 ಎಲ್ಲಾ ವೆಚ್ಚ ಕಳೆದು *${best.aliasCode}* ನಿಮಗೆ ಅತಿ ಹೆಚ್ಚು *${formatInr(best.netFarmerPayout)}* ನಿವ್ವಳ ಪಾವತಿ ನೀಡುತ್ತದೆ.`,
      buttons: [
        {
          label: `⭐ ಒಪ್ಪಿಕೊಳ್ಳಿ ${shortAlias}`,
          action: `REAL_ACCEPT_BID:${params.listingId}:${best.id}`,
        },
        {
          label: '🚪 ಬೇರೆಡೆ ಮಾರಾಟ (₹0)',
          action: `REAL_WITHDRAW:${params.listingId}`,
        },
      ],
    };
  }

  const bidLines = params.ranked
    .slice(0, 4)
    .map(
      (b) =>
        `${b.isBestChoice ? '⭐ *BEST CHOICE* ' : '• '}*${b.aliasCode}* — ₹${b.amountPerKg}/kg (${
          b.transportCostPerKg === 0 ? 'Farm-Gate ₹0 transport' : 'Hub -₹4/kg'
        })\n  👉 *Net In-Hand: ${formatInr(b.netFarmerPayout)} (₹${b.netEffectivePerKg}/kg)*`,
    )
    .join('\n\n');

  return {
    text:
      `🔔 *New Anonymous Bid Received on ${params.cropName} (${qty} kg)!*\n` +
      `_(Buyer names are strictly hidden to protect your freedom)_\n\n` +
      `${bidLines}\n\n` +
      `💡 ${best.recommendationReason}`,
    buttons: [
      {
        label: `⭐ Accept ${shortAlias}`,
        action: `REAL_ACCEPT_BID:${params.listingId}:${best.id}`,
      },
      {
        label: '🚪 Sell Elsewhere (₹0)',
        action: `REAL_WITHDRAW:${params.listingId}`,
      },
    ],
  };
}

export function buildFarmerOnboardStep1NameReply(
  locale: DemoWhatsAppLocale,
  profileName?: string,
): { text: string; buttons: EngineButton[] } {
  const cleanName =
    profileName && profileName.trim().toLowerCase() !== 'farmer'
      ? profileName.trim()
      : '';

  const langBtn: EngineButton =
    locale === 'en'
      ? { label: '🌐 हिन्दी', action: 'LOCALE:hi' }
      : locale === 'hi'
        ? { label: '🌐 ಕನ್ನಡ', action: 'LOCALE:kn' }
        : { label: '🌐 English', action: 'LOCALE:en' };

  const buttons: EngineButton[] = cleanName
    ? [
        {
          label:
            locale === 'hi'
              ? `✅ ${cleanName.slice(0, 14)}`
              : locale === 'kn'
                ? `✅ ${cleanName.slice(0, 14)}`
                : `✅ ${cleanName.slice(0, 15)}`,
          action: 'ONBOARD_USE_NAME',
        },
        langBtn,
      ]
    : [langBtn];

  if (locale === 'hi') {
    return {
      text:
        `🌾 *नमस्ते! कृषि साथी (Krishi Saathi) में आपका स्वागत है।*\n\n` +
        `आप पहली बार चैट कर रहे हैं — हम आपका प्रोफ़ाइल *मानव निरीक्षक (Human Inspector)* जांच कतार में जोड़ेंगे ताकि आप सुरक्षित रूप से फसल बेच सकें।\n\n` +
        `👤 *चरण 1/3 — कृपया अपना पूरा नाम लिखें:*\n_(जैसे: बसवराज पाटिल)_`,
      buttons,
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `🌾 *ನಮಸ್ಕಾರ! ಕೃಷಿ ಸಾಥಿಗೆ (Krishi Saathi) ಸ್ವಾಗತ.*\n\n` +
        `ಇದು ನಿಮ್ಮ ಮೊದಲ ಚಾಟ್ ಆಗಿರುವುದರಿಂದ, *ಮಾನವ ಪರಿಶೀಲನಾ ಅಧಿಕಾರಿ (Human Inspector)* ಪರಿಶೀಲನೆಗಾಗಿ 30 ಸೆಕೆಂಡ್‌ಗಳ ಸರಳ ವಿವರ ಪಡೆಯೋಣ.\n\n` +
        `👤 *ಹಂತ 1/3 — ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ಟೈಪ್ ಮಾಡಿ:*\n_(ಉದಾ: ಬಸವರಾಜ ಪಾಟೀಲ್)_`,
      buttons,
    };
  }
  return {
    text:
      `🌾 *Namaste! Welcome to Krishi Saathi Marketplace.*\n\n` +
      `Since this is your first chat, let's collect a few quick details to add your profile to our *Human Inspector Verification Queue*.\n\n` +
      `👤 *Step 1/3 — What is your Full Name?*\n_(e.g. Basavaraj Patil${cleanName ? `, or tap "${cleanName}" below` : ''})_`,
    buttons,
  };
}

export function buildFarmerOnboardStep2LocationReply(
  locale: DemoWhatsAppLocale,
  farmerName: string,
): { text: string; buttons: EngineButton[] } {
  if (locale === 'hi') {
    return {
      text:
        `📍 *चरण 2/3 — धन्यवाद, ${farmerName} जी!*\n\n` +
        `आपका गाँव / तालुका, ज़िला और राज्य कौन सा है?\n_(उदाहरण: हावेरी, कर्नाटक या नासिक, महाराष्ट्र)_`,
      buttons: [{ label: '🌐 English', action: 'LOCALE:en' }],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `📍 *ಹಂತ 2/3 — ಧನ್ಯವಾದಗಳು, ${farmerName} ಅವರೇ!*\n\n` +
        `ನಿಮ್ಮ ಗ್ರಾಮ / ತಾಲೂಕು, ಜಿಲ್ಲೆ ಮತ್ತು ರಾಜ್ಯ ಯಾವುದು?\n_(ಉದಾಹರಣೆ: ಹಾವೇರಿ, ಕರ್ನಾಟಕ ಅಥವಾ ಕಲಬುರಗಿ)_`,
      buttons: [{ label: '🌐 English', action: 'LOCALE:en' }],
    };
  }
  return {
    text:
      `📍 *Step 2/3 — Nice to meet you, ${farmerName}!*\n\n` +
      `Which *Village / Taluk, District & State* is your farm located in?\n_(Example: Haveri, Karnataka or Nashik, Maharashtra)_`,
    buttons: [{ label: '🌐 हिन्दी', action: 'LOCALE:hi' }],
  };
}

export function buildFarmerOnboardStep3CropsReply(
  locale: DemoWhatsAppLocale,
  location: string,
): { text: string; buttons: EngineButton[] } {
  if (locale === 'hi') {
    return {
      text:
        `🌱 *चरण 3/3 — खेत और मुख्य फसल (${location})*\n\n` +
        `आप मुख्य रूप से कौन सी फसलें उगाते हैं और कितनी एकड़ ज़मीन / उत्पादन है?\n_(जैसे: ब्याडगी मिर्च और प्याज, 4 एकड़ — या नीचे विकल्प चुनें)_`,
      buttons: [
        { label: '🌶️ मिर्च / प्याज', action: 'ONBOARD_CROPS:Chilli & Onion' },
        { label: '🌾 अनाज / दालें', action: 'ONBOARD_CROPS:Grains & Pulses' },
        { label: '🥬 फल / सब्जियां', action: 'ONBOARD_CROPS:Fruits & Vegetables' },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `🌱 *ಹಂತ 3/3 — ಜಮೀನು ಮತ್ತು ಮುಖ್ಯ ಬೆಳೆಗಳು (${location})*\n\n` +
        `ನೀವು ಮುಖ್ಯವಾಗಿ ಯಾವ ಬೆಳೆಗಳನ್ನು ಬೆಳೆಯುತ್ತೀರಿ ಮತ್ತು ಎಷ್ಟು ಎಕರೆ ಜಮೀನಿದೆ?\n_(ಉದಾ: ಬ್ಯಾಡಗಿ ಮೆಣಸಿನಕಾಯಿ ಮತ್ತು ಈರುಳ್ಳಿ, 4 ಎಕರೆ — ಅಥವಾ ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿ)_`,
      buttons: [
        { label: '🌶️ ಮೆಣಸಿನಕಾಯಿ / ಈರುಳ್ಳಿ', action: 'ONBOARD_CROPS:Chilli & Onion' },
        { label: '🌾 ಧಾನ್ಯ / ಬೇಳೆಕಾಳು', action: 'ONBOARD_CROPS:Grains & Pulses' },
        { label: '🥬 ತರಕಾರಿ / ಹಣ್ಣು', action: 'ONBOARD_CROPS:Fruits & Vegetables' },
      ],
    };
  }
  return {
    text:
      `🌱 *Step 3/3 — Farm & Primary Crops (${location})*\n\n` +
      `What crops do you primarily grow & roughly how many acres / quintals per season?\n_(Example: Byadgi Chilli & Onion, 4 acres — or tap a quick option below)_`,
    buttons: [
      { label: '🌶️ Chilli / Onion', action: 'ONBOARD_CROPS:Chilli & Onion' },
      { label: '🌾 Grains / Pulses', action: 'ONBOARD_CROPS:Grains & Pulses' },
      { label: '🥬 Fruits / Veg', action: 'ONBOARD_CROPS:Fruits & Vegetables' },
    ],
  };
}

export function buildFarmerOnboardQueuedReply(
  locale: DemoWhatsAppLocale,
  params: {
    farmerName: string;
    location: string;
    crops: string;
    storedPhone: string;
    caseId: string;
  },
): { text: string; buttons: EngineButton[] } {
  const shortRef = params.caseId.slice(0, 8).toUpperCase();
  if (locale === 'hi') {
    return {
      text:
        `✅ *धन्यवाद, ${params.farmerName} जी! आपका किसान विवरण मानव निरीक्षक (Human Inspector) जांच कतार में जोड़ दिया गया है।*\n\n` +
        `• *प्रकरण आईडी:* #KYCF-${shortRef}\n` +
        `• *स्थान:* ${params.location}\n` +
        `• *फसल / खेत:* ${params.crops}\n` +
        `• *फोन:* ${params.storedPhone}\n\n` +
        `👩‍🔬 *मानव निरीक्षक (Human Inspector)* जल्द ही आपका प्रोफ़ाइल सत्यापित करके आपको यहीं व्हाट्सएप पर सूचित करेंगे। तब तक आप अपनी पहली फसल भी सूचीबद्ध कर सकते हैं!`,
      buttons: [
        { label: '🌾 फसल बेचें', action: 'REAL_START_LISTING' },
        { label: '📊 स्थिति देखें', action: 'REAL_CHECK_BIDS' },
      ],
    };
  }
  if (locale === 'kn') {
    return {
      text:
        `✅ *ಧನ್ಯವಾದಗಳು, ${params.farmerName}! ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಮಾನವ ಪರಿಶೀಲನಾ ಅಧಿಕಾರಿ (Human Inspector) ಸರದಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.*\n\n` +
        `• *ಪ್ರಕರಣ ಸಂಖ್ಯೆ:* #KYCF-${shortRef}\n` +
        `• *ಸ್ಥಳ:* ${params.location}\n` +
        `• *ಬೆಳೆ / ಜಮೀನು:* ${params.crops}\n` +
        `• *ಫೋನ್:* ${params.storedPhone}\n\n` +
        `👩‍🔬 *ಮಾನವ ಅಧಿಕಾರಿ* ಶೀಘ್ರದಲ್ಲೇ ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಪರಿಶೀಲಿಸಿ ಇಲ್ಲಿಯೇ ವಾಟ್ಸಾಪ್‌ನಲ್ಲಿ ತಿಳಿಸುತ್ತಾರೆ. ಅಲ್ಲಿಯವರೆಗೆ ನೀವು ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಲು ಸಹ ಪ್ರಾರಂಭಿಸಬಹುದು!`,
      buttons: [
        { label: '🌾 ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಿ', action: 'REAL_START_LISTING' },
        { label: '📊 ಸ್ಥಿತಿ ನೋಡಿ', action: 'REAL_CHECK_BIDS' },
      ],
    };
  }
  return {
    text:
      `✅ *Thank you, ${params.farmerName}! You have been added to the Human Inspector Verification Queue.*\n\n` +
      `• *Ticket ID:* #KYCF-${shortRef}\n` +
      `• *Location:* ${params.location}\n` +
      `• *Farm / Crops:* ${params.crops}\n` +
      `• *WhatsApp:* ${params.storedPhone}\n\n` +
      `👩‍🔬 A *Human Inspector* will review and verify your farmer profile shortly and notify you right here on WhatsApp. Meanwhile, you can tap below to prepare a crop listing!`,
    buttons: [
      { label: '🌾 List New Crop', action: 'REAL_START_LISTING' },
      { label: '📊 Check My Bids', action: 'REAL_CHECK_BIDS' },
    ],
  };
}

export function buildFarmerVerificationDecisionWhatsAppReply(
  locale: DemoWhatsAppLocale,
  params: {
    farmerName: string;
    decision: 'APPROVED' | 'MORE_INFO_REQUESTED' | 'REJECTED';
    notes?: string | null;
  },
): { text: string; buttons: EngineButton[] } {
  const noteLine = params.notes?.trim() ? `\n• *Inspector Note:* ${params.notes.trim()}` : '';
  if (params.decision === 'APPROVED') {
    if (locale === 'hi') {
      return {
        text:
          `🎉 *बधाई हो ${params.farmerName} जी! मानव निरीक्षक ने आपका किसान प्रोफ़ाइल सत्यापित (Verified) कर दिया है।*${noteLine}\n\n` +
          `अब आप अपनी फसलें सूचीबद्ध करके गुप्त खरीदारों से सर्वोत्तम शुद्ध नकद (Best Net Payout) बोलियां प्राप्त कर सकते हैं।`,
        buttons: [
          { label: '🌾 नई फसल बेचें', action: 'REAL_START_LISTING' },
          { label: '📊 बोलियां देखें', action: 'REAL_CHECK_BIDS' },
        ],
      };
    }
    if (locale === 'kn') {
      return {
        text:
          `🎉 *ಅಭಿನಂದನೆಗಳು ${params.farmerName}! ಮಾನವ ಅಧಿಕಾರಿ ನಿಮ್ಮ ರೈತ ಪ್ರೊಫೈಲ್ ಅನ್ನು ದೃಢೀಕರಿಸಿದ್ದಾರೆ (Verified).*${noteLine}\n\n` +
          `ಈಗ ನೀವು ನಿಮ್ಮ ಬೆಳೆಗಳನ್ನು ಪಟ್ಟಿ ಮಾಡಿ ಅನಾಮಧೇಯ ಖರೀದಿದಾರರಿಂದ ಉತ್ತಮ ಬಿಡ್‌ಗಳನ್ನು ಪಡೆಯಬಹುದು!`,
        buttons: [
          { label: '🌾 ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಿ', action: 'REAL_START_LISTING' },
          { label: '📊 ಬಿಡ್ ನೋಡಿ', action: 'REAL_CHECK_BIDS' },
        ],
      };
    }
    return {
      text:
        `🎉 *Verified! Welcome aboard, ${params.farmerName}.*\n` +
        `A *Human Inspector* has verified your Farmer Profile.${noteLine}\n\n` +
        `You are ready to list your harvest and receive Net-Payout-ranked bids from anonymous verified buyers!`,
      buttons: [
        { label: '🌾 List New Crop', action: 'REAL_START_LISTING' },
        { label: '📊 Check My Bids', action: 'REAL_CHECK_BIDS' },
      ],
    };
  }

  if (params.decision === 'MORE_INFO_REQUESTED') {
    if (locale === 'hi') {
      return {
        text:
          `⚠️ *मानव निरीक्षक को आपके किसान सत्यापन के लिए थोड़ी और जानकारी चाहिए*${noteLine}\n\n` +
          `कृपया अपनी अतिरिक्त जानकारी यहीं व्हाट्सएप संदेश में भेजें।`,
        buttons: [{ label: '🌐 English', action: 'LOCALE:en' }],
      };
    }
    if (locale === 'kn') {
      return {
        text:
          `⚠️ *ರೈತ ಪರಿಶೀಲನೆಗಾಗಿ ಮಾನವ ಅಧಿಕಾರಿ ಹೆಚ್ಚುವರಿ ಮಾಹಿತಿ ಕೇಳಿದ್ದಾರೆ*${noteLine}\n\n` +
          `ದಯವಿಟ್ಟು ಕೇಳಿದ ಮಾಹಿತಿಯನ್ನು ಇದೇ ವಾಟ್ಸಾಪ್ ಚಾಟ್‌ನಲ್ಲಿ ಕಳುಹಿಸಿ.`,
        buttons: [{ label: '🌐 English', action: 'LOCALE:en' }],
      };
    }
    return {
      text:
        `⚠️ *Human Inspector Needs Additional Details for Your Verification*${noteLine}\n\n` +
        `Please reply right here on WhatsApp with the requested details so the inspector can complete your verification.`,
      buttons: [],
    };
  }

  return {
    text:
      locale === 'hi'
        ? `❌ *किसान सत्यापन अपडेट:* आपका आवेदन अभी स्वीकृत नहीं हो सका।${noteLine}`
        : locale === 'kn'
          ? `❌ *ರೈತ ಪರಿಶೀಲನೆ ಮಾಹಿತಿ:* ನಿಮ್ಮ ಅರ್ಜಿಯನ್ನು ಈ ಬಾರಿ ಅನುಮೋದಿಸಲಾಗಲಿಲ್ಲ.${noteLine}`
          : `❌ *Farmer Verification Update:* Your verification request could not be approved at this time.${noteLine}`,
    buttons: [],
  };
}
