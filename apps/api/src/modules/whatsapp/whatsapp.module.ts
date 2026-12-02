import { Module, forwardRef } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { MetaWhatsAppClient } from './meta-whatsapp.client';
import { WhatsAppBotService } from './whatsapp-bot.service';
import { WhatsAppController } from './whatsapp.controller';

@Module({
  imports: [AiModule, AuthModule, forwardRef(() => MarketplaceModule)],
  controllers: [WhatsAppController],
  providers: [MetaWhatsAppClient, WhatsAppBotService],
  exports: [MetaWhatsAppClient, WhatsAppBotService],
})
export class WhatsAppModule {}
