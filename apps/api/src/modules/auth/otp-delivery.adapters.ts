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

@Injectable()
export class EmailOtpDeliveryService {
  private readonly logger = new Logger(EmailOtpDeliveryService.name);
  private readonly testEmails = new Map<string, string>();
  private cachedBrevoSenderEmail: string | null = null;

  private async resolveBrevoSenderEmail(brevoKey: string): Promise<string | null> {
    const explicit = (process.env.BREVO_SENDER_EMAIL ?? '').trim();
    if (explicit) return explicit;
    if (this.cachedBrevoSenderEmail) return this.cachedBrevoSenderEmail;

    try {
      const sendersRes = await fetch('https://api.brevo.com/v3/senders', {
        method: 'GET',
        headers: { accept: 'application/json', 'api-key': brevoKey },
      });
      if (sendersRes.ok) {
        const data = (await sendersRes.json().catch(() => ({}))) as {
          senders?: Array<{ email?: string; active?: boolean }>;
        };
        const list = data.senders ?? [];
        const picked =
          list.find((s) => s.active && s.email)?.email?.trim() ??
          list.find((s) => s.email)?.email?.trim();
        if (picked) {
          this.cachedBrevoSenderEmail = picked;
          return picked;
        }
      }
    } catch {
      // Fall through to /v3/account lookup
    }

    try {
      const accountRes = await fetch('https://api.brevo.com/v3/account', {
        method: 'GET',
        headers: { accept: 'application/json', 'api-key': brevoKey },
      });
      if (accountRes.ok) {
        const acct = (await accountRes.json().catch(() => ({}))) as { email?: string };
        const acctEmail = acct.email?.trim();
        if (acctEmail) {
          this.cachedBrevoSenderEmail = acctEmail;
          return acctEmail;
        }
      }
    } catch {
      // Handled by caller
    }

    return null;
  }

  async deliverEmailOtp(input: {
    email: string;
    code: string;
    challengeId: string;
  }): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      this.testEmails.set(input.challengeId, input.code);
      return;
    }

    const brevoKey = (process.env.BREVO_API_KEY ?? '').trim();
    const brevoSender = (process.env.BREVO_SENDER_EMAIL ?? '').trim();
    const resendKey = (process.env.RESEND_API_KEY ?? '').trim();
    const resendFrom =
      (process.env.RESEND_FROM_EMAIL ?? '').trim() ||
      'Krishi Saathi <onboarding@resend.dev>';

    if (!brevoKey && !resendKey) {
      if (
        process.env.NODE_ENV !== 'production' &&
        process.env.ENABLE_DEV_OTP_CONSOLE === 'true'
      ) {
        this.logger.log(
          `[DEV EMAIL OTP] challengeId=${input.challengeId} email=${input.email} code=${input.code}`,
        );
        return;
      }
      throw new ServiceUnavailableException(
        'Email OTP delivery is not configured. Add BREVO_API_KEY + BREVO_SENDER_EMAIL (or RESEND_API_KEY) in Railway Variables.',
      );
    }

    const subject = `${input.code} is your Krishi Saathi verification code`;
    const htmlContent = `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #d1fae5; border-radius: 12px;">
        <h2 style="color: #065f46; margin-top: 0;">Krishi Saathi Marketplace</h2>
        <p style="color: #374151; font-size: 14px;">Use the unique 6-digit verification code below to sign in:</p>
        <div style="background: #ecfdf5; border: 1px solid #6ee7b7; border-radius: 8px; padding: 16px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #064e3b;">
          ${input.code}
        </div>
        <p style="color: #6b7280; font-size: 12px; margin-top: 16px;">Valid for 10 minutes. Never share this code with anyone.</p>
      </div>
    `;

    let lastError = '';

    // 1. Brevo HTTP API (https://api.brevo.com/v3/smtp/email — 300 free emails/day to ANY recipient!)
    if (brevoKey) {
      const resolvedSender =
        brevoSender || (await this.resolveBrevoSenderEmail(brevoKey));
      if (!resolvedSender) {
        throw new ServiceUnavailableException(
          'Unable to detect a verified sender on your Brevo account. Add BREVO_SENDER_EMAIL in Railway Variables (e.g. jaybubna@gmail.com).',
        );
      }
      try {
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'api-key': brevoKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            sender: { name: 'Krishi Saathi Marketplace', email: resolvedSender },
            to: [{ email: input.email }],
            subject,
            htmlContent,
          }),
        });
        if (res.ok) return;
        const errJson = (await res.json().catch(() => ({}))) as { message?: string };
        lastError = errJson.message || `Brevo HTTP ${res.status}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Brevo network error';
      }
    }

    // 2. Resend HTTP API (https://api.resend.com/emails)
    if (resendKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: resendFrom,
            to: [input.email],
            subject,
            html: htmlContent,
          }),
        });
        if (res.ok) return;
        const errJson = (await res.json().catch(() => ({}))) as { message?: string };
        lastError = errJson.message || `Resend HTTP ${res.status}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Resend network error';
      }
    }

    throw new ServiceUnavailableException(
      `Unable to send Email OTP (${lastError || 'email provider rejected request'}).`,
    );
  }

  peekTestCode(challengeId: string): string | undefined {
    return process.env.NODE_ENV === 'test' ? this.testEmails.get(challengeId) : undefined;
  }
}
