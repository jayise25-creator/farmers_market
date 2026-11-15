import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { OtpDeliveryPort } from './otp-delivery.port';

@Injectable()
export class UnconfiguredOtpDeliveryAdapter implements OtpDeliveryPort {
  async deliver(): Promise<void> {
    throw new ServiceUnavailableException('OTP delivery is not configured.');
  }
}

@Injectable()
export class TestOtpCaptureAdapter implements OtpDeliveryPort {
  private readonly messages = new Map<string, string>();
  async deliver(input: { phoneNumber: string; code: string; challengeId: string }): Promise<void> {
    this.messages.set(input.challengeId, input.code);
  }
  take(challengeId: string): string | undefined {
    const code = this.messages.get(challengeId);
    this.messages.delete(challengeId);
    return code;
  }
  peek(challengeId: string): string | undefined {
    return this.messages.get(challengeId);
  }
}

@Injectable()
export class ConsoleDevOtpDeliveryAdapter implements OtpDeliveryPort {
  private readonly logger = new Logger(ConsoleDevOtpDeliveryAdapter.name);
  private readonly testMessages = new Map<string, string>();

  async deliver(input: { phoneNumber: string; code: string; challengeId: string }): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Console OTP delivery is disabled in production.');
    }
    this.logger.log(`[DEV OTP] challengeId=${input.challengeId} phoneLast4=${input.phoneNumber.slice(-4)} code=${input.code}`);
    if (process.env.NODE_ENV === 'test') {
      this.testMessages.set(input.challengeId, input.code);
    }
  }

  takeTestCode(challengeId: string): string | undefined {
    if (process.env.NODE_ENV !== 'test') {
      return undefined;
    }
    const code = this.testMessages.get(challengeId);
    this.testMessages.delete(challengeId);
    return code;
  }

  peekTestCode(challengeId: string): string | undefined {
    return process.env.NODE_ENV === 'test' ? this.testMessages.get(challengeId) : undefined;
  }
}
