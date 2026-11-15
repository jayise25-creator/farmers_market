import { Injectable } from '@nestjs/common';
import { AppEnvironment, validateEnvironment } from './environment';
import { loadWorkspaceEnv } from './load-env';

@Injectable()
export class AppConfigService {
  private readonly environment: AppEnvironment;

  constructor() {
    loadWorkspaceEnv();
    this.environment = validateEnvironment(process.env);
  }

  get nodeEnv(): AppEnvironment['nodeEnv'] { return this.environment.nodeEnv; }
  get port(): number { return this.environment.port; }
  get databaseUrl(): string { return this.environment.databaseUrl; }
  get logLevel(): AppEnvironment['logLevel'] { return this.environment.logLevel; }
  get authJwtSecret(): string { return this.environment.authJwtSecret; }
  get authPepper(): string { return this.environment.authPepper; }
  get invitationUrlBase(): string { return this.environment.invitationUrlBase; }
  get accessTokenTtlSeconds(): number { return this.environment.accessTokenTtlSeconds; }
  get refreshTokenTtlSeconds(): number { return this.environment.refreshTokenTtlSeconds; }
  get otpTtlSeconds(): number { return this.environment.otpTtlSeconds; }
  get invitationTtlSeconds(): number { return this.environment.invitationTtlSeconds; }
}
