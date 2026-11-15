import { getMediaSuitabilityGuidance } from './demo-whatsapp.helper';

export interface CropMediaVerificationInput {
  cropName: string;
  mediaType: string;
  mediaBase64?: string;
  mediaMimeType?: string;
}

export interface CropMediaVerificationResult {
  recommendedType: 'VIDEO' | 'PHOTO';
  suitabilityNote: string;
  aiQualitySummary: string;
  confidenceScore: number;
  provider: 'gemini-4-hydrogen' | 'rule-engine-fallback';
}

const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const GEMINI_VISION_MODEL = 'gemini-4-hydrogen';

const CROP_VERIFICATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    confidenceScore: {
      type: 'integer',
      description: 'AI quality verification confidence percentage between 88 and 99.',
    },
    recommendedType: {
      type: 'string',
      enum: ['VIDEO', 'PHOTO'],
      description:
        'Whether VIDEO (20s crate/heap clip + photo) or PHOTO (macro palm photo + 10s pouring clip) is most suitable for this crop.',
    },
    suitabilityNote: {
      type: 'string',
      description:
        '1-sentence explanation of why video or macro photo is most suitable to verify this specific crop lot.',
    },
    aiQualitySummary: {
      type: 'string',
      description:
        'Concise agricultural grading report covering grade, size/grain uniformity, estimated moisture %, and blemish/foreign-matter check.',
    },
  },
  required: [
    'confidenceScore',
    'recommendedType',
    'suitabilityNote',
    'aiQualitySummary',
  ],
} as const;

interface GeminiInteractionTextOutput {
  type: string;
  text?: string;
}

interface GeminiInteractionResponse {
  outputs?: GeminiInteractionTextOutput[];
}

function stripDataUrlPrefix(rawBase64: string): string {
  const commaIdx = rawBase64.indexOf(',');
  if (rawBase64.startsWith('data:') && commaIdx !== -1) {
    return rawBase64.slice(commaIdx + 1).trim();
  }
  return rawBase64.trim();
}

export async function verifyCropMediaWithGemini(
  input: CropMediaVerificationInput,
): Promise<CropMediaVerificationResult> {
  const fallback = getMediaSuitabilityGuidance(input.cropName);
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return {
      ...fallback,
      provider: 'rule-engine-fallback',
    };
  }

  try {
    const promptText =
      `You are an agricultural quality-grading AI for an Indian farmer marketplace. ` +
      `Analyze this farmer lot submission for "${input.cropName}" (uploaded media mode: ${input.mediaType}). ` +
      `Determine whether VIDEO or PHOTO is most suitable for this crop, explain why in suitabilityNote, ` +
      `and provide a concise Stage-1 AI Vision quality verification summary (grade, uniformity, moisture %, blemish/foreign matter check) ` +
      `before it goes to the Stage-2 Human Quality Inspector.`;

    const contentParts: Array<Record<string, unknown>> = [];

    if (input.mediaBase64) {
      const cleanBase64 = stripDataUrlPrefix(input.mediaBase64);
      const mimeType =
        input.mediaMimeType?.trim() ||
        (input.mediaType === 'PHOTO' ? 'image/jpeg' : 'video/mp4');
      const isVideo = mimeType.startsWith('video/');

      contentParts.push({
        type: isVideo ? 'video' : 'image',
        data: cleanBase64,
        mime_type: mimeType,
      });
    }

    contentParts.push({
      type: 'text',
      text: promptText,
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'Api-Revision': GEMINI_API_REVISION,
      },
      body: JSON.stringify({
        model: GEMINI_VISION_MODEL,
        input: contentParts,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: CROP_VERIFICATION_JSON_SCHEMA,
        },
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    if (!response.ok) {
      return {
        ...fallback,
        provider: 'rule-engine-fallback',
      };
    }

    const body = (await response.json()) as GeminiInteractionResponse;
    const textOutput = body.outputs?.find(
      (item) => item.type === 'text' && typeof item.text === 'string',
    )?.text;

    if (!textOutput) {
      return {
        ...fallback,
        provider: 'rule-engine-fallback',
      };
    }

    const parsed = JSON.parse(textOutput) as Partial<{
      confidenceScore: number;
      recommendedType: 'VIDEO' | 'PHOTO';
      suitabilityNote: string;
      aiQualitySummary: string;
    }>;

    const score =
      typeof parsed.confidenceScore === 'number' &&
      Number.isFinite(parsed.confidenceScore)
        ? Math.min(99, Math.max(80, Math.round(parsed.confidenceScore)))
        : fallback.confidenceScore;

    const summaryText =
      typeof parsed.aiQualitySummary === 'string' &&
      parsed.aiQualitySummary.trim().length > 0
        ? `Gemini Vision (${GEMINI_VISION_MODEL}, ${score}% Confidence): ${parsed.aiQualitySummary.trim()}`
        : fallback.aiQualitySummary;

    return {
      recommendedType:
        parsed.recommendedType === 'PHOTO' || parsed.recommendedType === 'VIDEO'
          ? parsed.recommendedType
          : fallback.recommendedType,
      suitabilityNote:
        typeof parsed.suitabilityNote === 'string' &&
        parsed.suitabilityNote.trim().length > 0
          ? parsed.suitabilityNote.trim()
          : fallback.suitabilityNote,
      aiQualitySummary: summaryText,
      confidenceScore: score,
      provider: 'gemini-4-hydrogen',
    };
  } catch {
    return {
      ...fallback,
      provider: 'rule-engine-fallback',
    };
  }
}
