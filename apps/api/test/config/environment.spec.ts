import { validateEnvironment } from '../../src/config/environment';

describe('validateEnvironment', () => {
  const base = { NODE_ENV: 'test', API_PORT: '3001', DATABASE_URL: 'postgresql://user:pass@localhost:5432/test', LOG_LEVEL: 'info', AUTH_JWT_SECRET: 'a'.repeat(32), AUTH_PEPPER: 'b'.repeat(32) };

  it('accepts a safe PostgreSQL configuration', () => {
    expect(validateEnvironment(base)).toMatchObject({ nodeEnv: 'test', port: 3001 });
  });

  it('rejects non-PostgreSQL database URLs', () => {
    expect(() => validateEnvironment({ ...base, DATABASE_URL: 'mysql://invalid' })).toThrow('DATABASE_URL');
  });
});
