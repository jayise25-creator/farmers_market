import { createHmac } from 'node:crypto';
import { MetaWhatsAppClient } from '../../src/modules/whatsapp/meta-whatsapp.client';
import { WhatsAppBotService } from '../../src/modules/whatsapp/whatsapp-bot.service';
import { WhatsAppController } from '../../src/modules/whatsapp/whatsapp.controller';
import {
  buildOutboundPayloads,
  parseInboundWebhook,
  parseWebhookStatuses,
} from '../../src/modules/whatsapp/whatsapp-format';

describe('Meta WhatsApp Cloud API formatting, HMAC signature, and webhook verification', () => {
  const originalSecret = process.env.WHATSAPP_APP_SECRET;
  const originalVerifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = originalSecret;

    if (originalVerifyToken === undefined) delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    else process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = originalVerifyToken;
  });

  it('converts <=3 short buttons into Meta interactive reply buttons', () => {
    const payloads = buildOutboundPayloads('+91 98450 12345', 'Choose action:', [
      { label: '🌾 List Crop', action: 'REAL_START_LISTING' },
      { label: '📊 Check Bids', action: 'REAL_CHECK_BIDS' },
    ]);

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      messaging_product: 'whatsapp',
      to: '919845012345',
      type: 'interactive',
      interactive: {
        type: 'button',
      },
    });
  });

  it('converts >3 buttons or >20-char button labels into a Meta interactive list message', () => {
    const payloads = buildOutboundPayloads('919845012345', 'Select duration:', [
      { label: '⚡ 2 Hours (Flash Auction)', action: 'SET_DURATION:2' },
      { label: '⏱️ 6 Hours (Same-Day Mandi)', action: 'SET_DURATION:6' },
      { label: '🕛 12 Hours (Standard)', action: 'SET_DURATION:12' },
      { label: '📅 24 Hours (Full Window)', action: 'SET_DURATION:24' },
    ]);

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      type: 'interactive',
      interactive: {
        type: 'list',
      },
    });
  });

  it('replaces UPLOAD_MEDIA pseudo-buttons with native WhatsApp attachment hint', () => {
    const payloads = buildOutboundPayloads('919845012345', 'Attach crop photo:', [
      { label: 'Upload Photo', action: 'UPLOAD_MEDIA:PHOTO' },
    ]);

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({ type: 'text' });
    expect((payloads[0]?.text as { body: string }).body).toContain('Tap the 📎 or 📷 icon');
  });

  it('parses text, interactive list/button replies, and media from Meta webhook payloads', () => {
    const parsed = parseInboundWebhook({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: '919845012345', profile: { name: 'Basavaraj' } }],
                messages: [
                  {
                    id: 'wamid.1',
                    from: '919845012345',
                    type: 'text',
                    text: { body: '1500 kg Byadgi chilli' },
                  },
                  {
                    id: 'wamid.2',
                    from: '919845012345',
                    type: 'interactive',
                    interactive: {
                      list_reply: { id: 'SET_DURATION:6', title: '6 Hours' },
                    },
                  },
                  {
                    id: 'wamid.3',
                    from: '919845012345',
                    type: 'image',
                    image: { id: 'media-123', mime_type: 'image/jpeg' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({ kind: 'text', text: '1500 kg Byadgi chilli', profileName: 'Basavaraj' });
    expect(parsed[1]).toMatchObject({ kind: 'button', buttonAction: 'SET_DURATION:6' });
    expect(parsed[2]).toMatchObject({ kind: 'image', mediaId: 'media-123', mediaMimeType: 'image/jpeg' });
  });

  it('validates X-Hub-Signature-256 HMAC-SHA256 strictly when WHATSAPP_APP_SECRET is configured', () => {
    process.env.WHATSAPP_APP_SECRET = 'super-secret-meta-app-key';
    const client = new MetaWhatsAppClient({} as never);
    const rawBody = Buffer.from('{"object":"whatsapp_business_account"}', 'utf8');
    const validSig =
      'sha256=' + createHmac('sha256', 'super-secret-meta-app-key').update(rawBody).digest('hex');

    expect(client.verifyWebhookSignature(rawBody, validSig)).toBe(true);
    expect(
      client.verifyWebhookSignature(
        rawBody,
        'sha256=' + '0'.repeat(64),
      ),
    ).toBe(false);
    expect(client.verifyWebhookSignature(rawBody, undefined)).toBe(false);
  });

  it('returns plain-text hub.challenge on GET /webhooks/whatsapp verification', () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'my-secret-verify-token';
    const client = new MetaWhatsAppClient({} as never);
    const controller = new WhatsAppController(client, {} as never, {} as never);

    let capturedStatus = 0;
    let capturedType = '';
    let capturedBody = '';

    const mockRes = {
      status(code: number) {
        capturedStatus = code;
        return this;
      },
      type(ct: string) {
        capturedType = ct;
        return this;
      },
      send(body: string) {
        capturedBody = body;
      },
      json() {
        // unused in valid challenge
      },
    };

    controller.verifyWebhook(
      {
        hub: {
          mode: 'subscribe',
          verify_token: 'my-secret-verify-token',
          challenge: '987654321',
        },
      },
      mockRes,
    );

    expect(capturedStatus).toBe(200);
    expect(capturedType).toBe('text/plain');
    expect(capturedBody).toBe('987654321');
  });

  it('skips duplicate providerMessageId idempotently in WhatsAppBotService', async () => {
    const mockPrisma = {
      whatsAppMessage: {
        findUnique: jest.fn().mockResolvedValue({ id: 'existing-msg' }),
      },
    };
    const bot = new WhatsAppBotService(
      mockPrisma as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const summary = await bot.processInboundMessages([
      {
        messageId: 'wamid.duplicate.1',
        from: '919845012345',
        kind: 'text',
        text: 'Hi',
      },
    ]);

    expect(summary).toEqual({ processed: 0, skippedDuplicates: 1 });
    expect(mockPrisma.whatsAppMessage.findUnique).toHaveBeenCalledWith({
      where: { providerMessageId: 'wamid.duplicate.1' },
    });
  });

  it('parses Meta async delivery failures (#131047 24h window closed) and updates WhatsAppMessage status', async () => {
    const statuses = parseWebhookStatuses({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  {
                    id: 'wamid.failed.1',
                    recipient_id: '918260689877',
                    status: 'failed',
                    errors: [
                      {
                        code: 131047,
                        title: 'Re-engagement message',
                        error_data: {
                          details: 'More than 24 hours have passed since the customer last replied.',
                        },
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toMatchObject({
      providerMessageId: 'wamid.failed.1',
      status: 'failed',
      errorCode: 131047,
    });
    expect(statuses[0]?.errorMessage).toContain('#131047');

    const mockPrisma = {
      whatsAppMessage: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const client = new MetaWhatsAppClient(mockPrisma as never);
    await client.recordStatusEvents(statuses);

    expect(mockPrisma.whatsAppMessage.updateMany).toHaveBeenCalledWith({
      where: { providerMessageId: 'wamid.failed.1' },
      data: { deliveryStatus: 'FAILED' },
    });
    expect(client.getStatus().lastError).toContain('#131047');
  });
});
