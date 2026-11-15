import { ForbiddenException, Injectable } from '@nestjs/common';
import { ListingReserveTerms } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class ReserveTermsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Restricted boundary: only an owning farmer's internal workflow may obtain reserve terms. */
  async findForOwningFarmer(listingId: string, farmerProfileId: string): Promise<ListingReserveTerms> {
    const terms = await this.prisma.listingReserveTerms.findFirst({
      where: { listingId, listing: { farmerProfileId } },
    });
    if (!terms) throw new ForbiddenException('Reserve terms are not available.');
    return terms;
  }
}
