import { ServiceUnavailableException } from '@nestjs/common';
import { selectOtpDeliveryAdapter } from '../../src/modules/auth/auth.module';
import {
  ConsoleDevOtpDeliveryAdapter,
  extractIndianMobile10Digits,
  Fast2SmsAndWhatsAppOtpDeliveryAdapter,
  TestOtpCaptureAdapter,
  UnconfiguredOtpDeliveryAdapter,
} from '../../src/modules/auth/otp-delivery.adapters';

describe('OTP delivery adapter selection and ConsoleDevOtpDeliveryAdapter', () => {
  const testAdapter = new TestOtpCaptureAdapter();
  const consoleAdapter = new ConsoleDevOtpDeliveryAdapter();
  const liveAdapter = new UnconfiguredOtpDeliveryAdapter();

  it('always selects UnconfiguredOtpDeliveryAdapter in production even if ENABLE_DEV_OTP_CONSOLE is true', () => {
    const selected = selectOtpDeliveryAdapter(testAdapter, consoleAdapter, liveAdapter, {
      NODE_ENV: 'production',
      ENABLE_DEV_OTP_CONSOLE: 'true',
    });
    expect(selected).toBe(liveAdapter);
  });

  it('selects ConsoleDevOtpDeliveryAdapter when non-production and ENABLE_DEV_OTP_CONSOLE=true', () => {
    const selected = selectOtpDeliveryAdapter(testAdapter, consoleAdapter, liveAdapter, {
      NODE_ENV: 'development',
      ENABLE_DEV_OTP_CONSOLE: 'true',
    });
    expect(selected).toBe(consoleAdapter);
  });

  it('selects UnconfiguredOtpDeliveryAdapter in development when ENABLE_DEV_OTP_CONSOLE is not true', () => {
    const selected = selectOtpDeliveryAdapter(testAdapter, consoleAdapter, liveAdapter, {
      NODE_ENV: 'development',
    });
    expect(selected).toBe(liveAdapter);
  });

  it('selects TestOtpCaptureAdapter in test when ENABLE_DEV_OTP_CONSOLE is not true', () => {
    const selected = selectOtpDeliveryAdapter(testAdapter, consoleAdapter, liveAdapter, {
      NODE_ENV: 'test',
    });
    expect(selected).toBe(testAdapter);
  });

  it('exposes test-only inspection hook only when NODE_ENV=test and rejects in production', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'test';
      await consoleAdapter.deliver({ phoneNumber: '+919800000001', code: '123456', challengeId: 'ch-1' });
      expect(consoleAdapter.takeTestCode('ch-1')).toBe('123456');
      expect(consoleAdapter.takeTestCode('ch-1')).toBeUndefined();

      process.env.NODE_ENV = 'development';
      await consoleAdapter.deliver({ phoneNumber: '+919800000001', code: '654321', challengeId: 'ch-2' });
      expect(consoleAdapter.takeTestCode('ch-2')).toBeUndefined();

      process.env.NODE_ENV = 'production';
      await expect(
        consoleAdapter.deliver({ phoneNumber: '+919800000001', code: '999999', challengeId: 'ch-3' }),
      ).rejects.toThrow(ServiceUnavailableException);
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it('delivers unique OTP via Fast2SMS bulkV2 with bare Authorization header and 10-digit Indian mobile', async () => {
    const origKey = process.env.FAST2SMS_API_KEY;
    const origFetch = global.fetch;
    try {
      process.env.FAST2SMS_API_KEY = 'fast2sms-test-api-key';
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ return: true, request_id: 'req-123' }),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      expect(extractIndianMobile10Digits('+918260689877')).toBe('8260689877');

      const adapter = new Fast2SmsAndWhatsAppOtpDeliveryAdapter();
      await adapter.deliver({
        phoneNumber: '+918260689877',
        code: '741852',
        challengeId: 'ch-fast2sms-1',
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://www.fast2sms.com/dev/bulkV2');
      expect((init.headers as Record<string, string>).Authorization).toBe(
        'fast2sms-test-api-key',
      );
      const parsedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      expect(parsedBody).toMatchObject({
        route: 'q',
        numbers: '8260689877',
      });
      expect(String(parsedBody.message)).toContain('741852');
    } finally {
      if (origKey === undefined) delete process.env.FAST2SMS_API_KEY;
      else process.env.FAST2SMS_API_KEY = origKey;
      global.fetch = origFetch;
    }
  });

  it('rejects with ServiceUnavailableException when neither FAST2SMS_API_KEY nor WhatsApp is configured', async () => {
    const origKey = process.env.FAST2SMS_API_KEY;
    const origWa = process.env.WHATSAPP_ACCESS_TOKEN;
    try {
      delete process.env.FAST2SMS_API_KEY;
      delete process.env.WHATSAPP_ACCESS_TOKEN;
      const adapter = new Fast2SmsAndWhatsAppOtpDeliveryAdapter();
      await expect(
        adapter.deliver({
          phoneNumber: '+918260689877',
          code: '123456',
          challengeId: 'ch-missing',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    } finally {
      if (origKey !== undefined) process.env.FAST2SMS_API_KEY = origKey;
      if (origWa !== undefined) process.env.WHATSAPP_ACCESS_TOKEN = origWa;
    }
  });
});
