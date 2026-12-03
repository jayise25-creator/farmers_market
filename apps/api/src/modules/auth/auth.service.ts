import { ForbiddenException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthSessionRevocationReason, OtpChallengeStatus, OtpPurpose, Prisma, User } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app-config.service';
import { AuthCryptoService } from './auth-crypto.service';
import { SecurityAuditService } from './security-audit.service';
import { OTP_DELIVERY_PORT, OtpDeliveryPort } from './otp-delivery.port';
import { EmailOtpDeliveryService } from './otp-delivery.adapters';

interface SessionMetadata { ip?: string; userAgent?: string; deviceName?: string; requestId?: string; }
interface TokenPair { accessToken: string; refreshToken: string; sessionId: string; }

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly crypto: AuthCryptoService,
    private readonly audit: SecurityAuditService,
    @Inject(OTP_DELIVERY_PORT) private readonly delivery: OtpDeliveryPort,
    private readonly emailDelivery: EmailOtpDeliveryService,
  ) {}

  async requestEmailOtp(
    email: string,
    purpose: OtpPurpose,
    source: string,
    metadata: SessionMetadata,
  ): Promise<{ challengeId: string; expiresAt: Date }> {
    const normalizedEmail = this.crypto.normalizeEmail(email);
    const emailHash = this.crypto.emailHash(normalizedEmail);
    await this.consumeRateLimit('OTP_SEND_EMAIL', emailHash, 5);
    await this.consumeRateLimit('OTP_SEND_SOURCE', this.crypto.sourceHash(source), 15);

    const user = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    const otp = this.crypto.randomOtp();
    const challenge = await this.prisma.otpChallenge.create({
      data: {
        userId: user?.id,
        phoneNumberHash: emailHash,
        phoneLast4: normalizedEmail.slice(0, 4).padEnd(4, '*'),
        purpose,
        otpHash: await this.crypto.hashSecret(otp),
        expiresAt: new Date(Date.now() + this.config.otpTtlSeconds * 1000),
      },
    });

    await this.emailDelivery.deliverEmailOtp({
      email: normalizedEmail,
      code: otp,
      challengeId: challenge.id,
    });

    await this.audit.record({
      actorUserId: user?.id,
      action: 'AUTH_EMAIL_OTP_REQUESTED',
      targetType: 'OtpChallenge',
      targetId: challenge.id,
      requestId: metadata.requestId,
      outcome: 'SUCCESS',
    });

    return { challengeId: challenge.id, expiresAt: challenge.expiresAt };
  }

  async verifyEmailOtp(input: {
    challengeId: string;
    code: string;
    email: string;
    registrationRole?: 'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER';
    displayName?: string;
    phoneNumber?: string;
    metadata: SessionMetadata;
  }): Promise<TokenPair & { roles: string[]; displayName: string | null; phoneNumber: string; email: string | null }> {
    const normalizedEmail = this.crypto.normalizeEmail(input.email);
    const emailHash = this.crypto.emailHash(normalizedEmail);
    const challenge = await this.prisma.otpChallenge.findUnique({
      where: { id: input.challengeId },
    });

    if (
      !challenge ||
      challenge.phoneNumberHash !== emailHash ||
      challenge.status !== OtpChallengeStatus.PENDING ||
      challenge.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException('OTP is invalid or expired.');
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      throw new HttpException('OTP challenge is locked.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const valid = await this.crypto.verifySecret(challenge.otpHash, input.code);
    if (!valid) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts: { increment: 1 },
          status:
            challenge.attempts + 1 >= challenge.maxAttempts
              ? OtpChallengeStatus.LOCKED
              : OtpChallengeStatus.PENDING,
        },
      });
      await this.audit.record({
        action: 'AUTH_EMAIL_OTP_VERIFICATION_FAILED',
        targetType: 'OtpChallenge',
        targetId: challenge.id,
        requestId: input.metadata.requestId,
        outcome: 'DENIED',
      });
      throw new UnauthorizedException('OTP is invalid or expired.');
    }

    const roleDescriptions: Record<'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER', string> = {
      FARMER: 'Manage a farmer profile, farms, produce, and sale decisions.',
      BUYER: 'Discover permitted listings and participate after later eligibility approval.',
      VERIFICATION_OFFICER: 'Review authorised verification evidence and inspect crop quality.',
    };

    const optionalPhone = input.phoneNumber?.trim()
      ? this.crypto.normalizePhone(input.phoneNumber.trim())
      : undefined;

    const { user, assignedRoles } = await this.prisma.$transaction(async (tx) => {
      let account = await tx.user.findUnique({ where: { email: normalizedEmail } });
      if (!account && optionalPhone) {
        const byPhone = await tx.user.findUnique({ where: { phoneNumber: optionalPhone } });
        if (byPhone) {
          account = await tx.user.update({
            where: { id: byPhone.id },
            data: { email: normalizedEmail },
          });
        }
      }

      if (!account && challenge.purpose !== OtpPurpose.REGISTRATION) {
        throw new UnauthorizedException('OTP is invalid or expired.');
      }

      const roleCode = input.registrationRole ?? 'BUYER';
      const role = await tx.role.upsert({
        where: { code: roleCode },
        update: {},
        create: { code: roleCode, description: roleDescriptions[roleCode] },
      });

      if (!account) {
        const phoneToAssign = optionalPhone ?? this.crypto.syntheticPhoneForEmail(normalizedEmail);
        account = await tx.user.create({
          data: {
            phoneNumber: phoneToAssign,
            email: normalizedEmail,
            displayName: input.displayName?.trim() || normalizedEmail.split('@')[0] || null,
            roles: { create: { roleId: role.id } },
          },
        });
      } else {
        if (input.displayName?.trim() && !account.displayName) {
          account = await tx.user.update({
            where: { id: account.id },
            data: { displayName: input.displayName.trim() },
          });
        }
        if (input.registrationRole) {
          await tx.userRole.upsert({
            where: { userId_roleId: { userId: account.id, roleId: role.id } },
            update: {},
            create: { userId: account.id, roleId: role.id },
          });
        }
      }

      if (roleCode === 'FARMER') {
        await tx.farmerProfile.upsert({
          where: { userId: account.id },
          update: {},
          create: { userId: account.id },
        });
      } else if (roleCode === 'BUYER') {
        await tx.buyerProfile.upsert({
          where: { userId: account.id },
          update: { contactEmail: normalizedEmail },
          create: { userId: account.id, contactEmail: normalizedEmail },
        });
      }

      if (account.status !== 'ACTIVE') {
        throw new ForbiddenException('Account is not active.');
      }

      await tx.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          status: OtpChallengeStatus.VERIFIED,
          verifiedAt: new Date(),
          userId: account.id,
        },
      });

      const userRoles = await tx.userRole.findMany({
        where: { userId: account.id },
        include: { role: true },
      });
      return { user: account, assignedRoles: userRoles.map((ur) => ur.role.code) };
    });

    const tokens = await this.createSession(user, input.metadata);
    await this.audit.record({
      actorUserId: user.id,
      action: 'AUTH_EMAIL_OTP_VERIFIED',
      targetType: 'User',
      targetId: user.id,
      requestId: input.metadata.requestId,
      outcome: 'SUCCESS',
    });

    return {
      ...tokens,
      roles: assignedRoles,
      displayName: user.displayName,
      phoneNumber: user.phoneNumber,
      email: user.email,
    };
  }

  async requestOtp(phoneNumber: string, purpose: OtpPurpose, source: string, metadata: SessionMetadata): Promise<{ challengeId: string; expiresAt: Date }> {
    const normalized = this.crypto.normalizePhone(phoneNumber);
    const phoneHash = this.crypto.phoneHash(normalized);
    await this.consumeRateLimit('OTP_SEND_PHONE', phoneHash, 3);
    await this.consumeRateLimit('OTP_SEND_SOURCE', this.crypto.sourceHash(source), 10);
    const user = await this.prisma.user.findUnique({ where: { phoneNumber: normalized } });
    const otp = this.crypto.randomOtp();
    const challenge = await this.prisma.otpChallenge.create({
      data: { userId: user?.id, phoneNumberHash: phoneHash, phoneLast4: normalized.slice(-4), purpose, otpHash: await this.crypto.hashSecret(otp), expiresAt: new Date(Date.now() + this.config.otpTtlSeconds * 1000) },
    });
    await this.delivery.deliver({ phoneNumber: normalized, code: otp, challengeId: challenge.id });
    // Delivery adapters are intentionally provider-neutral. Never log the OTP.
    await this.audit.record({ actorUserId: user?.id, action: 'AUTH_OTP_REQUESTED', targetType: 'OtpChallenge', targetId: challenge.id, requestId: metadata.requestId, outcome: 'SUCCESS' });
    return { challengeId: challenge.id, expiresAt: challenge.expiresAt };
  }

  async verifyOtp(input: {
    challengeId: string;
    code: string;
    phoneNumber: string;
    registrationRole?: 'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER';
    displayName?: string;
    metadata: SessionMetadata;
  }): Promise<TokenPair & { roles: string[]; displayName: string | null; phoneNumber: string }> {
    const normalized = this.crypto.normalizePhone(input.phoneNumber);
    const phoneHash = this.crypto.phoneHash(normalized);
    const challenge = await this.prisma.otpChallenge.findUnique({ where: { id: input.challengeId } });
    if (!challenge || challenge.phoneNumberHash !== phoneHash || challenge.status !== OtpChallengeStatus.PENDING || challenge.expiresAt <= new Date()) throw new UnauthorizedException('OTP is invalid or expired.');
    if (challenge.attempts >= challenge.maxAttempts) throw new HttpException('OTP challenge is locked.', HttpStatus.TOO_MANY_REQUESTS);
    const valid = await this.crypto.verifySecret(challenge.otpHash, input.code);
    if (!valid) {
      await this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 }, status: challenge.attempts + 1 >= challenge.maxAttempts ? OtpChallengeStatus.LOCKED : OtpChallengeStatus.PENDING } });
      await this.audit.record({ action: 'AUTH_OTP_VERIFICATION_FAILED', targetType: 'OtpChallenge', targetId: challenge.id, requestId: input.metadata.requestId, outcome: 'DENIED' });
      throw new UnauthorizedException('OTP is invalid or expired.');
    }
    const roleDescriptions: Record<'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER', string> = {
      FARMER: 'Manage a farmer profile, farms, produce, and sale decisions.',
      BUYER: 'Discover permitted listings and participate after later eligibility approval.',
      VERIFICATION_OFFICER: 'Review authorised verification evidence and inspect crop quality.',
    };
    const { user, assignedRoles } = await this.prisma.$transaction(async (tx) => {
      let account = await tx.user.findUnique({ where: { phoneNumber: normalized } });
      if (!account && challenge.purpose !== OtpPurpose.REGISTRATION) throw new UnauthorizedException('OTP is invalid or expired.');
      const roleCode = input.registrationRole ?? 'FARMER';
      const role = await tx.role.upsert({
        where: { code: roleCode },
        update: {},
        create: { code: roleCode, description: roleDescriptions[roleCode] },
      });
      if (!account) {
        account = await tx.user.create({
          data: {
            phoneNumber: normalized,
            displayName: input.displayName?.trim() || null,
            roles: { create: { roleId: role.id } },
          },
        });
      } else {
        if (input.displayName?.trim() && !account.displayName) {
          account = await tx.user.update({
            where: { id: account.id },
            data: { displayName: input.displayName.trim() },
          });
        }
        if (input.registrationRole) {
          await tx.userRole.upsert({
            where: { userId_roleId: { userId: account.id, roleId: role.id } },
            update: {},
            create: { userId: account.id, roleId: role.id },
          });
        }
      }
      if (roleCode === 'FARMER') {
        await tx.farmerProfile.upsert({
          where: { userId: account.id },
          update: {},
          create: { userId: account.id },
        });
      } else if (roleCode === 'BUYER') {
        await tx.buyerProfile.upsert({
          where: { userId: account.id },
          update: {},
          create: { userId: account.id },
        });
      }
      if (account.status !== 'ACTIVE') throw new ForbiddenException('Account is not active.');
      await tx.otpChallenge.update({ where: { id: challenge.id }, data: { status: OtpChallengeStatus.VERIFIED, verifiedAt: new Date(), userId: account.id } });
      await tx.verificationCase.create({ data: { type: 'MOBILE', status: 'APPROVED', subjectUserId: account.id } });
      const userRoles = await tx.userRole.findMany({
        where: { userId: account.id },
        include: { role: true },
      });
      return { user: account, assignedRoles: userRoles.map((ur) => ur.role.code) };
    });
    const tokens = await this.createSession(user, input.metadata);
    await this.audit.record({ actorUserId: user.id, action: 'AUTH_OTP_VERIFIED', targetType: 'User', targetId: user.id, requestId: input.metadata.requestId, outcome: 'SUCCESS' });
    return {
      ...tokens,
      roles: assignedRoles,
      displayName: user.displayName,
      phoneNumber: user.phoneNumber,
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        roles: { include: { role: true } },
        farmerProfile: { include: { farms: { include: { address: true } } } },
        buyerProfile: true,
      },
    });
    return {
      id: user.id,
      phoneNumber: user.phoneNumber,
      displayName: user.displayName,
      email: user.email,
      roles: user.roles.map((r) => r.role.code),
      farmerProfile: user.farmerProfile,
      buyerProfile: user.buyerProfile,
    };
  }

  async updateMe(
    userId: string,
    input: { displayName?: string; preferredLocale?: string; location?: string },
  ) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(typeof input.displayName === 'string' && input.displayName.trim()
          ? { displayName: input.displayName.trim() }
          : {}),
      },
    });
    if (input.preferredLocale) {
      await this.prisma.farmerProfile.updateMany({
        where: { userId },
        data: { preferredLocale: input.preferredLocale },
      });
      await this.prisma.buyerProfile.updateMany({
        where: { userId },
        data: { preferredLocale: input.preferredLocale },
      });
    }
    return this.getMe(updated.id);
  }

  async refresh(refreshToken: string, metadata: SessionMetadata): Promise<TokenPair> {
    const [prefix, tokenId, secret] = refreshToken.split('.');
    if (prefix !== 'rt' || !tokenId || !secret) throw new UnauthorizedException('Refresh token is invalid.');
    const record = await this.prisma.refreshTokenRecord.findUnique({ where: { id: tokenId }, include: { session: { include: { user: true } } } });
    if (!record || !(await this.crypto.verifySecret(record.tokenHash, secret))) throw new UnauthorizedException('Refresh token is invalid.');
    if (record.consumedAt || record.revokedAt || record.expiresAt <= new Date() || record.session.revokedAt || record.session.expiresAt <= new Date()) {
      await this.revokeSessionForSecurityEvent(record.sessionId, AuthSessionRevocationReason.REFRESH_REUSE, metadata.requestId);
      throw new UnauthorizedException('Refresh token reuse detected.');
    }
    if (record.session.user.status !== 'ACTIVE' || record.session.user.securityVersion < 1) throw new UnauthorizedException('Session is not active.');
    let lostRotationRace = false;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const consumed = await tx.refreshTokenRecord.updateMany({ where: { id: record.id, consumedAt: null, revokedAt: null }, data: { consumedAt: new Date() } });
        if (consumed.count !== 1) { lostRotationRace = true; throw new UnauthorizedException('Refresh token reuse detected.'); }
        const next = await this.createRefreshToken(tx, record.sessionId, record.session.expiresAt);
        await tx.refreshTokenRecord.update({ where: { id: record.id }, data: { replacementTokenId: next.id } });
        await tx.authSession.update({ where: { id: record.sessionId }, data: { lastUsedAt: new Date() } });
        return this.buildTokenPair(record.session.user, record.sessionId, next.value);
      });
    } catch (error) {
      if (lostRotationRace) await this.revokeSessionForSecurityEvent(record.sessionId, AuthSessionRevocationReason.REFRESH_REUSE, metadata.requestId);
      throw error;
    }
  }

  async logout(sessionId: string, userId: string, requestId?: string): Promise<void> { await this.revokeOwnedSession(sessionId, userId, AuthSessionRevocationReason.LOGOUT, requestId); }
  async revokeOwnedSession(sessionId: string, userId: string, reason: AuthSessionRevocationReason, requestId?: string): Promise<void> {
    const session = await this.prisma.authSession.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new ForbiddenException('Session access is not permitted.');
    await this.prisma.authSession.update({ where: { id: sessionId }, data: { revokedAt: new Date(), revocationReason: reason, refreshTokens: { updateMany: { where: { revokedAt: null }, data: { revokedAt: new Date() } } } } });
    await this.audit.record({ actorUserId: session.userId, action: 'AUTH_SESSION_REVOKED', targetType: 'AuthSession', targetId: sessionId, requestId, outcome: 'SUCCESS', reason });
  }
  async revokeSessionForSecurityEvent(sessionId: string, reason: AuthSessionRevocationReason, requestId?: string): Promise<void> {
    const session = await this.prisma.authSession.update({ where: { id: sessionId }, data: { revokedAt: new Date(), revocationReason: reason, refreshTokens: { updateMany: { where: { revokedAt: null }, data: { revokedAt: new Date() } } } } });
    await this.audit.record({ actorUserId: session.userId, action: 'AUTH_SESSION_REVOKED', targetType: 'AuthSession', targetId: sessionId, requestId, outcome: 'SUCCESS', reason });
  }
  async listSessions(userId: string): Promise<Array<{ id: string; deviceName: string | null; createdAt: Date; lastUsedAt: Date; expiresAt: Date }>> {
    return this.prisma.authSession.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, deviceName: true, createdAt: true, lastUsedAt: true, expiresAt: true }, orderBy: { lastUsedAt: 'desc' } });
  }
  async revokeOtherSessions(userId: string, currentSessionId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const sessions = await tx.authSession.findMany({ where: { userId, id: { not: currentSessionId }, revokedAt: null }, select: { id: true } });
      if (sessions.length === 0) return;
      const ids = sessions.map((session) => session.id);
      await tx.refreshTokenRecord.updateMany({ where: { sessionId: { in: ids }, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.authSession.updateMany({ where: { id: { in: ids } }, data: { revokedAt: new Date(), revocationReason: AuthSessionRevocationReason.USER_REVOCATION } });
    });
    await this.audit.record({ actorUserId: userId, action: 'AUTH_OTHER_SESSIONS_REVOKED', targetType: 'User', targetId: userId, requestId, outcome: 'SUCCESS' });
  }

  private async createSession(user: User, metadata: SessionMetadata): Promise<TokenPair> {
    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlSeconds * 1000);
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.authSession.create({ data: { userId: user.id, expiresAt, deviceName: metadata.deviceName, ipHash: metadata.ip ? this.crypto.sourceHash(metadata.ip) : undefined, userAgentHash: metadata.userAgent ? this.crypto.sourceHash(metadata.userAgent) : undefined } });
      const refresh = await this.createRefreshToken(tx, session.id, expiresAt);
      return this.buildTokenPair(user, session.id, refresh.value);
    });
  }
  private async createRefreshToken(tx: Prisma.TransactionClient, sessionId: string, expiresAt: Date): Promise<{ id: string; value: string }> {
    const secret = this.crypto.randomToken();
    const record = await tx.refreshTokenRecord.create({ data: { sessionId, expiresAt, tokenHash: await this.crypto.hashSecret(secret) } });
    return { id: record.id, value: `rt.${record.id}.${secret}` };
  }
  private buildTokenPair(user: User, sessionId: string, refreshToken: string): TokenPair { return { accessToken: this.crypto.signAccessToken({ sub: user.id, sid: sessionId, sv: user.securityVersion, jti: this.crypto.randomToken(16) }), refreshToken, sessionId }; }
  private async consumeRateLimit(scope: string, subjectHash: string, maximum: number): Promise<void> {
    const windowStart = new Date(Math.floor(Date.now() / 3600000) * 3600000);
    const row = await this.prisma.authRateLimit.upsert({ where: { scope_subjectHash_windowStart: { scope, subjectHash, windowStart } }, update: { count: { increment: 1 } }, create: { scope, subjectHash, windowStart, count: 1 } });
    if (row.count > maximum) throw new HttpException('Please wait before requesting another OTP.', HttpStatus.TOO_MANY_REQUESTS);
  }
}
