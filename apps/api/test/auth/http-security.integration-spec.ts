import { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { createApiApplication } from '../../src/main';
import { AuthCryptoService } from '../../src/modules/auth/auth-crypto.service';

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeHttp = databaseUrl ? describe : describe.skip;

if (databaseUrl && !/(test|ci|integration)/i.test(new URL(databaseUrl).pathname)) {
  throw new Error('TEST_DATABASE_URL must identify an isolated test/ci/integration database.');
}

describeHttp('auth HTTP security', () => {
  let app: INestApplication; let prisma: PrismaClient; let baseUrl: string; let crypto: AuthCryptoService;
  const cleanupTestPhones = async () => {
    await prisma.otpChallenge.deleteMany({});
    await prisma.authRateLimit.deleteMany({});
    const users = await prisma.user.findMany({
      where: { phoneNumber: { in: ['+919800000001', '+919800000002'] } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await prisma.verificationCase.deleteMany({ where: { subjectUserId: { in: ids } } });
      await prisma.refreshTokenRecord.deleteMany({ where: { session: { userId: { in: ids } } } });
      await prisma.authSession.deleteMany({ where: { userId: { in: ids } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
      await prisma.buyerProfile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
  };
  beforeAll(async () => {
    process.env.NODE_ENV = 'test'; process.env.DATABASE_URL = databaseUrl!; process.env.AUTH_JWT_SECRET = 'j'.repeat(32); process.env.AUTH_PEPPER = 'p'.repeat(32);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl! }) }); await prisma.$connect();
    await cleanupTestPhones();
    app = await createApiApplication(); await app.listen(0); baseUrl = await app.getUrl(); crypto = app.get(AuthCryptoService);
  });
  afterAll(async () => { await cleanupTestPhones(); await app.close(); await prisma.$disconnect(); });
  it('rejects missing authentication and keeps mobile verification distinct', async () => {
    const health = await fetch(`${baseUrl}/api/v1/auth/sessions`); expect(health.status).toBe(401);
    const user = await prisma.user.create({ data: { phoneNumber: '+919800000001' } });
    await prisma.verificationCase.create({ data: { subjectUserId: user.id, type: 'MOBILE', status: 'APPROVED' } });
    expect(await prisma.verificationCase.count({ where: { subjectUserId: user.id, type: { in: ['IDENTITY', 'FARM', 'PRODUCE'] }, status: 'APPROVED' } })).toBe(0);
  });
  it('returns the same OTP request shape for registered and unregistered mobiles', async () => {
    const request = (phoneNumber: string) => fetch(`${baseUrl}/api/v1/auth/otp/challenges`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' }, body: JSON.stringify({ phoneNumber, purpose: 'LOGIN' }) });
    const [known, unknown] = await Promise.all([request('+919800000001'), request('+919800000002')]);
    expect(known.status).toBe(201); expect(unknown.status).toBe(201);
    expect(Object.keys((await known.json()).data).sort()).toEqual(Object.keys((await unknown.json()).data).sort());
  });
});
