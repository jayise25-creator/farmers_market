import { Injectable } from '@nestjs/common';
import { AuditCategory } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SecurityAuditService {
  constructor(private readonly prisma: PrismaService) {}
  async record(input: { actorUserId?: string; action: string; targetType: string; targetId?: string; requestId?: string; outcome: string; reason?: string }): Promise<void> {
    await this.prisma.auditLog.create({ data: { category: AuditCategory.SECURITY, ...input } });
  }
}
