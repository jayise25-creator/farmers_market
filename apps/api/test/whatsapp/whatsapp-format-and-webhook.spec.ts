import { createHmac } from 'node:crypto';
import {
  VerificationAuditAction,
  VerificationDocumentType,
  VerificationStatus,
  VerificationSubjectType,
  VerificationSubmissionStatus,
  VerificationType,
} from '@prisma/client';
import { AiService } from '../../src/modules/ai/ai.service';
import { MarketplaceService } from '../../src/modules/marketplace/marketplace.service';
import { MetaWhatsAppClient } from '../../src/modules/whatsapp/meta-whatsapp.client';
import { WhatsAppBotService } from '../../src/modules/whatsapp/whatsapp-bot.service';
import { withCustomerSupportButton } from '../../src/modules/whatsapp/whatsapp-i18n';
import { WhatsAppController } from '../../src/modules/whatsapp/whatsapp.controller';
import {
  buildOutboundPayloads,
  parseInboundWebhook,
  parseWebhookStatuses,
  toWhatsAppDigits,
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

  it('walks a first-time WhatsApp farmer through 3-step onboarding and queues a FARMER VerificationCase for the Human Inspector', async () => {
    const state = {
      user: {
        id: 'farmer-user-1',
        phoneNumber: '+91 82606 89877',
        displayName: 'WhatsApp Farmer',
      },
      profile: {
        id: 'farmer-profile-1',
        userId: 'farmer-user-1',
        preferredLocale: 'en',
        onboardingStatus: 'NOT_STARTED',
      },
      convo: {
        id: 'convo-1',
        phoneNumber: '+91 82606 89877',
        farmerName: 'WhatsApp Farmer',
        preferredLocale: 'en',
      },
      draft: {
        id: 'draft-1',
        farmerUserId: 'farmer-user-1',
        phoneNumber: '+91 82606 89877',
        farmerName: 'WhatsApp Farmer',
        location: 'Karnataka',
        preferredLocale: 'en',
        step: 'ASK_CROP',
      },
      verificationCases: [] as Record<string, unknown>[],
      verificationDocs: [] as Record<string, unknown>[],
      verificationAudits: [] as Record<string, unknown>[],
    };

    const mockPrisma: Record<string, unknown> = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma)),
      role: {
        upsert: jest.fn().mockResolvedValue({ id: 'role-farmer', code: 'FARMER' }),
      },
      user: {
        findUnique: jest.fn(async () => state.user),
        create: jest.fn(async () => state.user),
        update: jest.fn(async ({ data }: { data: { displayName?: string } }) => {
          if (data.displayName) state.user.displayName = data.displayName;
          return state.user;
        }),
      },
      farmerProfile: {
        upsert: jest.fn(async () => state.profile),
        update: jest.fn(
          async ({
            data,
          }: {
            data: { onboardingStatus?: string; preferredLocale?: string };
          }) => {
            Object.assign(state.profile, data);
            return state.profile;
          },
        ),
      },
      whatsAppConversation: {
        upsert: jest.fn(async () => state.convo),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.convo, data);
          return state.convo;
        }),
        updateMany: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.convo, data);
          return { count: 1 };
        }),
      },
      whatsAppMessage: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'msg-in-1' }),
      },
      marketListingDraft: {
        upsert: jest.fn(async () => state.draft),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.draft, data);
          return state.draft;
        }),
      },
      verificationCase: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = { id: 'case-farmer-123456', ...data };
          state.verificationCases.push(created);
          return created;
        }),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'case-farmer-123456',
          ...data,
        })),
      },
      verificationDocument: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          state.verificationDocs.push(data);
          return { id: 'doc-1', ...data };
        }),
      },
      verificationAuditEvent: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          state.verificationAudits.push(data);
          return { id: 'audit-1', ...data };
        }),
      },
    };

    const sendAndRecord = jest.fn().mockResolvedValue({ ok: true });
    const sendWelcomeVideo = jest.fn().mockResolvedValue({ deliveredViaCloudApi: true });
    const bot = new WhatsAppBotService(
      mockPrisma as never,
      {} as never,
      { sendAndRecord, sendWelcomeVideo, markInboundReceived: jest.fn() } as never,
      {} as never,
    );

    // 1. Initial greeting -> sends welcome video immediately, then triggers Step 1/3 asking for Full Name
    await bot.processInboundMessages([
      {
        messageId: 'wamid.onboard.1',
        from: '918260689877',
        profileName: 'Ramesh',
        kind: 'text',
        text: 'Hi',
      },
    ]);
    expect(state.profile.onboardingStatus).toBe('PROFILE_IN_PROGRESS');
    expect(state.draft.step).toBe('ONBOARD_NAME');
    expect(sendWelcomeVideo).toHaveBeenCalledTimes(1);
    expect(sendWelcomeVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        toPhone: '+918260689877',
        locale: 'en',
      }),
    );
    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('Step 1/3'),
      }),
    );

    // 2. Sending "Hi" during ONBOARD_NAME is not accepted as a name -> re-prompts Step 1/3
    await bot.processInboundMessages([
      {
        messageId: 'wamid.onboard.2',
        from: '918260689877',
        profileName: 'Ramesh',
        kind: 'text',
        text: 'Hi',
      },
    ]);
    expect(state.draft.step).toBe('ONBOARD_NAME');

    // 3. Farmer sends full name -> advances to Step 2/3 Location
    await bot.processInboundMessages([
      {
        messageId: 'wamid.onboard.3',
        from: '918260689877',
        profileName: 'Ramesh',
        kind: 'text',
        text: 'Ramesh Gowda',
      },
    ]);
    expect(state.user.displayName).toBe('Ramesh Gowda');
    expect(state.draft.step).toBe('ONBOARD_LOCATION');
    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('Step 2/3'),
      }),
    );

    // 4. Farmer sends location -> advances to Step 3/3 Crops & Farm Size
    await bot.processInboundMessages([
      {
        messageId: 'wamid.onboard.4',
        from: '918260689877',
        kind: 'text',
        text: 'Haveri, Karnataka',
      },
    ]);
    expect(state.draft.location).toBe('Haveri, Karnataka');
    expect(state.draft.step).toBe('ONBOARD_CROPS');
    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('Step 3/3'),
      }),
    );

    // 5. Farmer submits primary crops -> queues VerificationCase + notifies with ticket ID
    await bot.processInboundMessages([
      {
        messageId: 'wamid.onboard.5',
        from: '918260689877',
        kind: 'text',
        text: 'Byadgi Chilli (4 acres)',
      },
    ]);

    expect(state.profile.onboardingStatus).toBe('COMPLETE');
    expect(state.draft.step).toBe('ASK_CROP');
    expect(state.verificationCases).toHaveLength(1);
    expect(state.verificationCases[0]).toMatchObject({
      type: VerificationType.IDENTITY,
      subjectType: VerificationSubjectType.FARMER,
      status: VerificationStatus.PENDING,
      submissionStatus: VerificationSubmissionStatus.PENDING,
      subjectUserId: 'farmer-user-1',
      applicantName: 'Ramesh Gowda (+918260689877)',
      location: 'Haveri, Karnataka',
    });
    expect(state.verificationDocs[0]).toMatchObject({
      documentType: VerificationDocumentType.FARM_LAND_RECORD,
      documentNumber: '+918260689877',
      fileName: 'WhatsApp Farm & Crops: Byadgi Chilli (4 acres)',
    });
    expect(state.verificationAudits[0]).toMatchObject({
      action: VerificationAuditAction.SUBMITTED,
    });
    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('CASE-FAR'),
      }),
    );
  });

  it('notifies the farmer on WhatsApp when a Human Inspector decides a FARMER verification case', async () => {
    const mockPrisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'farmer-user-1',
          phoneNumber: '+91 82606 89877',
          displayName: 'Ramesh Gowda',
        }),
      },
      whatsAppConversation: {
        findUnique: jest.fn().mockResolvedValue({ preferredLocale: 'hi' }),
      },
      marketListingDraft: {
        findUnique: jest.fn().mockResolvedValue({ preferredLocale: 'hi' }),
      },
    };
    const mockDemoService = {
      decideVerificationCase: jest.fn().mockResolvedValue({
        id: 'case-farmer-123456',
        subjectType: VerificationSubjectType.FARMER,
        subjectUserId: 'farmer-user-1',
        submissionStatus: VerificationSubmissionStatus.APPROVED,
        officerNotes: 'Verified farmer documents over phone',
      }),
    };
    const sendAndRecord = jest.fn().mockResolvedValue({ ok: true });

    const marketplace = new MarketplaceService(
      mockPrisma as never,
      {} as never,
      { sendAndRecord } as never,
      mockDemoService as never,
    );

    const updated = await marketplace.decideKycCaseAsInspector({
      caseId: 'case-farmer-123456',
      decision: 'APPROVED',
      officerNotes: 'Verified farmer documents over phone',
      inspectorUserId: 'inspector-1',
    });

    expect(updated.submissionStatus).toBe(VerificationSubmissionStatus.APPROVED);
    expect(mockDemoService.decideVerificationCase).toHaveBeenCalledWith(
      'case-farmer-123456',
      {
        decision: 'APPROVED',
        officerNotes: 'Verified farmer documents over phone',
        notes: undefined,
      },
      'inspector-1',
    );
    expect(sendAndRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        toPhone: '+91 82606 89877',
        farmerName: 'Ramesh Gowda',
        locale: 'hi',
        text: expect.stringContaining('Verified'),
      }),
    );

    // Resolving a MOBILE Customer Support ticket sends a tailored Support Ticket notification
    mockDemoService.decideVerificationCase.mockResolvedValueOnce({
      id: 'sup-ticket-abc123',
      type: VerificationType.MOBILE,
      subjectType: VerificationSubjectType.FARMER,
      subjectUserId: 'farmer-user-1',
      applicantName: '[SUPPORT CALL] Ramesh Gowda (+918260689877)',
      submissionStatus: VerificationSubmissionStatus.APPROVED,
      officerNotes: 'Called farmer and resolved pincode question.',
    });

    await marketplace.decideKycCaseAsInspector({
      caseId: 'sup-ticket-abc123',
      decision: 'APPROVED',
      officerNotes: 'Called farmer and resolved pincode question.',
      inspectorUserId: 'inspector-1',
    });

    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        toPhone: '+91 82606 89877',
        locale: 'hi',
        text: expect.stringContaining('#SUP-ABC123'),
      }),
    );
  });

  it('normalizes 10-digit Indian mobile numbers and resets an existing user to Step 1/3 onboarding', async () => {
    expect(toWhatsAppDigits('8260689877')).toBe('918260689877');

    const mockPrisma: Record<string, unknown> = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma)),
      role: { upsert: jest.fn().mockResolvedValue({ id: 'role-farmer', code: 'FARMER' }) },
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'u-1' }]),
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-1',
          phoneNumber: '+918260689877',
          displayName: 'Farmer',
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      verificationCase: {
        findMany: jest.fn().mockResolvedValue([{ id: 'vc-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      verificationAuditEvent: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      verificationDocument: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      farmerProfile: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({
          id: 'fp-1',
          userId: 'u-1',
          onboardingStatus: 'NOT_STARTED',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'fp-1',
          userId: 'u-1',
          onboardingStatus: 'PROFILE_IN_PROGRESS',
        }),
      },
      whatsAppConversation: {
        findMany: jest.fn().mockResolvedValue([{ id: 'c-1', phoneNumber: '+918260689877' }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({
          id: 'c-1',
          phoneNumber: '+918260689877',
          preferredLocale: 'en',
        }),
      },
      whatsAppMessage: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      marketListingDraft: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({
          id: 'd-1',
          phoneNumber: '+918260689877',
          step: 'ONBOARD_NAME',
          preferredLocale: 'en',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'd-1',
          phoneNumber: '+918260689877',
          step: 'ONBOARD_NAME',
          preferredLocale: 'en',
        }),
      },
    };

    const sendAndRecord = jest.fn().mockResolvedValue({
      deliveredViaCloudApi: true,
      providerMessageId: 'wamid.reset.1',
    });
    const bot = new WhatsAppBotService(
      mockPrisma as never,
      {} as never,
      { sendAndRecord } as never,
      {} as never,
    );

    const res = await bot.resetFarmerAndStartOnboarding({
      phoneNumber: '8260689877',
      startOnboarding: true,
    });

    expect(res.phoneNumber).toBe('+918260689877');
    expect(res.onboardingStatus).toBe('PROFILE_IN_PROGRESS');
    expect(sendAndRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        toPhone: '+918260689877',
        text: expect.stringContaining('Step 1/3'),
      }),
    );
  });

  it('asks non-blocking AI follow-ups for broad city/crop entries without blocking, and opens Customer Support from any step', async () => {
    const ai = new AiService({ aiCropAnalysis: { create: jest.fn() } } as never);
    const broadLoc = await ai.analyzeOnboardingDetail({
      kind: 'location',
      value: 'Mysuru',
      locale: 'en',
    });
    expect(broadLoc.needsFollowUp).toBe(true);
    expect(broadLoc.normalizedSummary).toBe('Mysuru');

    const detailedLoc = await ai.analyzeOnboardingDetail({
      kind: 'location',
      value: 'Byadgi Village, Haveri Taluk, Karnataka 581106',
      locale: 'en',
    });
    expect(detailedLoc.needsFollowUp).toBe(false);

    const state = {
      user: {
        id: 'farmer-user-sup',
        phoneNumber: '+919876543210',
        displayName: 'Farmer',
      },
      profile: {
        id: 'fp-sup',
        userId: 'farmer-user-sup',
        preferredLocale: 'en',
        onboardingStatus: 'NOT_STARTED',
      },
      convo: {
        id: 'convo-sup',
        phoneNumber: '+919876543210',
        farmerName: 'Farmer',
        preferredLocale: 'en',
      },
      draft: {
        id: 'draft-sup',
        farmerUserId: 'farmer-user-sup',
        phoneNumber: '+919876543210',
        farmerName: 'Farmer',
        location: 'Karnataka',
        preferredLocale: 'en',
        cropName: null as string | null,
        step: 'ASK_CROP',
      },
      cases: [] as Record<string, unknown>[],
      docs: [] as Record<string, unknown>[],
    };

    const mockPrisma: Record<string, unknown> = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma)),
      role: { upsert: jest.fn().mockResolvedValue({ id: 'role-f', code: 'FARMER' }) },
      user: {
        findUnique: jest.fn(async () => state.user),
        update: jest.fn(async ({ data }: { data: { displayName?: string } }) => {
          if (data.displayName) state.user.displayName = data.displayName;
          return state.user;
        }),
      },
      farmerProfile: {
        upsert: jest.fn(async () => state.profile),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.profile, data);
          return state.profile;
        }),
      },
      whatsAppConversation: {
        upsert: jest.fn(async () => state.convo),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.convo, data);
          return state.convo;
        }),
        updateMany: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.convo, data);
          return { count: 1 };
        }),
      },
      whatsAppMessage: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'msg-1' }),
      },
      marketListingDraft: {
        upsert: jest.fn(async () => state.draft),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(state.draft, data);
          return state.draft;
        }),
      },
      verificationCase: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = { id: `case-${state.cases.length + 1}`, ...data };
          state.cases.push(created);
          return created;
        }),
      },
      verificationDocument: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          state.docs.push(data);
          return { id: 'doc-sup', ...data };
        }),
      },
      verificationAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit-sup' }),
      },
    };

    const sendAndRecord = jest.fn().mockResolvedValue({ ok: true });
    const bot = new WhatsAppBotService(
      mockPrisma as never,
      ai,
      { sendAndRecord, markInboundReceived: jest.fn() } as never,
      {} as never,
    );

    // Every regular menu gets Customer Support injected
    expect(withCustomerSupportButton([{ label: '🌾 List', action: 'REAL_START_LISTING' }], 'en')).toEqual([
      { label: '🌾 List', action: 'REAL_START_LISTING' },
      { label: '☎️ Customer Support', action: 'SUPPORT_MENU' },
    ]);

    // Start onboarding -> Name -> Enter broad city "Mysuru"
    await bot.processInboundMessages([
      { messageId: 'm1', from: '919876543210', kind: 'text', text: 'Hi' },
      { messageId: 'm2', from: '919876543210', kind: 'text', text: 'Meenakshi' },
      { messageId: 'm3', from: '919876543210', kind: 'text', text: 'Mysuru' },
    ]);

    expect(state.draft.location).toBe('Mysuru');
    expect(state.draft.step).toBe('ONBOARD_LOCATION_FOLLOWUP');
    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('Optional Detail'),
        buttons: expect.arrayContaining([
          expect.objectContaining({ action: 'ONBOARD_SKIP_FOLLOWUP' }),
          expect.objectContaining({ action: 'SUPPORT_MENU' }),
        ]),
      }),
    );

    // Farmer taps Customer Support mid-follow-up -> captures issue & executive call -> resumes cleanly!
    await bot.processInboundMessages([
      { messageId: 'm4', from: '919876543210', kind: 'button', buttonAction: 'SUPPORT_MENU' },
    ]);
    expect(state.draft.step).toBe('SUPPORT:ONBOARD_LOCATION_FOLLOWUP');
    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('+918867483330'),
        buttons: expect.arrayContaining([
          expect.objectContaining({ action: 'SUPPORT_REQUEST_CALL' }),
          expect.objectContaining({ action: 'SUPPORT_RESUME' }),
        ]),
      }),
    );

    // Describe difficulty -> logs MOBILE support callback ticket
    await bot.processInboundMessages([
      { messageId: 'm5', from: '919876543210', kind: 'text', text: 'I do not know my pincode' },
    ]);
    expect(state.cases[0]).toMatchObject({
      type: 'MOBILE',
      subjectType: VerificationSubjectType.FARMER,
      applicantName: '[SUPPORT CALL] Meenakshi (+919876543210)',
    });

    // Resume saved step -> Skip follow-up without barrier -> Brief crop "Tomato" -> Skip follow-up -> Queued!
    await bot.processInboundMessages([
      { messageId: 'm6', from: '919876543210', kind: 'button', buttonAction: 'SUPPORT_RESUME' },
      { messageId: 'm7', from: '919876543210', kind: 'button', buttonAction: 'ONBOARD_SKIP_FOLLOWUP' },
      { messageId: 'm8', from: '919876543210', kind: 'text', text: 'Tomato' },
    ]);
    expect(state.draft.cropName).toBe('Tomato');
    expect(state.draft.step).toBe('ONBOARD_CROPS_FOLLOWUP');

    await bot.processInboundMessages([
      { messageId: 'm9', from: '919876543210', kind: 'button', buttonAction: 'ONBOARD_SKIP_FOLLOWUP' },
    ]);
    expect(state.profile.onboardingStatus).toBe('COMPLETE');
    expect(state.draft.step).toBe('ASK_CROP');
    expect(state.draft.cropName).toBeNull();
    expect(state.cases[1]).toMatchObject({
      type: VerificationType.IDENTITY,
      subjectType: VerificationSubjectType.FARMER,
      location: 'Mysuru',
    });
    expect(state.docs[1]).toMatchObject({
      fileName: 'WhatsApp Farm & Crops: Tomato',
    });
  });

  it('erases all farmer database records when typing "reset" in WhatsApp chat and restarts Step 1/3', async () => {
    const mockPrisma: Record<string, unknown> = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma)),
      role: { upsert: jest.fn().mockResolvedValue({ id: 'role-f', code: 'FARMER' }) },
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'u-old-1' }]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'u-fresh-1',
          phoneNumber: '+918260689877',
          displayName: 'Farmer',
        }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      marketListing: {
        findMany: jest.fn().mockResolvedValue([{ id: 'list-old-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      marketOrder: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      marketBid: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      marketBuyerAlias: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      aiCropAnalysis: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      demoProduceListing: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      verificationCase: {
        findMany: jest.fn().mockResolvedValue([{ id: 'vc-old-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      verificationAuditEvent: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      verificationDocument: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      farmerProfile: {
        findMany: jest.fn().mockResolvedValue([{ id: 'fp-old-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({
          id: 'fp-fresh-1',
          userId: 'u-fresh-1',
          onboardingStatus: 'NOT_STARTED',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'fp-fresh-1',
          userId: 'u-fresh-1',
          onboardingStatus: 'PROFILE_IN_PROGRESS',
        }),
      },
      whatsAppConversation: {
        findMany: jest.fn().mockResolvedValue([{ id: 'convo-old-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({
          id: 'convo-fresh-1',
          phoneNumber: '+918260689877',
          preferredLocale: 'en',
        }),
      },
      whatsAppMessage: {
        findUnique: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockResolvedValue({ count: 5 }),
      },
      marketListingDraft: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({
          id: 'draft-fresh-1',
          phoneNumber: '+918260689877',
          step: 'ASK_CROP',
          preferredLocale: 'en',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'draft-fresh-1',
          phoneNumber: '+918260689877',
          step: 'ONBOARD_NAME',
          preferredLocale: 'en',
        }),
      },
      authSession: {
        findMany: jest.fn().mockResolvedValue([{ id: 'sess-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      refreshTokenRecord: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      userRole: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      buyerProfile: { findFirst: jest.fn().mockResolvedValue(null) },
    };

    const sendAndRecord = jest.fn().mockResolvedValue({ deliveredViaCloudApi: true });
    const sendWelcomeVideo = jest.fn().mockResolvedValue({ deliveredViaCloudApi: true });
    const bot = new WhatsAppBotService(
      mockPrisma as never,
      {} as never,
      { sendAndRecord, sendWelcomeVideo, markInboundReceived: jest.fn() } as never,
      {} as never,
    );

    await bot.processInboundMessages([
      {
        messageId: 'wamid.master.reset.1',
        from: '918260689877',
        profileName: 'Old Name',
        kind: 'text',
        text: 'reset',
      },
    ]);

    expect((mockPrisma.marketOrder as { deleteMany: jest.Mock }).deleteMany).toHaveBeenCalled();
    expect((mockPrisma.marketListing as { deleteMany: jest.Mock }).deleteMany).toHaveBeenCalled();
    expect((mockPrisma.verificationCase as { deleteMany: jest.Mock }).deleteMany).toHaveBeenCalled();
    expect((mockPrisma.farmerProfile as { deleteMany: jest.Mock }).deleteMany).toHaveBeenCalled();
    expect((mockPrisma.user as { deleteMany: jest.Mock }).deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['u-old-1'] } },
    });
    expect(sendWelcomeVideo).toHaveBeenCalledTimes(1);
    expect(sendWelcomeVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        toPhone: '+918260689877',
      }),
    );
    expect(sendAndRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        toPhone: '+918260689877',
        text: expect.stringContaining('Reset Complete'),
        buttons: expect.arrayContaining([
          expect.objectContaining({ action: 'SUPPORT_MENU' }),
        ]),
      }),
    );
  });

  it('pre-uploads and caches the Meta Cloud API media_id so welcome videos send in a single tiny JSON call', async () => {
    const prevPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const prevToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const origFetch = global.fetch;

    process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-id-test-1';
    process.env.WHATSAPP_ACCESS_TOKEN = 'test-access-token';

    let storedSetting: Record<string, unknown> | null = null;
    const fetchMock = jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/media')) {
        return new Response(JSON.stringify({ id: 'cached-meta-video-999' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ messages: [{ id: 'wamid.video.fast.1' }] }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    try {
      const mockPrisma = {
        platformSetting: {
          findUnique: jest.fn(async () => (storedSetting ? { value: storedSetting } : null)),
          upsert: jest.fn(async ({ update }: { update: { value: Record<string, unknown> } }) => {
            storedSetting = update.value;
            return { value: storedSetting };
          }),
        },
        whatsAppConversation: {
          upsert: jest.fn().mockResolvedValue({ id: 'convo-v-1' }),
        },
        whatsAppMessage: {
          create: jest.fn().mockResolvedValue({ id: 'msg-v-1' }),
          update: jest.fn().mockResolvedValue({ id: 'msg-v-1' }),
        },
      };

      const client = new MetaWhatsAppClient(mockPrisma as never);
      expect(client.resolveWelcomeVideoFilePath()).toBeTruthy();

      // First farmer: uploads video once -> sends video using cached media_id
      const res1 = await client.sendWelcomeVideo({
        toPhone: '8260689877',
        farmerName: 'Farmer',
        locale: 'en',
      });
      expect(res1).toEqual({
        deliveredViaCloudApi: true,
        providerMessageId: 'wamid.video.fast.1',
      });

      // Second farmer: reuses cached media_id directly -> ZERO /media upload calls!
      const res2 = await client.sendWelcomeVideo({
        toPhone: '9845012345',
        farmerName: 'Farmer 2',
        locale: 'hi',
      });
      expect(res2.deliveredViaCloudApi).toBe(true);

      const mediaUploads = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/media'));
      const messageSends = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/messages'));
      expect(mediaUploads).toHaveLength(1);
      expect(messageSends).toHaveLength(2);
      const sentBody = JSON.parse(String(messageSends[1]?.[1]?.body));
      expect(sentBody).toMatchObject({
        type: 'video',
        video: { id: 'cached-meta-video-999' },
      });
    } finally {
      global.fetch = origFetch;
      if (prevPhoneId === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID;
      else process.env.WHATSAPP_PHONE_NUMBER_ID = prevPhoneId;
      if (prevToken === undefined) delete process.env.WHATSAPP_ACCESS_TOKEN;
      else process.env.WHATSAPP_ACCESS_TOKEN = prevToken;
    }
  });
});
