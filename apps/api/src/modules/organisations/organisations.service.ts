import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { OrganisationInvitationStatus, OrganisationMemberRole, OrganisationMembershipStatus } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { AuthCryptoService } from '../auth/auth-crypto.service';
import { SecurityAuditService } from '../auth/security-audit.service';

@Injectable()
export class OrganisationsService {
  constructor(private readonly prisma: PrismaService, private readonly crypto: AuthCryptoService, private readonly config: AppConfigService, private readonly audit: SecurityAuditService) {}
  async create(creatorUserId: string, legalName: string): Promise<{ id: string; legalName: string }> {
    const organisation = await this.prisma.organisation.create({ data: { legalName, memberships: { create: { userId: creatorUserId, memberRole: OrganisationMemberRole.OWNER, status: OrganisationMembershipStatus.ACTIVE, acceptedAt: new Date() } } } });
    await this.audit.record({ actorUserId: creatorUserId, action: 'ORGANISATION_CREATED', targetType: 'Organisation', targetId: organisation.id, outcome: 'SUCCESS' });
    return organisation;
  }
  async invite(organisationId: string, actorUserId: string, phoneNumber: string): Promise<{ invitationId: string; acceptanceUrl: string; expiresAt: Date }> {
    await this.assertAdmin(organisationId, actorUserId);
    const normalized = this.crypto.normalizePhone(phoneNumber);
    const phoneHash = this.crypto.phoneHash(normalized);
    const expiresAt = new Date(Date.now() + this.config.invitationTtlSeconds * 1000);
    const secret = this.crypto.randomToken();
    const invitation = await this.prisma.$transaction(async (tx) => {
      await tx.organisationInvitation.updateMany({ where: { organisationId, recipientPhoneHash: phoneHash, status: OrganisationInvitationStatus.PENDING }, data: { status: OrganisationInvitationStatus.REVOKED, revokedAt: new Date(), revokedByUserId: actorUserId } });
      return tx.organisationInvitation.create({ data: { organisationId, createdByUserId: actorUserId, recipientPhoneHash: phoneHash, recipientPhoneLast4: normalized.slice(-4), tokenHash: await this.crypto.hashSecret(secret), expiresAt } });
    });
    await this.audit.record({ actorUserId, action: 'ORGANISATION_INVITATION_CREATED', targetType: 'OrganisationInvitation', targetId: invitation.id, outcome: 'SUCCESS' });
    return { invitationId: invitation.id, acceptanceUrl: `${this.config.invitationUrlBase}?token=invite.${invitation.id}.${secret}`, expiresAt };
  }
  async accept(token: string, actorUserId: string): Promise<void> {
    const [prefix, invitationId, secret] = token.split('.');
    if (prefix !== 'invite' || !invitationId || !secret) throw new UnauthorizedException('Invitation is invalid.');
    const invitation = await this.prisma.organisationInvitation.findUnique({ where: { id: invitationId } });
    const user = await this.prisma.user.findUnique({ where: { id: actorUserId } });
    const mobileVerified = user ? await this.prisma.verificationCase.count({ where: { subjectUserId: actorUserId, type: 'MOBILE', status: 'APPROVED' } }) > 0 : false;
    if (!invitation || !user || !mobileVerified || invitation.status !== OrganisationInvitationStatus.PENDING || invitation.expiresAt <= new Date() || invitation.recipientPhoneHash !== this.crypto.phoneHash(user.phoneNumber) || !(await this.crypto.verifySecret(invitation.tokenHash, secret))) throw new UnauthorizedException('Invitation is invalid or expired.');
    await this.prisma.$transaction(async (tx) => {
      const used = await tx.organisationInvitation.updateMany({ where: { id: invitation.id, status: OrganisationInvitationStatus.PENDING, expiresAt: { gt: new Date() } }, data: { status: OrganisationInvitationStatus.ACCEPTED, acceptedAt: new Date(), acceptedByUserId: actorUserId } });
      if (used.count !== 1) throw new UnauthorizedException('Invitation is invalid or expired.');
      await tx.organisationMember.upsert({ where: { organisationId_userId: { organisationId: invitation.organisationId, userId: actorUserId } }, update: { status: OrganisationMembershipStatus.ACTIVE, acceptedAt: new Date(), revokedAt: null }, create: { organisationId: invitation.organisationId, userId: actorUserId, memberRole: OrganisationMemberRole.BUYER, status: OrganisationMembershipStatus.ACTIVE, acceptedAt: new Date() } });
    });
    await this.audit.record({ actorUserId, action: 'ORGANISATION_INVITATION_ACCEPTED', targetType: 'OrganisationInvitation', targetId: invitation.id, outcome: 'SUCCESS' });
  }
  async revokeInvitation(organisationId: string, invitationId: string, actorUserId: string): Promise<void> {
    await this.assertAdmin(organisationId, actorUserId);
    const result = await this.prisma.organisationInvitation.updateMany({ where: { id: invitationId, organisationId, status: OrganisationInvitationStatus.PENDING }, data: { status: OrganisationInvitationStatus.REVOKED, revokedAt: new Date(), revokedByUserId: actorUserId } });
    if (result.count !== 1) throw new ForbiddenException('Invitation cannot be revoked.');
    await this.audit.record({ actorUserId, action: 'ORGANISATION_INVITATION_REVOKED', targetType: 'OrganisationInvitation', targetId: invitationId, outcome: 'SUCCESS' });
  }
  async listMembers(organisationId: string, actorUserId: string): Promise<Array<{ id: string; userId: string; memberRole: OrganisationMemberRole; status: OrganisationMembershipStatus }>> {
    await this.assertAdmin(organisationId, actorUserId);
    return this.prisma.organisationMember.findMany({ where: { organisationId }, select: { id: true, userId: true, memberRole: true, status: true }, orderBy: { createdAt: 'asc' } });
  }
  async revokeMember(organisationId: string, memberId: string, actorUserId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${organisationId}))`;
      const actor = await tx.organisationMember.findUnique({ where: { organisationId_userId: { organisationId, userId: actorUserId } } });
      const adminRoles: OrganisationMemberRole[] = [OrganisationMemberRole.OWNER, OrganisationMemberRole.ORGANISATION_ADMINISTRATOR];
      if (!actor || actor.status !== OrganisationMembershipStatus.ACTIVE || !adminRoles.includes(actor.memberRole)) throw new ForbiddenException('Organisation administration is not permitted.');
      const target = await tx.organisationMember.findFirst({ where: { id: memberId, organisationId } });
      if (!target || target.status !== OrganisationMembershipStatus.ACTIVE) throw new ForbiddenException('Membership cannot be revoked.');
      if (adminRoles.includes(target.memberRole)) {
        const activeAdmins = await tx.organisationMember.count({ where: { organisationId, status: OrganisationMembershipStatus.ACTIVE, memberRole: { in: adminRoles } } });
        if (activeAdmins <= 1) throw new ForbiddenException('The final active organisation administrator cannot be removed.');
      }
      await tx.organisationMember.update({ where: { id: memberId }, data: { status: OrganisationMembershipStatus.REVOKED, revokedAt: new Date(), revokedByUserId: actorUserId } });
      await tx.user.update({ where: { id: target.userId }, data: { securityVersion: { increment: 1 } } });
    });
    await this.audit.record({ actorUserId, action: 'ORGANISATION_MEMBERSHIP_REVOKED', targetType: 'OrganisationMember', targetId: memberId, outcome: 'SUCCESS' });
  }
  async assertAdmin(organisationId: string, userId: string): Promise<void> {
    const membership = await this.prisma.organisationMember.findUnique({ where: { organisationId_userId: { organisationId, userId } } });
    const organisationAdminRoles: OrganisationMemberRole[] = [OrganisationMemberRole.OWNER, OrganisationMemberRole.ORGANISATION_ADMINISTRATOR];
    if (!membership || membership.status !== OrganisationMembershipStatus.ACTIVE || !organisationAdminRoles.includes(membership.memberRole)) throw new ForbiddenException('Organisation administration is not permitted.');
  }
}
