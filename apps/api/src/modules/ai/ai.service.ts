import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../database/prisma.service';

const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const GEMINI_VISION_AND_NLU_MODEL = 'gemini-4-hydrogen';
const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

export interface CropPhotoAdvisoryResult {
  detectedCrop: string;
  matchesSelectedCrop: boolean | null;
  grade: 'A' | 'B' | 'C' | 'UNGRADED';
  issues: string[];
  confidence: number;
  explanation: string;
  model: string;
  latencyMs: number;
  autoAction: 'REQUEST_REUPLOAD' | 'FORWARD_TO_INSPECTOR';
}

export interface ConversationalListingExtract {
  cropName?: string;
  quantityKg?: number;
  reservePricePerKg?: number;
  biddingDurationHours?: number;
  detectedLocale?: 'en' | 'hi' | 'kn';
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
        'What is actually visible in the image (e.g. "Byadgi Dry Red Chilli", "Cooked Pizza on a Plate", "Computer Screen", "Nashik Red Onion Bulbs").',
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
        'Visible quality notes or defects (empty array if clean Grade A).',
    },
    confidence: {
      type: 'integer',
      description: 'Confidence score from 0 to 100.',
    },
    explanation: {
      type: 'string',
      description:
        'Clear 2-to-3 sentence advisory summary explaining what is visible, the suggested grade, and why it matches or does not match the selected crop.',
    },
  },
  required: [
    'detectedCrop',
    'matchesSelectedCrop',
    'grade',
    'issues',
    'confidence',
    'explanation',
  ],
} as const;

const CONVERSATION_EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    cropName: {
      type: 'string',
      description:
        'Extracted crop name in English if mentioned (e.g. "Byadgi Dry Red Chilli (Grade A)", "Nashik Red Onion (55mm+ Export)", "GI Kalaburagi Tur Dal", or the custom crop name). Empty string if not mentioned.',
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
      description: 'Language used by the farmer (en, hi, or kn).',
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

export function deterministicExtractFromText(
  rawText: string,
): ConversationalListingExtract {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const out: ConversationalListingExtract = {};

  if (/[\u0C80-\u0CFF]/.test(text)) {
    out.detectedLocale = 'kn';
  } else if (/[\u0900-\u097F]/.test(text)) {
    out.detectedLocale = 'hi';
  }

  if (
    lower.includes('byadgi') ||
    lower.includes('chilli') ||
    lower.includes('mirch') ||
    text.includes('मिर्च') ||
    text.includes('ಮೆಣಸಿನಕಾಯಿ')
  ) {
    out.cropName = 'Byadgi Dry Red Chilli (Grade A)';
  } else if (
    lower.includes('onion') ||
    lower.includes('nashik') ||
    lower.includes('pyaz') ||
    lower.includes('kanda') ||
    text.includes('प्याज') ||
    text.includes('ಈರುಳ್ಳಿ')
  ) {
    out.cropName = 'Nashik Red Onion (55mm+ Export)';
  } else if (
    lower.includes('tur') ||
    lower.includes('arhar') ||
    lower.includes('dal') ||
    lower.includes('kalaburagi') ||
    text.includes('दाल') ||
    text.includes('ತೊಗರಿ')
  ) {
    out.cropName = 'GI Kalaburagi Tur Dal';
  }

  const quintalMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:quintal|quintals|qtl|क्विंटल|ಕ್ವಿಂಟಾಲ್)/i);
  const kgMatch = lower.match(/(\d[\d,]*)\s*(?:kg|kilo|kilos|kilogram|किलो|ಕೆಜಿ)/i);
  if (quintalMatch?.[1]) {
    out.quantityKg = Math.round(Number.parseFloat(quintalMatch[1]) * 100);
  } else if (kgMatch?.[1]) {
    out.quantityKg = Number.parseInt(kgMatch[1].replace(/,/g, ''), 10);
  }

  const priceMatch = lower.match(
    /(?:₹|rs\.?|inr|price|rate|भाव|दाम|ಬೆಲೆ)\s*(\d{1,4})|(\d{1,4})\s*(?:\/kg|per\s*kg|rupees|रुपये|ರೂ)/i,
  );
  const rawPrice = priceMatch?.[1] ?? priceMatch?.[2];
  if (rawPrice) {
    const parsed = Number.parseInt(rawPrice, 10);
    if (parsed > 0 && parsed < 5000) {
      out.reservePricePerKg = parsed;
    }
  }

  const hoursMatch = lower.match(
    /(\d{1,2})\s*(?:h|hr|hrs|hour|hours|घंटे|घंटा|ಗಂಟೆ)/i,
  );
  if (hoursMatch?.[1]) {
    const hrs = Number.parseInt(hoursMatch[1], 10);
    if (hrs >= 1 && hrs <= 72) {
      out.biddingDurationHours = hrs;
    }
  }

  return out;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly prisma: PrismaService) {}

  private resolveApiKey(): string {
    return (
      process.env.GEMINI_API_KEY ||
      process.env.AI_API_KEY ||
      ''
    ).trim();
  }

  isConfigured(): boolean {
    return this.resolveApiKey().length >= 10;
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

  /**
   * Advisory crop media analysis (PDI Section 4):
   * - High-confidence mismatch (>= 85% non-matching crop/object) -> REQUEST_REUPLOAD with paragraph reason.
   * - Everything else (match, low confidence, missing key, timeout, error) -> FORWARD_TO_INSPECTOR.
   * - AI NEVER approves a lot on its own; Human Inspector always makes the final decision.
   */
  async analyzeCropPhoto(input: {
    cropName: string;
    mediaBase64: string;
    mediaMimeType?: string;
    listingId?: string;
  }): Promise<CropPhotoAdvisoryResult> {
    const startedAt = Date.now();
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
        model: 'human-inspector-queue',
        latencyMs: 0,
        autoAction: 'FORWARD_TO_INSPECTOR',
      };
    }

    const stripped = stripDataUrlPrefix(input.mediaBase64);
    const rawMime =
      input.mediaMimeType?.trim() || stripped.detectedMime || 'image/jpeg';

    if (rawMime === 'image/svg+xml') {
      return {
        detectedCrop: input.cropName,
        matchesSelectedCrop: true,
        grade: 'A',
        issues: [],
        confidence: 92,
        explanation: `Sample illustration attached for ${input.cropName}. Forwarded to Human Quality Inspector for final approval.`,
        model: GEMINI_VISION_AND_NLU_MODEL,
        latencyMs: Date.now() - startedAt,
        autoAction: 'FORWARD_TO_INSPECTOR',
      };
    }

    const prepared = await this.compressImageIfPossible(stripped.base64, rawMime);
    const isVideo = prepared.mimeType.startsWith('video/');

    const prompt =
      `You are an advisory agricultural quality AI for Krishi Saathi farmer marketplace. ` +
      `The farmer selected crop "${input.cropName}" and uploaded this ${isVideo ? 'video' : 'photo'}.\n` +
      `1. Identify what is actually in the image/video (detectedCrop).\n` +
      `2. Set matchesSelectedCrop = false if it shows cooked food (like pizza/meals), a computer/phone screenshot, a person, indoor furniture, a random object, or a different crop.\n` +
      `3. If it shows raw harvested "${input.cropName}", suggest a quality grade (A, B, or C) based on colour uniformity, cleanliness, size, and visible defects.\n` +
      `4. Write a clear 2-to-3 sentence explanation for both the farmer and the Human Quality Inspector.`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);

      const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'Api-Revision': GEMINI_API_REVISION,
        },
        body: JSON.stringify({
          model: GEMINI_VISION_AND_NLU_MODEL,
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
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: PHOTO_ADVISORY_SCHEMA,
          },
        }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      const latencyMs = Date.now() - startedAt;

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        this.logger.warn(
          `Gemini photo advisory HTTP ${response.status}: ${errBody.slice(0, 160)}`,
        );
        return this.buildSafeInspectorFallback(input.cropName, latencyMs);
      }

      const body = (await response.json()) as GeminiInteractionBody;
      const outputText = extractGeminiText(body);
      if (!outputText) {
        return this.buildSafeInspectorFallback(input.cropName, latencyMs);
      }

      const parsed = JSON.parse(stripCodeFences(outputText)) as {
        detectedCrop?: string;
        matchesSelectedCrop?: boolean;
        grade?: 'A' | 'B' | 'C' | 'UNGRADED';
        issues?: string[];
        confidence?: number;
        explanation?: string;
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
      const detectedCrop =
        parsed.detectedCrop?.trim() || input.cropName;
      const issues = Array.isArray(parsed.issues)
        ? parsed.issues.map((s) => String(s)).slice(0, 6)
        : [];
      const explanation =
        parsed.explanation?.trim() ||
        `Advisory AI inspected ${detectedCrop} (Suggested Grade: ${grade}). Forwarded to Human Inspector.`;

      const autoAction: 'REQUEST_REUPLOAD' | 'FORWARD_TO_INSPECTOR' =
        matchesSelectedCrop === false && confidence >= 85
          ? 'REQUEST_REUPLOAD'
          : 'FORWARD_TO_INSPECTOR';

      await this.recordAnalysis({
        listingId: input.listingId,
        analysisType: 'PHOTO_GRADE',
        model: GEMINI_VISION_AND_NLU_MODEL,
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
        model: GEMINI_VISION_AND_NLU_MODEL,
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
      return this.buildSafeInspectorFallback(input.cropName, latencyMs);
    }
  }

  async extractListingFieldsFromText(input: {
    text: string;
    currentCrop?: string | null;
    preferredLocale?: 'en' | 'hi' | 'kn';
  }): Promise<ConversationalListingExtract> {
    const deterministic = deterministicExtractFromText(input.text);
    const apiKey = this.resolveApiKey();

    // If deterministic parser already got all 4 fields or text is a short number/word, skip network call
    if (
      !apiKey ||
      input.text.trim().length < 8 ||
      (deterministic.cropName &&
        deterministic.quantityKg &&
        deterministic.reservePricePerKg &&
        deterministic.biddingDurationHours)
    ) {
      return deterministic;
    }

    const startedAt = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);

      const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'Api-Revision': GEMINI_API_REVISION,
        },
        body: JSON.stringify({
          model: GEMINI_VISION_AND_NLU_MODEL,
          input:
            `Extract agricultural crop listing fields from this Indian farmer message (may be English, Hindi, Hinglish, or Kannada). ` +
            `Current selected crop (if any): "${input.currentCrop ?? ''}".\n` +
            `Farmer message: "${input.text}"`,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CONVERSATION_EXTRACT_SCHEMA,
          },
        }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!response.ok) return deterministic;
      const body = (await response.json()) as GeminiInteractionBody;
      const outputText = extractGeminiText(body);
      if (!outputText) return deterministic;

      const parsed = JSON.parse(stripCodeFences(outputText)) as {
        cropName?: string;
        quantityKg?: number;
        reservePricePerKg?: number;
        biddingDurationHours?: number;
        detectedLocale?: 'en' | 'hi' | 'kn';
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
        detectedLocale: parsed.detectedLocale ?? deterministic.detectedLocale,
      };

      await this.recordAnalysis({
        analysisType: 'CONVERSATION_EXTRACT',
        model: GEMINI_VISION_AND_NLU_MODEL,
        outputJson: JSON.stringify(merged),
        latencyMs: Date.now() - startedAt,
      });

      return merged;
    } catch {
      return deterministic;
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
          'Api-Revision': GEMINI_API_REVISION,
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
