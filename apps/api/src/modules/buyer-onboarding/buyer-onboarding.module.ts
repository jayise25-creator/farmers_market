import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module';
import { AuthModule } from '../auth/auth.module';
import { OrganisationsModule } from '../organisations/organisations.module';
import { BuyerOnboardingController } from './buyer-onboarding.controller';
import { BuyerOnboardingService } from './buyer-onboarding.service';

@Module({
  imports: [AuthModule, AccessModule, OrganisationsModule],
  controllers: [BuyerOnboardingController],
  providers: [BuyerOnboardingService],
  exports: [BuyerOnboardingService],
})
export class BuyerOnboardingModule {}
