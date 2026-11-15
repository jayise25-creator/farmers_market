import { ServiceUnavailableException } from '@nestjs/common';
import { selectOtpDeliveryAdapter } from '../../src/modules/auth/auth.module';
import {
  ConsoleDevOtpDeliveryAdapter,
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
});
