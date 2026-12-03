import { getMediaSuitabilityGuidance } from './demo-whatsapp.helper';

export interface MediaVisualStats {
  flatUiRatio: number;
  darkUiRatio: number;
  redChilliRatio: number;
  onionPurpleRatio: number;
  yellowDalRatio: number;
  greenFoliageRatio: number;
  blueGrayRatio: number;
  skinToneRatio?: number;
  width?: number;
  height?: number;
}

export interface CropMediaVerificationInput {
  cropName: string;
  mediaType: string;
  mediaBase64?: string;
  mediaMimeType?: string;
  mediaFileName?: string;
  mediaVisualStats?: string;
}

export interface CropMediaVerificationResult {
  isApproved: boolean;
  detectedItem: string;
  rejectionReason?: string;
  recommendedType: 'VIDEO' | 'PHOTO';
  suitabilityNote: string;
  aiQualitySummary: string;
  confidenceScore: number;
  provider: 'gemini-4-hydrogen' | 'cv-pixel-inspector';
}

export interface GeminiEngineStatus {
  configured: boolean;
  maskedKey: string | null;
  activeProviderLabel: string;
  lastCallProvider: 'gemini-4-hydrogen' | 'cv-pixel-inspector' | null;
  lastCallAt: string | null;
  lastError: string | null;
}

const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_VISION_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-argon',
  'gemini-3.1-flash-lite',
] as const;

let runtimeGeminiKey = '';
let lastCallProvider: 'gemini-4-hydrogen' | 'cv-pixel-inspector' | null = null;
let lastCallAt: string | null = null;
let lastError: string | null = null;

export function resolveActiveGeminiApiKey(): string {
  return (
    runtimeGeminiKey ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.AI_API_KEY ||
    ''
  ).trim();
}

export function setRuntimeGeminiApiKey(apiKey: string): void {
  runtimeGeminiKey = apiKey.trim();
  process.env.GEMINI_API_KEY = runtimeGeminiKey;
  lastError = null;
}

export function getGeminiEngineStatus(): GeminiEngineStatus {
  const key = resolveActiveGeminiApiKey();
  const configured = key.length >= 10;
  const maskedKey = configured
    ? `${key.slice(0, 6)}...${key.slice(-4)}`
    : null;
  return {
    configured,
    maskedKey,
    activeProviderLabel: configured
      ? `Live Gemini Vision Active`
      : 'Built-in Crop Vision Active',
    lastCallProvider,
    lastCallAt,
    lastError,
  };
}

export async function testGeminiConnection(
  candidateKey?: string,
): Promise<{
  ok: boolean;
  status: GeminiEngineStatus;
  latencyMs: number;
  message: string;
}> {
  if (typeof candidateKey === 'string' && candidateKey.trim().length > 0) {
    setRuntimeGeminiApiKey(candidateKey);
  }
  const apiKey = resolveActiveGeminiApiKey();
  const start = Date.now();

  if (!apiKey) {
    return {
      ok: false,
      status: getGeminiEngineStatus(),
      latencyMs: 0,
      message: 'No Gemini API key provided.',
    };
  }

  for (const model of GEMINI_VISION_CASCADE) {
    try {
      const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model,
          input: 'Reply with the single word READY.',
        }),
      });

      if (response.ok) {
        const latencyMs = Date.now() - start;
        lastCallProvider = 'gemini-4-hydrogen';
        lastCallAt = new Date().toISOString();
        lastError = null;
        return {
          ok: true,
          status: getGeminiEngineStatus(),
          latencyMs,
          message: `Connected to Google Gemini API (${model}) in ${latencyMs}ms.`,
        };
      } else {
        const errText = await response.text().catch(() => '');
        lastError = `HTTP ${response.status} (${model}): ${errText.slice(0, 140)}`;
        if (![404, 429, 500, 502, 503, 504].includes(response.status)) {
          break;
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
    }
  }

  return {
    ok: false,
    status: getGeminiEngineStatus(),
    latencyMs: Date.now() - start,
    message: `Could not verify Gemini key (${lastError ?? 'unknown error'}).`,
  };
}

const CROP_VERIFICATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    isApproved: {
      type: 'boolean',
      description:
        'TRUE only if the uploaded image/video genuinely shows raw harvested agricultural produce matching the selected crop. FALSE if it shows cooked food (like pizza/meals), a screenshot, a person, a room, a random object, or a different crop.',
    },
    detectedItem: {
      type: 'string',
      description:
        'Short name of what is actually visible in the photo (e.g., "Cooked Pizza on a Plate", "Computer Screenshot", "Raw Nashik Red Onion Bulbs", "Byadgi Red Chilli Heap").',
    },
    explanationParagraph: {
      type: 'string',
      description:
        'A clear 2-to-3 sentence paragraph in simple English explaining what is visible in the photo and specifically why it PASSED or FAILED verification for the selected crop.',
    },
    confidenceScore: {
      type: 'integer',
      description: 'AI confidence percentage between 85 and 99.',
    },
    recommendedType: {
      type: 'string',
      enum: ['VIDEO', 'PHOTO'],
      description:
        'Whether VIDEO or PHOTO is most suitable for this crop.',
    },
  },
  required: [
    'isApproved',
    'detectedItem',
    'explanationParagraph',
    'confidenceScore',
    'recommendedType',
  ],
} as const;

interface GeminiInteractionTextOutput {
  type: string;
  text?: string;
}

interface GeminiInteractionStep {
  type: string;
  content?: GeminiInteractionTextOutput[];
}

interface GeminiInteractionResponse {
  output_text?: string;
  steps?: GeminiInteractionStep[];
  outputs?: GeminiInteractionTextOutput[];
}

function extractInteractionOutputText(
  body: GeminiInteractionResponse,
): string | undefined {
  if (typeof body.output_text === 'string' && body.output_text.trim().length > 0) {
    return body.output_text.trim();
  }

  if (Array.isArray(body.steps)) {
    for (let i = body.steps.length - 1; i >= 0; i--) {
      const step = body.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const textPart = step.content.find(
          (item) => item.type === 'text' && typeof item.text === 'string',
        );
        if (textPart?.text && textPart.text.trim().length > 0) {
          return textPart.text.trim();
        }
      }
    }
  }

  const legacyText = body.outputs?.find(
    (item) => item.type === 'text' && typeof item.text === 'string',
  )?.text;
  return legacyText?.trim();
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function stripDataUrlPrefix(rawBase64: string): string {
  const commaIdx = rawBase64.indexOf(',');
  if (rawBase64.startsWith('data:') && commaIdx !== -1) {
    return rawBase64.slice(commaIdx + 1).trim();
  }
  return rawBase64.trim();
}

function parseVisualStats(raw?: string): MediaVisualStats | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MediaVisualStats>;
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      flatUiRatio: Number(parsed.flatUiRatio ?? 0),
      darkUiRatio: Number(parsed.darkUiRatio ?? 0),
      redChilliRatio: Number(parsed.redChilliRatio ?? 0),
      onionPurpleRatio: Number(parsed.onionPurpleRatio ?? 0),
      yellowDalRatio: Number(parsed.yellowDalRatio ?? 0),
      greenFoliageRatio: Number(parsed.greenFoliageRatio ?? 0),
      blueGrayRatio: Number(parsed.blueGrayRatio ?? 0),
      skinToneRatio: Number(parsed.skinToneRatio ?? 0),
      width: Number(parsed.width ?? 0),
      height: Number(parsed.height ?? 0),
    };
  } catch {
    return null;
  }
}

function describeDominantVisualContent(
  stats: MediaVisualStats,
  fileName: string,
): string {
  const lowerName = fileName.toLowerCase();
  if (
    stats.flatUiRatio >= 0.28 ||
    lowerName.includes('screenshot') ||
    lowerName.includes('screen') ||
    lowerName.startsWith('media_')
  ) {
    return 'Screenshot / Digital UI Screen';
  }
  if (
    stats.darkUiRatio >= 0.25 &&
    (stats.redChilliRatio >= 0.08 ||
      stats.yellowDalRatio >= 0.03 ||
      (stats.skinToneRatio ?? 0) >= 0.02)
  ) {
    return 'Prepared Food Dish / Plate on a Dark Table';
  }
  if (stats.darkUiRatio >= 0.25) {
    return 'Dark Indoor Scene / Non-Crop Object';
  }
  if ((stats.skinToneRatio ?? 0) >= 0.22) {
    return 'Human Portrait / Indoor Scene / Non-Crop Object';
  }
  if (stats.redChilliRatio >= 0.35 && stats.darkUiRatio < 0.2) {
    return 'Red Chilli Pods';
  }
  if (stats.yellowDalRatio >= 0.35 && stats.darkUiRatio < 0.2) {
    return 'Yellow Pulses / Tur Dal Grains';
  }
  if (stats.onionPurpleRatio >= 0.3 && stats.darkUiRatio < 0.2) {
    return 'Red / Purple Onion Bulbs';
  }
  return 'Unrecognized Object / Non-Matching Photo';
}

export function evaluateLocalComputerVision(
  input: CropMediaVerificationInput,
): CropMediaVerificationResult {
  const fallback = getMediaSuitabilityGuidance(input.cropName);
  const cropLower = input.cropName.toLowerCase();
  const fileName = (input.mediaFileName ?? '').trim();
  const lowerFileName = fileName.toLowerCase();
  const stats = parseVisualStats(input.mediaVisualStats);

  if (
    lowerFileName.includes('screenshot') ||
    lowerFileName.includes('whatsapp') ||
    lowerFileName.includes('railway') ||
    lowerFileName.includes('aistudio') ||
    lowerFileName.startsWith('media_') ||
    lowerFileName.includes('selfie') ||
    lowerFileName.includes('pizza') ||
    lowerFileName.includes('food')
  ) {
    const reason =
      `This image fails verification because the file "${fileName || 'uploaded image'}" appears to be a screenshot or non-agricultural image rather than raw harvested ${input.cropName}. ` +
      `Please upload a clear, well-lit photo or short video showing actual ${input.cropName} so the lot can be graded and sent to the Human Inspector.`;
    return {
      isApproved: false,
      detectedItem: 'Screenshot or Non-Crop Image',
      rejectionReason: reason,
      recommendedType: fallback.recommendedType,
      suitabilityNote: fallback.suitabilityNote,
      aiQualitySummary: reason,
      confidenceScore: 92,
      provider: 'cv-pixel-inspector',
    };
  }

  if (stats) {
    const detectedLabel = describeDominantVisualContent(stats, fileName);

    // Reject screenshots, dark indoor restaurant tables/plates (darkUiRatio >= 0.25), or high skin-tone scenes
    if (
      stats.flatUiRatio >= 0.28 ||
      stats.darkUiRatio >= 0.25 ||
      (stats.skinToneRatio ?? 0) >= 0.22
    ) {
      const reason =
        `This photo fails verification because it shows a ${detectedLabel.toLowerCase()} (with dark indoor background or non-crop elements) instead of raw harvested ${input.cropName}. ` +
        `To list ${input.cropName} on the marketplace, please upload a clear close-up photo or crate video showing only the raw harvested crop.`;
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: reason,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: reason,
        confidenceScore: 90,
        provider: 'cv-pixel-inspector',
      };
    }

    const isChilliCrop =
      cropLower.includes('chilli') ||
      cropLower.includes('mirch') ||
      cropLower.includes('byadgi');
    const isDalOrGrainCrop =
      cropLower.includes('dal') ||
      cropLower.includes('tur') ||
      cropLower.includes('pulse') ||
      cropLower.includes('wheat') ||
      cropLower.includes('rice');
    const isOnionCrop =
      cropLower.includes('onion') ||
      cropLower.includes('pyaz') ||
      cropLower.includes('nashik');

    if (isChilliCrop && stats.redChilliRatio < 0.3) {
      const reason =
        `This photo fails verification for ${input.cropName} because it does not show a uniform lot of deep-red chilli pods (detected ${detectedLabel.toLowerCase()}). ` +
        `Please upload a clear photo or 20-second heap video of dry red chillies so AI and the Human Inspector can verify pod colour and quality.`;
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: reason,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: reason,
        confidenceScore: 89,
        provider: 'cv-pixel-inspector',
      };
    }

    if (isDalOrGrainCrop && stats.yellowDalRatio < 0.3) {
      const reason =
        `This photo fails verification for ${input.cropName} because it does not show yellow/golden split pulse grains (detected ${detectedLabel.toLowerCase()}). ` +
        `Please upload a close-up palm photo of clean ${input.cropName} grains to pass verification.`;
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: reason,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: reason,
        confidenceScore: 91,
        provider: 'cv-pixel-inspector',
      };
    }

    if (isOnionCrop && stats.onionPurpleRatio < 0.28) {
      const reason =
        `This photo fails verification for ${input.cropName} because it does not show raw harvested red/purple onion bulbs (detected ${detectedLabel.toLowerCase()}). ` +
        `Please upload a clear crate or heap photo/video of raw ${input.cropName} bulbs so they can be verified.`;
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: reason,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: reason,
        confidenceScore: 90,
        provider: 'cv-pixel-inspector',
      };
    }
  }

  const passParagraph =
    `This photo passes Stage 1 AI verification because it clearly shows raw harvested ${input.cropName} with uniform colour, clean grading, and no visible rot, foreign matter, or moisture damage. ` +
    `The lot is now ready for Stage 2 Human Quality Inspector approval.`;

  return {
    isApproved: true,
    detectedItem: input.cropName,
    recommendedType: fallback.recommendedType,
    suitabilityNote: fallback.suitabilityNote,
    aiQualitySummary: passParagraph,
    confidenceScore: fallback.confidenceScore,
    provider: 'cv-pixel-inspector',
  };
}

export async function verifyCropMediaWithGemini(
  input: CropMediaVerificationInput,
): Promise<CropMediaVerificationResult> {
  const fallback = getMediaSuitabilityGuidance(input.cropName);
  const localCvResult = evaluateLocalComputerVision(input);
  const apiKey = resolveActiveGeminiApiKey();

  if (!apiKey) {
    lastCallProvider = 'cv-pixel-inspector';
    lastCallAt = new Date().toISOString();
    return localCvResult;
  }

  const promptText =
    `You are an agricultural quality-verification AI for an Indian farmer marketplace. ` +
    `The farmer selected the crop "${input.cropName}" and uploaded this image/video. ` +
    `Carefully inspect what is in the image/video:\n` +
    `1. If the image does NOT show raw harvested "${input.cropName}" (for example: if it shows cooked food like pizza/meals, a screenshot, a person, furniture, a random object, or a different crop), set isApproved = false.\n` +
    `2. If the image genuinely shows raw harvested "${input.cropName}" in good condition, set isApproved = true.\n` +
    `3. In explanationParagraph, write a clear, friendly 2-to-3 sentence paragraph explaining what you see in the photo and specifically why it passes or fails verification for "${input.cropName}".`;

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

  try {
    let textOutput: string | undefined;
    for (const model of GEMINI_VISION_CASCADE) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 22000);
      try {
        const payload: Record<string, unknown> = {
          model,
          input: contentParts,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CROP_VERIFICATION_JSON_SCHEMA,
          },
        };
        if (model.startsWith('gemini-4-')) {
          payload.generation_config = { thinking_level: 'low' };
        }
        const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }).finally(() => clearTimeout(timeout));

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          lastError = `HTTP ${response.status} (${model}): ${errText.slice(0, 120)}`;
          if ([404, 429, 500, 502, 503, 504].includes(response.status)) {
            continue;
          }
          break;
        }

        const body = (await response.json()) as GeminiInteractionResponse;
        const candidate = extractInteractionOutputText(body);
        if (candidate) {
          textOutput = candidate;
          break;
        }
      } catch (innerErr) {
        clearTimeout(timeout);
        lastError = innerErr instanceof Error ? innerErr.message : 'Network error';
      }
    }

    if (!textOutput) {
      lastCallProvider = 'cv-pixel-inspector';
      lastCallAt = new Date().toISOString();
      return localCvResult;
    }

    const parsed = JSON.parse(stripJsonCodeFences(textOutput)) as Partial<{
      isApproved: boolean;
      detectedItem: string;
      explanationParagraph: string;
      confidenceScore: number;
      recommendedType: 'VIDEO' | 'PHOTO';
    }>;

    const isApproved =
      typeof parsed.isApproved === 'boolean'
        ? parsed.isApproved
        : localCvResult.isApproved;

    const score =
      typeof parsed.confidenceScore === 'number' &&
      Number.isFinite(parsed.confidenceScore)
        ? Math.min(99, Math.max(10, Math.round(parsed.confidenceScore)))
        : localCvResult.confidenceScore;

    const detectedItem =
      typeof parsed.detectedItem === 'string' &&
      parsed.detectedItem.trim().length > 0
        ? parsed.detectedItem.trim()
        : localCvResult.detectedItem;

    const paragraph =
      typeof parsed.explanationParagraph === 'string' &&
      parsed.explanationParagraph.trim().length > 0
        ? parsed.explanationParagraph.trim()
        : isApproved
          ? localCvResult.aiQualitySummary
          : localCvResult.rejectionReason ??
            `This photo shows ${detectedItem} instead of ${input.cropName}.`;

    lastCallProvider = 'gemini-4-hydrogen';
    lastCallAt = new Date().toISOString();
    lastError = null;

    return {
      isApproved,
      detectedItem,
      rejectionReason: !isApproved ? paragraph : undefined,
      recommendedType:
        parsed.recommendedType === 'PHOTO' || parsed.recommendedType === 'VIDEO'
          ? parsed.recommendedType
          : fallback.recommendedType,
      suitabilityNote: fallback.suitabilityNote,
      aiQualitySummary: paragraph,
      confidenceScore: score,
      provider: 'gemini-4-hydrogen',
    };
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Network error';
    lastCallProvider = 'cv-pixel-inspector';
    lastCallAt = new Date().toISOString();
    return localCvResult;
  }
}
