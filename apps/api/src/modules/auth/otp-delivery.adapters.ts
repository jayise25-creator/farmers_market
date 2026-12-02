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
  private readonly pilotMessages = new Map<string, { code: string; expiresAt: number }>();

  async deliver(input: { phoneNumber: string; code: string; challengeId: string }): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Console OTP delivery is disabled in production.');
    }
    this.logger.log(`[DEV OTP] challengeId=${input.challengeId} phoneLast4=${input.phoneNumber.slice(-4)} code=${input.code}`);
    if (process.env.NODE_ENV === 'test') {
      this.testMessages.set(input.challengeId, input.code);
    }
    if (process.env.ENABLE_PILOT_OTP === 'true') {
      this.pilotMessages.set(input.challengeId, {
        code: input.code,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
    }
  }

  peekPilotCode(challengeId: string): string | undefined {
    if (process.env.ENABLE_PILOT_OTP !== 'true') return undefined;
    const entry = this.pilotMessages.get(challengeId);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.pilotMessages.delete(challengeId);
      return undefined;
    }
    return entry.code;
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

@Injectable()
export class WhatsAppAndPilotOtpDeliveryAdapter implements OtpDeliveryPort {
  private readonly logger = new Logger(WhatsAppAndPilotOtpDeliveryAdapter.name);
  private readonly pilotMessages = new Map<string, { code: string; expiresAt: number }>();

  async deliver(input: { phoneNumber: string; code: string; challengeId: string }): Promise<void> {
    const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim();
    const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
    const pilotEnabled = process.env.ENABLE_PILOT_OTP === 'true';

    if (!accessToken && !phoneNumberId && !pilotEnabled) {
      throw new ServiceUnavailableException('OTP delivery is not configured.');
    }

    if (pilotEnabled) {
      this.pilotMessages.set(input.challengeId, {
        code: input.code,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
    }

    if (accessToken && phoneNumberId) {
      const version = (process.env.WHATSAPP_GRAPH_VERSION ?? 'v21.0').trim();
      const toDigits = input.phoneNumber.replace(/[^\d]/g, '');
      const templateName = (process.env.WHATSAPP_OTP_TEMPLATE_NAME ?? '').trim();
      const payload = templateName
        ? {
            messaging_product: 'whatsapp',
            to: toDigits,
            type: 'template',
            template: {
              name: templateName,
              language: { code: 'en' },
              components: [
                {
                  type: 'body',
                  parameters: [{ type: 'text', text: input.code }],
                },
              ],
            },
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toDigits,
            type: 'text',
            text: {
              preview_url: false,
              body: `🔐 *Krishi Saathi Verification Code:* *${input.code}*\nValid for 10 minutes. Never share this OTP with anyone.`,
            },
          };

      try {
        const res = await fetch(
          `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          },
        );
        if (!res.ok && !pilotEnabled) {
          throw new ServiceUnavailableException('WhatsApp OTP delivery failed.');
        }
      } catch (err) {
        this.logger.warn(
          `WhatsApp OTP send warning for phoneLast4=${input.phoneNumber.slice(-4)}: ${
            err instanceof Error ? err.message : 'network error'
          }`,
        );
        if (!pilotEnabled) {
          throw new ServiceUnavailableException('WhatsApp OTP delivery failed.');
        }
      }
    }
  }

  peekPilotCode(challengeId: string): string | undefined {
    if (process.env.ENABLE_PILOT_OTP !== 'true') return undefined;
    const entry = this.pilotMessages.get(challengeId);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.pilotMessages.delete(challengeId);
      return undefined;
    }
    return entry.code;
  }
}
