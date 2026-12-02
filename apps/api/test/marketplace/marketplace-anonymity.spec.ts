import { MarketBid } from '@prisma/client';
import { computeRankedMaskedBids } from '../../src/modules/marketplace/marketplace.service';

describe('Marketplace buyer anonymity and deterministic net-payout ranking', () => {
  it('ranks Farm-Gate Pickup higher than a larger gross Hub Delivery bid when net take-home is higher, and strips buyerUserId', () => {
    const now = new Date();
    const rawBids: MarketBid[] = [
      {
        id: 'bid-hub',
        listingId: 'lot-1',
        buyerUserId: 'secret-buyer-uuid-111',
        aliasCode: 'Verified Buyer #B-315',
        buyerRating: '4.7★ KYC-Verified',
        distanceKm: 190,
        amountPerKg: 188,
        deliveryMode: 'HUB_DELIVERY',
        transportCostPerKg: 4,
        grossAmount: 282000,
        commissionAmount: 4230,
        transportDeduction: 6000,
        netFarmerPayout: 271770,
        netEffectivePerKg: 181.18,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'bid-farmgate',
        listingId: 'lot-1',
        buyerUserId: 'secret-buyer-uuid-222',
        aliasCode: 'Verified Buyer #B-209',
        buyerRating: '4.9★ KYC-Verified',
        distanceKm: 38,
        amountPerKg: 186,
        deliveryMode: 'FARM_GATE_PICKUP',
        transportCostPerKg: 0,
        grossAmount: 279000,
        commissionAmount: 4185,
        transportDeduction: 0,
        netFarmerPayout: 274815,
        netEffectivePerKg: 183.21,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const masked = computeRankedMaskedBids(rawBids, 1500);

    expect(masked).toHaveLength(2);
    expect(masked[0]?.aliasCode).toBe('Verified Buyer #B-209');
    expect(masked[0]?.isBestChoice).toBe(true);
    expect(masked[0]?.recommendationReason).toContain('₹3,045');
    expect(masked[1]?.aliasCode).toBe('Verified Buyer #B-315');
    expect(masked[1]?.isBestChoice).toBe(false);

    // Strict Anonymity Check: buyerUserId must NEVER leak into farmer-facing bid objects
    for (const item of masked) {
      expect('buyerUserId' in item).toBe(false);
      expect(JSON.stringify(item)).not.toContain('secret-buyer-uuid');
    }
  });
});
