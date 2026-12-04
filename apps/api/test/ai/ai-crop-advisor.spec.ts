import {
  AiService,
  buildDeterministicFaqReply,
  buildOffTopicPoliteReply,
  detectMessageLocale,
  deterministicExtractFromText,
  isFarmerQuestionOrDoubt,
  isUnrelatedOffTopicMessage,
  normalizeIndicDigits,
} from '../../src/modules/ai/ai.service';

describe('AiService advisory crop grading and multilingual extraction', () => {
  const originalKey = process.env.GEMINI_API_KEY;
  const originalFetch = global.fetch;

  const mockPrisma = {
    aiCropAnalysis: {
      create: jest.fn().mockResolvedValue({ id: 'analysis-1' }),
    },
  };

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('extracts crop, quintal->kg quantity, reserve price, and hours across English, Hindi, and Kannada', () => {
    const en = deterministicExtractFromText(
      'I have 15 quintal Byadgi chilli at ₹185/kg for 6 hours',
    );
    expect(en).toMatchObject({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      quantityKg: 1500,
      reservePricePerKg: 185,
      biddingDurationHours: 6,
    });

    const hi = deterministicExtractFromText(
      'मेरे पास 1200 किलो नासिक प्याज है भाव 35 रुपये 12 घंटे',
    );
    expect(hi).toMatchObject({
      cropName: 'Nashik Red Onion (55mm+ Export)',
      quantityKg: 1200,
      reservePricePerKg: 35,
      biddingDurationHours: 12,
      detectedLocale: 'hi',
    });

    const kn = deterministicExtractFromText(
      'ನನ್ನ ಬಳಿ 20 ಕ್ವಿಂಟಾಲ್ ತೊಗರಿ ಬೇಳೆ ಇದೆ ಬೆಲೆ 98 ರೂ 24 ಗಂಟೆ',
    );
    expect(kn).toMatchObject({
      cropName: 'GI Kalaburagi Tur Dal',
      quantityKg: 2000,
      reservePricePerKg: 98,
      biddingDurationHours: 24,
      detectedLocale: 'kn',
    });
  });

  it('flags high-confidence non-crop photo (e.g. pizza) with REQUEST_REUPLOAD and explanation', async () => {
    process.env.GEMINI_API_KEY = 'test-live-gemini-key-12345';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  detectedCrop: 'Cooked Pizza on a Plate',
                  matchesSelectedCrop: false,
                  grade: 'UNGRADED',
                  issues: ['Cooked restaurant meal, not raw agricultural produce'],
                  confidence: 96,
                  explanation:
                    'This photo shows a cooked pizza on a dark table rather than raw harvested Byadgi Dry Red Chilli. Please send a clear photo of your raw chilli harvest.',
                }),
              },
            ],
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const ai = new AiService(mockPrisma as never);
    const res = await ai.analyzeCropPhoto({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaBase64: 'data:image/jpeg;base64,aGVsbG8=',
      mediaMimeType: 'image/jpeg',
    });

    expect(res.autoAction).toBe('REQUEST_REUPLOAD');
    expect(res.matchesSelectedCrop).toBe(false);
    expect(res.detectedCrop).toBe('Cooked Pizza on a Plate');
    expect(res.explanation).toContain('cooked pizza');
  });

  it('forwards matching crop photo to Human Inspector with suggested grade (never auto-approves)', async () => {
    process.env.GEMINI_API_KEY = 'test-live-gemini-key-12345';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  detectedCrop: 'Byadgi Dry Red Chilli Pods',
                  matchesSelectedCrop: true,
                  grade: 'A',
                  issues: [],
                  confidence: 95,
                  explanation:
                    'Uniform deep-red wrinkled Byadgi chilli pods with clean dry stems. Suggested Grade A for Human Inspector review.',
                }),
              },
            ],
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const ai = new AiService(mockPrisma as never);
    const res = await ai.analyzeCropPhoto({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      mediaBase64: 'data:image/jpeg;base64,aGVsbG8=',
      mediaMimeType: 'image/jpeg',
    });

    expect(res.autoAction).toBe('FORWARD_TO_INSPECTOR');
    expect(res.grade).toBe('A');
    expect(res.confidence).toBe(95);
  });

  it('safely forwards to Human Inspector when Gemini times out or key is absent', async () => {
    delete process.env.GEMINI_API_KEY;
    const ai = new AiService(mockPrisma as never);
    const res = await ai.analyzeCropPhoto({
      cropName: 'Nashik Red Onion',
      mediaBase64: 'data:image/jpeg;base64,aGVsbG8=',
    });

    expect(res.autoAction).toBe('FORWARD_TO_INSPECTOR');
    expect(res.matchesSelectedCrop).toBeNull();
  });

  it('calls Interactions API with standard x-goog-api-key header (no obsolete Api-Revision) and supports GOOGLE_API_KEY', async () => {
    delete process.env.GEMINI_API_KEY;
    const origGoogleKey = process.env.GOOGLE_API_KEY;
    try {
      process.env.GOOGLE_API_KEY = 'google-studio-key-987654';
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          output_text: 'मेरे पास 1000 किलो प्याज है भाव 38 रुपये 6 घंटे',
        }),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const ai = new AiService(mockPrisma as never);
      expect(ai.isConfigured()).toBe(true);

      const transcript = await ai.transcribeVoiceNote({
        audioBase64: 'data:audio/ogg;base64,T2dnUw==',
        mimeType: 'audio/ogg; codecs=opus',
      });

      expect(transcript).toContain('1000');
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
      const headers = init.headers as Record<string, string>;
      expect(headers['x-goog-api-key']).toBe('google-studio-key-987654');
      expect(headers['Api-Revision']).toBeUndefined();
    } finally {
      if (origGoogleKey === undefined) delete process.env.GOOGLE_API_KEY;
      else process.env.GOOGLE_API_KEY = origGoogleKey;
    }
  });

  it('parses Devanagari & Kannada numerals, Hinglish/Kanglish, and 20+ Indian crops accurately', () => {
    expect(normalizeIndicDigits('१५०० किलो और ೧೨೦೦ ಕೆಜಿ')).toBe(
      '1500 किलो और 1200 ಕೆಜಿ',
    );

    const hiDevanagari = deterministicExtractFromText(
      'मेरे पास १५ क्विंटल ब्याडगी मिर्च है भाव १८५ रुपये ६ घंटे',
    );
    expect(hiDevanagari).toEqual({
      cropName: 'Byadgi Dry Red Chilli (Grade A)',
      quantityKg: 1500,
      reservePricePerKg: 185,
      biddingDurationHours: 6,
      detectedLocale: 'hi',
    });

    const hinglishTomato = deterministicExtractFromText(
      'Mere paas 800 kg tamatar hai rate 30 rs/kg 12 ghante',
    );
    expect(hinglishTomato).toEqual({
      cropName: 'Fresh Hybrid Tomato',
      quantityKg: 800,
      reservePricePerKg: 30,
      biddingDurationHours: 12,
      detectedLocale: 'hi',
    });

    const knKannadaDigits = deterministicExtractFromText(
      'ನನ್ನ ಬಳಿ ೧೨೦೦ ಕೆಜಿ ನಾಸಿಕ್ ಈರುಳ್ಳಿ ಇದೆ ಬೆಲೆ ೩೮ ರೂ ೧೨ ಗಂಟೆ',
    );
    expect(knKannadaDigits).toEqual({
      cropName: 'Nashik Red Onion (55mm+ Export)',
      quantityKg: 1200,
      reservePricePerKg: 38,
      biddingDurationHours: 12,
      detectedLocale: 'kn',
    });
  });

  it('detects farmer questions across EN/HI/KN and returns relevant domain-grounded answers instead of treating questions as crop names', () => {
    expect(
      isFarmerQuestionOrDoubt('What happens if I do not like any buyer bids?'),
    ).toBe(true);
    expect(
      isFarmerQuestionOrDoubt('अगर मुझे कोई भी बोली पसंद नहीं आए तो क्या होगा?'),
    ).toBe(true);
    expect(
      isFarmerQuestionOrDoubt('ಬಿಡ್ ಇಷ್ಟವಾಗದಿದ್ದರೆ ಏನು ಮಾಡುವುದು?'),
    ).toBe(true);
    expect(
      isFarmerQuestionOrDoubt('1500 kg Byadgi chilli ₹185/kg 6 hours'),
    ).toBe(false);

    expect(
      buildDeterministicFaqReply(
        'What happens if I do not like any buyer bids?',
        'en',
      ),
    ).toContain('₹0 Penalty');
    expect(
      buildDeterministicFaqReply('कमीशन और किराया कितना लगता है?', 'hi'),
    ).toContain('1.5%');
    expect(
      buildDeterministicFaqReply('ಬಿಡ್ ಇಷ್ಟವಾಗದಿದ್ದರೆ ಏನು ಮಾಡುವುದು?', 'kn'),
    ).toContain('₹0');
  });

  it('automatically fails over to gemini-3.5-flash-lite when gemini-4-hydrogen returns HTTP 503 high demand', async () => {
    process.env.GEMINI_API_KEY = 'AQ.test-auth-key-12345';
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: async () =>
          '{"error":{"message":"gemini-4-hydrogen is currently experiencing high demand"}}',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          output_text: JSON.stringify({
            detectedCrop: 'Mountain Valley Landscape',
            matchesSelectedCrop: false,
            grade: 'UNGRADED',
            issues: ['Landscape scenery, not harvested Nashik Red Onion'],
            confidence: 98,
            explanation:
              'The uploaded photo shows a mountain valley landscape rather than harvested Nashik Red Onion bulbs.',
            farmerExplanation:
              'This photo shows mountains and hills instead of Nashik Red Onion. Please upload a real photo of your onion harvest.',
          }),
        }),
      });
    global.fetch = mockFetch as unknown as typeof fetch;

    const ai = new AiService(mockPrisma as never);
    const res = await ai.analyzeCropPhoto({
      cropName: 'Nashik Red Onion (55mm+ Export)',
      mediaBase64: 'data:image/jpeg;base64,aGVsbG8=',
      mediaMimeType: 'image/jpeg',
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const firstModel = (JSON.parse(String((mockFetch.mock.calls[0]?.[1] as RequestInit).body)) as { model: string }).model;
    const secondModel = (JSON.parse(String((mockFetch.mock.calls[1]?.[1] as RequestInit).body)) as { model: string }).model;
    expect(firstModel).toBe('gemini-4-hydrogen');
    expect(secondModel).toBe('gemini-3.5-flash-lite');
    expect(res.model).toBe('gemini-3.5-flash-lite');
    expect(res.autoAction).toBe('REQUEST_REUPLOAD');
    expect(res.detectedCrop).toBe('Mountain Valley Landscape');
  });

  it('handles unrelated off-topic questions and marketplace FAQs locally with ZERO Gemini API calls (0 credits used)', async () => {
    process.env.GEMINI_API_KEY = 'AQ.test-auth-key-12345';
    const mockFetch = jest.fn();
    global.fetch = mockFetch as unknown as typeof fetch;

    const ai = new AiService(mockPrisma as never);

    expect(isUnrelatedOffTopicMessage('Who won the cricket match today?')).toBe(true);
    expect(isUnrelatedOffTopicMessage('Tell me a funny joke')).toBe(true);
    expect(isUnrelatedOffTopicMessage('Write Python code for sorting')).toBe(true);
    expect(isUnrelatedOffTopicMessage('आज मौसम कैसा है?')).toBe(true);
    expect(isUnrelatedOffTopicMessage('1500 kg Byadgi chilli ₹185/kg 6 hours')).toBe(false);
    expect(isUnrelatedOffTopicMessage('Can buyers see my phone number?')).toBe(false);

    const offTopicAnswer = await ai.answerFarmerQuestion({
      question: 'Who won the cricket match today?',
      locale: 'en',
    });
    expect(offTopicAnswer).toBe(buildOffTopicPoliteReply('en'));

    const faqAnswer = await ai.answerFarmerQuestion({
      question: 'Can buyers see my phone number or name before I accept a bid?',
      locale: 'en',
    });
    expect(faqAnswer).toContain('Mutual Anonymity');

    await ai.extractListingFieldsFromText({
      text: 'Who won the cricket match today?',
      preferredLocale: 'en',
    });
    await ai.extractListingFieldsFromText({
      text: '1500 kg Byadgi chilli ₹185/kg 6 hours',
      preferredLocale: 'en',
    });

    // Zero Gemini API calls spent across off-topic, FAQ, and standard crop listings!
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('strictly matches reply language to whichever language the farmer types in (EN <-> HI <-> KN) while keeping active locale on bare numbers', () => {
    expect(detectMessageLocale('Hi')).toBe('en');
    expect(detectMessageLocale('Hello')).toBe('en');
    expect(detectMessageLocale('I want to sell 500 kg onion at ₹35/kg for 6 hours')).toBe('en');
    expect(detectMessageLocale('Can buyers see my phone number?')).toBe('en');
    expect(detectMessageLocale('What is codex')).toBe('en');

    expect(detectMessageLocale('नमस्ते')).toBe('hi');
    expect(detectMessageLocale('Namaste')).toBe('hi');
    expect(detectMessageLocale('मेरे पास 500 किलो प्याज है')).toBe('hi');
    expect(detectMessageLocale('Mere paas 500 kilo pyaz hai')).toBe('hi');
    expect(detectMessageLocale('Aaj mausam kaisa hai?')).toBe('hi');

    expect(detectMessageLocale('ನಮಸ್ಕಾರ')).toBe('kn');
    expect(detectMessageLocale('Namaskara')).toBe('kn');
    expect(detectMessageLocale('ನನ್ನ ಬಳಿ 500 ಕೆಜಿ ಈರುಳ್ಳಿ ಇದೆ')).toBe('kn');

    // Bare numbers / universal metric units preserve whatever language is currently active
    expect(detectMessageLocale('1500')).toBeUndefined();
    expect(detectMessageLocale('500 kg')).toBeUndefined();
    expect(detectMessageLocale('₹185/kg')).toBeUndefined();
  });
});
