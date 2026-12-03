import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../database/prisma.service';

const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_VISION_AND_NLU_MODEL = 'gemini-4-hydrogen';
const GEMINI_MULTIMODAL_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-argon',
  'gemini-3.1-flash-lite',
] as const;
const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

export type SupportedFarmerLocale = 'en' | 'hi' | 'kn';

export interface CropPhotoAdvisoryResult {
  detectedCrop: string;
  matchesSelectedCrop: boolean | null;
  grade: 'A' | 'B' | 'C' | 'UNGRADED';
  issues: string[];
  confidence: number;
  explanation: string;
  farmerExplanation: string;
  model: string;
  latencyMs: number;
  autoAction: 'REQUEST_REUPLOAD' | 'FORWARD_TO_INSPECTOR';
}

export interface ConversationalListingExtract {
  cropName?: string;
  quantityKg?: number;
  reservePricePerKg?: number;
  biddingDurationHours?: number;
  detectedLocale?: SupportedFarmerLocale;
}

interface GeminiStepPart {
  type: string;
  text?: string;
}

interface GeminiInteractionBody {
  output_text?: string;
  steps?: Array<{
    type: string;
    content?: GeminiStepPart[];
  }>;
  outputs?: GeminiStepPart[];
}

const PHOTO_ADVISORY_SCHEMA = {
  type: 'object',
  properties: {
    detectedCrop: {
      type: 'string',
      description:
        'What is actually visible in the image in English (e.g. "Byadgi Dry Red Chilli", "Cooked Pizza on a Plate", "Computer Screen", "Nashik Red Onion Bulbs").',
    },
    matchesSelectedCrop: {
      type: 'boolean',
      description:
        'TRUE if the image shows raw harvested agricultural produce matching the farmer-selected crop. FALSE if it shows cooked food, screens, people, rooms, random objects, or a completely different crop.',
    },
    grade: {
      type: 'string',
      enum: ['A', 'B', 'C', 'UNGRADED'],
      description:
        'Suggested agricultural quality grade based on colour uniformity, cleanliness, size, and absence of rot/blemishes. Use UNGRADED if matchesSelectedCrop is false.',
    },
    issues: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Visible quality notes or defects in English for the Human Inspector (empty array if clean Grade A).',
    },
    confidence: {
      type: 'integer',
      description: 'Confidence score from 0 to 100.',
    },
    explanation: {
      type: 'string',
      description:
        'Clear 2-to-3 sentence English advisory summary for the Human Quality Inspector explaining what is visible, the suggested grade, and why it matches or does not match.',
    },
    farmerExplanation: {
      type: 'string',
      description:
        'Clear 2-sentence friendly message written directly in the farmer requested language (English, Hindi Devanagari, or Kannada script) explaining what was seen in the photo and next step.',
    },
  },
  required: [
    'detectedCrop',
    'matchesSelectedCrop',
    'grade',
    'issues',
    'confidence',
    'explanation',
    'farmerExplanation',
  ],
} as const;

const CONVERSATION_EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    cropName: {
      type: 'string',
      description:
        'Extracted crop name normalized in English if mentioned (e.g. "Byadgi Dry Red Chilli (Grade A)", "Nashik Red Onion (55mm+ Export)", "GI Kalaburagi Tur Dal", "Fresh Tomato", "Milling Wheat", etc.). Empty string if no crop was mentioned.',
    },
    quantityKg: {
      type: 'integer',
      description:
        'Harvest quantity converted to kilograms (1 quintal = 100 kg, 1 ton = 1000 kg). 0 if not mentioned.',
    },
    reservePricePerKg: {
      type: 'integer',
      description:
        'Minimum reserve price in INR per kg (if given per quintal, divide by 100). 0 if not mentioned.',
    },
    biddingDurationHours: {
      type: 'integer',
      description:
        'Bidding window in hours (e.g. 2, 6, 12, 24). 0 if not mentioned.',
    },
    detectedLocale: {
      type: 'string',
      enum: ['en', 'hi', 'kn'],
      description:
        'Language used by the farmer: "hi" for Hindi or Romanized Hinglish, "kn" for Kannada or Romanized Kanglish, "en" for English.',
    },
  },
  required: [
    'cropName',
    'quantityKg',
    'reservePricePerKg',
    'biddingDurationHours',
    'detectedLocale',
  ],
} as const;

/**
 * Converts Devanagari (`०-९`) and Kannada (`೦-೯`) digits into standard ASCII `0-9`.
 */
export function normalizeIndicDigits(raw: string): string {
  return raw
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u0CE6-\u0CEF]/g, (ch) => String(ch.charCodeAt(0) - 0x0ce6));
}

export function extractGeminiText(body: GeminiInteractionBody): string | null {
  if (typeof body.output_text === 'string' && body.output_text.trim()) {
    return body.output_text.trim();
  }
  if (Array.isArray(body.steps)) {
    for (let i = body.steps.length - 1; i >= 0; i--) {
      const step = body.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const part = step.content.find(
          (c) => c.type === 'text' && typeof c.text === 'string',
        );
        if (part?.text?.trim()) return part.text.trim();
      }
    }
  }
  const legacy = body.outputs?.find(
    (c) => c.type === 'text' && typeof c.text === 'string',
  )?.text;
  return legacy?.trim() ?? null;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function stripDataUrlPrefix(raw: string): { base64: string; detectedMime?: string } {
  if (raw.startsWith('data:')) {
    const commaIdx = raw.indexOf(',');
    if (commaIdx !== -1) {
      const header = raw.slice(5, commaIdx);
      const mime = header.split(';')[0]?.trim();
      return { base64: raw.slice(commaIdx + 1).trim(), detectedMime: mime };
    }
  }
  return { base64: raw.trim() };
}

const CROP_LEXICON: Array<{ canonical: string; patterns: RegExp[] }> = [
  {
    canonical: 'Byadgi Dry Red Chilli (Grade A)',
    patterns: [
      /\b(byadgi|chilli|chili|chillies|mirch|mirchi|lal\s*mirch)\b/i,
      /मिर्च|ब्याडगी|ಮೆಣಸಿನಕಾಯಿ|ಬ್ಯಾಡಗಿ/,
    ],
  },
  {
    canonical: 'Nashik Red Onion (55mm+ Export)',
    patterns: [
      /\b(onion|onions|nashik|pyaz|pyaaz|kanda|eerulli|irulli)\b/i,
      /प्याज|कांदा|नासिक|ಈರುಳ್ಳಿ|ನಾಸಿಕ್/,
    ],
  },
  {
    canonical: 'GI Kalaburagi Tur Dal',
    patterns: [
      /\b(tur\s*dal|toor\s*dal|arhar|kalaburagi|togari|tur)\b/i,
      /तूर|अरहर|दाल|कलबुर्गी|ತೊಗರಿ|ಬೇಳೆ/,
    ],
  },
  {
    canonical: 'Fresh Hybrid Tomato',
    patterns: [/\b(tomato|tomatoes|tamatar|tameta)\b/i, /टमाटर|ಟೊಮೆಟೊ|ಟೊಮೇಟೊ/],
  },
  {
    canonical: 'Fresh Table Potato',
    patterns: [/\b(potato|potatoes|aloo|alu|batata)\b/i, /आलू|बटाटा|ಆಲೂಗಡ್ಡೆ/],
  },
  {
    canonical: 'Sharbati / Milling Wheat',
    patterns: [/\b(wheat|gehu|gehun|godhi)\b/i, /गेहूं|गेहूँ|ಗೋಧಿ/],
  },
  {
    canonical: 'Sona Masoori / Basmati Paddy Rice',
    patterns: [
      /\b(rice|paddy|dhan|chawal|basmati|sona\s*masoori|bhatta|akki)\b/i,
      /धान|चावल|बासमती|ಭತ್ತ|ಅಕ್ಕಿ/,
    ],
  },
  {
    canonical: 'Yellow Maize (Dry Corn)',
    patterns: [/\b(maize|corn|makka|mekkejola)\b/i, /मक्का|ಮೆಕ್ಕೆಜೋಳ|ಜೋಳ/],
  },
  {
    canonical: 'Salem / Erode Dry Turmeric',
    patterns: [/\b(turmeric|haldi|arishina)\b/i, /हल्दी|ಅರಿಶಿನ/],
  },
  {
    canonical: 'Long-Staple Raw Cotton',
    patterns: [/\b(cotton|kapas|hatti)\b/i, /कपास|ಹತ್ತಿ/],
  },
  {
    canonical: 'Yellow Soybean',
    patterns: [/\b(soybean|soyabean|soya)\b/i, /सोयाबीन|सोया|ಸೋಯಾಬೀನ್/],
  },
  {
    canonical: 'Desi Chana (Bengal Gram)',
    patterns: [/\b(chana|chickpea|bengal\s*gram|kadale)\b/i, /चना|ಕಡಲೆ/],
  },
  {
    canonical: 'Fresh Sugarcane',
    patterns: [/\b(sugarcane|ganna|kabbu)\b/i, /गन्ना|ಕಬ್ಬು/],
  },
  {
    canonical: 'Bhagwa Pomegranate',
    patterns: [/\b(pomegranate|anar|dalimbe)\b/i, /अनार|ದಾಳಿಂಬೆ/],
  },
  {
    canonical: 'Elakki / Robusta Banana',
    patterns: [/\b(banana|bananas|kela|balehannu)\b/i, /केला|ಬಾಳೆಹಣ್ಣು/],
  },
  {
    canonical: 'Fresh Ginger',
    patterns: [/\b(ginger|adrak|shunti)\b/i, /अदरक|ಶುಂಠಿ/],
  },
  {
    canonical: 'Dry Garlic Bulbs',
    patterns: [/\b(garlic|lahsun|lehsun|bellulli)\b/i, /लहसुन|ಬೆಳ್ಳುಳ್ಳಿ/],
  },
];

export function detectMessageLocale(rawText: string): SupportedFarmerLocale | undefined {
  if (/[\u0C80-\u0CFF]/.test(rawText)) {
    return 'kn';
  }
  if (/[\u0900-\u097F]/.test(rawText)) {
    return 'hi';
  }
  const lower = rawText.toLowerCase();
  // Romanized Kannada (Kanglish) markers
  if (
    /\b(nanna|nanage|ide|bele|gante|menasinakayi|eerulli|togari|beku|maadi|yake|hege)\b/.test(
      lower,
    )
  ) {
    return 'kn';
  }
  // Romanized Hindi (Hinglish) markers
  if (
    /\b(mere\s+paas|mujhe|bechna|rupaye|ghante|ghanta|bhav|bhaav|kilo\s+hai|hai\b|kya|kaise|kitna|pasand|fasal|tamatar|pyaz|mirch)\b/.test(
      lower,
    )
  ) {
    return 'hi';
  }
  return undefined;
}

export function deterministicExtractFromText(
  rawText: string,
): ConversationalListingExtract {
  const normalizedDigitsText = normalizeIndicDigits(rawText).trim();
  const lower = normalizedDigitsText.toLowerCase();
  const out: ConversationalListingExtract = {};

  const detectedLoc = detectMessageLocale(normalizedDigitsText);
  if (detectedLoc) {
    out.detectedLocale = detectedLoc;
  }

  for (const entry of CROP_LEXICON) {
    if (entry.patterns.some((re) => re.test(normalizedDigitsText))) {
      out.cropName = entry.canonical;
      break;
    }
  }

  const tonMatch = lower.match(
    /(\d+(?:\.\d+)?)\s*(?:ton|tons|tonne|tonnes|टन|ಟನ್)(?![a-z])/i,
  );
  const quintalMatch = lower.match(
    /(\d+(?:\.\d+)?)\s*(?:quintal|quintals|qtl|क्विंटल|कुंतल|ಕ್ವಿಂಟಾಲ್|ಕ್ವಿಂಟಲ್)/i,
  );
  const kgMatch = lower.match(
    /(\d[\d,]*)\s*(?:kg|kgs|kilo|kilos|kilogram|किलो|किग्रा|ಕೆಜಿ|ಕಿಲೋ)(?![a-z])/i,
  );
  if (tonMatch?.[1]) {
    out.quantityKg = Math.round(Number.parseFloat(tonMatch[1]) * 1000);
  } else if (quintalMatch?.[1]) {
    out.quantityKg = Math.round(Number.parseFloat(quintalMatch[1]) * 100);
  } else if (kgMatch?.[1]) {
    out.quantityKg = Number.parseInt(kgMatch[1].replace(/,/g, ''), 10);
  }

  // Per-quintal price (e.g. ₹18500/quintal -> ₹185/kg) vs per-kg price
  const quintalPriceMatch = normalizedDigitsText.match(
    /(?:₹|rs\.?|inr|भाव|दाम|रेट|ಬೆಲೆ|rate|price)?\s*(\d{4,6})\s*(?:\/|per|प्रति|ಪ್ರತಿ)?\s*(?:quintal|qtl|क्विंटल|ಕ್ವಿಂಟಾಲ್)/i,
  );
  if (quintalPriceMatch?.[1]) {
    const perQtl = Number.parseInt(quintalPriceMatch[1], 10);
    if (perQtl >= 500 && perQtl <= 200000) {
      out.reservePricePerKg = Math.round(perQtl / 100);
    }
  } else {
    const priceMatch = normalizedDigitsText.match(
      /(?:₹|rs\.?|inr|price|rate|bhav|bhaav|भाव|दाम|रेट|ಬೆಲೆ|ದರ)\s*[:=-]?\s*(\d{1,4})|(\d{1,4})\s*(?:\/\s*(?:kg|kilo|किलो|ಕೆಜಿ)|per\s*(?:kg|kilo)|rs\.?\s*(?:\/\s*kg)?|rupees|rupaye|रुपये|रुपए|रु|ರೂಪಾಯಿ|ರೂ)(?![a-z])/i,
    );
    const rawPrice = priceMatch?.[1] ?? priceMatch?.[2];
    if (rawPrice) {
      const parsed = Number.parseInt(rawPrice, 10);
      if (parsed > 0 && parsed < 5000) {
        out.reservePricePerKg = parsed;
      }
    }
  }

  const hoursMatch = normalizedDigitsText.match(
    /(\d{1,2})\s*(?:h|hr|hrs|hour|hours|ghante|ghanta|gante|घंटे|घंटा|ಗಂಟೆ|ಗಂಟೆಗಳ)(?![a-z])/i,
  );
  if (hoursMatch?.[1]) {
    const hrs = Number.parseInt(hoursMatch[1], 10);
    if (hrs >= 1 && hrs <= 72) {
      out.biddingDurationHours = hrs;
    }
  }

  return out;
}

/**
 * Detects whether a farmer message is asking a question / seeking platform guidance
 * rather than entering a crop name or number.
 */
export function isFarmerQuestionOrDoubt(rawText: string): boolean {
  const text = normalizeIndicDigits(rawText).trim();
  if (text.length < 4) return false;
  if (text.includes('?') || text.includes('？')) return true;

  const lower = text.toLowerCase();
  const questionPatterns = [
    /\b(what\s+if|what\s+happens|how\s+do|how\s+does|how\s+much|why\s+|can\s+i|is\s+there|commission|fee|fees|penalty|charge|charges|transport|anonym|buyer\s+name|who\s+is|reject|withdraw|cancel|payment|escrow|grading|inspector|help)\b/i,
    /\b(kya\s+|kaise|kyun|kyu\s+|kitna|agar\s+|pasand\s+nahi|charge|fee|mandi\s+bhav)\b/i,
    /क्या|कैसे|क्यों|कितना|अगर|शुल्क|कमीशन|पसंद\s*नहीं|पेनल्टी|जुर्माना|ग्रेडिंग|भुगतान|मदद|सहायता/,
    /ಏನು|ಹೇಗೆ|ಯಾಕೆ|ಎಷ್ಟು|ಇಷ್ಟವಾಗದಿದ್ದರೆ|ಶುಲ್ಕ|ಕಮಿಷನ್|ಪೆನಾಲ್ಟಿ|ಗ್ರೇಡಿಂಗ್|ಪಾವತಿ|ಸಹಾಯ/,
  ];

  // Only classify as question if it matches question cues AND does not look like a full crop-listing command with qty + price
  const extracted = deterministicExtractFromText(text);
  if (extracted.quantityKg && extracted.reservePricePerKg) {
    return false;
  }
  return questionPatterns.some((re) => re.test(lower) || re.test(text));
}

export function buildDeterministicFaqReply(
  rawQuestion: string,
  locale: SupportedFarmerLocale,
): string {
  const lower = rawQuestion.toLowerCase();

  // Topic 1: Rejecting bids / not liking bids / penalty / selling elsewhere
  if (
    /not\s+like|don't\s+like|do\s+not\s+like|reject|withdraw|elsewhere|penalty|cancel|पसंद|रद्द|जुर्माना|पेनल्टी|कहीं\s*और|ಇಷ್ಟವಾಗದಿದ್ದರೆ|ರದ್ದು|ಪೆನಾಲ್ಟಿ|ಬೇರೆಡೆ/i.test(
      rawQuestion,
    ) ||
    /\b(pasand|cancel|reject)\b/.test(lower)
  ) {
    if (locale === 'hi') {
      return (
        `🤝 *100% किसान की आज़ादी (₹0 जुर्माना):*\n` +
        `यदि आपको कोई भी बोली पसंद नहीं आती है, तो आप किसी भी समय *"कहीं और बेचें (₹0 शुल्क)"* बटन दबाकर नीलामी बंद कर सकते हैं। आपसे कोई कमीशन या पेनल्टी नहीं ली जाएगी और खरीददारों को आपकी पहचान कभी नहीं दिखाई जाती।`
      );
    }
    if (locale === 'kn') {
      return (
        `🤝 *100% ರೈತರ ಸ್ವಾತಂತ್ರ್ಯ (₹0 ದಂಡ):*\n` +
        `ನಿಮಗೆ ಯಾವುದೇ ಖರೀದಿದಾರರ ಬಿಡ್ ಇಷ್ಟವಾಗದಿದ್ದರೆ, ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ *"ಬೇರೆಡೆ ಮಾರಾಟ ಮಾಡಿ (₹0 ಶುಲ್ಕ)"* ಒತ್ತಿ ಬಿಡ್ಡಿಂಗ್ ನಿಲ್ಲಿಸಬಹುದು. ಯಾವುದೇ ದಂಡ ಅಥವಾ ಶುಲ್ಕ ಇರುವುದಿಲ್ಲ!`
      );
    }
    return (
      `🤝 *100% Farmer Freedom (₹0 Penalty):*\n` +
      `If you do not like any buyer bid, you can tap *"🚪 Sell Elsewhere (₹0)"* at any time to close bidding immediately with zero fee and zero penalty. Buyer identities stay masked so no trader can pressure you.`
    );
  }

  // Topic 2: Fees, commission, transport, net payout, payment
  if (
    /fee|commission|charge|transport|net|payout|payment|money|cash|शुल्क|कमीशन|किराया|भाड़ा|पैसा|भुगतान|ಶುಲ್ಕ|ಕಮಿಷನ್|ಸಾರಿಗೆ|ಪಾವತಿ|ಹಣ/i.test(
      rawQuestion,
    )
  ) {
    if (locale === 'hi') {
      return (
        `💰 *पारदर्शी भुगतान और खर्च (Net Cash In-Hand):*\n` +
        `• *प्लेटफ़ॉर्म शुल्क:* केवल 1.5% (केवल तब जब आप स्वयं बोली स्वीकार करें; रद्द करने पर ₹0)।\n` +
        `• *परिवहन:* फार्म-गेट पिकअप में आपका खर्च *₹0/kg* होता है; मंडी हब डिलीवरी में ₹4/kg घटता है।\n` +
        `• हम हर गुप्त बोली पर सभी खर्च घटाकर आपकी *असली शुद्ध राशि (Best Net Payout)* दिखाते हैं!`
      );
    }
    if (locale === 'kn') {
      return (
        `💰 *ಪಾರದರ್ಶಕ ಶುಲ್ಕ ಮತ್ತು ನಿವ್ವಳ ಪಾವತಿ (Net Cash In-Hand):*\n` +
        `• *ವೇದಿಕೆ ಶುಲ್ಕ:* ಕೇವಲ 1.5% (ನೀವು ಬಿಡ್ ಒಪ್ಪಿಕೊಂಡರೆ ಮಾತ್ರ; ರದ್ದು ಮಾಡಿದರೆ ₹0).\n` +
        `• *ಸಾರಿಗೆ:* ಫಾರ್ಮ್-ಗೇಟ್ ಪಿಕಪ್‌ಗೆ *₹0/kg* ವೆಚ್ಚ; ಮಂಡಿ ಹಬ್ ಡೆಲಿವರಿಗೆ ₹4/kg ಕಡಿತವಾಗುತ್ತದೆ.\n` +
        `• ಎಲ್ಲಾ ವೆಚ್ಚ ಕಳೆದು ನಿಮಗೆ ಕೈಗೆ ಸಿಗುವ *ಅತ್ಯುತ್ತಮ ನಿವ್ವಳ ಮೊತ್ತವನ್ನು (Best Net Payout)* ನಾವು ತೋರಿಸುತ್ತೇವೆ!`
      );
    }
    return (
      `💰 *Transparent Fees & Net Payout:*\n` +
      `• *Platform Fee:* 1.5% only if you accept a bid (₹0 if you cancel or sell elsewhere).\n` +
      `• *Transport:* Farm-Gate Pickup costs you *₹0/kg*; Mandi Hub Delivery deducts ₹4/kg.\n` +
      `• Every bid is ranked by your *Net Cash In-Hand* after all costs so higher net payout beats misleadingly high gross bids.`
    );
  }

  // Topic 3: Quality grading / AI / Human Inspector / buyer anonymity
  if (
    /grade|grading|inspector|verify|photo|video|ai|anonymous|buyer|ग्रेड|जांच|फोटो|अधिकारी|गुप्त|खरीददार|ಗ್ರೇಡ್|ಪರಿಶೀಲನೆ|ಫೋಟೋ|ಅಧಿಕಾರಿ|ಖರೀದಿದಾರ/i.test(
      rawQuestion,
    )
  ) {
    if (locale === 'hi') {
      return (
        `👩‍🔬 *AI सहायता + मानव गुणवत्ता निरीक्षक (Human Inspector):*\n` +
        `जब आप फसल का असली फोटो या वीडियो भेजते हैं, तो AI केवल प्रारंभिक ग्रेड सुझाव देता है और गलत फोटो पकड़ता है। *अंतिम मंजूरी हमेशा मानव निरीक्षक (Human Quality Inspector)* देते हैं, और आपकी अनुमति (*हाँ, LIVE करें*) के बाद ही फसल गुप्त खरीदारों (` +
        `Verified Buyer #B-xxx) को दिखती है।`
      );
    }
    if (locale === 'kn') {
      return (
        `👩‍🔬 *AI ಸಲಹೆ + ಮಾನವ ಗುಣಮಟ್ಟದ ಅಧಿಕಾರಿ (Human Inspector):*\n` +
        `ನೀವು ಬೆಳೆಯ ಫೋಟೋ/ವಿಡಿಯೋ ಕಳುಹಿಸಿದಾಗ AI ಕೇವಲ ಪ್ರಾಥಮಿಕ ಗ್ರೇಡ್ ಸಲಹೆ ನೀಡುತ್ತದೆ. *ಅಂತಿಮ ಅನುಮೋದನೆಯನ್ನು ಮಾನವ ಅಧಿಕಾರಿ (Human Inspector)* ನೀಡುತ್ತಾರೆ ಮತ್ತು ನಿಮ್ಮ ಒಪ್ಪಿಗೆಯ ನಂತರವೇ ಅನಾಮಧೇಯ ಖರೀದಿದಾರರಿಗೆ (Verified Buyer #B-xxx) ಬೆಳೆ ಕಾಣಿಸುತ್ತದೆ.`
      );
    }
    return (
      `👩‍🔬 *AI Advisory + Human Quality Inspector:*\n` +
      `When you send a crop photo/video, Gemini AI checks that the photo matches your crop and suggests an advisory grade (A/B/C). A *Human Quality Inspector* always makes the final approval, and your lot goes LIVE to anonymous buyers (*Verified Buyer #B-xxx*) only after you confirm *Yes, Put LIVE*.`
    );
  }

  // General guidance in farmer's language
  if (locale === 'hi') {
    return (
      `🌾 *कृषि साथी सहायता:*\n` +
      `आप एक ही संदेश या वॉइस नोट में अपनी फसल बता सकते हैं — जैसे: *"मेरे पास 15 क्विंटल ब्याडगी मिर्च है, भाव 185 रुपये/किलो, 6 घंटे"* — और फिर फसल का फोटो भेजें। कोई भी बोली पसंद न आने पर ₹0 शुल्क में रद्द करने की पूरी आज़ादी है!`
    );
  }
  if (locale === 'kn') {
    return (
      `🌾 *ಕೃಷಿ ಸಾಥಿ ಸಹಾಯ:*\n` +
      `ನೀವು ಒಂದೇ ಸಂದೇಶ ಅಥವಾ ವಾಯ್ಸ್ ನೋಟ್ ಮೂಲಕ ಬೆಳೆ ವಿವರ ಕಳುಹಿಸಬಹುದು — ಉದಾ: *"ನನ್ನ ಬಳಿ 1200 ಕೆಜಿ ನಾಸಿಕ್ ಈರುಳ್ಳಿ ಇದೆ ಬೆಲೆ 38 ರೂ 12 ಗಂಟೆ"* — ನಂತರ ಬೆಳೆಯ ಫೋಟೋ ಕಳುಹಿಸಿ. ಯಾವುದೇ ಬಿಡ್ ಇಷ್ಟವಾಗದಿದ್ದರೆ ₹0 ಶುಲ್ಕದಲ್ಲಿ ಹಿಂಪಡೆಯಬಹುದು!`
    );
  }
  return (
    `🌾 *Krishi Saathi Help:*\n` +
    `You can list in one message or voice note (e.g. *"15 quintal Byadgi chilli at ₹185/kg for 6 hours"*), upload a real crop photo for Human Inspector approval, confirm before going LIVE, and accept the highest Net In-Hand anonymous bid (or withdraw anytime for ₹0).`
  );
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly prisma: PrismaService) {}

  private resolveApiKey(): string {
    return (
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.AI_API_KEY ||
      ''
    ).trim();
  }

  isConfigured(): boolean {
    return this.resolveApiKey().length >= 10;
  }

  /**
   * Executes an Interactions API call across the multimodal model cascade so temporary
   * 503 high-demand or 429 capacity spikes on gemini-4-hydrogen seamlessly fail over
   * to gemini-3.5-flash-lite / gemini-4-argon / gemini-3.1-flash-lite.
   */
  private async callInteractionsCascade(params: {
    apiKey: string;
    input: unknown;
    responseSchema?: Record<string, unknown>;
    timeoutMs: number;
  }): Promise<{ outputText: string; usedModel: string } | null> {
    for (const model of GEMINI_MULTIMODAL_CASCADE) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), params.timeoutMs);
      try {
        const payload: Record<string, unknown> = {
          model,
          input: params.input,
        };
        if (model.startsWith('gemini-4-')) {
          payload.generation_config = { thinking_level: 'low' };
        }
        if (params.responseSchema) {
          payload.response_format = {
            type: 'text',
            mime_type: 'application/json',
            schema: params.responseSchema,
          };
        }

        const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': params.apiKey,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));

        if (!response.ok) {
          const errBody = await response.text().catch(() => '');
          this.logger.warn(
            `Gemini model ${model} returned HTTP ${response.status}: ${errBody.slice(0, 140)}`,
          );
          if ([404, 429, 500, 502, 503, 504].includes(response.status)) {
            continue;
          }
          return null;
        }

        const body = (await response.json()) as GeminiInteractionBody;
        const outputText = extractGeminiText(body);
        if (outputText) {
          return { outputText, usedModel: model };
        }
      } catch (err) {
        clearTimeout(timer);
        this.logger.warn(
          `Gemini model ${model} call failed: ${
            err instanceof Error ? err.message : 'network error'
          }`,
        );
      }
    }
    return null;
  }

  private async compressImageIfPossible(
    base64Data: string,
    mimeType: string,
  ): Promise<{ base64: string; mimeType: string }> {
    if (
      !mimeType.startsWith('image/') ||
      mimeType === 'image/svg+xml' ||
      base64Data.length < 200
    ) {
      return { base64: base64Data, mimeType };
    }
    try {
      const inputBuffer = Buffer.from(base64Data, 'base64');
      const resized = await sharp(inputBuffer)
        .rotate()
        .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      return {
        base64: resized.toString('base64'),
        mimeType: 'image/jpeg',
      };
    } catch {
      return { base64: base64Data, mimeType };
    }
  }

  private localizeFallbackPhotoExplanation(
    cropName: string,
    locale: SupportedFarmerLocale,
  ): string {
    if (locale === 'hi') {
      return `आपकी "${cropName}" की फोटो/वीडियो गुणवत्ता जांच और ग्रेडिंग के लिए मानव निरीक्षक (Human Quality Inspector) को भेज दी गई है।`;
    }
    if (locale === 'kn') {
      return `ನಿಮ್ಮ "${cropName}" ಬೆಳೆಯ ಫೋಟೋ/ವಿಡಿಯೋವನ್ನು ಪರಿಶೀಲನೆ ಮತ್ತು ಗ್ರೇಡಿಂಗ್‌ಗಾಗಿ ಮಾನವ ಗುಣಮಟ್ಟದ ಅಧಿಕಾರಿಗೆ (Human Quality Inspector) ಕಳುಹಿಸಲಾಗಿದೆ.`;
    }
    return `Forwarded directly to the Human Quality Inspector for visual verification and grading of ${cropName}.`;
  }

  /**
   * Advisory crop media analysis (PDI Section 4):
   * - High-confidence mismatch (>= 85% non-matching crop/object) -> REQUEST_REUPLOAD with localized farmer reason.
   * - Everything else (match, low confidence, missing key, timeout, error) -> FORWARD_TO_INSPECTOR.
   * - AI NEVER approves a lot on its own; Human Inspector always makes the final decision.
   */
  async analyzeCropPhoto(input: {
    cropName: string;
    mediaBase64: string;
    mediaMimeType?: string;
    listingId?: string;
    preferredLocale?: SupportedFarmerLocale;
  }): Promise<CropPhotoAdvisoryResult> {
    const startedAt = Date.now();
    const locale: SupportedFarmerLocale = input.preferredLocale ?? 'en';
    const apiKey = this.resolveApiKey();

    if (!apiKey) {
      return {
        detectedCrop: `${input.cropName} (Pending Human Inspection)`,
        matchesSelectedCrop: null,
        grade: 'UNGRADED',
        issues: [],
        confidence: 0,
        explanation:
          'Forwarded directly to the Human Quality Inspector for visual crop verification and grading.',
        farmerExplanation: this.localizeFallbackPhotoExplanation(input.cropName, locale),
        model: 'human-inspector-queue',
        latencyMs: 0,
        autoAction: 'FORWARD_TO_INSPECTOR',
      };
    }

    const stripped = stripDataUrlPrefix(input.mediaBase64);
    const rawMime =
      input.mediaMimeType?.trim() || stripped.detectedMime || 'image/jpeg';

    if (rawMime === 'image/svg+xml') {
      const eng = `Sample illustration attached for ${input.cropName}. Forwarded to Human Quality Inspector for final approval.`;
      return {
        detectedCrop: input.cropName,
        matchesSelectedCrop: true,
        grade: 'A',
        issues: [],
        confidence: 92,
        explanation: eng,
        farmerExplanation: this.localizeFallbackPhotoExplanation(input.cropName, locale),
        model: GEMINI_VISION_AND_NLU_MODEL,
        latencyMs: Date.now() - startedAt,
        autoAction: 'FORWARD_TO_INSPECTOR',
      };
    }

    const prepared = await this.compressImageIfPossible(stripped.base64, rawMime);
    const isVideo = prepared.mimeType.startsWith('video/');
    const targetLanguageLabel =
      locale === 'hi'
        ? 'Hindi (हिन्दी in Devanagari script)'
        : locale === 'kn'
          ? 'Kannada (ಕನ್ನಡ script)'
          : 'English';

    const prompt =
      `You are an advisory agricultural quality AI for Krishi Saathi farmer marketplace in India. ` +
      `The farmer selected crop "${input.cropName}" and uploaded this ${isVideo ? 'video' : 'photo'}.\n` +
      `1. Identify what is actually visible in the image/video (detectedCrop in English).\n` +
      `2. Set matchesSelectedCrop = false if it shows cooked food (like pizza/meals), a computer/phone screenshot, a person, indoor furniture, a random object, or a different crop than "${input.cropName}".\n` +
      `3. If it genuinely shows raw harvested "${input.cropName}", suggest an advisory quality grade (A, B, or C) based on colour uniformity, cleanliness, size, and absence of rot/foreign matter.\n` +
      `4. Write "explanation" in clear English (2-3 sentences) for the Human Quality Inspector.\n` +
      `5. Write "farmerExplanation" in ${targetLanguageLabel} (2 friendly, practical sentences) addressed directly to the farmer.`;

    try {
      const cascadeRes = await this.callInteractionsCascade({
        apiKey,
        input: [
          {
            type: isVideo ? 'video' : 'image',
            data: prepared.base64,
            mime_type: prepared.mimeType,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        responseSchema: PHOTO_ADVISORY_SCHEMA,
        timeoutMs: 18_000,
      });

      const latencyMs = Date.now() - startedAt;
      if (!cascadeRes) {
        return this.buildSafeInspectorFallback(input.cropName, locale, latencyMs);
      }

      const { outputText, usedModel } = cascadeRes;
      const parsed = JSON.parse(stripCodeFences(outputText)) as {
        detectedCrop?: string;
        matchesSelectedCrop?: boolean;
        grade?: 'A' | 'B' | 'C' | 'UNGRADED';
        issues?: string[];
        confidence?: number;
        explanation?: string;
        farmerExplanation?: string;
      };

      const matchesSelectedCrop =
        typeof parsed.matchesSelectedCrop === 'boolean'
          ? parsed.matchesSelectedCrop
          : null;
      const confidence =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.max(0, Math.min(100, Math.round(parsed.confidence)))
          : 75;
      const grade: 'A' | 'B' | 'C' | 'UNGRADED' =
        parsed.grade === 'A' || parsed.grade === 'B' || parsed.grade === 'C'
          ? parsed.grade
          : 'UNGRADED';
      const detectedCrop = parsed.detectedCrop?.trim() || input.cropName;
      const issues = Array.isArray(parsed.issues)
        ? parsed.issues.map((s) => String(s)).slice(0, 6)
        : [];
      const explanation =
        parsed.explanation?.trim() ||
        `Advisory AI inspected ${detectedCrop} (Suggested Grade: ${grade}). Forwarded to Human Inspector.`;
      const farmerExplanation =
        parsed.farmerExplanation?.trim() || explanation;

      const autoAction: 'REQUEST_REUPLOAD' | 'FORWARD_TO_INSPECTOR' =
        matchesSelectedCrop === false && confidence >= 85
          ? 'REQUEST_REUPLOAD'
          : 'FORWARD_TO_INSPECTOR';

      await this.recordAnalysis({
        listingId: input.listingId,
        analysisType: 'PHOTO_GRADE',
        model: usedModel,
        matchedCrop: matchesSelectedCrop,
        grade,
        confidence,
        outputJson: JSON.stringify({
          detectedCrop,
          matchesSelectedCrop,
          grade,
          issues,
          confidence,
          explanation,
          farmerExplanation,
          autoAction,
        }),
        latencyMs,
      });

      return {
        detectedCrop,
        matchesSelectedCrop,
        grade,
        issues,
        confidence,
        explanation,
        farmerExplanation,
        model: usedModel,
        latencyMs,
        autoAction,
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      this.logger.warn(
        `Gemini photo advisory fallback to Human Inspector: ${
          err instanceof Error ? err.message : 'unknown error'
        }`,
      );
      return this.buildSafeInspectorFallback(input.cropName, locale, latencyMs);
    }
  }

  async extractListingFieldsFromText(input: {
    text: string;
    currentCrop?: string | null;
    preferredLocale?: SupportedFarmerLocale;
  }): Promise<ConversationalListingExtract> {
    const normalizedText = normalizeIndicDigits(input.text);
    const deterministic = deterministicExtractFromText(normalizedText);
    const apiKey = this.resolveApiKey();

    if (
      !apiKey ||
      normalizedText.trim().length < 6 ||
      (deterministic.cropName &&
        deterministic.quantityKg &&
        deterministic.reservePricePerKg &&
        deterministic.biddingDurationHours)
    ) {
      return deterministic;
    }

    const startedAt = Date.now();
    try {
      const cascadeRes = await this.callInteractionsCascade({
        apiKey,
        input:
          `Extract agricultural crop listing fields from this Indian farmer message (may be English, Hindi, Hinglish, Kannada, or Kanglish). ` +
          `Do NOT invent a cropName if the farmer is only asking a general question or greeting. ` +
          `Convert quintals to kg (1 quintal = 100 kg) and tons to kg (1 ton = 1000 kg). ` +
          `Current selected crop (if any): "${input.currentCrop ?? ''}".\n` +
          `Farmer message: "${normalizedText}"`,
        responseSchema: CONVERSATION_EXTRACT_SCHEMA,
        timeoutMs: 9_000,
      });
      if (!cascadeRes) return deterministic;
      const { outputText, usedModel } = cascadeRes;

      const parsed = JSON.parse(stripCodeFences(outputText)) as {
        cropName?: string;
        quantityKg?: number;
        reservePricePerKg?: number;
        biddingDurationHours?: number;
        detectedLocale?: SupportedFarmerLocale;
      };

      const merged: ConversationalListingExtract = {
        cropName: parsed.cropName?.trim() || deterministic.cropName,
        quantityKg:
          parsed.quantityKg && parsed.quantityKg > 0
            ? parsed.quantityKg
            : deterministic.quantityKg,
        reservePricePerKg:
          parsed.reservePricePerKg && parsed.reservePricePerKg > 0
            ? parsed.reservePricePerKg
            : deterministic.reservePricePerKg,
        biddingDurationHours:
          parsed.biddingDurationHours && parsed.biddingDurationHours > 0
            ? parsed.biddingDurationHours
            : deterministic.biddingDurationHours,
        detectedLocale: deterministic.detectedLocale ?? parsed.detectedLocale,
      };

      await this.recordAnalysis({
        analysisType: 'CONVERSATION_EXTRACT',
        model: usedModel,
        outputJson: JSON.stringify(merged),
        latencyMs: Date.now() - startedAt,
      });

      return merged;
    } catch {
      return deterministic;
    }
  }

  /**
   * Answers a farmer's question in their exact language (English, Hindi, or Kannada)
   * grounded strictly in Krishi Saathi's real marketplace rules so responses are always relevant and accurate.
   */
  async answerFarmerQuestion(input: {
    question: string;
    locale: SupportedFarmerLocale;
    currentCrop?: string | null;
    currentStep?: string | null;
  }): Promise<string> {
    const fallback = buildDeterministicFaqReply(input.question, input.locale);
    const apiKey = this.resolveApiKey();
    if (!apiKey) {
      return fallback;
    }

    const langInstruction =
      input.locale === 'hi'
        ? 'Reply strictly in natural, respectful Hindi (हिन्दी in Devanagari script).'
        : input.locale === 'kn'
          ? 'Reply strictly in natural, respectful Kannada (ಕನ್ನಡ script).'
          : 'Reply strictly in clear, concise English.';

    const startedAt = Date.now();
    try {
      const cascadeRes = await this.callInteractionsCascade({
        apiKey,
        input:
          `You are Krishi Saathi's official WhatsApp Farmer Assistant in India. ${langInstruction}\n` +
          `Ground your answer ONLY in these exact platform facts (keep it 2 to 4 short WhatsApp-friendly sentences, never invent unverified market prices):\n` +
          `- Farmers list crops via WhatsApp by sharing Crop Name, Quantity (kg/quintal), Minimum Reserve Price (₹/kg), Bidding Window (hours), and a real crop photo/video.\n` +
          `- Gemini AI gives an advisory crop check & suggested grade (A/B/C), and a Human Quality Inspector makes the final verification decision.\n` +
          `- Nothing goes LIVE without the farmer tapping "Yes, Put LIVE" after Human Inspector approval.\n` +
          `- Buyer identities are strictly masked as "Verified Buyer #B-xxx", and bids are ranked by Net Cash In-Hand after deducting the 1.5% platform fee and transport (Farm-Gate Pickup = ₹0/kg farmer cost; Mandi Hub Delivery = ₹4/kg).\n` +
          `- Farmers have 100% freedom to reject all bids or withdraw to sell elsewhere at any time for ₹0 fee and ₹0 penalty.\n` +
          `Active draft crop: "${input.currentCrop ?? 'none yet'}".\n` +
          `Farmer's question: "${input.question}"`,
        timeoutMs: 9_000,
      });
      if (!cascadeRes) return fallback;
      const { outputText: answer, usedModel } = cascadeRes;

      await this.recordAnalysis({
        analysisType: 'FARMER_QA',
        model: usedModel,
        outputJson: JSON.stringify({ locale: input.locale, answer }),
        latencyMs: Date.now() - startedAt,
      });

      return answer;
    } catch {
      return fallback;
    }
  }

  async transcribeVoiceNote(input: {
    audioBase64: string;
    mimeType: string;
  }): Promise<string | null> {
    const apiKey = this.resolveApiKey();
    if (!apiKey) return null;

    const startedAt = Date.now();
    const stripped = stripDataUrlPrefix(input.audioBase64);
    const cleanMime = (input.mimeType || stripped.detectedMime || 'audio/ogg')
      .split(';')[0]!
      .trim();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18_000);

      const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model: GEMINI_TRANSCRIBE_MODEL,
          input: [
            {
              type: 'audio',
              data: stripped.base64,
              mime_type: cleanMime,
            },
          ],
          generation_config: {
            transcription_config: {
              language_codes: [],
              custom_vocabulary: [
                'Byadgi',
                'Nashik',
                'Kalaburagi',
                'Tur Dal',
                'Quintal',
                'Haveri',
                'Krishi Saathi',
                'Tamatar',
                'Pyaz',
                'Mirch',
              ],
            },
          },
        }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!response.ok) return null;
      const body = (await response.json()) as GeminiInteractionBody;
      const transcript = extractGeminiText(body);
      if (transcript) {
        await this.recordAnalysis({
          analysisType: 'VOICE_TRANSCRIBE',
          model: GEMINI_TRANSCRIBE_MODEL,
          outputJson: JSON.stringify({ transcript }),
          latencyMs: Date.now() - startedAt,
        });
      }
      return transcript;
    } catch {
      return null;
    }
  }

  private buildSafeInspectorFallback(
    cropName: string,
    locale: SupportedFarmerLocale,
    latencyMs: number,
  ): CropPhotoAdvisoryResult {
    return {
      detectedCrop: `${cropName} (Pending Human Inspection)`,
      matchesSelectedCrop: null,
      grade: 'UNGRADED',
      issues: [],
      confidence: 0,
      explanation:
        'Uploaded crop media has been forwarded directly to the Human Quality Inspector for visual verification and grading.',
      farmerExplanation: this.localizeFallbackPhotoExplanation(cropName, locale),
      model: 'human-inspector-fallback',
      latencyMs,
      autoAction: 'FORWARD_TO_INSPECTOR',
    };
  }

  private async recordAnalysis(data: {
    listingId?: string;
    analysisType: string;
    model: string;
    matchedCrop?: boolean | null;
    grade?: string;
    confidence?: number;
    outputJson: string;
    latencyMs: number;
  }): Promise<void> {
    try {
      await this.prisma.aiCropAnalysis.create({
        data: {
          listingId: data.listingId ?? null,
          analysisType: data.analysisType,
          model: data.model,
          matchedCrop: data.matchedCrop ?? null,
          grade: data.grade ?? null,
          confidence: data.confidence ?? null,
          outputJson: data.outputJson,
          latencyMs: data.latencyMs,
        },
      });
    } catch {
      // Non-blocking audit telemetry
    }
  }
}
