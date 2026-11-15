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
        'For pulses & grains, a Close-Up Palm Macro Photo + 10s Pouring Video is most suitable so AI can measure split-grain uniformity, foreign matter (<0.5%), and moisture.',
      aiQualitySummary:
        'AI Vision Verified (97% Confidence): Grade A GI-Standard • Grain Uniformity 98.4% • Foreign Matter 0.2% • Estimated Moisture 10.4%',
      confidenceScore: 97,
    };
  }
  return {
    recommendedType: 'VIDEO',
    suitabilityNote:
      'For perishable/spice lots, a 20-second Top-to-Bottom Crate/Heap Video + Close-Up Photo is most suitable to prove uniform colour, pod/bulb size, and zero hidden bottom-layer moisture.',
    aiQualitySummary:
      'AI Vision Verified (96% Confidence): Export Grade A • Uniform Pod/Bulb Size • Moisture ~10.8% • Blemish/Rot <0.6% • Continuous Video Frame Check Passed',
    confidenceScore: 96,
  };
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
      ? '🎥 *AI Recommendation: 20s Crate/Heap Video + 1 Close-Up Photo is MOST SUITABLE*'
      : '📸 *AI Recommendation: Close-Up Palm Macro Photo + 10s Pouring Clip is MOST SUITABLE*';

  switch (locale) {
    case 'hi':
      return {
        text:
          `📸🎥 *चरण 5/5 — फसल का फोटो या वीडियो अपलोड करें (AI + मानव सत्यापन के लिए)*\n` +
          `• बोली समय: ${durationHours} घंटे\n\n` +
          `${recBadge}\n` +
          `कारण: ${guidance.suitabilityNote}\n\n` +
          `कृपया नीचे उपयुक्त मीडिया अपलोड करें:`,
        buttons: [
          {
            label:
              guidance.recommendedType === 'VIDEO'
                ? '🎥 20s फसल वीडियो + क्लोज-अप फोटो अपलोड करें (Recommended)'
                : '📸 क्लोज-अप पाम फोटो + 10s वीडियो अपलोड करें (Recommended)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 केवल 20s हार्वेस्ट वीडियो भेजें', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 केवल मल्टी-एंगल फोटो भेजें', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    case 'kn':
      return {
        text:
          `📸🎥 *ಹಂತ 5/5 — ಬೆಳೆಯ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ (AI + ಮಾನವ ಪರಿಶೀಲನೆಗಾಗಿ)*\n` +
          `• ಬಿಡ್ಡಿಂಗ್ ಸಮಯ: ${durationHours} ಗಂಟೆಗಳು\n\n` +
          `${recBadge}\n` +
          `ಕಾರಣ: ${guidance.suitabilityNote}\n\n` +
          `ದಯವಿಟ್ಟು ಸೂಕ್ತವಾದ ಫೋಟೋ/ವಿಡಿಯೋ ಆಯ್ಕೆಮಾಡಿ:`,
        buttons: [
          {
            label: '🎥 20s ವಿಡಿಯೋ + ಕ್ಲೋಸ್-ಅಪ್ ಫೋಟೋ ಕಳುಹಿಸಿ (Recommended)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 20s ಬೆಳೆ ವಿಡಿಯೋ ಮಾತ್ರ ಕಳುಹಿಸಿ', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 ಮಲ್ಟಿ-ಆಂಗಲ್ ಫೋಟೋಗಳನ್ನು ಕಳುಹಿಸಿ', action: 'UPLOAD_MEDIA:PHOTO' },
        ],
      };
    default:
      return {
        text:
          `📸🎥 *Step 5/5 — Upload Crop Photo or Video (for AI + Human Verification)*\n` +
          `• Bidding Window Set: *${durationHours} Hours*\n\n` +
          `${recBadge}\n` +
          `_${guidance.suitabilityNote}_\n\n` +
          `Choose what to upload below:`,
        buttons: [
          {
            label:
              guidance.recommendedType === 'VIDEO'
                ? '🎥 Upload 20s Harvest Video + Close-Up Photo (Most Suitable)'
                : '📸 Upload Macro Palm Photo + 10s Pouring Clip (Most Suitable)',
            action: 'UPLOAD_MEDIA:VIDEO_AND_PHOTO',
          },
          { label: '🎥 Upload 20s Harvest Video Only', action: 'UPLOAD_MEDIA:VIDEO' },
          { label: '📸 Upload Multi-Angle Crop Photos Only', action: 'UPLOAD_MEDIA:PHOTO' },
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
          `🤖 *चरण A पूर्ण — AI विज़न गुणवत्ता जांच सफल (${params.aiConfidenceScore}% विश्वास)*\n` +
          `• फसल: ${params.cropName} (${qtyText} kg)\n` +
          `• मीडिया: ${params.mediaType.replace(/_/g, ' ')}\n` +
          `• AI रिपोर्ट: ${params.aiQualitySummary}\n\n` +
          `⏳ *चरण B — मानव गुणवत्ता निरीक्षक (Human Inspector) सत्यापन प्रतीक्षारत*\n` +
          `जैसे ही मानव अधिकारी आपके फोटो/वीडियो को सत्यापित करेंगे, हम लिस्टिंग लाइव करने से पहले आपकी अंतिम अनुमति मांगेंगे।`,
        buttons: [
          {
            label: '👩‍🔬 (Demo Shortcut) मानव निरीक्षक के रूप में अभी सत्यापित करें',
            action: `HUMAN_VERIFY_LOT:${params.listingId}`,
          },
        ],
      };
    case 'kn':
      return {
        text:
          `🤖 *ಹಂತ A ಪೂರ್ಣಗೊಂಡಿದೆ — AI ವಿಷನ್ ಗುಣಮಟ್ಟ ಪರೀಕ್ಷೆ ಯಶಸ್ವಿಯಾಗಿದೆ (${params.aiConfidenceScore}%)*\n` +
          `• ಬೆಳೆ: ${params.cropName} (${qtyText} kg)\n` +
          `• AI ವರದಿ: ${params.aiQualitySummary}\n\n` +
          `⏳ *ಹಂತ B — ಮಾನವ ಗುಣಮಟ್ಟದ ಅಧಿಕಾರಿ (Human Inspector) ಪರಿಶೀಲನೆ ಬಾಕಿಯಿದೆ*\n` +
          `ಮಾನವ ಅಧಿಕಾರಿ ಅನುಮೋದಿಸಿದ ನಂತರ, ಲೈವ್ ಮಾಡುವ ಮೊದಲು ನಿಮ್ಮ ಅಂತಿಮ ಒಪ್ಪಿಗೆ ಕೇಳಲಾಗುತ್ತದೆ.`,
        buttons: [
          {
            label: '👩‍🔬 (Demo Shortcut) ಮಾನವ ಅಧಿಕಾರಿಯಾಗಿ ಈಗಲೇ ಅನುಮೋದಿಸಿ',
            action: `HUMAN_VERIFY_LOT:${params.listingId}`,
          },
        ],
      };
    default:
      return {
        text:
          `🤖 *Stage 1 Passed — AI Vision Quality Verification (${params.aiConfidenceScore}% Confidence)*\n` +
          `• Lot: *${params.cropName}* (${qtyText} kg)\n` +
          `• Uploaded Media: *${params.mediaType.replace(/_/g, ' ')}*\n` +
          `• AI Report: _${params.aiQualitySummary}_\n\n` +
          `⏳ *Stage 2 — Queued for Human Quality Inspector Review*\n` +
          `Your lot will NOT be listed until (1) the Human Inspector verifies the media and (2) you give final confirmation.\n` +
          `_(In the demo panel on the right, click "Human Inspector: Verify Media" or tap the shortcut below)_:`,
        buttons: [
          {
            label: '👩‍🔬 Approve Human Inspector Check Now',
            action: `HUMAN_VERIFY_LOT:${params.listingId}`,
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
          `✅ *AI (${params.aiConfidenceScore}%) + मानव निरीक्षक (${params.humanVerifierName}) दोनों द्वारा सत्यापित!*\n\n` +
          `📋 *लिस्टिंग करने से पहले किसान की अंतिम पुष्टि आवश्यक है:*\n` +
          `• फसल: *${params.cropName}*\n` +
          `• मात्रा: *${qtyText} kg*\n` +
          `• आपका आरक्षित मूल्य: *₹${params.reservePricePerKg}/kg*\n` +
          `• बोली की समय सीमा: *${params.biddingDurationHours} घंटे*\n` +
          `• खरीदार गोपनीयता: आपको सभी बोलियां दिखेंगी लेकिन खरीदारों के नाम गुप्त रहेंगे\n\n` +
          `क्या हम आपकी अनुमति से इस फसल को लाइव नीलामी के लिए सूचीबद्ध करें?`,
        buttons: [
          {
            label: '✅ हां, मेरी पुष्टि है — अभी लाइव सूचीबद्ध करें',
            action: `CONFIRM_PUBLISH:${params.listingId}`,
          },
          {
            label: '❌ नहीं, अभी सूचीबद्ध न करें (रद्द करें)',
            action: `CANCEL_PUBLISH:${params.listingId}`,
          },
        ],
      };
    case 'kn':
      return {
        text:
          `✅ *AI (${params.aiConfidenceScore}%) + ಮಾನವ ಅಧಿಕಾರಿ (${params.humanVerifierName}) ಇಬ್ಬರಿಂದಲೂ ಪರಿಶೀಲಿಸಲಾಗಿದೆ!*\n\n` +
          `📋 *ಲೈವ್ ಪಟ್ಟಿ ಮಾಡುವ ಮೊದಲು ರೈತರ ಅಂತಿಮ ದೃಢೀಕರಣ:*\n` +
          `• ಬೆಳೆ: *${params.cropName}*\n` +
          `• ಪ್ರಮಾಣ: *${qtyText} kg*\n` +
          `• ಕನಿಷ್ಠ ಬೆಲೆ: *₹${params.reservePricePerKg}/kg*\n` +
          `• ಬಿಡ್ಡಿಂಗ್ ಸಮಯ: *${params.biddingDurationHours} ಗಂಟೆಗಳು*\n\n` +
          `ನಿಮ್ಮ ಅನುಮತಿಯೊಂದಿಗೆ ಈ ಬೆಳೆಯನ್ನು ಲೈವ್ ಬಿಡ್ಡಿಂಗ್‌ಗಾಗಿ ಪಟ್ಟಿ ಮಾಡಬೇಕೆ?`,
        buttons: [
          {
            label: '✅ ಹೌದು, ನನ್ನ ಒಪ್ಪಿಗೆ ಇದೆ — ಈಗಲೇ ಲೈವ್ ಮಾಡಿ',
            action: `CONFIRM_PUBLISH:${params.listingId}`,
          },
          {
            label: '❌ ಬೇಡ, ಪಟ್ಟಿ ಮಾಡುವುದನ್ನು ರದ್ದುಗೊಳಿಸಿ',
            action: `CANCEL_PUBLISH:${params.listingId}`,
          },
        ],
      };
    default:
      return {
        text:
          `✅ *Dual Verification Complete: AI Vision (${params.aiConfidenceScore}%) + Human Inspector (${params.humanVerifierName}) Approved!*\n\n` +
          `📋 *Farmer Pre-Listing Confirmation Required:*\n` +
          `• Crop & Grade: *${params.cropName}*\n` +
          `• Quantity: *${qtyText} kg*\n` +
          `• Your Reserve Price: *₹${params.reservePricePerKg}/kg*\n` +
          `• Bidding Window: *${params.biddingDurationHours} Hours* (Close early anytime)\n` +
          `• Buyer Privacy: *Anonymous Buyer IDs only* (Unbiased net-payout comparison)\n\n` +
          `Please confirm: Should we publish your lot LIVE to the marketplace now?`,
        buttons: [
          {
            label: '✅ Yes, I Confirm — Publish Listing Live Now',
            action: `CONFIRM_PUBLISH:${params.listingId}`,
          },
          {
            label: '❌ Do Not List — Cancel & Keep Offline',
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
    { label: '📊 View Anonymous Bids & AI Best Choice', action: 'CHECK_BIDS' },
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
          `• बोली समय सीमा: ${biddingDurationHours} घंटे (AI + मानव सत्यापित ✅)\n\n` +
          `आप किसी भी समय गुप्त खरीदारों की बोलियां देख सकते हैं, AI द्वारा सुझाया गया सर्वोत्तम विकल्प चुन सकते हैं, या समय से पहले बोली बंद करके कहीं और बेच सकते हैं।`,
        buttons,
      };
    case 'kn':
      return {
        text:
          `🟢 *ರೈತರ ದೃಢೀಕರಣದ ನಂತರ ನಿಮ್ಮ ಬೆಳೆ ಈಗ ಲೈವ್ ಆಗಿದೆ!*\n` +
          `• ಬೆಳೆ: ${cropName} (${qtyText} kg)\n` +
          `• ಮೀಸಲು ಬೆಲೆ: ₹${reservePerKg}/kg\n` +
          `• ಬಿಡ್ಡಿಂಗ್ ಸಮಯ: ${biddingDurationHours} ಗಂಟೆಗಳು (AI + ಮಾನವ ಪರಿಶೀಲಿತ ✅)\n\n` +
          `ನೀವು ಅನಾಮಧೇಯ ಬಿಡ್‌ಗಳನ್ನು ನೋಡಬಹುದು, AI ಶಿಫಾರಸು ಮಾಡಿದ ಅತ್ಯುತ್ತಮ ಆಯ್ಕೆಯನ್ನು ಆರಿಸಬಹುದು ಅಥವಾ ಯಾವಾಗ ಬೇಕಾದರೂ ಬಿಡ್ಡಿಂಗ್ ಮುಚ್ಚಿ ಬೇರೆಡೆ ಮಾರಾಟ ಮಾಡಬಹುದು.`,
        buttons,
      };
    default:
      return {
        text:
          `🟢 *Confirmed by Farmer — Your Lot is Now LIVE!*\n` +
          `• Crop: *${cropName}* (${qtyText} kg)\n` +
          `• Protected Reserve: *₹${reservePerKg}/kg*\n` +
          `• Bidding Timer: *${biddingDurationHours} Hours* (AI + Human Verified ✅)\n\n` +
          `All bids arrive with *Anonymous Buyer IDs* (buyer names hidden) + *AI Net-Payout Recommendations* after all transport & fee costs. You can close bidding early at any time to pick one buyer or choose *No One* to sell elsewhere.`,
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
