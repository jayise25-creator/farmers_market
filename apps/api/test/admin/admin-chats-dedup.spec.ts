import { AuthRequest } from '../../src/modules/auth/auth.types';
import { AdminControlController } from '../../src/modules/admin/admin-control.controller';

describe('AdminControlController unique farmer WhatsApp tabs', () => {
  it('merges formatted phone variants into one unique phone tab with chronological messages', async () => {
    const t1 = new Date('2026-12-08T10:00:00.000Z');
    const t2 = new Date('2026-12-08T10:05:00.000Z');
    const t3 = new Date('2026-12-08T10:10:00.000Z');

    const mockPrisma = {
      whatsAppConversation: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'convo-spaced',
            phoneNumber: '+91 98450 12345',
            farmerName: 'Basavaraj Patil',
            preferredLocale: 'en',
            state: 'IDLE',
            draftCrop: null,
            updatedAt: t1,
            messages: [
              {
                id: 'm1',
                direction: 'OUTBOUND',
                text: 'Seeded welcome message',
                createdAt: t1,
              },
            ],
          },
          {
            id: 'convo-compact',
            phoneNumber: '+919845012345',
            farmerName: 'Farmer',
            preferredLocale: 'kn',
            state: 'IDLE',
            draftCrop: 'Byadgi Chilli',
            updatedAt: t3,
            messages: [
              {
                id: 'm3',
                direction: 'OUTBOUND',
                text: 'Bot reply',
                createdAt: t3,
              },
              {
                id: 'm2',
                direction: 'INBOUND',
                text: 'Hi namaskara',
                createdAt: t2,
              },
            ],
          },
          {
            id: 'convo-other',
            phoneNumber: '+918260689877',
            farmerName: 'Ramesh',
            preferredLocale: 'en',
            state: 'IDLE',
            draftCrop: null,
            updatedAt: t2,
            messages: [
              {
                id: 'm4',
                direction: 'INBOUND',
                text: 'reset',
                createdAt: t2,
              },
            ],
          },
        ]),
      },
      marketListingDraft: {
        findMany: jest.fn().mockResolvedValue([
          {
            phoneNumber: '+919845012345',
            farmerUserId: 'u-basava',
            step: 'ASK_MEDIA',
            cropName: 'Byadgi Chilli',
            location: 'Haveri',
            preferredLocale: 'kn',
          },
        ]),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'u-basava',
            phoneNumber: '+91 98450 12345',
            displayName: 'Basavaraj Patil',
            farmerProfile: { onboardingStatus: 'COMPLETE' },
          },
          {
            id: 'u-ramesh',
            phoneNumber: '+918260689877',
            displayName: 'Ramesh',
            farmerProfile: { onboardingStatus: 'PROFILE_IN_PROGRESS' },
          },
        ]),
      },
      verificationCase: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'sup-1',
            type: 'MOBILE',
            subjectUserId: 'u-ramesh',
            submissionStatus: 'PENDING',
          },
        ]),
      },
    };

    const controller = new AdminControlController(
      mockPrisma as never,
      { getStatusAsync: jest.fn().mockResolvedValue({ configured: true }) } as never,
      { record: jest.fn() } as never,
    );

    const req = {
      auth: { roles: ['PLATFORM_ADMINISTRATOR'], userId: 'admin-1' },
    } as unknown as AuthRequest;

    const result = await controller.getAllChats(req);

    // 3 DB conversation rows for 2 unique numbers collapse into exactly 2 unique phone tabs
    expect(result.total).toBe(2);
    expect(result.chats.map((c) => c.phoneNumber)).toEqual([
      '+919845012345',
      '+918260689877',
    ]);

    const basava = result.chats[0]!;
    expect(basava.farmerName).toBe('Basavaraj Patil');
    expect(basava.currentStep).toBe('ASK_MEDIA');
    expect(basava.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);

    const ramesh = result.chats[1]!;
    expect(ramesh.hasPendingSupport).toBe(true);
    expect(ramesh.openSupportCount).toBe(1);
  });
});
