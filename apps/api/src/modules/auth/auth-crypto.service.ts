import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import * as argon2 from 'argon2';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';

@Injectable()
export class AuthCryptoService {
  constructor(private readonly config: AppConfigService) {}

  normalizePhone(phoneNumber: string): string {
    const normalized = phoneNumber.replace(/[\s()-]/g, '');
    if (!/^\+[1-9]\d{7,14}$/.test(normalized)) throw new Error('Phone number must be in E.164 format.');
    return normalized;
  }

  normalizeEmail(email: string): string {
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 320) {
      throw new Error('Valid email address is required.');
    }
    return normalized;
  }

  syntheticPhoneForEmail(email: string): string {
    const hex = this.hmac(`synth-phone:${this.normalizeEmail(email)}`);
    const tenDigits = (BigInt(`0x${hex.slice(0, 14)}`) % 9000000000n) + 1000000000n;
    return `+999${tenDigits.toString()}`;
  }

  phoneHash(phoneNumber: string): string { return this.hmac(`phone:${this.normalizePhone(phoneNumber)}`); }
  emailHash(email: string): string { return this.hmac(`email:${this.normalizeEmail(email)}`); }
  sourceHash(source: string): string { return this.hmac(`source:${source}`); }
  randomToken(bytes = 32): string { return randomBytes(bytes).toString('base64url'); }
  randomOtp(): string { return String(randomInt(100000, 1000000)); }
  async hashSecret(secret: string): Promise<string> { return argon2.hash(`${secret}:${this.config.authPepper}`, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }); }
  async verifySecret(hash: string, secret: string): Promise<boolean> { return argon2.verify(hash, `${secret}:${this.config.authPepper}`); }

  signAccessToken(payload: { sub: string; sid: string; sv: number; jti: string }): string {
    const now = Math.floor(Date.now() / 1000);
    const header = this.base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = this.base64url(JSON.stringify({ ...payload, iat: now, exp: now + this.config.accessTokenTtlSeconds, iss: 'farmer-marketplace-api', aud: 'farmer-marketplace-web' }));
    const data = `${header}.${body}`;
    return `${data}.${createHmac('sha256', this.config.authJwtSecret).update(data).digest('base64url')}`;
  }

  verifyAccessToken(token: string): { sub: string; sid: string; sv: number; jti: string } {
    const [header, body, signature] = token.split('.');
    if (!header || !body || !signature) throw new Error('Invalid token.');
    const data = `${header}.${body}`;
    const expected = createHmac('sha256', this.config.authJwtSecret).update(data).digest();
    const provided = Buffer.from(signature, 'base64url');
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) throw new Error('Invalid token signature.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (payload.iss !== 'farmer-marketplace-api' || payload.aud !== 'farmer-marketplace-web' || typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) throw new Error('Expired token.');
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string' || typeof payload.sv !== 'number' || typeof payload.jti !== 'string') throw new Error('Invalid token payload.');
    return { sub: payload.sub, sid: payload.sid, sv: payload.sv, jti: payload.jti };
  }

  private hmac(value: string): string { return createHmac('sha256', this.config.authPepper).update(value).digest('hex'); }
  private base64url(value: string): string { return Buffer.from(value).toString('base64url'); }
}
