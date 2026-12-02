import * as fs from 'node:fs';
import * as path from 'node:path';
import * as dotenv from 'dotenv';

let envLoaded = false;

export function loadWorkspaceEnv(): void {
  if (envLoaded) {
    return;
  }
  envLoaded = true;

  if (process.env.NODE_ENV !== 'test') {
    const candidates = [
      path.resolve(process.cwd(), '.env'),
      path.resolve(process.cwd(), '../../.env'),
      path.resolve(__dirname, '../../../.env'),
      path.resolve(__dirname, '../../../../.env'),
    ];

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        dotenv.config({ path: candidate });
        break;
      }
    }
  }

  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv === 'development') {
    process.env.NODE_ENV = 'development';
    process.env.API_PORT ??= '3001';
    process.env.ENABLE_DEV_OTP_CONSOLE ??= 'true';
    process.env.ENABLE_PILOT_OTP ??= 'true';
    if (!process.env.AUTH_JWT_SECRET || process.env.AUTH_JWT_SECRET.length < 32) {
      process.env.AUTH_JWT_SECRET =
        'dev-only-jwt-secret-minimum-32-chars-farmer-marketplace';
    }
    if (!process.env.AUTH_PEPPER || process.env.AUTH_PEPPER.length < 32) {
      process.env.AUTH_PEPPER =
        'dev-only-auth-pepper-minimum-32-chars-farmer-marketplace';
    }
  }
}
