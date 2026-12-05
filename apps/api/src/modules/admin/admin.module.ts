import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { AdminControlController } from './admin-control.controller';
import { AdminController } from './admin.controller';

@Module({
  imports: [AuthModule, WhatsAppModule],
  controllers: [AdminController, AdminControlController],
})
export class AdminModule {}
