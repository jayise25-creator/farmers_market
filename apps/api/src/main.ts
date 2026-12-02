import 'reflect-metadata';
import { INestApplication, LoggerService, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { loadWorkspaceEnv } from './config/load-env';

loadWorkspaceEnv();

import { AppModule } from './app.module';
import { AppExceptionFilter } from './common/http/app-exception.filter';
import { ApiResponseInterceptor } from './common/http/api-response.interceptor';
import { RequestIdMiddleware } from './common/request-context/request-id.middleware';
import { JsonLogger } from './common/logging/json.logger';
import { AppConfigService } from './config/app-config.service';

export async function createApiApplication(logger: LoggerService = new JsonLogger()): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger });
  app.useBodyParser('json', {
    limit: '15mb',
    verify: (req: { rawBody?: Buffer }, _res: unknown, buf: Buffer) => {
      req.rawBody = Buffer.from(buf);
    },
  });
  app.setGlobalPrefix('api/v1');
  const rawCors = process.env.API_CORS_ORIGINS;
  const allowAnyOrigin =
    !rawCors ||
    rawCors === '*' ||
    rawCors === 'http://localhost:3000' ||
    process.env.NODE_ENV !== 'production';
  const allowedOrigins = (rawCors ?? 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: allowAnyOrigin ? true : allowedOrigins,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  const requestIdMiddleware = new RequestIdMiddleware();
  app.use(requestIdMiddleware.use.bind(requestIdMiddleware));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new ApiResponseInterceptor());
  app.useGlobalFilters(new AppExceptionFilter());
  app.enableShutdownHooks();
  return app;
}

async function bootstrap(): Promise<void> {
  const logger = new JsonLogger();
  const app = await createApiApplication(logger);
  const config = app.get(AppConfigService);
  await app.listen(config.port);
  logger.log({ event: 'api_started', port: config.port, environment: config.nodeEnv });
}

if (require.main === module) void bootstrap();
