import { PrismaPg } from '@prisma/adapter-pg';
import {
  BuyerEligibilityStatus,
  BuyerOnboardingStatus,
  BuyerType,
  PrismaClient,
} from '@prisma/client';
import { OrganisationScopePolicy } from '../../src/modules/access/organisation-scope.policy';
import { BuyerOnboardingService } from '../../src/modules/buyer-onboarding/buyer-onboarding.service';
import { OrganisationsService } from '../../src/modules/organisations/organisations.service';

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = databaseUrl ? describe : describe.skip;

if (databaseUrl && !/(test|ci|integration)/i.test(new URL(databaseUrl).pathname)) {
  throw new Error('TEST_DATABASE_URL must identify an isolated test/ci/integration database.');
}

describeDb('BuyerOnboarding PostgreSQL integration', () => {
  let prisma: PrismaClient;
  let service: BuyerOnboardingService;
  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl! }) });
    await prisma.$connect();

    const scopePolicy = new OrganisationScopePolicy();
    const organisationsService = {
      assertAdmin: async (organisationId: string, userId: string) => {
        const member = await prisma.organisationMember.findUnique({
          where: { organisationId_userId: { organisationId, userId } },
        });
        if (!member || member.status !== 'ACTIVE' || !['OWNER', 'ORGANISATION_ADMINISTRATOR'].includes(member.memberRole)) {
          throw new Error('Forbidden');
        }
      },
    } as unknown as OrganisationsService;

    service = new BuyerOnboardingService(prisma as never, scopePolicy, organisationsService);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.buyerProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.organisationMember.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    if (createdOrgIds.length > 0) {
      await prisma.organisationProfile.deleteMany({ where: { organisationId: { in: createdOrgIds } } });
      await prisma.organisation.deleteMany({ where: { id: { in: createdOrgIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it('enforces submittedAt CHECK constraints on BuyerProfile and OrganisationProfile', async () => {
    const user = await prisma.user.create({ data: { phoneNumber: `+9198${Date.now().toString().slice(-8)}` } });
    createdUserIds.push(user.id);
    const org = await prisma.organisation.create({ data: { legalName: 'Check Constraint Org' } });
    createdOrgIds.push(org.id);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "BuyerProfile" ("userId", "onboardingStatus", "submittedAt", "updatedAt")
        VALUES (${user.id}::uuid, 'SUBMITTED'::"BuyerOnboardingStatus", NULL, NOW())
      `,
    ).rejects.toThrow(/buyer_profile_submitted_has_timestamp/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "OrganisationProfile" ("organisationId", "onboardingStatus", "submittedAt", "updatedAt")
        VALUES (${org.id}::uuid, 'SUBMITTED'::"BuyerOnboardingStatus", NULL, NOW())
      `,
    ).rejects.toThrow(/org_profile_submitted_has_timestamp/);
  });

  it('persists individual onboarding and handles concurrent duplicate submit calls idempotently', async () => {
    const user = await prisma.user.create({ data: { phoneNumber: `+9197${Date.now().toString().slice(-8)}` } });
    createdUserIds.push(user.id);

    await service.saveIndividualDraft(user.id, {
      contactName: 'Ravi Kumar',
      contactEmail: 'ravi@example.com',
      operatingState: 'Maharashtra',
      operatingDistrict: 'Pune',
      preferredLocale: 'en',
    });

    const [resA, resB] = await Promise.all([
      service.submitIndividual(user.id),
      service.submitIndividual(user.id),
    ]);

    expect(resA.buyerProfile.onboardingStatus).toBe(BuyerOnboardingStatus.SUBMITTED);
    expect(resB.buyerProfile.onboardingStatus).toBe(BuyerOnboardingStatus.SUBMITTED);
    expect(resA.buyerProfile.buyerType).toBe(BuyerType.INDIVIDUAL);
    expect(resA.buyerProfile.eligibilityStatus).toBe(BuyerEligibilityStatus.PENDING);
    expect(resA.buyerProfile.submittedAt).toBeInstanceOf(Date);
    expect(resA.buyerProfile.submittedAt!.getTime()).toBe(resB.buyerProfile.submittedAt!.getTime());
  });

  it('persists organisation onboarding and handles concurrent duplicate submit calls idempotently', async () => {
    const user = await prisma.user.create({ data: { phoneNumber: `+9196${Date.now().toString().slice(-8)}` } });
    createdUserIds.push(user.id);

    const draft = await service.saveOrganisationDraft(user.id, {
      legalName: 'Deccan Agro Buyers Pvt Ltd',
      tradeName: 'Deccan Agro',
      organisationType: 'PRIVATE_LIMITED',
      contactEmail: 'ops@deccanagro.example',
      contactPhone: '+919600000001',
      businessAddress: '12 Market Yard, Pune',
      registeredAddress: '12 Market Yard, Pune',
      operatingState: 'Maharashtra',
      operatingDistrict: 'Pune',
      contactName: 'Meera Nair',
      preferredLocale: 'en',
    });

    createdOrgIds.push(draft.buyerProfile.organisationId!);

    const [resA, resB] = await Promise.all([
      service.submitOrganisation(user.id),
      service.submitOrganisation(user.id),
    ]);

    expect(resA.buyerProfile.onboardingStatus).toBe(BuyerOnboardingStatus.SUBMITTED);
    expect(resA.organisationProfile?.onboardingStatus).toBe(BuyerOnboardingStatus.SUBMITTED);
    expect(resA.buyerProfile.submittedAt!.getTime()).toBe(resB.buyerProfile.submittedAt!.getTime());
    expect(resA.organisationProfile!.submittedAt!.getTime()).toBe(
      resB.organisationProfile!.submittedAt!.getTime(),
    );
  });
});
