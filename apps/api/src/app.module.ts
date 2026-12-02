import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/app-config.module';
import { PrismaModule } from './database/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AccessModule } from './modules/access/access.module';
import { CatalogueModule } from './modules/catalogue/catalogue.module';
import { AuthModule } from './modules/auth/auth.module';
import { OrganisationsModule } from './modules/organisations/organisations.module';
import { AdminModule } from './modules/admin/admin.module';
import { BuyerOnboardingModule } from './modules/buyer-onboarding/buyer-onboarding.module';
import { VerificationModule } from './modules/verification/verification.module';
import { DemoModule } from './modules/demo/demo.module';
import { AiModule } from './modules/ai/ai.module';
import { MarketplaceModule } from './modules/marketplace/marketplace.module';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    AccessModule,
    CatalogueModule,
    AuthModule,
    OrganisationsModule,
    AdminModule,
    BuyerOnboardingModule,
    VerificationModule,
    DemoModule,
    AiModule,
    MarketplaceModule,
    WhatsAppModule,
    HealthModule,
  ],
})
export class AppModule {}
