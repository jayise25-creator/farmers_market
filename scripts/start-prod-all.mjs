import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const rawDbUrl = process.env.DATABASE_URL || '';
const normalizedDbUrl = rawDbUrl.startsWith('postgres://')
  ? rawDbUrl.replace(/^postgres:\/\//, 'postgresql://')
  : rawDbUrl;

const env = {
  ...process.env,
  DATABASE_URL: normalizedDbUrl,
  NODE_ENV: process.env.NODE_ENV || 'production',
  API_PORT: process.env.API_PORT || '3001',
  PORT: process.env.PORT || '3000',
  ENABLE_DEMO_MODE: process.env.ENABLE_DEMO_MODE ?? 'true',
  ENABLE_PILOT_OTP: process.env.ENABLE_PILOT_OTP ?? 'true',
  NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE ?? 'true',
  API_INTERNAL_URL: process.env.API_INTERNAL_URL || 'http://127.0.0.1:3001/api/v1',
  AUTH_JWT_SECRET:
    process.env.AUTH_JWT_SECRET && process.env.AUTH_JWT_SECRET.length >= 32
      ? process.env.AUTH_JWT_SECRET
      : 'prod-demo-jwt-secret-minimum-32-chars-farmer-marketplace',
  AUTH_PEPPER:
    process.env.AUTH_PEPPER && process.env.AUTH_PEPPER.length >= 32
      ? process.env.AUTH_PEPPER
      : 'prod-demo-auth-pepper-minimum-32-chars-farmer-marketplace',
};

console.log('[start-prod-all] Applying Prisma migrations...');
const migrate = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
  cwd: rootDir,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (migrate.status !== 0) {
  console.error('[start-prod-all] Prisma migrate deploy exited with code', migrate.status);
  process.exit(migrate.status ?? 1);
}

console.log('[start-prod-all] Seeding base roles and demo personas...');
spawnSync('npx', ['prisma', 'db', 'seed'], {
  cwd: rootDir,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

console.log('[start-prod-all] Starting NestJS API on port', env.API_PORT);
const apiProc = spawn('node', ['apps/api/dist/main.js'], {
  cwd: rootDir,
  env,
  stdio: 'inherit',
});

console.log('[start-prod-all] Starting Next.js Web on port', env.PORT);
const webProc = spawn(
  'npx',
  ['next', 'start', 'apps/web', '-p', env.PORT, '-H', '0.0.0.0'],
  {
    cwd: rootDir,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  },
);

const shutdown = (signal) => {
  console.log(`[start-prod-all] Received ${signal}, shutting down...`);
  apiProc.kill('SIGTERM');
  webProc.kill('SIGTERM');
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
