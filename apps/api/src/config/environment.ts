export type NodeEnvironment = 'development' | 'test' | 'production';

export interface AppEnvironment {
  nodeEnv: NodeEnvironment;
  port: number;
  databaseUrl: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  authJwtSecret: string;
  authPepper: string;
  invitationUrlBase: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  otpTtlSeconds: number;
  invitationTtlSeconds: number;
}

const supportedNodeEnvironments = new Set<NodeEnvironment>(['development', 'test', 'production']);
const logLevels = new Set<AppEnvironment['logLevel']>(['debug', 'info', 'warn', 'error']);

export function validateEnvironment(values: NodeJS.ProcessEnv): AppEnvironment {
  const nodeEnv = (values.NODE_ENV ?? 'development') as NodeEnvironment;
  const port = Number(values.API_PORT ?? '3001');
  const databaseUrl = values.DATABASE_URL;
  const logLevel = (values.LOG_LEVEL ?? 'info') as AppEnvironment['logLevel'];
  const authJwtSecret = values.AUTH_JWT_SECRET ?? '';
  const authPepper = values.AUTH_PEPPER ?? '';
  const invitationUrlBase = values.INVITATION_URL_BASE ?? 'http://localhost:3000/organisation-invitations/accept';
  const accessTokenTtlSeconds = Number(values.AUTH_ACCESS_TOKEN_TTL_SECONDS ?? '900');
  const refreshTokenTtlSeconds = Number(values.AUTH_REFRESH_TOKEN_TTL_SECONDS ?? '2592000');
  const otpTtlSeconds = Number(values.OTP_TTL_SECONDS ?? '600');
  const invitationTtlSeconds = Number(values.ORGANISATION_INVITATION_TTL_SECONDS ?? '259200');

  if (!supportedNodeEnvironments.has(nodeEnv)) throw new Error('NODE_ENV must be development, test, or production.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT must be a valid TCP port.');
  if (!databaseUrl?.startsWith('postgresql://')) throw new Error('DATABASE_URL must be a PostgreSQL connection string.');
  if (!logLevels.has(logLevel)) throw new Error('LOG_LEVEL must be debug, info, warn, or error.');
  if (authJwtSecret.length < 32 || authPepper.length < 32) throw new Error('AUTH_JWT_SECRET and AUTH_PEPPER must each be at least 32 characters.');
  if (!Number.isInteger(accessTokenTtlSeconds) || accessTokenTtlSeconds < 60) throw new Error('AUTH_ACCESS_TOKEN_TTL_SECONDS must be at least 60.');
  if (!Number.isInteger(refreshTokenTtlSeconds) || refreshTokenTtlSeconds < 3600) throw new Error('AUTH_REFRESH_TOKEN_TTL_SECONDS must be at least 3600.');
  if (!Number.isInteger(otpTtlSeconds) || otpTtlSeconds < 60 || otpTtlSeconds > 3600) throw new Error('OTP_TTL_SECONDS must be 60–3600.');
  if (!Number.isInteger(invitationTtlSeconds) || invitationTtlSeconds < 3600 || invitationTtlSeconds > 604800) throw new Error('ORGANISATION_INVITATION_TTL_SECONDS must be 1 hour–7 days.');

  return { nodeEnv, port, databaseUrl, logLevel, authJwtSecret, authPepper, invitationUrlBase, accessTokenTtlSeconds, refreshTokenTtlSeconds, otpTtlSeconds, invitationTtlSeconds };
}
