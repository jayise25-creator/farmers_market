import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthCryptoService } from './auth-crypto.service';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PermissionsGuard } from './permissions.guard';
import { SecurityAuditService } from './security-audit.service';
import { OTP_DELIVERY_PORT } from './otp-delivery.port';
import { ConsoleDevOtpDeliveryAdapter, TestOtpCaptureAdapter, UnconfiguredOtpDeliveryAdapter } from './otp-delivery.adapters';

export function selectOtpDeliveryAdapter(
  test: TestOtpCaptureAdapter,
  consoleDev: ConsoleDevOtpDeliveryAdapter,
  live: UnconfiguredOtpDeliveryAdapter,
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
    {
      provide: OTP_DELIVERY_PORT,
      useFactory: (
        test: TestOtpCaptureAdapter,
        consoleDev: ConsoleDevOtpDeliveryAdapter,
        live: UnconfiguredOtpDeliveryAdapter,
      ) => selectOtpDeliveryAdapter(test, consoleDev, live),
      inject: [TestOtpCaptureAdapter, ConsoleDevOtpDeliveryAdapter, UnconfiguredOtpDeliveryAdapter],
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
  ],
})
export class AuthModule {}
