import { AppConfigService } from '../../src/config/app-config.service';
import { AuthCryptoService } from '../../src/modules/auth/auth-crypto.service';

describe('AuthCryptoService', () => {
  const config = { authJwtSecret: 'j'.repeat(32), authPepper: 'p'.repeat(32), accessTokenTtlSeconds: 60 } as AppConfigService;
  const service = new AuthCryptoService(config);
  it('normalises and HMAC-protects mobile numbers', () => {
    expect(service.normalizePhone('+91 98765 43210')).toBe('+919876543210');
    expect(service.phoneHash('+919876543210')).not.toContain('98765');
  });
  it('creates cryptographically signed expiring access tokens', () => {
    const token = service.signAccessToken({ sub: 'user', sid: 'session', sv: 1, jti: 'token' });
    expect(service.verifyAccessToken(token)).toMatchObject({ sub: 'user', sid: 'session', sv: 1 });
    expect(() => service.verifyAccessToken(`${token}x`)).toThrow();
  });
  it('hashes OTP/refresh secrets without retaining plaintext', async () => {
    const hash = await service.hashSecret('123456');
    expect(hash).not.toContain('123456');
    await expect(service.verifySecret(hash, '123456')).resolves.toBe(true);
    await expect(service.verifySecret(hash, '000000')).resolves.toBe(false);
  });
});
