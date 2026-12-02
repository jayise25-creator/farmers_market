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
  TestOtpCaptureAdapter,
  UnconfiguredOtpDeliveryAdapter,
  WhatsAppAndPilotOtpDeliveryAdapter,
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
    WhatsAppAndPilotOtpDeliveryAdapter,
    {
      provide: OTP_DELIVERY_PORT,
      useFactory: (
        test: TestOtpCaptureAdapter,
        consoleDev: ConsoleDevOtpDeliveryAdapter,
        unconfigured: UnconfiguredOtpDeliveryAdapter,
        waOrPilot: WhatsAppAndPilotOtpDeliveryAdapter,
      ) => {
        const hasLiveOrPilot =
          Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) ||
          process.env.ENABLE_PILOT_OTP === 'true';
        return selectOtpDeliveryAdapter(
          test,
          consoleDev,
          hasLiveOrPilot ? waOrPilot : unconfigured,
        );
      },
      inject: [
        TestOtpCaptureAdapter,
        ConsoleDevOtpDeliveryAdapter,
        UnconfiguredOtpDeliveryAdapter,
        WhatsAppAndPilotOtpDeliveryAdapter,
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
    WhatsAppAndPilotOtpDeliveryAdapter,
  ],
})
export class AuthModule {}
