import { createReadStream, statSync } from 'node:fs';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PrismaService } from '../../database/prisma.service';
import { AuthGuard } from '../auth/auth.guard';
import { testGeminiConnection } from '../demo/gemini-crop-verifier';
import { MetaWhatsAppClient } from './meta-whatsapp.client';
import { WhatsAppBotService } from './whatsapp-bot.service';
import {
  parseInboundWebhook,
  parseWebhookStatuses,
  toStoredPhone,
  toWhatsAppDigits,
} from './whatsapp-format';

interface WebhookHttpRequest {
  body?: unknown;
  rawBody?: Buffer;
}

interface PlainTextResponseWriter {
  status(code: number): PlainTextResponseWriter;
  type(contentType: string): PlainTextResponseWriter;
  send(body: string): void;
  json(body: unknown): void;
}

interface VideoStreamResponseWriter {
  status(code: number): VideoStreamResponseWriter;
  setHeader(name: string, value: string | number): void;
  end(body?: string): void;
}

class SendTestWhatsAppDto {
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/)
  toPhoneNumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  farmerName?: string;

  @IsOptional()
  @IsIn(['en', 'hi', 'kn'])
  locale?: 'en' | 'hi' | 'kn';
}

class SimulateRealInboundDto {
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/)
  fromPhoneNumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  profileName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  buttonAction?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15_000_000)
  mediaBase64?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  mediaMimeType?: string;
}

class ConnectGeminiKeyDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  apiKey?: string;
}

class ResetWhatsAppUserDto {
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/)
  phoneNumber!: string;

  @IsOptional()
  @IsBoolean()
  startOnboarding?: boolean;
}

@Controller()
export class WhatsAppController {
  constructor(
    private readonly metaClient: MetaWhatsAppClient,
    private readonly bot: WhatsAppBotService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Official Meta WhatsApp Cloud API Webhook Verification Handshake.
   * MUST return raw plain text `hub.challenge` (NOT JSON wrapped).
   */
  @Get('webhooks/whatsapp')
  verifyWebhook(
    @Query() query: Record<string, unknown>,
    @Res() res: PlainTextResponseWriter,
  ): void {
    const nestedHub =
      query.hub && typeof query.hub === 'object'
        ? (query.hub as Record<string, unknown>)
        : undefined;
    const mode = String(query['hub.mode'] ?? nestedHub?.mode ?? '');
    const verifyToken = String(
      query['hub.verify_token'] ?? nestedHub?.verify_token ?? '',
    );
    const challenge = String(
      query['hub.challenge'] ?? nestedHub?.challenge ?? '',
    );

    const expected = this.metaClient.getExpectedVerifyToken();
    if (mode === 'subscribe' && verifyToken && verifyToken === expected) {
      res.status(HttpStatus.OK).type('text/plain').send(challenge);
      return;
    }
    res.status(HttpStatus.FORBIDDEN).json({
      error: 'Webhook verification failed: invalid verify_token or mode.',
    });
  }

  /**
   * Official Meta WhatsApp Cloud API Inbound Webhook Event Receiver.
   * Validates X-Hub-Signature-256 against rawBody and processes messages idempotently.
   */
  @Post('webhooks/whatsapp')
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Req() req: WebhookHttpRequest,
    @Headers('x-hub-signature-256') signatureHeader: string | undefined,
  ) {
    const isValid = this.metaClient.verifyWebhookSignature(
      req.rawBody,
      signatureHeader,
    );
    if (!isValid) {
      throw new UnauthorizedException('Invalid X-Hub-Signature-256 header.');
    }

    const parsedMessages = parseInboundWebhook(req.body);
    const parsedStatuses = parseWebhookStatuses(req.body);
    if (parsedStatuses.length > 0) {
      await this.metaClient.recordStatusEvents(parsedStatuses);
    }
    const summary = await this.bot.processInboundMessages(parsedMessages);
    return { received: true, statusesUpdated: parsedStatuses.length, ...summary };
  }

  /**
   * Live Meta WhatsApp Cloud API & Gemini AI Integration Status.
   */
  @Get('whatsapp/status')
  getWhatsAppStatus() {
    return this.metaClient.getStatusAsync();
  }

  /**
   * Recent WhatsApp conversations for the Inspector / Coordinator Live Monitor.
   */
  @Get('whatsapp/conversations')
  @UseGuards(AuthGuard)
  async listConversations() {
    const conversations = await this.prisma.whatsAppConversation.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 15,
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });
    return conversations.map((c) => ({
      ...c,
      messages: [...c.messages].reverse(),
    }));
  }

  /**
   * Streams the pre-optimized Krishi Saathi welcome video with HTTP Range support
   * so /farmer, /admin-site/chats, and Meta fallback URLs load smoothly.
   */
  @Get('whatsapp/welcome-video')
  streamWelcomeVideo(
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: VideoStreamResponseWriter,
  ): void {
    const filePath = this.metaClient.resolveWelcomeVideoFilePath();
    if (!filePath) {
      res.status(HttpStatus.NOT_FOUND).end('Welcome video not found');
      return;
    }

    const stat = statSync(filePath);
    const total = stat.size;
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const [rawStart, rawEnd] = rangeHeader.slice('bytes='.length).split('-');
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Number.parseInt(rawEnd, 10) : total - 1;
      const clampedStart = Number.isFinite(start) && start >= 0 ? start : 0;
      const clampedEnd =
        Number.isFinite(end) && end >= clampedStart && end < total ? end : total - 1;
      const chunkSize = clampedEnd - clampedStart + 1;

      res.status(HttpStatus.PARTIAL_CONTENT);
      res.setHeader('Content-Range', `bytes ${clampedStart}-${clampedEnd}/${total}`);
      res.setHeader('Content-Length', chunkSize);
      createReadStream(filePath, { start: clampedStart, end: clampedEnd }).pipe(
        res as unknown as NodeJS.WritableStream,
      );
      return;
    }

    res.status(HttpStatus.OK);
    res.setHeader('Content-Length', total);
    createReadStream(filePath).pipe(res as unknown as NodeJS.WritableStream);
  }

  /**
   * Sends a real WhatsApp welcome message to the given phone number via Meta Cloud API
   * (and records it in the conversation log) so you can verify live delivery in 1 click.
   */
  @Post('whatsapp/test-send')
  @HttpCode(HttpStatus.OK)
  async sendTestWelcome(@Body() body: SendTestWhatsAppDto) {
    const storedPhone = toStoredPhone(toWhatsAppDigits(body.toPhoneNumber));
    const locale = body.locale ?? 'en';
    const farmerName = body.farmerName?.trim() || 'Farmer';
    const templateDelivery = await this.metaClient.sendTemplateMessage(
      storedPhone,
      (process.env.WHATSAPP_HELLO_TEMPLATE_NAME ?? '').trim() || 'hello_world',
      (process.env.WHATSAPP_HELLO_TEMPLATE_LANG ?? '').trim() || 'en_US',
    );
    const existingVideo = await this.prisma.whatsAppMessage
      ?.findFirst({
        where: { conversation: { phoneNumber: storedPhone }, messageType: 'VIDEO' },
        select: { id: true },
      })
      .catch(() => null);
    if (!existingVideo && typeof this.metaClient.sendWelcomeVideo === 'function') {
      await this.metaClient
        .sendWelcomeVideo({ toPhone: storedPhone, farmerName, locale })
        .catch(() => undefined);
    }
    const delivery = await this.bot.sendWelcomeMenu(
      storedPhone,
      farmerName,
      locale,
    );
    return {
      ...delivery,
      templateDelivery,
      toPhone: storedPhone,
      status: await this.metaClient.getStatusAsync(),
    };
  }

  /**
   * Simulates an inbound farmer message against the REAL production WhatsAppBotService
   * (creating real MarketListingDraft / MarketListing records) for local/UI testing.
   */
  @Post('whatsapp/simulate-inbound')
  @HttpCode(HttpStatus.OK)
  async simulateRealInbound(@Body() body: SimulateRealInboundDto) {
    const digits = toWhatsAppDigits(body.fromPhoneNumber);
    const hasMedia = Boolean(body.mediaBase64 && body.mediaBase64.trim());
    const mime = body.mediaMimeType?.trim() || 'image/jpeg';
    const kind = hasMedia
      ? mime.startsWith('video/')
        ? 'video'
        : mime.startsWith('audio/')
          ? 'audio'
          : 'image'
      : body.buttonAction
        ? 'button'
        : 'text';

    await this.bot.handleSingleInbound({
      messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      from: digits,
      profileName: body.profileName?.trim() || 'Farmer',
      kind,
      text: body.text,
      buttonAction: body.buttonAction,
      mediaMimeType: hasMedia ? mime : undefined,
      directMediaDataUrl: body.mediaBase64,
    });

    const storedPhone = toStoredPhone(digits);
    const convo = await this.prisma.whatsAppConversation.findUnique({
      where: { phoneNumber: storedPhone },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 80 } },
    });

    return {
      conversation: convo
        ? { ...convo, messages: [...convo.messages].reverse() }
        : null,
      status: this.metaClient.getStatus(),
    };
  }

  /**
   * Loads the live WhatsApp conversation thread for a farmer phone number
   * so /farmer can display real-time bot, AI advisory, Inspector, and Buyer bid updates.
   */
  @Get('whatsapp/thread')
  async getFarmerThread(@Query('phoneNumber') phoneNumber?: string) {
    const raw = (phoneNumber ?? '+919845012345').trim();
    const storedPhone = toStoredPhone(toWhatsAppDigits(raw));
    let convo = await this.prisma.whatsAppConversation.findUnique({
      where: { phoneNumber: storedPhone },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 80 } },
    });
    if (!convo) {
      if (typeof this.metaClient.sendWelcomeVideo === 'function') {
        await this.metaClient
          .sendWelcomeVideo({ toPhone: storedPhone, farmerName: 'Farmer', locale: 'en' })
          .catch(() => undefined);
      }
      await this.bot.sendWelcomeMenu(storedPhone, 'Farmer', 'en');
      convo = await this.prisma.whatsAppConversation.findUnique({
        where: { phoneNumber: storedPhone },
        include: { messages: { orderBy: { createdAt: 'desc' }, take: 80 } },
      });
    }
    return {
      conversation: convo
        ? { ...convo, messages: [...convo.messages].reverse() }
        : null,
      status: this.metaClient.getStatus(),
    };
  }

  /**
   * Allows connecting and verifying GEMINI_API_KEY at runtime from /farmer or /inspector
   * (persisted in process.env.GEMINI_API_KEY for the active server instance).
   */
  @Post('whatsapp/gemini-key')
  @HttpCode(HttpStatus.OK)
  async connectGeminiKey(@Body() body: ConnectGeminiKeyDto) {
    const result = await testGeminiConnection(body?.apiKey);
    return {
      ...result,
      whatsappStatus: this.metaClient.getStatus(),
    };
  }

  /**
   * Resets a WhatsApp farmer to a brand-new user (NOT_STARTED) and optionally
   * kicks off Step 1/3 first-time onboarding right away.
   */
  @Post('whatsapp/reset-user')
  @HttpCode(HttpStatus.OK)
  async resetWhatsAppUser(@Body() body: ResetWhatsAppUserDto) {
    const result = await this.bot.resetFarmerAndStartOnboarding({
      phoneNumber: body.phoneNumber,
      startOnboarding: body.startOnboarding,
    });
    const convo = await this.prisma.whatsAppConversation.findUnique({
      where: { phoneNumber: result.phoneNumber },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 80 } },
    });
    return {
      ...result,
      conversation: convo
        ? { ...convo, messages: [...convo.messages].reverse() }
        : null,
      status: this.metaClient.getStatus(),
    };
  }
}
