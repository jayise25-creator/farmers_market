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
const GEMINI_API_REVISION = '2026-05-20';
const GEMINI_VISION_MODELS = ['gemini-4-hydrogen', 'gemini-flash-latest'] as const;

let runtimeGeminiKey = '';
let lastCallProvider: 'gemini-4-hydrogen' | 'cv-pixel-inspector' | null = null;
let lastCallAt: string | null = null;
let lastError: string | null = null;

export function resolveActiveGeminiApiKey(): string {
  return (
    runtimeGeminiKey ||
    process.env.GEMINI_API_KEY ||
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
      ? `🟢 Live Google Gemini Vision API Active (${maskedKey})`
      : '🟠 No GEMINI_API_KEY Set — Using Built-in CV Pixel Inspector',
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
      message: 'No Gemini API key provided. Paste your AIza... key from Google AI Studio.',
    };
  }

  for (const model of GEMINI_VISION_MODELS) {
    try {
      const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'Api-Revision': GEMINI_API_REVISION,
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
          message: `Connected to Google Gemini API (${model}) in ${latencyMs}ms! All crop photos are now verified live by Gemini Vision.`,
        };
      } else {
        const errText = await response.text().catch(() => '');
        lastError = `HTTP ${response.status}: ${errText.slice(0, 160)}`;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
    }
  }

  return {
    ok: false,
    status: getGeminiEngineStatus(),
    latencyMs: Date.now() - start,
    message: `Could not verify Gemini key (${lastError ?? 'check key in Google AI Studio'}).`,
  };
}

const CROP_VERIFICATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    isApproved: {
      type: 'boolean',
      description:
        'TRUE only if the uploaded image/video genuinely shows the claimed agricultural crop. FALSE if it is a screenshot, person, UI, document, random object, or a different crop.',
    },
    detectedItem: {
      type: 'string',
      description:
        'Short description of what is actually visible in the image/video (e.g., "Red Chilli Pods", "Computer Screenshot", "Person Selfie", "Yellow Tur Dal Grains").',
    },
    rejectionReason: {
      type: 'string',
      description:
        'If isApproved is false, a simple 1-sentence reason explaining why the photo was rejected because it does not match the selected crop.',
    },
    confidenceScore: {
      type: 'integer',
      description: 'AI quality verification confidence percentage between 10 and 99.',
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
    'isApproved',
    'detectedItem',
    'rejectionReason',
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
    stats.flatUiRatio >= 0.3 ||
    stats.darkUiRatio >= 0.45 ||
    lowerName.includes('screenshot') ||
    lowerName.includes('screen') ||
    lowerName.startsWith('media_')
  ) {
    return 'Digital Screen / App Screenshot (Not a Crop Photo)';
  }
  if ((stats.skinToneRatio ?? 0) >= 0.28) {
    return 'Human Face / Portrait / Hand-Only Photo (No Crop Visible)';
  }
  if (stats.redChilliRatio >= 0.16 && stats.redChilliRatio >= stats.yellowDalRatio) {
    return 'Red Chilli / Red Produce Lot';
  }
  if (stats.yellowDalRatio >= 0.16) {
    return 'Yellow Pulses / Tur Dal / Grain Lot';
  }
  if (stats.onionPurpleRatio >= 0.15) {
    return 'Purple-Red Onion Bulbs';
  }
  if (stats.greenFoliageRatio >= 0.18) {
    return 'Green Leafy / Plant / Vegetable Photo';
  }
  if (stats.blueGrayRatio >= 0.35) {
    return 'Blue/Gray Non-Crop Object or Background Scene';
  }
  return 'Unrecognized Object / Non-Matching Scene';
}

export function evaluateLocalComputerVision(
  input: CropMediaVerificationInput,
): CropMediaVerificationResult {
  const fallback = getMediaSuitabilityGuidance(input.cropName);
  const cropLower = input.cropName.toLowerCase();
  const fileName = (input.mediaFileName ?? '').trim();
  const lowerFileName = fileName.toLowerCase();
  const stats = parseVisualStats(input.mediaVisualStats);

  // 1. Check for obvious screenshot / non-crop filenames
  if (
    lowerFileName.includes('screenshot') ||
    lowerFileName.includes('whatsapp') ||
    lowerFileName.includes('railway') ||
    lowerFileName.includes('aistudio') ||
    lowerFileName.startsWith('media_') ||
    lowerFileName.includes('selfie') ||
    lowerFileName.includes('avatar') ||
    lowerFileName.includes('logo')
  ) {
    return {
      isApproved: false,
      detectedItem: 'Screenshot or Non-Crop Image File',
      rejectionReason: `You selected "${input.cropName}", but uploaded "${fileName || 'a screenshot/UI image'}". Stage 1 AI only approves real photos/videos of ${input.cropName}.`,
      recommendedType: fallback.recommendedType,
      suitabilityNote: fallback.suitabilityNote,
      aiQualitySummary: `Built-in CV Pixel Inspector Rejected: Image does not show ${input.cropName}.`,
      confidenceScore: 14,
      provider: 'cv-pixel-inspector',
    };
  }

  // 2. If visual pixel statistics were extracted from the uploaded image, verify color & texture match
  if (stats) {
    const detectedLabel = describeDominantVisualContent(stats, fileName);

    // Reject flat digital UI / screenshots / dark windows
    if (stats.flatUiRatio >= 0.3 || stats.darkUiRatio >= 0.45) {
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: `AI detected a digital screen/UI screenshot instead of a real camera photo of "${input.cropName}".`,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: `Built-in CV Pixel Inspector Rejected: Digital screenshot detected instead of ${input.cropName}.`,
        confidenceScore: 11,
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

    if (isChilliCrop && stats.redChilliRatio < 0.14) {
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: `You selected "${input.cropName}", which requires deep red chilli pods, but AI detected "${detectedLabel}" (red pod coverage only ${Math.round(stats.redChilliRatio * 100)}%).`,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: `Built-in CV Pixel Inspector Rejected: Uploaded photo does not match ${input.cropName}.`,
        confidenceScore: 18,
        provider: 'cv-pixel-inspector',
      };
    }

    if (isDalOrGrainCrop && stats.yellowDalRatio < 0.14) {
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: `You selected "${input.cropName}", which requires yellow/golden split pulse grains, but AI detected "${detectedLabel}" (yellow grain coverage only ${Math.round(stats.yellowDalRatio * 100)}%).`,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: `Built-in CV Pixel Inspector Rejected: Uploaded photo does not match ${input.cropName}.`,
        confidenceScore: 19,
        provider: 'cv-pixel-inspector',
      };
    }

    if (
      isOnionCrop &&
      stats.onionPurpleRatio < 0.12 &&
      stats.redChilliRatio < 0.12
    ) {
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: `You selected "${input.cropName}", which requires red/purple onion bulbs, but AI detected "${detectedLabel}".`,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: `Built-in CV Pixel Inspector Rejected: Uploaded photo does not match ${input.cropName}.`,
        confidenceScore: 17,
        provider: 'cv-pixel-inspector',
      };
    }

    if (
      !isChilliCrop &&
      !isDalOrGrainCrop &&
      !isOnionCrop &&
      stats.greenFoliageRatio < 0.1 &&
      stats.redChilliRatio < 0.1 &&
      stats.yellowDalRatio < 0.1 &&
      stats.onionPurpleRatio < 0.1
    ) {
      return {
        isApproved: false,
        detectedItem: detectedLabel,
        rejectionReason: `AI could not detect fresh agricultural produce matching "${input.cropName}" in this image (detected "${detectedLabel}").`,
        recommendedType: fallback.recommendedType,
        suitabilityNote: fallback.suitabilityNote,
        aiQualitySummary: `Built-in CV Pixel Inspector Rejected: Non-crop image detected.`,
        confidenceScore: 20,
        provider: 'cv-pixel-inspector',
      };
    }
  }

  return {
    isApproved: true,
    detectedItem: input.cropName,
    recommendedType: fallback.recommendedType,
    suitabilityNote: fallback.suitabilityNote,
    aiQualitySummary: `[Built-in CV Pixel Inspector] ${fallback.aiQualitySummary}`,
    confidenceScore: fallback.confidenceScore,
    provider: 'cv-pixel-inspector',
  };
}

export async function verifyCropMediaWithGemini(
  input: CropMediaVerificationInput,
): Promise<CropMediaVerificationResult> {
  const localCvResult = evaluateLocalComputerVision(input);
  const apiKey = resolveActiveGeminiApiKey();

  if (!apiKey) {
    lastCallProvider = 'cv-pixel-inspector';
    lastCallAt = new Date().toISOString();
    return localCvResult;
  }

  const promptText =
    `You are a strict agricultural quality-control AI for an Indian farmer marketplace. ` +
    `The farmer selected the crop "${input.cropName}" and uploaded this ${input.mediaType}. ` +
    `First, check if the image/video genuinely shows "${input.cropName}". ` +
    `If the image/video is a screenshot, computer/phone screen, person, selfie, room, random object, or a DIFFERENT crop that does NOT match "${input.cropName}", ` +
    `you MUST set isApproved to false, state what you actually see in detectedItem, and explain clearly in rejectionReason why it was rejected. ` +
    `Only set isApproved to true if the visual content genuinely shows "${input.cropName}".`;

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

  for (const modelName of GEMINI_VISION_MODELS) {
    try {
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
          model: modelName,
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
        const errText = await response.text().catch(() => '');
        lastError = `HTTP ${response.status} (${modelName}): ${errText.slice(0, 120)}`;
        continue;
      }

      const body = (await response.json()) as GeminiInteractionResponse;
      const textOutput = body.outputs?.find(
        (item) => item.type === 'text' && typeof item.text === 'string',
      )?.text;

      if (!textOutput) {
        continue;
      }

      const parsed = JSON.parse(textOutput) as Partial<{
        isApproved: boolean;
        detectedItem: string;
        rejectionReason: string;
        confidenceScore: number;
        recommendedType: 'VIDEO' | 'PHOTO';
        suitabilityNote: string;
        aiQualitySummary: string;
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

      const summaryText =
        typeof parsed.aiQualitySummary === 'string' &&
        parsed.aiQualitySummary.trim().length > 0
          ? `[🟢 Live Google Gemini Vision (${modelName}, ${score}% Confidence)] ${parsed.aiQualitySummary.trim()}`
          : localCvResult.aiQualitySummary;

      lastCallProvider = 'gemini-4-hydrogen';
      lastCallAt = new Date().toISOString();
      lastError = null;

      return {
        isApproved,
        detectedItem,
        rejectionReason: !isApproved
          ? `[🟢 Verified by Live Google Gemini Vision (${modelName})] ${
              parsed.rejectionReason?.trim() ||
              `Uploaded photo shows "${detectedItem}" instead of "${input.cropName}".`
            }`
          : undefined,
        recommendedType:
          parsed.recommendedType === 'PHOTO' ||
          parsed.recommendedType === 'VIDEO'
            ? parsed.recommendedType
            : localCvResult.recommendedType,
        suitabilityNote:
          typeof parsed.suitabilityNote === 'string' &&
          parsed.suitabilityNote.trim().length > 0
            ? parsed.suitabilityNote.trim()
            : localCvResult.suitabilityNote,
        aiQualitySummary: summaryText,
        confidenceScore: score,
        provider: 'gemini-4-hydrogen',
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
    }
  }

  lastCallProvider = 'cv-pixel-inspector';
  lastCallAt = new Date().toISOString();
  return localCvResult;
}
