import { verifyCropMediaWithGemini } from '../../src/modules/demo/gemini-crop-verifier';

describe('verifyCropMediaWithGemini', () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalFetch = global.fetch;

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalApiKey;
    }
    global.fetch = originalFetch;
  });

  it('rejects screenshots and non-matching photos when GEMINI_API_KEY is not set', async () => {
    delete process.env.GEMINI_API_KEY;

    const screenshotResult = await verifyCropMediaWithGemini({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaType: 'PHOTO',
      mediaFileName: 'Screenshot 2026-11-16.png',
      mediaVisualStats: JSON.stringify({
        flatUiRatio: 0.62,
        darkUiRatio: 0.55,
        redChilliRatio: 0.01,
        onionPurpleRatio: 0.01,
        yellowDalRatio: 0.01,
        greenFoliageRatio: 0.02,
        blueGrayRatio: 0.4,
      }),
    });

    expect(screenshotResult.isApproved).toBe(false);
    expect(screenshotResult.rejectionReason).toBeDefined();

    const wrongCropResult = await verifyCropMediaWithGemini({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaType: 'PHOTO',
      mediaFileName: 'random_photo.jpg',
      mediaVisualStats: JSON.stringify({
        flatUiRatio: 0.08,
        darkUiRatio: 0.05,
        redChilliRatio: 0.02,
        onionPurpleRatio: 0.01,
        yellowDalRatio: 0.55,
        greenFoliageRatio: 0.05,
        blueGrayRatio: 0.1,
      }),
    });

    expect(wrongCropResult.isApproved).toBe(false);
    expect(wrongCropResult.detectedItem).toContain('Yellow Pulses');
  });

  it('approves matching crop photos via CV pixel inspector when GEMINI_API_KEY is not set', async () => {
    delete process.env.GEMINI_API_KEY;

    const validChilli = await verifyCropMediaWithGemini({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaType: 'VIDEO_AND_PHOTO',
      mediaFileName: 'byadgi-harvest.jpg',
      mediaVisualStats: JSON.stringify({
        flatUiRatio: 0.05,
        darkUiRatio: 0.08,
        redChilliRatio: 0.58,
        onionPurpleRatio: 0.04,
        yellowDalRatio: 0.02,
        greenFoliageRatio: 0.06,
        blueGrayRatio: 0.03,
      }),
    });

    expect(validChilli.isApproved).toBe(true);
    expect(validChilli.provider).toBe('cv-pixel-inspector');
    expect(validChilli.recommendedType).toBe('VIDEO');
    expect(validChilli.confidenceScore).toBeGreaterThanOrEqual(90);
  });

  it('calls Gemini Interactions API (gemini-4-hydrogen) with structured JSON schema when GEMINI_API_KEY is configured', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  isApproved: true,
                  detectedItem: 'Byadgi Dry Red Chilli Pods',
                  explanationParagraph:
                    'This photo passes verification because it clearly shows raw harvested Byadgi Dry Red Chilli pods with uniform deep-red colour and clean grading. No rot, foreign matter, or moisture damage is visible.',
                  confidenceScore: 98,
                  recommendedType: 'VIDEO',
                }),
              },
            ],
          },
        ],
      }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await verifyCropMediaWithGemini({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaType: 'VIDEO_AND_PHOTO',
      mediaBase64: 'data:image/jpeg;base64,aGVsbG8=',
      mediaMimeType: 'image/jpeg',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.isApproved).toBe(true);
    expect(result.provider).toBe('gemini-4-hydrogen');
    expect(result.confidenceScore).toBe(98);
    expect(result.aiQualitySummary).toContain(
      'This photo passes verification because it clearly shows raw harvested Byadgi Dry Red Chilli pods',
    );
  });

  it('rejects a pizza or dark restaurant table photo with a clear explanation paragraph', async () => {
    delete process.env.GEMINI_API_KEY;

    const pizzaResult = await verifyCropMediaWithGemini({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaType: 'PHOTO',
      mediaFileName: 'IMG_20261116.jpg',
      mediaVisualStats: JSON.stringify({
        flatUiRatio: 0.111,
        darkUiRatio: 0.355,
        redChilliRatio: 0.169,
        onionPurpleRatio: 0.031,
        yellowDalRatio: 0.052,
        greenFoliageRatio: 0,
        blueGrayRatio: 0.05,
        skinToneRatio: 0.026,
      }),
    });

    expect(pizzaResult.isApproved).toBe(false);
    expect(pizzaResult.detectedItem).toContain('Prepared Food Dish');
    expect(pizzaResult.rejectionReason).toContain('fails verification');
  });
});
