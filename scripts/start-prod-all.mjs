import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const rawDbUrl = process.env.DATABASE_URL || '';
const normalizedDbUrl = rawDbUrl.startsWith('postgres://')
  ? rawDbUrl.replace(/^postgres:\/\//, 'postgresql://')
  : rawDbUrl;

const serviceTarget = (process.env.SERVICE_TARGET || 'all').trim();

const env = {
  ...process.env,
  DATABASE_URL: normalizedDbUrl,
  NODE_ENV: process.env.NODE_ENV || 'production',
  API_PORT: process.env.API_PORT || '3001',
  BUYER_PORT: process.env.BUYER_PORT || '3002',
  ADMIN_PORT: process.env.ADMIN_PORT || '3003',
  PORT: process.env.PORT || '3000',
  ENABLE_DEMO_MODE: process.env.ENABLE_DEMO_MODE ?? 'true',
  NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE ?? 'true',
  API_INTERNAL_URL: process.env.API_INTERNAL_URL || 'http://127.0.0.1:3001/api/v1',
  BUYER_INTERNAL_URL: process.env.BUYER_INTERNAL_URL || 'http://127.0.0.1:3002',
  ADMIN_INTERNAL_URL: process.env.ADMIN_INTERNAL_URL || 'http://127.0.0.1:3003',
  AUTH_JWT_SECRET:
    process.env.AUTH_JWT_SECRET && process.env.AUTH_JWT_SECRET.length >= 32
      ? process.env.AUTH_JWT_SECRET
      : 'prod-demo-jwt-secret-minimum-32-chars-farmer-marketplace',
  AUTH_PEPPER:
    process.env.AUTH_PEPPER && process.env.AUTH_PEPPER.length >= 32
      ? process.env.AUTH_PEPPER
      : 'prod-demo-auth-pepper-minimum-32-chars-farmer-marketplace',
};

if (serviceTarget === 'all' || serviceTarget === 'api') {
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
}

const children = [];

function startChild(name, command, args, extraEnv = {}) {
  console.log(`[start-prod-all] Starting ${name}...`);
  const child = spawn(command, args, {
    cwd: rootDir,
    env: { ...env, ...extraEnv },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  children.push(child);
  return child;
}

if (serviceTarget === 'buyer-web') {
  startChild(`Buyer Web on ${env.PORT}`, 'npx', [
    'next',
    'start',
    'apps/buyer-web',
    '-p',
    env.PORT,
    '-H',
    '0.0.0.0',
  ]);
} else if (serviceTarget === 'admin-web') {
  startChild(`Admin Web on ${env.PORT}`, 'npx', [
    'next',
    'start',
    'apps/admin-web',
    '-p',
    env.PORT,
    '-H',
    '0.0.0.0',
  ]);
} else if (serviceTarget === 'api') {
  startChild(`NestJS API on ${env.API_PORT}`, 'node', ['apps/api/dist/main.js']);
} else {
  startChild(`NestJS API on ${env.API_PORT}`, 'node', ['apps/api/dist/main.js']);
  startChild(
    `Buyer Portal Website on ${env.BUYER_PORT}`,
    'npx',
    [
      'next',
      'start',
      'apps/buyer-web',
      '-p',
      env.BUYER_PORT,
      '-H',
      '127.0.0.1',
    ],
    { NEXT_PUBLIC_BASE_PATH: '/buyer-site', PORT: env.BUYER_PORT },
  );
  startChild(
    `Admin & Inspector Website on ${env.ADMIN_PORT}`,
    'npx',
    [
      'next',
      'start',
      'apps/admin-web',
      '-p',
      env.ADMIN_PORT,
      '-H',
      '127.0.0.1',
    ],
    { NEXT_PUBLIC_BASE_PATH: '/admin-site', PORT: env.ADMIN_PORT },
  );
  startChild(`Gateway & Unified Web on ${env.PORT}`, 'npx', [
    'next',
    'start',
    'apps/web',
    '-p',
    env.PORT,
    '-H',
    '0.0.0.0',
  ]);
}

const shutdown = (signal) => {
  console.log(`[start-prod-all] Received ${signal}, shutting down...`);
  for (const child of children) {
    child.kill('SIGTERM');
  }
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
