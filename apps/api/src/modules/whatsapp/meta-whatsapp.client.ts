import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { WhatsAppMessageDirection } from '@prisma/client';
import sharp from 'sharp';
import { PrismaService } from '../../database/prisma.service';
import {
  buildOutboundPayloads,
  type EngineButton,
  toStoredPhone,
  toWhatsAppDigits,
} from './whatsapp-format';

export interface MetaWhatsAppStatus {
  configured: boolean;
  hasPhoneNumberId: boolean;
  hasAccessToken: boolean;
  hasVerifyToken: boolean;
  hasAppSecret: boolean;
  displayPhoneNumber: string | null;
  graphVersion: string;
  geminiConfigured: boolean;
  webhookPath: string;
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
  lastError: string | null;
}

@Injectable()
export class MetaWhatsAppClient {
  private readonly logger = new Logger(MetaWhatsAppClient.name);
  private lastInboundAt: string | null = null;
  private lastOutboundAt: string | null = null;
  private lastError: string | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private get phoneNumberId(): string {
    return (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
  }

  private get accessToken(): string {
    return (process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim();
  }

  private get verifyToken(): string {
    return (
      (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim() ||
      'krishi_saathi_verify_token'
    );
  }

  private get appSecret(): string {
    return (process.env.WHATSAPP_APP_SECRET ?? '').trim();
  }

  private get graphVersion(): string {
    return (process.env.WHATSAPP_GRAPH_VERSION ?? 'v21.0').trim();
  }

  isCloudApiConfigured(): boolean {
    return this.phoneNumberId.length > 0 && this.accessToken.length > 0;
  }

  markInboundReceived(): void {
    this.lastInboundAt = new Date().toISOString();
  }

  getExpectedVerifyToken(): string {
    return this.verifyToken;
  }

  getStatus(): MetaWhatsAppStatus {
    return {
      configured: this.isCloudApiConfigured(),
      hasPhoneNumberId: this.phoneNumberId.length > 0,
      hasAccessToken: this.accessToken.length > 0,
      hasVerifyToken: Boolean(
        (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? '').trim(),
      ),
      hasAppSecret: this.appSecret.length > 0,
      displayPhoneNumber:
        (process.env.WHATSAPP_DISPLAY_NUMBER ?? '').trim() || null,
      graphVersion: this.graphVersion,
      geminiConfigured: Boolean(
        (
          process.env.GEMINI_API_KEY ||
          process.env.GOOGLE_API_KEY ||
          process.env.AI_API_KEY ||
          ''
        ).trim(),
      ),
      webhookPath: '/api/v1/webhooks/whatsapp',
      lastInboundAt: this.lastInboundAt,
      lastOutboundAt: this.lastOutboundAt,
      lastError: this.lastError,
    };
  }

  /**
   * Validates Meta's X-Hub-Signature-256 header (`sha256=<hex>`).
   * When WHATSAPP_APP_SECRET is set, signature validation is strictly enforced.
   * When WHATSAPP_APP_SECRET is empty (local/sandbox setup), requests are accepted
   * unless a malformed signature header is explicitly sent.
   */
  verifyWebhookSignature(
    rawBody: Buffer | undefined,
    signatureHeader: string | undefined,
  ): boolean {
    const secret = this.appSecret;
    if (!secret) {
      return true;
    }
    if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return false;
    }
    const providedHex = signatureHeader.slice('sha256='.length).trim();
    if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) {
      return false;
    }
    const expected = createHmac('sha256', secret).update(rawBody).digest();
    const provided = Buffer.from(providedHex, 'hex');
    if (expected.length !== provided.length) {
      return false;
    }
    return timingSafeEqual(expected, provided);
  }

  /**
   * Persists the outbound message in WhatsAppConversation/WhatsAppMessage AND
   * dispatches it over Meta WhatsApp Cloud API when credentials are configured.
   */
  async sendAndRecord(params: {
    toPhone: string;
    farmerName?: string;
    text: string;
    buttons?: EngineButton[];
    locale?: 'en' | 'hi' | 'kn';
  }): Promise<{ deliveredViaCloudApi: boolean; providerMessageId?: string; error?: string }> {
    const digits = toWhatsAppDigits(params.toPhone);
    const storedPhone = toStoredPhone(digits);
    const locale = params.locale ?? 'en';

    const convo = await this.prisma.whatsAppConversation.upsert({
      where: { phoneNumber: storedPhone },
      update: {
        ...(params.farmerName ? { farmerName: params.farmerName } : {}),
        preferredLocale: locale,
      },
      create: {
        phoneNumber: storedPhone,
        farmerName: params.farmerName ?? 'Farmer',
        preferredLocale: locale,
      },
    });

    const createdMsg = await this.prisma.whatsAppMessage.create({
      data: {
        conversationId: convo.id,
        direction: WhatsAppMessageDirection.OUTBOUND,
        text: params.text.slice(0, 4000),
        buttonsJson:
          params.buttons && params.buttons.length > 0
            ? JSON.stringify(params.buttons).slice(0, 2000)
            : null,
        deliveryStatus: this.isCloudApiConfigured() ? 'SENDING' : 'LOGGED_LOCAL',
      },
    });

    if (!this.isCloudApiConfigured()) {
      return { deliveredViaCloudApi: false };
    }

    const payloads = buildOutboundPayloads(
      digits,
      params.text,
      params.buttons ?? [],
      locale,
    );

    let lastProviderId: string | undefined;
    try {
      for (const payload of payloads) {
        const res = await fetch(
          `https://graph.facebook.com/${this.graphVersion}/${this.phoneNumberId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${this.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          },
        );

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          this.lastError = `HTTP ${res.status}: ${errText.slice(0, 200)}`;
          this.logger.warn(`Meta WhatsApp send failed: ${this.lastError}`);
          await this.prisma.whatsAppMessage.update({
            where: { id: createdMsg.id },
            data: { deliveryStatus: 'FAILED' },
          });
          return { deliveredViaCloudApi: false, error: this.lastError };
        }

        const json = (await res.json().catch(() => ({}))) as {
          messages?: Array<{ id?: string }>;
        };
        lastProviderId = json.messages?.[0]?.id ?? lastProviderId;
      }

      this.lastOutboundAt = new Date().toISOString();
      this.lastError = null;
      await this.prisma.whatsAppMessage.update({
        where: { id: createdMsg.id },
        data: {
          deliveryStatus: 'SENT',
          ...(lastProviderId ? { providerMessageId: lastProviderId } : {}),
        },
      });
      return { deliveredViaCloudApi: true, providerMessageId: lastProviderId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      this.lastError = msg;
      await this.prisma.whatsAppMessage.update({
        where: { id: createdMsg.id },
        data: { deliveryStatus: 'FAILED' },
      });
      return { deliveredViaCloudApi: false, error: msg };
    }
  }

  /**
   * Downloads inbound image/video/audio media from Meta Graph API using its mediaId.
   */
  async downloadMedia(
    mediaId: string,
    fallbackMime = 'image/jpeg',
  ): Promise<{ dataUrl: string; mimeType: string; rawBase64: string } | null> {
    if (!this.isCloudApiConfigured()) return null;

    try {
      const metaRes = await fetch(
        `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(mediaId)}`,
        {
          headers: { Authorization: `Bearer ${this.accessToken}` },
        },
      );
      if (!metaRes.ok) return null;

      const metaJson = (await metaRes.json()) as {
        url?: string;
        mime_type?: string;
      };
      if (!metaJson.url) return null;

      const binRes = await fetch(metaJson.url, {
        headers: { Authorization: `Bearer ${this.accessToken}` },
      });
      if (!binRes.ok) return null;

      const arrayBuf = await binRes.arrayBuffer();
      let buffer: Buffer = Buffer.from(arrayBuf);
      let mimeType = (metaJson.mime_type || fallbackMime).trim();

      if (mimeType.startsWith('image/') && mimeType !== 'image/svg+xml') {
        try {
          buffer = await sharp(buffer)
            .rotate()
            .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82 })
            .toBuffer();
          mimeType = 'image/jpeg';
        } catch {
          // Keep original buffer if sharp cannot transcode
        }
      }

      const rawBase64 = buffer.toString('base64');
      return {
        dataUrl: `data:${mimeType};base64,${rawBase64}`,
        mimeType,
        rawBase64,
      };
    } catch (err) {
      this.logger.warn(
        `Failed to download WhatsApp media ${mediaId}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
      return null;
    }
  }
}
