import { Body, Controller, Param, Post, Req, UseGuards, ForbiddenException } from '@nestjs/common';
import { IsArray, IsString, MinLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { AuthRequest } from '../auth/auth.types';
import { PrismaService } from '../../database/prisma.service';
import { SecurityAuditService } from '../auth/security-audit.service';
class ReasonDto { @IsString() @MinLength(3) reason!: string; }
class RolesDto { @IsArray() @IsString({ each: true }) roles!: string[]; @IsString() @MinLength(3) reason!: string; }
@Controller('admin/users')
@UseGuards(AuthGuard)
export class AdminController {
  constructor(private readonly prisma: PrismaService, private readonly audit: SecurityAuditService) {}
  @Post(':id/suspend') async suspend(@Param('id') id: string, @Body() body: ReasonDto, @Req() request: AuthRequest & { requestId?: string }): Promise<void> {
    this.assertAdmin(request); await this.prisma.$transaction(async (tx) => { await tx.user.update({ where: { id }, data: { status: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: body.reason, securityVersion: { increment: 1 } } }); await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revocationReason: 'ACCOUNT_SUSPENDED' } }); }); await this.audit.record({ actorUserId: request.auth!.userId, action: 'ACCOUNT_SUSPENDED', targetType: 'User', targetId: id, requestId: request.requestId, reason: body.reason, outcome: 'SUCCESS' }); }
  @Post(':id/reactivate') async reactivate(@Param('id') id: string, @Body() body: ReasonDto, @Req() request: AuthRequest & { requestId?: string }): Promise<void> { this.assertAdmin(request); await this.prisma.user.update({ where: { id }, data: { status: 'ACTIVE', reactivatedAt: new Date(), suspensionReason: null, securityVersion: { increment: 1 } } }); await this.audit.record({ actorUserId: request.auth!.userId, action: 'ACCOUNT_REACTIVATED', targetType: 'User', targetId: id, requestId: request.requestId, reason: body.reason, outcome: 'SUCCESS' }); }
  @Post(':id/roles') async roles(@Param('id') id: string, @Body() body: RolesDto, @Req() request: AuthRequest & { requestId?: string }): Promise<void> { this.assertAdmin(request); const roles = await this.prisma.role.findMany({ where: { code: { in: body.roles } } }); if (roles.length !== new Set(body.roles).size) throw new ForbiddenException('Unknown role.'); await this.prisma.$transaction(async (tx) => { await tx.userRole.deleteMany({ where: { userId: id } }); await tx.userRole.createMany({ data: roles.map((role) => ({ userId: id, roleId: role.id })) }); await tx.user.update({ where: { id }, data: { securityVersion: { increment: 1 } } }); }); await this.audit.record({ actorUserId: request.auth!.userId, action: 'USER_ROLES_CHANGED', targetType: 'User', targetId: id, requestId: request.requestId, reason: body.reason, outcome: 'SUCCESS' }); }
  private assertAdmin(request: AuthRequest): void { if (!request.auth?.roles.includes('PLATFORM_ADMINISTRATOR')) throw new ForbiddenException('Platform administration is not permitted.'); }
}
