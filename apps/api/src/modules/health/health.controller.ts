import { Controller, Get } from '@nestjs/common';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  live(): { status: 'ok' } { return { status: 'ok' }; }

  @Get('ready')
  async ready(): Promise<{ status: 'ok'; database: 'ready' }> { return this.healthService.ready(); }
}
