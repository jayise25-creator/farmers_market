import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthCryptoService } from './auth-crypto.service';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PermissionsGuard } from './permissions.guard';
import { SecurityAuditService } from './security-audit.service';
import { OTP_DELIVERY_PORT, OtpDeliveryPort } from './otp-delivery.port';
import {
  ConsoleDevOtpDeliveryAdapter,
  EmailOtpDeliveryService,
  Fast2SmsAndWhatsAppOtpDeliveryAdapter,
  TestOtpCaptureAdapter,
  UnconfiguredOtpDeliveryAdapter,
} from './otp-delivery.adapters';

export function selectOtpDeliveryAdapter(
  test: TestOtpCaptureAdapter,
  consoleDev: ConsoleDevOtpDeliveryAdapter,
  live: OtpDeliveryPort,
  env: NodeJS.ProcessEnv = process.env,
) {
  if (env.NODE_ENV === 'production') {
    return live;
  }
  if (env.FAST2SMS_API_KEY && env.FAST2SMS_API_KEY.trim().length > 0 && env.NODE_ENV !== 'test') {
    return live;
  }
  if (env.ENABLE_DEV_OTP_CONSOLE === 'true') {
    return consoleDev;
  }
  if (env.NODE_ENV === 'test') {
    return test;
  }
  return live;
}

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthCryptoService,
    AuthGuard,
    PermissionsGuard,
    SecurityAuditService,
    TestOtpCaptureAdapter,
    ConsoleDevOtpDeliveryAdapter,
    UnconfiguredOtpDeliveryAdapter,
    Fast2SmsAndWhatsAppOtpDeliveryAdapter,
    EmailOtpDeliveryService,
    {
      provide: OTP_DELIVERY_PORT,
      useFactory: (
        test: TestOtpCaptureAdapter,
        consoleDev: ConsoleDevOtpDeliveryAdapter,
        unconfigured: UnconfiguredOtpDeliveryAdapter,
        smsOrWa: Fast2SmsAndWhatsAppOtpDeliveryAdapter,
      ) => {
        const hasRealProvider =
          Boolean((process.env.FAST2SMS_API_KEY ?? '').trim()) ||
          Boolean(
            (process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim() &&
              (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim(),
          );
        return selectOtpDeliveryAdapter(
          test,
          consoleDev,
          hasRealProvider ? smsOrWa : unconfigured,
        );
      },
      inject: [
        TestOtpCaptureAdapter,
        ConsoleDevOtpDeliveryAdapter,
        UnconfiguredOtpDeliveryAdapter,
        Fast2SmsAndWhatsAppOtpDeliveryAdapter,
      ],
    },
  ],
  exports: [
    AuthService,
    AuthCryptoService,
    AuthGuard,
    PermissionsGuard,
    SecurityAuditService,
    TestOtpCaptureAdapter,
    ConsoleDevOtpDeliveryAdapter,
    Fast2SmsAndWhatsAppOtpDeliveryAdapter,
    EmailOtpDeliveryService,
  ],
})
export class AuthModule {}
