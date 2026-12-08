import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { WhatsAppMessageDirection } from '@prisma/client';
import sharp from 'sharp';
import { PrismaService } from '../../database/prisma.service';
import {
  buildOutboundPayloads,
  type EngineButton,
  type ParsedWebhookStatus,
  toStoredPhone,
  toWhatsAppDigits,
} from './whatsapp-format';
import { withCustomerSupportButton } from './whatsapp-i18n';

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

const WELCOME_VIDEO_SETTING_KEY = 'whatsapp.welcome_video_media';
const WELCOME_VIDEO_CACHE_TTL_MS = 25 * 24 * 60 * 60 * 1000; // Refresh before Meta's 30-day retention expiry

interface CachedWelcomeVideoMedia {
  mediaId: string;
  sha256: string;
  phoneNumberId: string;
  uploadedAt: string;
}

@Injectable()
export class MetaWhatsAppClient implements OnModuleInit {
  private readonly logger = new Logger(MetaWhatsAppClient.name);
  private lastInboundAt: string | null = null;
  private lastOutboundAt: string | null = null;
  private lastError: string | null = null;
  private cachedDisplayPhoneNumber: string | null = null;
  private cachedWelcomeVideoPath: string | null | undefined;
  private cachedWelcomeVideoBuffer: Buffer | null = null;
  private cachedWelcomeVideoSha256: string | null = null;
  private cachedWelcomeVideoMedia: CachedWelcomeVideoMedia | null = null;
  private welcomeMediaUploadPromise: Promise<string | null> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    // Pre-warm Meta Media API cache at startup so the very first farmer message
    // sends the welcome video immediately via a tiny ~150-byte JSON call.
    if (this.isCloudApiConfigured()) {
      void this.warmUpWelcomeVideoMedia().catch(() => undefined);
    }
  }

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
        (process.env.WHATSAPP_DISPLAY_NUMBER ?? '').trim() ||
        this.cachedDisplayPhoneNumber ||
        null,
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

  async getStatusAsync(): Promise<MetaWhatsAppStatus> {
    if (
      this.isCloudApiConfigured() &&
      !(process.env.WHATSAPP_DISPLAY_NUMBER ?? '').trim() &&
      !this.cachedDisplayPhoneNumber
    ) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(this.phoneNumberId)}?fields=display_phone_number,verified_name`,
          { headers: { Authorization: `Bearer ${this.accessToken}` } },
        );
        if (res.ok) {
          const json = (await res.json().catch(() => ({}))) as {
            display_phone_number?: string;
          };
          if (json.display_phone_number?.trim()) {
            this.cachedDisplayPhoneNumber = json.display_phone_number.trim();
          }
        }
      } catch {
        // Non-blocking lookup
      }
    }
    return this.getStatus();
  }

  async recordStatusEvents(statuses: ParsedWebhookStatus[]): Promise<void> {
    for (const st of statuses) {
      const normalized = st.status.toUpperCase();
      if (normalized === 'FAILED') {
        this.lastError =
          st.errorMessage || `WhatsApp async delivery failed (${st.providerMessageId})`;
        this.logger.warn(`Meta WhatsApp async delivery failure: ${this.lastError}`);
      } else if (normalized === 'DELIVERED' || normalized === 'READ') {
        this.lastError = null;
      }
      try {
        await this.prisma.whatsAppMessage.updateMany({
          where: { providerMessageId: st.providerMessageId },
          data: { deliveryStatus: normalized },
        });
      } catch {
        // Ignore if message came from external template/Meta test UI
      }
    }
  }

  async sendTemplateMessage(
    toPhone: string,
    templateName = 'hello_world',
    languageCode = 'en_US',
  ): Promise<{ delivered: boolean; providerMessageId?: string; error?: string }> {
    if (!this.isCloudApiConfigured()) {
      return { delivered: false, error: 'Meta Cloud API not configured.' };
    }
    const digits = toWhatsAppDigits(toPhone);
    try {
      const res = await fetch(
        `https://graph.facebook.com/${this.graphVersion}/${this.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: digits,
            type: 'template',
            template: {
              name: templateName,
              language: { code: languageCode },
            },
          }),
        },
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const msg = `Template ${templateName} HTTP ${res.status}: ${errText.slice(0, 200)}`;
        this.lastError = msg;
        return { delivered: false, error: msg };
      }
      const json = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
      };
      this.lastOutboundAt = new Date().toISOString();
      return { delivered: true, providerMessageId: json.messages?.[0]?.id };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      this.lastError = msg;
      return { delivered: false, error: msg };
    }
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
    const buttonsWithSupport = withCustomerSupportButton(params.buttons ?? [], locale);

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
          buttonsWithSupport.length > 0
            ? JSON.stringify(buttonsWithSupport).slice(0, 2000)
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
      buttonsWithSupport,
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

  /**
   * Resolves the bundled lightweight faststart MP4 welcome video path on disk.
   */
  resolveWelcomeVideoFilePath(): string | null {
    if (this.cachedWelcomeVideoPath !== undefined) {
      return this.cachedWelcomeVideoPath;
    }
    const candidates = [
      path.resolve(__dirname, '../../../assets/welcome-intro.mp4'),
      path.resolve(__dirname, '../../../../assets/welcome-intro.mp4'),
      path.resolve(process.cwd(), 'apps/api/assets/welcome-intro.mp4'),
      path.resolve(process.cwd(), 'assets/welcome-intro.mp4'),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        this.cachedWelcomeVideoPath = candidate;
        return candidate;
      }
    }
    this.cachedWelcomeVideoPath = null;
    return null;
  }

  private loadWelcomeVideoAsset(): { buffer: Buffer; sha256: string } | null {
    if (this.cachedWelcomeVideoBuffer && this.cachedWelcomeVideoSha256) {
      return {
        buffer: this.cachedWelcomeVideoBuffer,
        sha256: this.cachedWelcomeVideoSha256,
      };
    }
    const filePath = this.resolveWelcomeVideoFilePath();
    if (!filePath) return null;
    try {
      const buffer = readFileSync(filePath);
      const sha256 = createHash('sha256').update(buffer).digest('hex');
      this.cachedWelcomeVideoBuffer = buffer;
      this.cachedWelcomeVideoSha256 = sha256;
      return { buffer, sha256 };
    } catch (err) {
      this.logger.warn(
        `Unable to read welcome video asset ${filePath}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
      return null;
    }
  }

  private isCacheFresh(
    entry: CachedWelcomeVideoMedia | null,
    sha256: string,
  ): entry is CachedWelcomeVideoMedia {
    if (!entry || !entry.mediaId) return false;
    if (entry.phoneNumberId !== this.phoneNumberId || entry.sha256 !== sha256) {
      return false;
    }
    const uploadedMs = Date.parse(entry.uploadedAt);
    if (!Number.isFinite(uploadedMs)) return false;
    return Date.now() - uploadedMs < WELCOME_VIDEO_CACHE_TTL_MS;
  }

  private resolvePublicWelcomeVideoUrl(): string | null {
    const customUrl = (process.env.WHATSAPP_WELCOME_VIDEO_URL ?? '').trim();
    if (/^https?:\/\//i.test(customUrl)) {
      return customUrl;
    }
    const rawOrigin = (
      process.env.PUBLIC_APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.RAILWAY_PUBLIC_DOMAIN
        ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
        : '') ||
      process.env.NEXT_PUBLIC_API_URL ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (!/^https:\/\//i.test(rawOrigin) || /localhost|127\.0\.0\.1/i.test(rawOrigin)) {
      return null;
    }
    const base = rawOrigin.endsWith('/api/v1') ? rawOrigin : `${rawOrigin}/api/v1`;
    return `${base}/whatsapp/welcome-video`;
  }

  private async uploadWelcomeVideoToMeta(
    buffer: Buffer,
    sha256: string,
  ): Promise<string | null> {
    if (!this.isCloudApiConfigured()) return null;
    try {
      const form = new FormData();
      form.append('messaging_product', 'whatsapp');
      form.append('type', 'video/mp4');
      form.append(
        'file',
        new Blob([new Uint8Array(buffer)], { type: 'video/mp4' }),
        'welcome-intro.mp4',
      );

      const res = await fetch(
        `https://graph.facebook.com/${this.graphVersion}/${this.phoneNumberId}/media`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
          body: form,
          signal: AbortSignal.timeout(15_000),
        },
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        this.logger.warn(
          `Meta media pre-upload failed HTTP ${res.status}: ${errText.slice(0, 200)}`,
        );
        return null;
      }

      const json = (await res.json().catch(() => ({}))) as { id?: string };
      const mediaId = json.id?.trim();
      if (!mediaId) return null;

      const entry: CachedWelcomeVideoMedia = {
        mediaId,
        sha256,
        phoneNumberId: this.phoneNumberId,
        uploadedAt: new Date().toISOString(),
      };
      this.cachedWelcomeVideoMedia = entry;
      try {
        await this.prisma.platformSetting?.upsert({
          where: { key: WELCOME_VIDEO_SETTING_KEY },
          update: { value: entry as unknown as object },
          create: { key: WELCOME_VIDEO_SETTING_KEY, value: entry as unknown as object },
        });
      } catch {
        // DB persistence is best-effort; memory cache still keeps delivery instant
      }
      this.logger.log(
        `Cached Meta welcome video media_id=${mediaId} (${Math.round(buffer.length / 1024)} KB)`,
      );
      return mediaId;
    } catch (err) {
      this.logger.warn(
        `Meta media pre-upload error: ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return null;
    }
  }

  /**
   * Returns a cached Meta Cloud API media ID for the welcome video, uploading at
   * most once per video hash / 25 days (deduplicated under concurrency).
   */
  async getOrUploadWelcomeVideoMediaId(forceRefresh = false): Promise<string | null> {
    if (!this.isCloudApiConfigured()) return null;
    const asset = this.loadWelcomeVideoAsset();
    if (!asset) return null;

    if (!forceRefresh && this.isCacheFresh(this.cachedWelcomeVideoMedia, asset.sha256)) {
      return this.cachedWelcomeVideoMedia.mediaId;
    }

    if (!forceRefresh) {
      try {
        const stored = await this.prisma.platformSetting?.findUnique({
          where: { key: WELCOME_VIDEO_SETTING_KEY },
        });
        const val = stored?.value as CachedWelcomeVideoMedia | undefined;
        if (val && this.isCacheFresh(val, asset.sha256)) {
          this.cachedWelcomeVideoMedia = val;
          return val.mediaId;
        }
      } catch {
        // Ignore if test mock omits platformSetting
      }
    } else {
      this.cachedWelcomeVideoMedia = null;
    }

    if (this.welcomeMediaUploadPromise) {
      return this.welcomeMediaUploadPromise;
    }

    this.welcomeMediaUploadPromise = this.uploadWelcomeVideoToMeta(
      asset.buffer,
      asset.sha256,
    ).finally(() => {
      this.welcomeMediaUploadPromise = null;
    });

    return this.welcomeMediaUploadPromise;
  }

  async warmUpWelcomeVideoMedia(): Promise<string | null> {
    return this.getOrUploadWelcomeVideoMediaId(false);
  }

  /**
   * Sends the pre-optimized Krishi Saathi welcome guide video to the farmer cleanly
   * and fast via Meta's cached Media ID (falling back to HTTPS link if needed).
   */
  async sendWelcomeVideo(params: {
    toPhone: string;
    farmerName?: string;
    caption?: string;
    locale?: 'en' | 'hi' | 'kn';
  }): Promise<{ deliveredViaCloudApi: boolean; providerMessageId?: string; error?: string }> {
    const digits = toWhatsAppDigits(params.toPhone);
    const storedPhone = toStoredPhone(digits);
    const locale = params.locale ?? 'en';
    const caption =
      params.caption?.trim() ||
      (locale === 'hi'
        ? '🎬 कृषि साथी मार्केटप्लेस — त्वरित परिचय वीडियो'
        : locale === 'kn'
          ? '🎬 ಕೃಷಿ ಸಾಥಿ ಮಾರುಕಟ್ಟೆ — ತ್ವರಿತ ಪರಿಚಯ ವಿಡಿಯೋ'
          : '🎬 Krishi Saathi Marketplace — Quick Welcome Guide');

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
        messageType: 'VIDEO',
        mediaMimeType: 'video/mp4',
        text: caption.slice(0, 4000),
        buttonsJson: null,
        deliveryStatus: this.isCloudApiConfigured() ? 'SENDING' : 'LOGGED_LOCAL',
      },
    });

    if (!this.isCloudApiConfigured()) {
      return { deliveredViaCloudApi: false };
    }

    const sendVideoPayload = async (videoObject: Record<string, string>) =>
      fetch(
        `https://graph.facebook.com/${this.graphVersion}/${this.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: digits,
            type: 'video',
            video: videoObject,
          }),
          signal: AbortSignal.timeout(8_000),
        },
      );

    try {
      let mediaId = await this.getOrUploadWelcomeVideoMediaId(false);
      let res = mediaId
        ? await sendVideoPayload({ id: mediaId, caption })
        : null;

      // If cached Meta media_id expired or became invalid, re-upload once and retry
      if (res && !res.ok && (res.status === 400 || res.status === 404)) {
        mediaId = await this.getOrUploadWelcomeVideoMediaId(true);
        if (mediaId) {
          res = await sendVideoPayload({ id: mediaId, caption });
        }
      }

      if (!res || !res.ok) {
        const publicUrl = this.resolvePublicWelcomeVideoUrl();
        if (publicUrl) {
          res = await sendVideoPayload({ link: publicUrl, caption });
        }
      }

      if (!res || !res.ok) {
        const errText = res ? await res.text().catch(() => '') : 'Welcome video asset missing';
        const msg = res
          ? `Video HTTP ${res.status}: ${errText.slice(0, 200)}`
          : errText;
        this.lastError = msg;
        this.logger.warn(`Meta WhatsApp welcome video send failed: ${msg}`);
        await this.prisma.whatsAppMessage.update({
          where: { id: createdMsg.id },
          data: { deliveryStatus: 'FAILED' },
        });
        return { deliveredViaCloudApi: false, error: msg };
      }

      const json = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
      };
      const providerMessageId = json.messages?.[0]?.id;
      this.lastOutboundAt = new Date().toISOString();
      await this.prisma.whatsAppMessage.update({
        where: { id: createdMsg.id },
        data: {
          deliveryStatus: 'SENT',
          ...(providerMessageId ? { providerMessageId } : {}),
        },
      });
      return { deliveredViaCloudApi: true, providerMessageId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      this.logger.warn(`Meta WhatsApp welcome video error: ${msg}`);
      await this.prisma.whatsAppMessage.update({
        where: { id: createdMsg.id },
        data: { deliveryStatus: 'FAILED' },
      });
      return { deliveredViaCloudApi: false, error: msg };
    }
  }
}
