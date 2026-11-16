export type DemoWhatsAppLocale = 'en' | 'hi' | 'kn';

export interface WhatsAppActionButton {
  label: string;
  action: string;
}

export interface AnonymousBidEntry {
  bidId: string;
  anonymousBuyerCode: string;
  realBuyerName: string;
  buyerRating: string;
  deliveryMode: 'FARM_GATE_PICKUP' | 'HUB_DELIVERY';
  pickupTerms: string;
  distanceKm: number;
  bidPerKg: number;
  transportCostPerKg: number;
  grossAmount: number;
  commissionAmount: number;
  transportDeduction: number;
  netFarmerPayout: number;
  netEffectivePerKg: number;
  paymentSpeed: string;
  isAiBestChoice: boolean;
  aiRecommendationReason: string;
  createdAt: string;
}

export function normalizeDemoLocale(locale?: string | null): DemoWhatsAppLocale {
  if (locale === 'hi' || locale === 'kn') {
    return locale;
  }
  return 'en';
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function resolveAnonymousBuyerMeta(realBuyerName: string): {
  code: string;
  rating: string;
  distanceKm: number;
  defaultDeliveryMode: 'FARM_GATE_PICKUP' | 'HUB_DELIVERY';
} {
  const lower = realBuyerName.toLowerCase();
  if (lower.includes('sahyadri')) {
    return {
      code: 'Verified Buyer #B-209',
      rating: '4.9★ Escrow-Backed',
      distanceKm: 38,
      defaultDeliveryMode: 'FARM_GATE_PICKUP',
    };
  }
  if (lower.includes('punjab')) {
    return {
      code: 'Verified Buyer #B-104',
      rating: '4.8★ Escrow-Backed',
      distanceKm: 140,
      defaultDeliveryMode: 'FARM_GATE_PICKUP',
    };
  }
  if (lower.includes('kaveri')) {
    return {
      code: 'Verified Buyer #B-315',
      rating: '4.7★ Escrow-Backed',
      distanceKm: 190,
      defaultDeliveryMode: 'HUB_DELIVERY',
    };
  }
  let hash = 0;
  for (let i = 0; i < realBuyerName.length; i++) {
    hash = (hash * 31 + realBuyerName.charCodeAt(i)) % 900;
  }
  return {
    code: `Verified Buyer #B-${100 + hash}`,
    rating: '4.8★ Escrow-Backed',
    distanceKm: 65,
    defaultDeliveryMode: 'FARM_GATE_PICKUP',
  };
}

export function recomputeAiBestChoice(
  bids: AnonymousBidEntry[],
  quantityKg: number,
): AnonymousBidEntry[] {
  if (bids.length === 0) return [];

  let bestIndex = 0;
  for (let i = 1; i < bids.length; i++) {
    if (bids[i]!.netFarmerPayout > bids[bestIndex]!.netFarmerPayout) {
      bestIndex = i;
    }
  }

  const bestBid = bids[bestIndex]!;
  const secondBestNet =
    bids.length > 1
      ? Math.max(
          ...bids
            .filter((_, idx) => idx !== bestIndex)
            .map((b) => b.netFarmerPayout),
        )
      : null;

  return bids.map((bid, idx) => {
    const isBest = idx === bestIndex;
    const diff = secondBestNet !== null ? bestBid.netFarmerPayout - secondBestNet : 0;
    let reason = '';
    if (isBest) {
      const transportNote =
        bid.transportCostPerKg === 0
          ? '₹0 transport/hamali cost (Buyer picks up at your farm gate)'
          : `includes ₹${bid.transportCostPerKg}/kg hub delivery cost`;
      reason =
        secondBestNet !== null && diff > 0
          ? `AI Best Choice: Gives you ${formatInr(diff)} MORE net cash in hand (${formatInr(bid.netFarmerPayout)} total / ₹${bid.netEffectivePerKg}/kg net) after 1.5% platform fee and ${transportNote}.`
          : `AI Best Choice: Highest net take-home payout (${formatInr(bid.netFarmerPayout)} total / ₹${bid.netEffectivePerKg}/kg net) with ${transportNote} and ${bid.paymentSpeed}.`;
    } else {
      const behindBy = bestBid.netFarmerPayout - bid.netFarmerPayout;
      reason =
        bid.transportCostPerKg > 0
          ? `Lower net take-home by ${formatInr(behindBy)} because Hub Delivery deducts ${formatInr(bid.transportDeduction)} (₹${bid.transportCostPerKg}/kg × ${quantityKg} kg) in transport & unloading costs.`
          : `Lower net take-home by ${formatInr(behindBy)} compared to ${bestBid.anonymousBuyerCode}.`;
    }

    return {
      ...bid,
      isAiBestChoice: isBest,
      aiRecommendationReason: reason,
    };
  });
}

export function parseAnonymousBids(json?: string | null): AnonymousBidEntry[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as AnonymousBidEntry[]) : [];
  } catch {
    return [];
  }
}

export function getMediaSuitabilityGuidance(cropName: string): {
  recommendedType: 'VIDEO' | 'PHOTO';
  suitabilityNote: string;
  aiQualitySummary: string;
  confidenceScore: number;
} {
  const lower = cropName.toLowerCase();
  if (lower.includes('dal') || lower.includes('tur') || lower.includes('wheat') || lower.includes('rice')) {
    return {
      recommendedType: 'PHOTO',
      suitabilityNote:
        'For grains & pulses, a close-up hand photo + 10s pouring video is best so the Human Quality Inspector can see clean grains with no stones.',
      aiQualitySummary:
        'Uploaded by farmer — verified by Human Quality Inspector.',
      confidenceScore: 100,
    };
  }
  return {
    recommendedType: 'VIDEO',
    suitabilityNote:
      'For chilli, onion & vegetables, a 20-second video + 1 close-up photo is best so the Human Quality Inspector can see fresh quality from top to bottom.',
    aiQualitySummary:
      'Uploaded by farmer — verified by Human Quality Inspector.',
    confidenceScore: 100,
  };
}

export function buildMissingMediaUploadReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
): { text: string; buttons: WhatsAppActionButton[] } {
  const guidance = getMediaSuitabilityGuidance(cropName);
  switch (locale) {
    case 'hi':
      return {
        text:
          `❌ *आपने कोई फोटो या वीडियो अपलोड नहीं किया!*\n\n` +
          `मानव गुणवत्ता निरीक्षक (Human Inspector) द्वारा जांच के लिए कृपया अपने फोन या कंप्यूटर से फसल का असली फोटो या वीडियो अपलोड करें।\n\n` +
          `👇 *फोटो/वीडियो चुनने के लिए नीचे दिए गए हरे बटन को दबाएं:*`,
        buttons: [
          {
            label:
              guidance.recommendedType === 'VIDEO'
                ? '📷 फोन/कंप्यूटर से वीडियो + फोटो चुनें (सबसे अच्छा)'
                : '📷 फोन/कंप्यूटर से क्लोज-अप फोटो चुनें (सबसे अच्छा)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 फोन/कंप्यूटर से केवल वीडियो चुनें', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 फोन/कंप्यूटर से केवल फोटो चुनें', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    case 'kn':
      return {
        text:
          `❌ *ನೀವು ಯಾವುದೇ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋವನ್ನು ಸೇರಿಸಿಲ್ಲ!*\n\n` +
          `ಮಾನವ ಅಧಿಕಾರಿ (Human Inspector) ಪರಿಶೀಲನೆಗಾಗಿ ದಯವಿಟ್ಟು ನಿಮ್ಮ ಫೋನ್ ಅಥವಾ ಕಂಪ್ಯೂಟರ್‌ನಿಂದ ಫೋಟೋ/ವಿಡಿಯೋ ಆಯ್ಕೆಮಾಡಿ.\n\n` +
          `👇 *ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ ಫೋಟೋ/ವಿಡಿಯೋ ಸೇರಿಸಿ:*`,
        buttons: [
          {
            label: '📷 ಫೋಟೋ + ವಿಡಿಯೋ ಆಯ್ಕೆಮಾಡಿ (ಅತ್ಯುತ್ತಮ)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 ವಿಡಿಯೋ ಮಾತ್ರ ಆಯ್ಕೆಮಾಡಿ', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 ಫೋಟೋ ಮಾತ್ರ ಆಯ್ಕೆಮಾಡಿ', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    default:
      return {
        text:
          `❌ *No Photo or Video Was Uploaded!*\n\n` +
          `Please attach a real photo or video from your phone/computer so the *Human Quality Inspector* can inspect and verify your crop before listing.\n\n` +
          `👇 *Tap one of the buttons below to pick a photo or video from your device:*`,
        buttons: [
          {
            label:
              guidance.recommendedType === 'VIDEO'
                ? '📷 Pick Video + Photo from Device (Best Choice)'
                : '📷 Pick Close-Up Photo from Device (Best Choice)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 Pick Video File from Device', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 Pick Photo File from Device', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
  }
}

export function buildAiRejectedMediaReply(
  locale: DemoWhatsAppLocale,
  params: {
    cropName: string;
    detectedItem: string;
    rejectionReason: string;
  },
): { text: string; buttons: WhatsAppActionButton[] } {
  const guidance = getMediaSuitabilityGuidance(params.cropName);
  switch (locale) {
    case 'hi':
      return {
        text:
          `🚫 *मानव अधिकारी (Human Inspector) ने यह फोटो/वीडियो अस्वीकार कर दिया!*\n\n` +
          `• आपकी चुनी हुई फसल: *${params.cropName}*\n` +
          `• कारण: ${params.rejectionReason}\n\n` +
          `👇 *कृपया "${params.cropName}" का असली फोटो या वीडियो अपलोड करें:*`,
        buttons: [
          {
            label: `📷 ${params.cropName} का असली फोटो/वीडियो चुनें`,
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '📸 दूसरा फोटो चुनें', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    case 'kn':
      return {
        text:
          `🚫 *ಮಾನವ ಅಧಿಕಾರಿ (Human Inspector) ಈ ಫೋಟೋವನ್ನು ತಿರಸ್ಕರಿಸಿದ್ದಾರೆ!*\n\n` +
          `• ಆಯ್ಕೆ ಮಾಡಿದ ಬೆಳೆ: *${params.cropName}*\n` +
          `• ಕಾರಣ: ${params.rejectionReason}\n\n` +
          `👇 *ದಯವಿಟ್ಟು "${params.cropName}" ಬೆಳೆಯ ನಿಜವಾದ ಫೋಟೋ/ವಿಡಿಯೋ ಸೇರಿಸಿ:*`,
        buttons: [
          {
            label: `📷 ${params.cropName} ನಿಜವಾದ ಫೋಟೋ/ವಿಡಿಯೋ ಆಯ್ಕೆಮಾಡಿ`,
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '📸 ಬೇರೆ ಫೋಟೋ ಆಯ್ಕೆಮಾಡಿ', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    default:
      return {
        text:
          `🚫 *Human Quality Inspector Rejected the Uploaded Photo/Video*\n\n` +
          `• *Crop Selected:* ${params.cropName}\n` +
          `• *Inspector Note:* ${params.rejectionReason}\n\n` +
          `👇 *Please upload a clear photo or video of ${params.cropName}:*`,
        buttons: [
          {
            label:
              guidance.recommendedType === 'VIDEO'
                ? `📷 Upload Real ${params.cropName} Video/Photo`
                : `📷 Upload Real ${params.cropName} Photo`,
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '📸 Pick Another Photo File from Device', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
  }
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
          'नमस्ते बसवराज पाटिल जी! नई फसल सूचीबद्ध करने (बोली का समय, फोटो/वीडियो AI + मानव सत्यापन, और किसान की अंतिम पुष्टि के साथ) के लिए नीचे बटन दबाएं।',
        buttons: [
          { label: '🌾 नई फसल सूचीबद्ध करें (Guided Flow)', action: 'START_GUIDED_LISTING' },
          { label: '📊 गुप्त बोलियां और AI सलाह देखें', action: 'CHECK_BIDS' },
        ],
      };
    case 'kn':
      return {
        text:
          '🌐 ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.\n' +
          'ನಮಸ್ಕಾರ ಬಸವರಾಜ ಪಾಟೀಲ್ ಅವರೆ! ಬಿಡ್ಡಿಂಗ್ ಸಮಯ, ಫೋಟೋ/ವಿಡಿಯೋ AI + ಮಾನವ ಪರಿಶೀಲನೆ ಮತ್ತು ರೈತರ ದೃಢೀಕರಣದೊಂದಿಗೆ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಲು ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ.',
        buttons: [
          { label: '🌾 ಹೊಸ ಬೆಳೆ ಪಟ್ಟಿ ಮಾಡಿ (Guided Flow)', action: 'START_GUIDED_LISTING' },
          { label: '📊 ಅನಾಮಧೇಯ ಬಿಡ್‌ಗಳು ಮತ್ತು AI ಸಲಹೆ', action: 'CHECK_BIDS' },
        ],
      };
    default:
      return {
        text:
          '🌐 Language switched to English.\n' +
          'Namaste Basavaraj Patil ji! Start a guided listing (choose your bidding time, upload suitable photo/video for AI + Human verification, and confirm before going live) or review anonymous bids with AI net-payout advice.',
        buttons: [
          { label: '🌾 Start New Guided Crop Listing', action: 'START_GUIDED_LISTING' },
          { label: '📊 View Anonymous Bids & AI Best Choice', action: 'CHECK_BIDS' },
        ],
      };
  }
}

export function buildAskCropReply(locale: DemoWhatsAppLocale): {
  text: string;
  buttons: WhatsAppActionButton[];
} {
  switch (locale) {
    case 'hi':
      return {
        text: '🌾 *चरण 1/5 — फसल का चुनाव*\nकृपया बताएं कि आप कौन सी फसल बेचना चाहते हैं? (टाइप करें या नीचे चुनें):',
        buttons: [
          { label: '🌶️ ब्याडगी लाल मिर्च (Byadgi Chilli)', action: 'SELECT_CROP:Byadgi Dry Red Chilli (Grade A)' },
          { label: '🧅 नासिक लाल प्याज (Nashik Red Onion)', action: 'SELECT_CROP:Nashik Red Onion (55mm+ Export)' },
          { label: '🫘 कलबुर्गी तूर दाल (Kalaburagi Tur Dal)', action: 'SELECT_CROP:GI Kalaburagi Tur Dal' },
        ],
      };
    case 'kn':
      return {
        text: '🌾 *ಹಂತ 1/5 — ಬೆಳೆ ಆಯ್ಕೆ*\nನೀವು ಯಾವ ಬೆಳೆಯನ್ನು ಮಾರಾಟ ಮಾಡಲು ಬಯಸುತ್ತೀರಿ? (ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಕೆಳಗೆ ಆಯ್ಕೆಮಾಡಿ):',
        buttons: [
          { label: '🌶️ ಬ್ಯಾಡಗಿ ಒಣ ಮೆಣಸಿನಕಾಯಿ', action: 'SELECT_CROP:Byadgi Dry Red Chilli (Grade A)' },
          { label: '🧅 ನಾಸಿಕ್ ಕೆಂಪು ಈರುಳ್ಳಿ', action: 'SELECT_CROP:Nashik Red Onion (55mm+ Export)' },
          { label: '🫘 ಕಲಬುರಗಿ ತೊಗರಿ ಬೇಳೆ', action: 'SELECT_CROP:GI Kalaburagi Tur Dal' },
        ],
      };
    default:
      return {
        text: '🌾 *Step 1/5 — Select Crop*\nWhich crop would you like to list? Type a crop name or tap one below:',
        buttons: [
          { label: '🌶️ Byadgi Dry Red Chilli (Grade A)', action: 'SELECT_CROP:Byadgi Dry Red Chilli (Grade A)' },
          { label: '🧅 Nashik Red Onion (55mm+ Export)', action: 'SELECT_CROP:Nashik Red Onion (55mm+ Export)' },
          { label: '🫘 GI Kalaburagi Tur Dal', action: 'SELECT_CROP:GI Kalaburagi Tur Dal' },
        ],
      };
  }
}

export function buildAskQtyReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
): { text: string; buttons: WhatsAppActionButton[] } {
  switch (locale) {
    case 'hi':
      return {
        text: `📦 *चरण 2/5 — मात्रा (Quantity)*\n"${cropName}" के लिए आपके पास कितने किलोग्राम (kg) उपलब्ध हैं? (संख्या टाइप करें या चुनें):`,
        buttons: [
          { label: '1,000 kg (10 क्विंटल)', action: 'SELECT_QTY:1000' },
          { label: '1,500 kg (15 क्विंटल)', action: 'SELECT_QTY:1500' },
          { label: '2,500 kg (25 क्विंटल)', action: 'SELECT_QTY:2500' },
        ],
      };
    case 'kn':
      return {
        text: `📦 *ಹಂತ 2/5 — ಪ್ರಮಾಣ (Quantity)*\n"${cropName}" ಬೆಳೆಯ ಎಷ್ಟು ಕೆಜಿ (kg) ಲಭ್ಯವಿದೆ? (ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಆಯ್ಕೆಮಾಡಿ):`,
        buttons: [
          { label: '1,000 kg (10 ಕ್ವಿಂಟಾಲ್)', action: 'SELECT_QTY:1000' },
          { label: '1,500 kg (15 ಕ್ವಿಂಟಾಲ್)', action: 'SELECT_QTY:1500' },
          { label: '2,500 kg (25 ಕ್ವಿಂಟಾಲ್)', action: 'SELECT_QTY:2500' },
        ],
      };
    default:
      return {
        text: `📦 *Step 2/5 — Harvest Quantity*\nSelected: *${cropName}*.\nHow many kilograms (kg) are in this lot? Type a number or tap below:`,
        buttons: [
          { label: '1,000 kg (10 Quintals)', action: 'SELECT_QTY:1000' },
          { label: '1,500 kg (15 Quintals)', action: 'SELECT_QTY:1500' },
          { label: '2,500 kg (25 Quintals)', action: 'SELECT_QTY:2500' },
        ],
      };
  }
}

export function buildAskPriceReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
  qtyKg: number,
): { text: string; buttons: WhatsAppActionButton[] } {
  const qtyText = qtyKg.toLocaleString('en-IN');
  switch (locale) {
    case 'hi':
      return {
        text: `💰 *चरण 3/5 — न्यूनतम आरक्षित मूल्य (Reserve Price)*\n${qtyText} kg ${cropName} के लिए आपका न्यूनतम अपेक्षित मूल्य (₹/kg) क्या है?`,
        buttons: [
          { label: '₹95 / kg', action: 'SELECT_PRICE:95' },
          { label: '₹180 / kg', action: 'SELECT_PRICE:180' },
          { label: '₹210 / kg', action: 'SELECT_PRICE:210' },
        ],
      };
    case 'kn':
      return {
        text: `💰 *ಹಂತ 3/5 — ಕನಿಷ್ಠ ಮೀಸಲು ಬೆಲೆ (Reserve Price)*\n${qtyText} kg ${cropName} ಗಾಗಿ ನಿಮ್ಮ ಕನಿಷ್ಠ ಬೆಲೆ (₹/kg) ಎಷ್ಟು?`,
        buttons: [
          { label: '₹95 / kg', action: 'SELECT_PRICE:95' },
          { label: '₹180 / kg', action: 'SELECT_PRICE:180' },
          { label: '₹210 / kg', action: 'SELECT_PRICE:210' },
        ],
      };
    default:
      return {
        text: `💰 *Step 3/5 — Farmer Reserve Price*\nNoted: *${qtyText} kg of ${cropName}*.\nWhat is your minimum reserve price (₹ per kg)? Type a number or tap below:`,
        buttons: [
          { label: '₹95 / kg', action: 'SELECT_PRICE:95' },
          { label: '₹180 / kg', action: 'SELECT_PRICE:180' },
          { label: '₹210 / kg', action: 'SELECT_PRICE:210' },
        ],
      };
  }
}

export function buildAskBidDurationReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
  qtyKg: number,
  reservePrice: number,
): { text: string; buttons: WhatsAppActionButton[] } {
  const qtyText = qtyKg.toLocaleString('en-IN');
  switch (locale) {
    case 'hi':
      return {
        text:
          `⏱️ *चरण 4/5 — बोली का समय (Bidding Time Window) निर्धारित करें*\n` +
          `• फसल: ${cropName} (${qtyText} kg @ ₹${reservePrice}/kg)\n\n` +
          `आप खरीदारों को बोली लगाने के लिए कितना समय देना चाहते हैं? (आप समय समाप्त होने से पहले भी कभी भी बोली बंद कर सकते हैं):`,
        buttons: [
          { label: '⚡ 2 घंटे (Flash Auction)', action: 'SET_DURATION:2' },
          { label: '⏱️ 6 घंटे (Same-Day Mandi Match)', action: 'SET_DURATION:6' },
          { label: '🕛 12 घंटे (Standard Auction)', action: 'SET_DURATION:12' },
          { label: '📅 24 घंटे (Full National Window)', action: 'SET_DURATION:24' },
        ],
      };
    case 'kn':
      return {
        text:
          `⏱️ *ಹಂತ 4/5 — ಬಿಡ್ಡಿಂಗ್ ಸಮಯವನ್ನು (Bidding Time) ನಿಗದಿಪಡಿಸಿ*\n` +
          `• ಬೆಳೆ: ${cropName} (${qtyText} kg @ ₹${reservePrice}/kg)\n\n` +
          `ಖರೀದಿದಾರರು ಬಿಡ್ ಮಾಡಲು ನೀವು ಎಷ್ಟು ಸಮಯ ನೀಡಲು ಬಯಸುತ್ತೀರಿ? (ನೀವು ಸಮಯ ಮುಗಿಯುವ ಮೊದಲು ಯಾವಾಗ ಬೇಕಾದರೂ ಬಿಡ್ಡಿಂಗ್ ಮುಚ್ಚಬಹುದು):`,
        buttons: [
          { label: '⚡ 2 ಗಂಟೆಗಳು (Flash Auction)', action: 'SET_DURATION:2' },
          { label: '⏱️ 6 ಗಂಟೆಗಳು (Same-Day Match)', action: 'SET_DURATION:6' },
          { label: '🕛 12 ಗಂಟೆಗಳು (Standard)', action: 'SET_DURATION:12' },
          { label: '📅 24 ಗಂಟೆಗಳು (Full Window)', action: 'SET_DURATION:24' },
        ],
      };
    default:
      return {
        text:
          `⏱️ *Step 4/5 — Set Your Bidding Time Window*\n` +
          `• Lot: *${cropName}* (${qtyText} kg @ ₹${reservePrice}/kg reserve)\n\n` +
          `How long should bidding stay open? *(You retain full liberty to close bidding early at any time)*:`,
        buttons: [
          { label: '⚡ 2 Hours (Flash Auction)', action: 'SET_DURATION:2' },
          { label: '⏱️ 6 Hours (Same-Day Mandi Match)', action: 'SET_DURATION:6' },
          { label: '🕛 12 Hours (Standard Window)', action: 'SET_DURATION:12' },
          { label: '📅 24 Hours (Full National Auction)', action: 'SET_DURATION:24' },
        ],
      };
  }
}

export function buildAskMediaReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
  durationHours: number,
): { text: string; buttons: WhatsAppActionButton[] } {
  const guidance = getMediaSuitabilityGuidance(cropName);
  const recBadge =
    guidance.recommendedType === 'VIDEO'
      ? '💡 *Best Choice: Upload a 20s Video + 1 Close-Up Photo*'
      : '💡 *Best Choice: Upload a Close-Up Hand Photo + 10s Video*';

  switch (locale) {
    case 'hi':
      return {
        text:
          `📸🎥 *कदम 5/5 — मानव अधिकारी (Human Inspector) जांच के लिए अपनी फसल का फोटो या वीडियो अपलोड करें*\n` +
          `• बोली का समय: ${durationHours} घंटे\n\n` +
          `${recBadge}\n` +
          `${guidance.suitabilityNote}\n\n` +
          `⚠️ *ध्यान दें:* बिना फोटो/वीडियो चुने आपकी फसल आगे नहीं बढ़ेगी। नीचे बटन दबाकर अपने फोन/कंप्यूटर से फोटो या वीडियो चुनें:`,
        buttons: [
          {
            label:
              guidance.recommendedType === 'VIDEO'
                ? '📷 फोन/कंप्यूटर से वीडियो + फोटो चुनें (सबसे अच्छा)'
                : '📷 फोन/कंप्यूटर से क्लोज-अप फोटो चुनें (सबसे अच्छा)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 फोन/कंप्यूटर से केवल वीडियो चुनें', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 फोन/कंप्यूटर से केवल फोटो चुनें', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    case 'kn':
      return {
        text:
          `📸🎥 *ಹಂತ 5/5 — ಮಾನವ ಅಧಿಕಾರಿ (Human Inspector) ಪರಿಶೀಲನೆಗಾಗಿ ನಿಮ್ಮ ಬೆಳೆಯ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ ಸೇರಿಸಿ*\n` +
          `• ಬಿಡ್ಡಿಂಗ್ ಸಮಯ: ${durationHours} ಗಂಟೆಗಳು\n\n` +
          `${recBadge}\n` +
          `${guidance.suitabilityNote}\n\n` +
          `⚠️ *ಗಮನಿಸಿ:* ಫೋಟೋ/ವಿಡಿಯೋ ಸೇರಿಸದೆ ಮುಂದೆ ಹೋಗಲು ಸಾಧ್ಯವಿಲ್ಲ. ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ ಫೋಟೋ/ವಿಡಿಯೋ ಆಯ್ಕೆಮಾಡಿ:`,
        buttons: [
          {
            label: '📷 ಫೋಟೋ + ವಿಡಿಯೋ ಆಯ್ಕೆಮಾಡಿ (ಅತ್ಯುತ್ತಮ)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 ವಿಡಿಯೋ ಮಾತ್ರ ಆಯ್ಕೆಮಾಡಿ', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 ಫೋಟೋ ಮಾತ್ರ ಆಯ್ಕೆಮಾಡಿ', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    default:
      return {
        text:
          `📸🎥 *Step 5/5 — Attach a Photo or Video for Human Inspector Verification*\n` +
          `• Bidding Timer Set: *${durationHours} Hours*\n\n` +
          `${recBadge}\n` +
          `_${guidance.suitabilityNote}_\n\n` +
          `⚠️ *Important:* Please attach a photo or video file from your phone or computer so the *Human Quality Inspector* can inspect and verify your crop:`,
        buttons: [
          {
            label:
              guidance.recommendedType === 'VIDEO'
                ? '📷 Pick Video + Photo from Device (Best Choice)'
                : '📷 Pick Close-Up Photo from Device (Best Choice)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 Pick Video File from Device', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 Pick Photo File from Device', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
  }
}

export function buildAiVerifiedPendingHumanReply(
  locale: DemoWhatsAppLocale,
  params: {
    listingId: string;
    cropName: string;
    quantityKg: number;
    reservePricePerKg: number;
    biddingDurationHours: number;
    mediaType: string;
    aiConfidenceScore: number;
    aiQualitySummary: string;
  },
): { text: string; buttons: WhatsAppActionButton[] } {
  const qtyText = params.quantityKg.toLocaleString('en-IN');
  switch (locale) {
    case 'hi':
      return {
        text:
          `📸 *फोटो/वीडियो प्राप्त हुआ — मानव अधिकारी (Human Inspector) जांच के लिए भेजा गया*\n` +
          `• फसल: *${params.cropName}* (${qtyText} kg @ ₹${params.reservePricePerKg}/kg)\n` +
          `• बोली का समय: *${params.biddingDurationHours} घंटे*\n\n` +
          `⏳ *कदम 1 — मानव अधिकारी (Human Inspector) की जांच बाकी है:*\n` +
          `आपका अपलोड किया हुआ फोटो/वीडियो सीधे मानव गुणवत्ता अधिकारी को भेज दिया गया है। दाईं तरफ (या नीचे बटन दबाकर) मानव अधिकारी के रूप में फोटो पास या रिजेक्ट करें:`,
        buttons: [
          {
            label: '👩‍🔬 मानव अधिकारी के रूप में फोटो/वीडियो पास (Approve) करें',
            action: `HUMAN_VERIFY_LOT:${params.listingId}`,
          },
          {
            label: '❌ मानव अधिकारी के रूप में फोटो रिजेक्ट (Reject) करें',
            action: `HUMAN_REJECT_LOT:${params.listingId}`,
          },
        ],
      };
    case 'kn':
      return {
        text:
          `📸 *ಫೋಟೋ/ವಿಡಿಯೋ ಸ್ವೀಕರಿಸಲಾಗಿದೆ — ಮಾನವ ಅಧಿಕಾರಿ (Human Inspector) ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ*\n` +
          `• ಬೆಳೆ: *${params.cropName}* (${qtyText} kg @ ₹${params.reservePricePerKg}/kg)\n` +
          `• ಬಿಡ್ಡಿಂಗ್ ಸಮಯ: *${params.biddingDurationHours} ಗಂಟೆಗಳು*\n\n` +
          `⏳ *ಹಂತ 1 — ಮಾನವ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಬಾಕಿಯಿದೆ:*\n` +
          `ನಿಮ್ಮ ಫೋಟೋವನ್ನು ನೇರವಾಗಿ ಮಾನವ ಅಧಿಕಾರಿಗೆ ಕಳುಹಿಸಲಾಗಿದೆ. ಒಪ್ಪಿಗೆ ನೀಡಲು ಅಥವಾ ತಿರಸ್ಕರಿಸಲು ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ:`,
        buttons: [
          {
            label: '👩‍🔬 ಮಾನವ ಅಧಿಕಾರಿಯಾಗಿ ಫೋಟೋ ಒಪ್ಪಿಗೆ ನೀಡಿ (Approve)',
            action: `HUMAN_VERIFY_LOT:${params.listingId}`,
          },
          {
            label: '❌ ಮಾನವ ಅಧಿಕಾರಿಯಾಗಿ ಫೋಟೋ ತಿರಸ್ಕರಿಸಿ (Reject)',
            action: `HUMAN_REJECT_LOT:${params.listingId}`,
          },
        ],
      };
    default:
      return {
        text:
          `📸 *Photo/Video Uploaded — Sent Directly to Human Quality Inspector*\n` +
          `• *Crop:* ${params.cropName} (${qtyText} kg @ ₹${params.reservePricePerKg}/kg)\n` +
          `• *Bidding Timer:* ${params.biddingDurationHours} Hours\n\n` +
          `⏳ *Step 1 — Human Inspector Verification Required:*\n` +
          `Your uploaded photo/video has been sent directly to the *Human Quality Inspector* for visual review.\n\n` +
          `👇 *Look at the uploaded photo on the right (or use the buttons below) for the Human Inspector to Approve or Reject this photo:*`,
        buttons: [
          {
            label: '👩‍🔬 Approve Photo as Human Inspector',
            action: `HUMAN_VERIFY_LOT:${params.listingId}`,
          },
          {
            label: '❌ Reject Photo as Human Inspector (Ask for New Photo)',
            action: `HUMAN_REJECT_LOT:${params.listingId}`,
          },
        ],
      };
  }
}

export function buildAskFarmerPublishConfirmationReply(
  locale: DemoWhatsAppLocale,
  params: {
    listingId: string;
    cropName: string;
    quantityKg: number;
    reservePricePerKg: number;
    biddingDurationHours: number;
    aiConfidenceScore: number;
    humanVerifierName: string;
  },
): { text: string; buttons: WhatsAppActionButton[] } {
  const qtyText = params.quantityKg.toLocaleString('en-IN');
  switch (locale) {
    case 'hi':
      return {
        text:
          `🎉 *मानव अधिकारी (Human Inspector) ने आपका फोटो/वीडियो पास कर दिया है!*\n\n` +
          `📋 *अंतिम कदम — किसान की अनुमति:*\n` +
          `• फसल: *${params.cropName}* (${qtyText} kg)\n` +
          `• न्यूनतम दाम: *₹${params.reservePricePerKg}/kg*\n` +
          `• बोली का समय: *${params.biddingDurationHours} घंटे*\n\n` +
          `❓ *क्या हम आपकी फसल को खरीदारों की बोली के लिए अभी लाइव (चालू) करें?*`,
        buttons: [
          {
            label: '✅ हां! मेरी फसल अभी लाइव (चालू) करें',
            action: `CONFIRM_PUBLISH:${params.listingId}`,
          },
          {
            label: '❌ नहीं, अभी रहने दें (रद्द करें)',
            action: `CANCEL_PUBLISH:${params.listingId}`,
          },
        ],
      };
    case 'kn':
      return {
        text:
          `🎉 *ಮಾನವ ಅಧಿಕಾರಿ (Human Inspector) ನಿಮ್ಮ ಫೋಟೋ/ವಿಡಿಯೋವನ್ನು ಒಪ್ಪಿದ್ದಾರೆ!*\n\n` +
          `📋 *ಅಂತಿಮ ಹಂತ — ರೈತರ ಒಪ್ಪಿಗೆ:*\n` +
          `• ಬೆಳೆ: *${params.cropName}* (${qtyText} kg)\n` +
          `• ಕನಿಷ್ಠ ಬೆಲೆ: *₹${params.reservePricePerKg}/kg*\n` +
          `• ಬಿಡ್ಡಿಂಗ್ ಸಮಯ: *${params.biddingDurationHours} ಗಂಟೆಗಳು*\n\n` +
          `❓ *ನಿಮ್ಮ ಬೆಳೆಯನ್ನು ಖರೀದಿದಾರರ ಬಿಡ್ಡಿಂಗ್‌ಗಾಗಿ ಈಗ ಲೈವ್ ಮಾಡಬೇಕೆ?*`,
        buttons: [
          {
            label: '✅ ಹೌದು! ನನ್ನ ಬೆಳೆಯನ್ನು ಈಗಲೇ ಲೈವ್ ಮಾಡಿ',
            action: `CONFIRM_PUBLISH:${params.listingId}`,
          },
          {
            label: '❌ ಬೇಡ, ರದ್ದುಗೊಳಿಸಿ',
            action: `CANCEL_PUBLISH:${params.listingId}`,
          },
        ],
      };
    default:
      return {
        text:
          `🎉 *Human Quality Inspector Approved Your Crop Photo/Video!*\n\n` +
          `📋 *Final Step — Farmer Permission Before Going Live:*\n` +
          `• Crop: *${params.cropName}* (${qtyText} kg)\n` +
          `• Your Minimum Price: *₹${params.reservePricePerKg}/kg*\n` +
          `• Bidding Time: *${params.biddingDurationHours} Hours* (You can stop anytime)\n` +
          `• Buyer Names: *Hidden* (You only see secret buyer codes & money in hand)\n\n` +
          `❓ *Do we have your permission to put your crop LIVE for buyers now?*`,
        buttons: [
          {
            label: '✅ Yes! Put My Crop LIVE for Buyers Now',
            action: `CONFIRM_PUBLISH:${params.listingId}`,
          },
          {
            label: '❌ No, Cancel (Do Not List My Crop)',
            action: `CANCEL_PUBLISH:${params.listingId}`,
          },
        ],
      };
  }
}

export function buildListingCreatedReply(
  locale: DemoWhatsAppLocale,
  cropName: string,
  qtyKg: number,
  reservePerKg: number,
  biddingDurationHours = 12,
  listingId?: string,
): { text: string; buttons: WhatsAppActionButton[] } {
  const qtyText = qtyKg.toLocaleString('en-IN');
  const buttons: WhatsAppActionButton[] = [
    { label: '📊 View Anonymous Bids & Best Net Payout', action: 'CHECK_BIDS' },
  ];
  if (listingId) {
    buttons.push({
      label: '🚪 Close Bidding Early & Sell Elsewhere (Choose No One)',
      action: `WITHDRAW_SELL_ELSEWHERE:${listingId}`,
    });
  }

  switch (locale) {
    case 'hi':
      return {
        text:
          `🟢 *किसान की पुष्टि के बाद आपका लॉट अब लाइव है!*\n` +
          `• फसल: ${cropName} (${qtyText} kg)\n` +
          `• आरक्षित मूल्य: ₹${reservePerKg}/kg\n` +
          `• बोली समय सीमा: ${biddingDurationHours} घंटे (मानव अधिकारी सत्यापित ✅)\n\n` +
          `आप किसी भी समय गुप्त खरीदारों की बोलियां देख सकते हैं, सबसे अधिक शुद्ध भुगतान वाला विकल्प चुन सकते हैं, या समय से पहले बोली बंद करके कहीं और बेच सकते हैं।`,
        buttons,
      };
    case 'kn':
      return {
        text:
          `🟢 *ರೈತರ ದೃಢೀಕರಣದ ನಂತರ ನಿಮ್ಮ ಬೆಳೆ ಈಗ ಲೈವ್ ಆಗಿದೆ!*\n` +
          `• ಬೆಳೆ: ${cropName} (${qtyText} kg)\n` +
          `• ಮೀಸಲು ಬೆಲೆ: ₹${reservePerKg}/kg\n` +
          `• ಬಿಡ್ಡಿಂಗ್ ಸಮಯ: ${biddingDurationHours} ಗಂಟೆಗಳು (ಮಾನವ ಅಧಿಕಾರಿ ಪರಿಶೀಲಿತ ✅)\n\n` +
          `ನೀವು ಅನಾಮಧೇಯ ಬಿಡ್‌ಗಳನ್ನು ನೋಡಬಹುದು, ಅತ್ಯುತ್ತಮ ಆಯ್ಕೆಯನ್ನು ಆರಿಸಬಹುದು ಅಥವಾ ಯಾವಾಗ ಬೇಕಾದರೂ ಬಿಡ್ಡಿಂಗ್ ಮುಚ್ಚಿ ಬೇರೆಡೆ ಮಾರಾಟ ಮಾಡಬಹುದು.`,
        buttons,
      };
    default:
      return {
        text:
          `🟢 *Confirmed by Farmer — Your Lot is Now LIVE!*\n` +
          `• Crop: *${cropName}* (${qtyText} kg)\n` +
          `• Protected Reserve: *₹${reservePerKg}/kg*\n` +
          `• Bidding Timer: *${biddingDurationHours} Hours* (Human Inspector Verified ✅)\n\n` +
          `All bids arrive with *Anonymous Buyer IDs* (buyer names hidden) + *Net-Payout Best-Choice Comparison* after all transport & fee costs. You can close bidding early at any time to pick one buyer or choose *No One* to sell elsewhere.`,
        buttons,
      };
  }
}

export function buildAnonymousBidAndAiAdvisorReply(
  locale: DemoWhatsAppLocale,
  params: {
    listingId: string;
    cropName: string;
    quantityKg: number;
    biddingDurationHours: number;
    latestBid: AnonymousBidEntry;
    allBids: AnonymousBidEntry[];
  },
): { text: string; buttons: WhatsAppActionButton[] } {
  const qty = params.quantityKg.toLocaleString('en-IN');
  const bestBid =
    params.allBids.find((b) => b.isAiBestChoice) ?? params.latestBid;

  const bidComparisonLines = params.allBids
    .slice()
    .sort((a, b) => b.netFarmerPayout - a.netFarmerPayout)
    .map((b) => {
      const star = b.isAiBestChoice ? '⭐ [AI BEST CHOICE] ' : '• ';
      const transportLabel =
        b.transportCostPerKg === 0
          ? '₹0 transport (Farm-Gate Pickup)'
          : `-₹${b.transportDeduction.toLocaleString('en-IN')} transport (₹${b.transportCostPerKg}/kg Hub Delivery)`;
      return (
        `${star}*${b.anonymousBuyerCode}* (${b.buyerRating}, ${b.distanceKm} km)\n` +
        `   Bid: ₹${b.bidPerKg}/kg • Gross: ${formatInr(b.grossAmount)} • Fee (1.5%): -${formatInr(b.commissionAmount)} • ${transportLabel}\n` +
        `   👉 *Net In-Hand to Farmer: ${formatInr(b.netFarmerPayout)} (₹${b.netEffectivePerKg}/kg net)*`
      );
    })
    .join('\n\n');

  const buttons: WhatsAppActionButton[] = [];
  // 1. Button for AI Best Choice
  buttons.push({
    label: `⭐ Accept AI Best Choice: ${bestBid.anonymousBuyerCode} (Net ${formatInr(bestBid.netFarmerPayout)})`,
    action: `ACCEPT_BID:${params.listingId}:${bestBid.anonymousBuyerCode}`,
  });

  // 2. Buttons for any other anonymous buyers so farmer has 100% free choice
  for (const b of params.allBids) {
    if (b.anonymousBuyerCode !== bestBid.anonymousBuyerCode) {
      buttons.push({
        label: `✅ Choose ${b.anonymousBuyerCode} Instead (Net ${formatInr(b.netFarmerPayout)})`,
        action: `ACCEPT_BID:${params.listingId}:${b.anonymousBuyerCode}`,
      });
    }
  }

  // 3. Button to close bidding early and choose NO ONE (sell elsewhere)
  buttons.push({
    label: '🚪 Close Bidding Early & Choose No One (Sell Elsewhere — ₹0 Penalty)',
    action: `WITHDRAW_SELL_ELSEWHERE:${params.listingId}`,
  });

  switch (locale) {
    case 'hi':
      return {
        text:
          `🔔 *नई गुप्त खरीदार बोली प्राप्त हुई! (खरीदार का नाम गोपनीय रखा गया है)*\n\n` +
          `• फसल: *${params.cropName}* (${qty} kg)\n` +
          `• नई बोली: *${params.latestBid.anonymousBuyerCode}* ने *₹${params.latestBid.bidPerKg}/kg* की बोली लगाई (${params.latestBid.pickupTerms})\n` +
          `━━━━━━━━━━━━━━━━\n` +
          `📊 *सभी गुप्त बोलियों की तुलना (सभी खर्च घटाने के बाद शुद्ध आय):*\n\n` +
          `${bidComparisonLines}\n\n` +
          `🧠 *AI सुझाव:* ${bestBid.aiRecommendationReason}\n\n` +
          `अंतिम निर्णय आपका है — आप अभी बोली बंद करके किसी एक खरीदार को चुन सकते हैं, या *किसी को न चुनकर* कहीं और बेच सकते हैं:`,
        buttons,
      };
    case 'kn':
      return {
        text:
          `🔔 *ಹೊಸ ಅನಾಮಧೇಯ ಖರೀದಿದಾರರ ಬಿಡ್ ಬಂದಿದೆ! (ಖರೀದಿದಾರರ ಹೆಸರು ಗೌಪ್ಯವಾಗಿದೆ)*\n\n` +
          `• ಬೆಳೆ: *${params.cropName}* (${qty} kg)\n` +
          `• ಹೊಸ ಬಿಡ್: *${params.latestBid.anonymousBuyerCode}* — *₹${params.latestBid.bidPerKg}/kg* (${params.latestBid.pickupTerms})\n` +
          `━━━━━━━━━━━━━━━━\n` +
          `📊 *ಎಲ್ಲಾ ವೆಚ್ಚಗಳ ನಂತರ ನಿವ್ವಳ ಆದಾಯ ಹೋಲಿಕೆ:*\n\n` +
          `${bidComparisonLines}\n\n` +
          `🧠 *AI ಸಲಹೆ:* ${bestBid.aiRecommendationReason}`,
        buttons,
      };
    default:
      return {
        text:
          `🔔 *New Anonymous Bid Received! (Buyer Identity Masked for Farmer Liberty)*\n\n` +
          `• Lot: *${params.cropName}* (${qty} kg)\n` +
          `• Latest Bid: *${params.latestBid.anonymousBuyerCode}* offered *₹${params.latestBid.bidPerKg}/kg* (${params.latestBid.pickupTerms})\n` +
          `━━━━━━━━━━━━━━━━\n` +
          `📊 *All Anonymous Bids Compared (After All Fees & Transport Costs):*\n\n` +
          `${bidComparisonLines}\n\n` +
          `🧠 *AI Best-Choice Recommendation:*\n_${bestBid.aiRecommendationReason}_\n\n` +
          `You can close bidding early right now and choose *${bestBid.anonymousBuyerCode}*, pick another bidder, or choose *No One* to sell elsewhere:`,
        buttons,
      };
  }
}

export function buildBidDecisionReply(
  locale: DemoWhatsAppLocale,
  decision: 'ACCEPTED' | 'WITHDRAWN_SELL_ELSEWHERE' | 'REJECTED',
  params: {
    cropName: string;
    anonymousBuyerCode?: string;
    bidPerKg?: number;
    netFarmerPayout?: number;
  },
): string {
  if (decision === 'WITHDRAWN_SELL_ELSEWHERE') {
    switch (locale) {
      case 'hi':
        return (
          `🚪 *बोली समय से पहले बंद की गई — किसान ने किसी भी खरीदार को न चुनने का निर्णय लिया*\n\n` +
          `• फसल: *${params.cropName}*\n` +
          `• शुल्क / जुर्माना: *₹0 (कोई शुल्क नहीं)*\n\n` +
          `आप अपनी फसल स्थानीय मंडी या किसी अन्य खरीदार को बेचने के लिए पूरी तरह स्वतंत्र हैं।`
        );
      case 'kn':
        return (
          `🚪 *ಬಿಡ್ಡಿಂಗ್ ಮುಂಚಿತವಾಗಿ ಮುಚ್ಚಲಾಗಿದೆ — ಯಾವುದೇ ಖರೀದಿದಾರರನ್ನು ಆಯ್ಕೆ ಮಾಡಿಲ್ಲ*\n\n` +
          `• ಬೆಳೆ: *${params.cropName}*\n` +
          `• ದಂಡ / ಶುಲ್ಕ: *₹0*\n\n` +
          `ನಿಮ್ಮ ಬೆಳೆಯನ್ನು ಬೇರೆಡೆ ಮಾರಾಟ ಮಾಡಲು ನೀವು ಸಂಪೂರ್ಣ ಸ್ವತಂತ್ರರು.`
        );
      default:
        return (
          `🚪 *Bidding Closed Early by Farmer — No Buyer Selected (Sell Elsewhere)*\n\n` +
          `• Lot: *${params.cropName}*\n` +
          `• Penalty / Fee Charged: *₹0 (100% Farmer Liberty)*\n\n` +
          `All anonymous bids have been released. You are completely free to sell your harvest at your local mandi or to any outside buyer.`
        );
    }
  }

  const net = formatInr(params.netFarmerPayout ?? 0);
  const code = params.anonymousBuyerCode ?? 'Verified Buyer';
  if (decision === 'ACCEPTED') {
    switch (locale) {
      case 'hi':
        return (
          `🎉 *बोली बंद और सौदा पक्का! किसान ने ${code} को चुना*\n\n` +
          `• फसल: *${params.cropName}*\n` +
          `• चयनित खरीदार कोड: *${code}* @ *₹${params.bidPerKg}/kg*\n` +
          `• सभी खर्चों के बाद किसान को शुद्ध भुगतान: *${net}*\n\n` +
          `एस्क्रो भुगतान लॉक कर दिया गया है और फार्म-गेट पिकअप शेड्यूल किया गया है।`
        );
      case 'kn':
        return (
          `🎉 *ಬಿಡ್ಡಿಂಗ್ ಮುಕ್ತಾಯ ಮತ್ತು ಮಾರಾಟ ಖಚಿತ! ರೈತರು ${code} ಆಯ್ಕೆ ಮಾಡಿದ್ದಾರೆ*\n\n` +
          `• ಬೆಳೆ: *${params.cropName}*\n` +
          `• ಆಯ್ಕೆಯಾದ ಖರೀದಿದಾರರು: *${code}* @ *₹${params.bidPerKg}/kg*\n` +
          `• ಎಲ್ಲಾ ವೆಚ್ಚಗಳ ನಂತರ ರೈತರಿಗೆ ನಿವ್ವಳ ಪಾವತಿ: *${net}*\n\n` +
          `ಎಸ್ಕ್ರೋ ಪಾವತಿ ಲಾಕ್ ಆಗಿದೆ ಮತ್ತು ಪಿಕಪ್ ನಿಗದಿಯಾಗಿದೆ.`
        );
      default:
        return (
          `🎉 *Bidding Closed & Sale Confirmed — Farmer Selected ${code}!*\n\n` +
          `• Crop: *${params.cropName}*\n` +
          `• Selected Anonymous Buyer: *${code}* @ *₹${params.bidPerKg}/kg*\n` +
          `• Locked Net In-Hand Payout (After All Costs): *${net}*\n\n` +
          `T+0 Escrow settlement is locked. Pickup dispatch instructions have been issued while keeping your price negotiating power protected.`
        );
    }
  }

  return (
    `↩️ *Offer Declined by Farmer.*\n` +
    `Your lot *${params.cropName}* remains open for other anonymous bids, or you can close bidding anytime to sell elsewhere.`
  );
}

export function buildInvalidNumberReply(
  locale: DemoWhatsAppLocale,
  unitLabel: string,
): string {
  switch (locale) {
    case 'hi':
      return `कृपया केवल मान्य संख्या (${unitLabel}) दर्ज करें, या नीचे दिए गए बटन पर टैप करें।`;
    case 'kn':
      return `ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಸಂಖ್ಯೆಯನ್ನು (${unitLabel}) ನಮೂದಿಸಿ ಅಥವಾ ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ.`;
    default:
      return `Please enter a valid whole number (${unitLabel}), or tap one of the quick options above.`;
  }
}
