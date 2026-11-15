import { Module } from '@nestjs/common';
import { ListingRepository } from './listing.repository';
import { ReserveTermsRepository } from './reserve-terms.repository';

@Module({ providers: [ListingRepository, ReserveTermsRepository], exports: [ListingRepository, ReserveTermsRepository] })
export class CatalogueModule {}
