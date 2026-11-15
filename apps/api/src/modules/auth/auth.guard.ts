import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuthCryptoService } from './auth-crypto.service';
import { AuthPrincipal, AuthRequest } from './auth.types';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService, private readonly crypto: AuthCryptoService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const value = request.headers.authorization;
    const authorization = Array.isArray(value) ? value[0] : value;
    if (!authorization?.startsWith('Bearer ')) throw new UnauthorizedException('Authentication is required.');
    let claims: { sub: string; sid: string; sv: number; jti: string };
    try { claims = this.crypto.verifyAccessToken(authorization.slice(7)); } catch { throw new UnauthorizedException('Access token is invalid or expired.'); }
    const session = await this.prisma.authSession.findUnique({
      where: { id: claims.sid },
      include: { user: { include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } } },
    });
    if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE' || session.user.securityVersion !== claims.sv) throw new UnauthorizedException('Session is not active.');
    const principal: AuthPrincipal = { userId: session.userId, sessionId: session.id, securityVersion: session.user.securityVersion, roles: session.user.roles.map((item) => item.role.code), permissions: session.user.roles.flatMap((item) => item.role.permissions.map((permission) => permission.permission.code)) };
    request.auth = principal;
    return true;
  }
}
