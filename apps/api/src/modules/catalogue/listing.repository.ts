import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export const buyerListingSelect = {
  id: true,
  status: true,
  fixedPriceEnabled: true,
  fixedPriceAmount: true,
  currencyCode: true,
  createdAt: true,
  updatedAt: true,
  produceLot: {
    select: {
      id: true,
      cropName: true,
      variety: true,
      quantity: true,
      unit: true,
      harvestDate: true,
    },
  },
} as const;

export type BuyerListing = {
  id: string;
  status: 'PUBLISHED';
  fixedPriceEnabled: boolean;
  fixedPriceAmount: unknown;
  currencyCode: string;
  createdAt: Date;
  updatedAt: Date;
  produceLot: { id: string; cropName: string; variety: string | null; quantity: unknown; unit: string; harvestDate: Date | null };
};

@Injectable()
export class ListingRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Buyer-safe query: reserve terms are intentionally not selected or joined. */
  async findPublishedForBuyer(listingId: string): Promise<BuyerListing | null> {
    return this.prisma.listing.findFirst({
      where: { id: listingId, status: 'PUBLISHED' },
      select: buyerListingSelect,
    }) as Promise<BuyerListing | null>;
  }
}
