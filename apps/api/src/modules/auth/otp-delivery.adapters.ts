import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { OtpDeliveryPort } from './otp-delivery.port';

@Injectable()
export class UnconfiguredOtpDeliveryAdapter implements OtpDeliveryPort {
  async deliver(): Promise<void> {
    throw new ServiceUnavailableException(
      'SMS OTP delivery is not configured. Please set FAST2SMS_API_KEY in server environment variables.',
    );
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
    this.logger.log(
      `[DEV OTP] challengeId=${input.challengeId} phoneLast4=${input.phoneNumber.slice(-4)} code=${input.code}`,
    );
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

/**
 * Extracts a 10-digit Indian mobile number from E.164 (`+918260689877` -> `8260689877`).
 */
export function extractIndianMobile10Digits(phoneNumber: string): string {
  const digits = phoneNumber.replace(/[^\d]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 10) {
    return digits;
  }
  return digits;
}

@Injectable()
export class Fast2SmsAndWhatsAppOtpDeliveryAdapter implements OtpDeliveryPort {
  private readonly logger = new Logger(Fast2SmsAndWhatsAppOtpDeliveryAdapter.name);

  async deliver(input: { phoneNumber: string; code: string; challengeId: string }): Promise<void> {
    const fast2SmsKey = (process.env.FAST2SMS_API_KEY ?? '').trim();
    const waAccessToken = (process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim();
    const waPhoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();

    if (!fast2SmsKey && !(waAccessToken && waPhoneNumberId)) {
      throw new ServiceUnavailableException(
        'OTP delivery is not configured. Add FAST2SMS_API_KEY in Railway Variables to send real SMS OTPs.',
      );
    }

    let delivered = false;
    let lastProviderError = '';

    // 1. Primary: Real SMS via Fast2SMS bulkV2 API
    if (fast2SmsKey) {
      const mobile10 = extractIndianMobile10Digits(input.phoneNumber);
      const route = ((process.env.FAST2SMS_ROUTE ?? '').trim() || 'q').toLowerCase();

      const bodyPayload: Record<string, unknown> =
        route === 'otp'
          ? {
              route: 'otp',
              variables_values: input.code,
              numbers: mobile10,
            }
          : route === 'dlt'
            ? {
                route: 'dlt',
                sender_id: (process.env.FAST2SMS_DLT_SENDER_ID ?? '').trim(),
                message: (process.env.FAST2SMS_DLT_TEMPLATE_ID ?? '').trim(),
                variables_values: input.code,
                numbers: mobile10,
              }
            : {
                route: 'q',
                message: `Your Krishi Saathi login OTP is ${input.code}. Valid for 10 minutes. Do not share this code with anyone.`,
                numbers: mobile10,
              };

      try {
        const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: {
            // Fast2SMS requires the bare API key in Authorization (NO "Bearer " prefix)
            Authorization: fast2SmsKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(bodyPayload),
        });

        const data = (await res.json().catch(() => ({}))) as {
          return?: boolean;
          message?: string | string[];
        };

        if (res.ok && data.return === true) {
          delivered = true;
        } else {
          const providerMsg = Array.isArray(data.message)
            ? data.message.join(', ')
            : data.message || `Fast2SMS HTTP ${res.status}`;
          lastProviderError = providerMsg;
          this.logger.warn(
            `Fast2SMS OTP rejected for phoneLast4=${input.phoneNumber.slice(-4)}: ${providerMsg}`,
          );
        }
      } catch (err) {
        lastProviderError = err instanceof Error ? err.message : 'Fast2SMS network error';
        this.logger.warn(
          `Fast2SMS network error for phoneLast4=${input.phoneNumber.slice(-4)}: ${lastProviderError}`,
        );
      }
    }

    // 2. Secondary / Optional: Meta WhatsApp Cloud API
    if (!delivered && waAccessToken && waPhoneNumberId) {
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
          `https://graph.facebook.com/${version}/${waPhoneNumberId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${waAccessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          },
        );
        if (res.ok) {
          delivered = true;
        } else {
          lastProviderError = lastProviderError || `WhatsApp HTTP ${res.status}`;
        }
      } catch (err) {
        lastProviderError =
          lastProviderError || (err instanceof Error ? err.message : 'WhatsApp network error');
      }
    }

    if (!delivered) {
      throw new ServiceUnavailableException(
        `Unable to send SMS OTP (${lastProviderError || 'provider rejected request'}).`,
      );
    }
  }
}
