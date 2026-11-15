import { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  OrganisationMemberRole,
  OrganisationMembershipStatus,
  PrismaClient,
} from '@prisma/client';
import { createApiApplication } from '../../src/main';
import { AuthCryptoService } from '../../src/modules/auth/auth-crypto.service';

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeHttp = databaseUrl ? describe : describe.skip;

if (databaseUrl && !/(test|ci|integration)/i.test(new URL(databaseUrl).pathname)) {
  throw new Error('TEST_DATABASE_URL must identify an isolated test/ci/integration database.');
}

describeHttp('BuyerOnboarding HTTP security integration', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let baseUrl: string;
  let crypto: AuthCryptoService;
  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];

  async function seedBuyerRoleAndPermissions() {
    const buyerRole = await prisma.role.upsert({
      where: { code: 'BUYER' },
      update: {},
      create: { code: 'BUYER', description: 'Buyer role' },
    });

    for (const code of ['buyer.profile.read', 'buyer.profile.write', 'buyer.onboarding.submit']) {
      const permission = await prisma.permission.upsert({
        where: { code },
        update: {},
        create: { code, description: code },
      });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: buyerRole.id, permissionId: permission.id } },
        update: {},
        create: { roleId: buyerRole.id, permissionId: permission.id },
      });
    }

    return buyerRole;
  }

  async function createAuthenticatedUser(phoneSuffix: string, withBuyerRole: boolean) {
    const user = await prisma.user.create({
      data: { phoneNumber: `+9195${phoneSuffix}` },
    });
    createdUserIds.push(user.id);

    if (withBuyerRole) {
      const buyerRole = await seedBuyerRoleAndPermissions();
      await prisma.userRole.create({
        data: { userId: user.id, roleId: buyerRole.id },
      });
    }

    const session = await prisma.authSession.create({
      data: {
        userId: user.id,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    const token = crypto.signAccessToken({
      sub: user.id,
      sid: session.id,
      sv: user.securityVersion,
      jti: `jti-${user.id}`,
    });

    return { user, token };
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = databaseUrl!;
    process.env.AUTH_JWT_SECRET = 'j'.repeat(32);
    process.env.AUTH_PEPPER = 'p'.repeat(32);

    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl! }) });
    await prisma.$connect();
    app = await createApiApplication();
    await app.listen(0);
    baseUrl = await app.getUrl();
    crypto = app.get(AuthCryptoService);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.buyerProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.organisationMember.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.authSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    if (createdOrgIds.length > 0) {
      await prisma.organisationProfile.deleteMany({ where: { organisationId: { in: createdOrgIds } } });
      await prisma.organisation.deleteMany({ where: { id: { in: createdOrgIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects unauthenticated requests with 401 across all buyer onboarding endpoints', async () => {
    const endpoints: Array<[string, string]> = [
      ['GET', '/api/v1/buyer/onboarding'],
      ['PATCH', '/api/v1/buyer/onboarding/individual'],
      ['POST', '/api/v1/buyer/onboarding/individual/submit'],
      ['PATCH', '/api/v1/buyer/onboarding/organisation'],
      ['POST', '/api/v1/buyer/onboarding/organisation/submit'],
      ['PATCH', '/api/v1/buyer/profile'],
    ];

    for (const [method, path] of endpoints) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      expect(res.status).toBe(401);
    }
  });

  it('rejects users without buyer permissions (403) and blocks non-whitelisted fields (400)', async () => {
    const suffix = Date.now().toString().slice(-8);
    const noPermUser = await createAuthenticatedUser(`1${suffix.slice(1)}`, false);
    const buyerUser = await createAuthenticatedUser(`2${suffix.slice(1)}`, true);

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/buyer/onboarding`, {
      headers: { authorization: `Bearer ${noPermUser.token}` },
    });
    expect(forbiddenRes.status).toBe(403);

    const badPayloadRes = await fetch(`${baseUrl}/api/v1/buyer/onboarding/individual`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${buyerUser.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        contactName: 'Buyer One',
        eligibilityStatus: 'ELIGIBLE',
      }),
    });
    expect(badPayloadRes.status).toBe(400);
  });

  it('isolates BuyerProfile per user and blocks non-admin/cross-organisation OrganisationProfile edits with 403', async () => {
    const suffix = Date.now().toString().slice(-7);
    const owner = await createAuthenticatedUser(`3${suffix}`, true);
    const nonAdminMember = await createAuthenticatedUser(`4${suffix}`, true);
    const outsider = await createAuthenticatedUser(`5${suffix}`, true);

    const createOrgRes = await fetch(`${baseUrl}/api/v1/buyer/onboarding/organisation`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${owner.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        legalName: 'Isolated Agro Org',
        tradeName: 'Isolated Agro',
        contactName: 'Owner Name',
      }),
    });
    expect(createOrgRes.status).toBe(200);
    const createdBody = await createOrgRes.json();
    const orgId = createdBody.data.buyerProfile.organisationId as string;
    createdOrgIds.push(orgId);

    // Add nonAdminMember as BUYER (not OWNER / ORGANISATION_ADMINISTRATOR)
    await prisma.organisationMember.create({
      data: {
        organisationId: orgId,
        userId: nonAdminMember.user.id,
        memberRole: OrganisationMemberRole.BUYER,
        status: OrganisationMembershipStatus.ACTIVE,
        acceptedAt: new Date(),
      },
    });

    // Non-admin member cannot edit OrganisationProfile
    const nonAdminEditRes = await fetch(`${baseUrl}/api/v1/buyer/onboarding/organisation`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${nonAdminMember.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        organisationId: orgId,
        tradeName: 'Hijacked Name',
      }),
    });
    expect(nonAdminEditRes.status).toBe(403);

    // Cross-organisation outsider cannot edit OrganisationProfile
    const outsiderEditRes = await fetch(`${baseUrl}/api/v1/buyer/onboarding/organisation`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${outsider.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        organisationId: orgId,
        tradeName: 'Outsider Hijack',
      }),
    });
    expect(outsiderEditRes.status).toBe(403);

    // Outsider's GET /buyer/onboarding only sees their own isolated profile, never owner's org
    const outsiderGetRes = await fetch(`${baseUrl}/api/v1/buyer/onboarding`, {
      headers: { authorization: `Bearer ${outsider.token}` },
    });
    expect(outsiderGetRes.status).toBe(200);
    const outsiderBody = await outsiderGetRes.json();
    expect(outsiderBody.data.buyerProfile.userId).toBe(outsider.user.id);
    expect(outsiderBody.data.buyerProfile.organisationId).toBeNull();
    expect(outsiderBody.data.organisationProfile).toBeNull();
  });
});
