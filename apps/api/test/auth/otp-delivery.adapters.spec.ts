import { ServiceUnavailableException } from '@nestjs/common';
import { AppConfigService } from '../../src/config/app-config.service';
import { AuthCryptoService } from '../../src/modules/auth/auth-crypto.service';
import { selectOtpDeliveryAdapter } from '../../src/modules/auth/auth.module';
import {
  ConsoleDevOtpDeliveryAdapter,
  EmailOtpDeliveryService,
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

  it('delivers Email OTP via Brevo HTTPS API in production when BREVO_API_KEY and BREVO_SENDER_EMAIL are set', async () => {
    const origEnv = process.env.NODE_ENV;
    const origBrevoKey = process.env.BREVO_API_KEY;
    const origBrevoSender = process.env.BREVO_SENDER_EMAIL;
    const origResendKey = process.env.RESEND_API_KEY;
    const origFetch = global.fetch;
    try {
      process.env.NODE_ENV = 'production';
      process.env.BREVO_API_KEY = 'xkeysib-test-brevo-key';
      process.env.BREVO_SENDER_EMAIL = 'kisansetu@gmail.com';
      delete process.env.RESEND_API_KEY;

      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ messageId: '<msg-1@brevo>' }),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const service = new EmailOtpDeliveryService();
      await service.deliverEmailOtp({
        email: 'buyer@example.com',
        code: '839201',
        challengeId: 'ch-brevo-1',
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.brevo.com/v3/smtp/email');
      expect((init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test-brevo-key');
      const parsedBody = JSON.parse(String(init.body)) as {
        sender: { email: string };
        to: Array<{ email: string }>;
        subject: string;
        htmlContent: string;
      };
      expect(parsedBody.sender.email).toBe('kisansetu@gmail.com');
      expect(parsedBody.to).toEqual([{ email: 'buyer@example.com' }]);
      expect(parsedBody.subject).toContain('839201');
      expect(parsedBody.htmlContent).toContain('839201');
    } finally {
      process.env.NODE_ENV = origEnv;
      if (origBrevoKey === undefined) delete process.env.BREVO_API_KEY;
      else process.env.BREVO_API_KEY = origBrevoKey;
      if (origBrevoSender === undefined) delete process.env.BREVO_SENDER_EMAIL;
      else process.env.BREVO_SENDER_EMAIL = origBrevoSender;
      if (origResendKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = origResendKey;
      global.fetch = origFetch;
    }
  });

  it('delivers Email OTP via Resend HTTPS API in production when RESEND_API_KEY is set', async () => {
    const origEnv = process.env.NODE_ENV;
    const origBrevoKey = process.env.BREVO_API_KEY;
    const origResendKey = process.env.RESEND_API_KEY;
    const origFetch = global.fetch;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.BREVO_API_KEY;
      process.env.RESEND_API_KEY = 're_test_resend_key';

      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'email_123' }),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const service = new EmailOtpDeliveryService();
      await service.deliverEmailOtp({
        email: 'inspector@example.com',
        code: '592041',
        challengeId: 'ch-resend-1',
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.resend.com/emails');
      expect((init.headers as Record<string, string>).Authorization).toBe(
        'Bearer re_test_resend_key',
      );
      const parsedBody = JSON.parse(String(init.body)) as {
        to: string[];
        subject: string;
      };
      expect(parsedBody.to).toEqual(['inspector@example.com']);
      expect(parsedBody.subject).toContain('592041');
    } finally {
      process.env.NODE_ENV = origEnv;
      if (origBrevoKey === undefined) delete process.env.BREVO_API_KEY;
      else process.env.BREVO_API_KEY = origBrevoKey;
      if (origResendKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = origResendKey;
      global.fetch = origFetch;
    }
  });

  it('rejects Email OTP in production when neither BREVO_API_KEY nor RESEND_API_KEY is configured', async () => {
    const origEnv = process.env.NODE_ENV;
    const origBrevoKey = process.env.BREVO_API_KEY;
    const origResendKey = process.env.RESEND_API_KEY;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.BREVO_API_KEY;
      delete process.env.RESEND_API_KEY;

      const service = new EmailOtpDeliveryService();
      await expect(
        service.deliverEmailOtp({
          email: 'user@example.com',
          code: '123456',
          challengeId: 'ch-unconfigured-email',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    } finally {
      process.env.NODE_ENV = origEnv;
      if (origBrevoKey !== undefined) process.env.BREVO_API_KEY = origBrevoKey;
      if (origResendKey !== undefined) process.env.RESEND_API_KEY = origResendKey;
    }
  });

  it('normalizes email addresses and derives deterministic E.164 synthetic phone numbers', () => {
    const mockConfig = {
      authPepper: 'test-pepper-secret-0123456789abcdef',
    } as unknown as AppConfigService;
    const crypto = new AuthCryptoService(mockConfig);

    expect(crypto.normalizeEmail('  Buyer.One@Example.COM ')).toBe('buyer.one@example.com');
    expect(() => crypto.normalizeEmail('invalid-email')).toThrow();

    const hashA = crypto.emailHash('Buyer.One@Example.com');
    const hashB = crypto.emailHash('buyer.one@example.com');
    expect(hashA).toBe(hashB);

    const synthPhone = crypto.syntheticPhoneForEmail('buyer.one@example.com');
    expect(synthPhone).toMatch(/^\+999\d{10}$/);
    expect(crypto.syntheticPhoneForEmail('BUYER.ONE@example.com')).toBe(synthPhone);
  });

  it('auto-discovers active Brevo sender email from /v3/senders when BREVO_SENDER_EMAIL is omitted', async () => {
    const origEnv = process.env.NODE_ENV;
    const origBrevoKey = process.env.BREVO_API_KEY;
    const origBrevoSender = process.env.BREVO_SENDER_EMAIL;
    const origFetch = global.fetch;
    try {
      process.env.NODE_ENV = 'production';
      process.env.BREVO_API_KEY = 'xkeysib-auto-sender-key';
      delete process.env.BREVO_SENDER_EMAIL;

      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            senders: [{ id: 1, name: 'Jay', email: 'jaybubna@gmail.com', active: true }],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ messageId: '<msg-auto@brevo>' }),
        });
      global.fetch = mockFetch as unknown as typeof fetch;

      const service = new EmailOtpDeliveryService();
      await service.deliverEmailOtp({
        email: 'jaybubna@gmail.com',
        code: '618294',
        challengeId: 'ch-brevo-auto-1',
      });

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[0]?.[0]).toBe('https://api.brevo.com/v3/senders');
      expect(mockFetch.mock.calls[1]?.[0]).toBe('https://api.brevo.com/v3/smtp/email');
      const sendBody = JSON.parse(String((mockFetch.mock.calls[1]?.[1] as RequestInit).body)) as {
        sender: { email: string };
      };
      expect(sendBody.sender.email).toBe('jaybubna@gmail.com');
    } finally {
      process.env.NODE_ENV = origEnv;
      if (origBrevoKey === undefined) delete process.env.BREVO_API_KEY;
      else process.env.BREVO_API_KEY = origBrevoKey;
      if (origBrevoSender === undefined) delete process.env.BREVO_SENDER_EMAIL;
      else process.env.BREVO_SENDER_EMAIL = origBrevoSender;
      global.fetch = origFetch;
    }
  });
});
