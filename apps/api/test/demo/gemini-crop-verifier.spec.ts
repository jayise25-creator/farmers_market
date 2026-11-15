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

  it('uses deterministic rule-engine fallback when GEMINI_API_KEY is not set', async () => {
    delete process.env.GEMINI_API_KEY;

    const chilliResult = await verifyCropMediaWithGemini({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaType: 'VIDEO_AND_PHOTO',
    });

    expect(chilliResult.provider).toBe('rule-engine-fallback');
    expect(chilliResult.recommendedType).toBe('VIDEO');
    expect(chilliResult.confidenceScore).toBeGreaterThanOrEqual(90);

    const dalResult = await verifyCropMediaWithGemini({
      cropName: 'GI Kalaburagi Tur Dal',
      mediaType: 'PHOTO',
    });

    expect(dalResult.provider).toBe('rule-engine-fallback');
    expect(dalResult.recommendedType).toBe('PHOTO');
  });

  it('calls Gemini Interactions API (gemini-4-hydrogen) with structured JSON schema when GEMINI_API_KEY is configured', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        outputs: [
          {
            type: 'text',
            text: JSON.stringify({
              confidenceScore: 98,
              recommendedType: 'VIDEO',
              suitabilityNote:
                'A 20-second top-to-bottom crate video is ideal to verify uniform deep-red pod wrinkling and zero bottom moisture.',
              aiQualitySummary:
                'Export Grade A • Deep Red Wrinkled Pods • Estimated Moisture 10.2% • Blemish <0.4%',
            }),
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
    const [calledUrl, calledInit] = mockFetch.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
    );
    const parsedBody = JSON.parse(calledInit.body as string) as {
      model: string;
      input: Array<{ type: string; data?: string; mime_type?: string }>;
      response_format: { type: string; mime_type: string };
    };
    expect(parsedBody.model).toBe('gemini-4-hydrogen');
    expect(parsedBody.input[0]).toEqual({
      type: 'image',
      data: 'aGVsbG8=',
      mime_type: 'image/jpeg',
    });
    expect(parsedBody.response_format.mime_type).toBe('application/json');

    expect(result.provider).toBe('gemini-4-hydrogen');
    expect(result.confidenceScore).toBe(98);
    expect(result.recommendedType).toBe('VIDEO');
    expect(result.aiQualitySummary).toContain('Gemini Vision (gemini-4-hydrogen, 98% Confidence)');
  });
});
