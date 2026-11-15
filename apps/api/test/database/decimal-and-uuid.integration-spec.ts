import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeDatabase = databaseUrl ? describe : describe.skip;

describeDatabase('database foundations', () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl! }) });

  beforeAll(async () => { await prisma.$connect(); });
  afterAll(async () => { await prisma.$disconnect(); });

  it('uses database-generated UUIDs, retains decimal text, and enforces positive quantities', async () => {
    const nonce = Date.now();
    const user = await prisma.user.create({ data: { phoneNumber: `+9199${nonce}` } });
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/i);
    const farmer = await prisma.farmerProfile.create({ data: { userId: user.id } });
    const farm = await prisma.farm.create({ data: { farmerProfileId: farmer.id, name: 'Integration-only test farm' } });
    const lot = await prisma.produceLot.create({
      data: {
        farmId: farm.id,
        farmerProfileId: farmer.id,
        cropName: 'Integration-only test crop',
        quantity: new Prisma.Decimal('123.4567'),
        unit: 'kg',
      },
    });
    expect(lot.quantity.toString()).toBe('123.4567');
    await expect(prisma.produceLot.create({
      data: {
        farmId: farm.id,
        farmerProfileId: farmer.id,
        cropName: 'Invalid integration quantity',
        quantity: new Prisma.Decimal('0'),
        unit: 'kg',
      },
    })).rejects.toThrow();

    await prisma.produceLot.delete({ where: { id: lot.id } });
    await prisma.farm.delete({ where: { id: farm.id } });
    await prisma.farmerProfile.delete({ where: { id: farmer.id } });
    await prisma.user.delete({ where: { id: user.id } });
  });
});
