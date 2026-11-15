import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  VerificationSubjectType,
  VerificationSubmissionStatus,
} from '@prisma/client';
import { AuthCryptoService } from '../auth/auth-crypto.service';
import {
  DemoHumanVerifyProduceDto,
  DemoPlaceBidDto,
  DemoSetGeminiKeyDto,
  DemoVerificationDecisionDto,
  DemoWhatsAppSendDto,
  SwitchDemoPersonaDto,
} from './demo.dto';
import { DemoService } from './demo.service';

@Controller('demo')
export class DemoController {
  constructor(
    private readonly demoService: DemoService,
    private readonly authCrypto: AuthCryptoService,
  ) {}

  @Post('switch')
  @HttpCode(HttpStatus.OK)
  switchPersona(@Body() body: SwitchDemoPersonaDto) {
    return this.demoService.switchPersona(body.persona);
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  resetDemoData() {
    return this.demoService.resetDemoData();
  }

  @Get('verification-cases')
  listVerificationCases(
    @Query('status') status?: VerificationSubmissionStatus,
    @Query('subjectType') subjectType?: VerificationSubjectType,
  ) {
    return this.demoService.listVerificationCases({ status, subjectType });
  }

  @Post('verification-cases/:id/decision')
  @HttpCode(HttpStatus.OK)
  decideVerificationCase(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DemoVerificationDecisionDto,
    @Headers('authorization') authorization?: string,
  ) {
    const actorUserId = this.tryExtractUserId(authorization);
    return this.demoService.decideVerificationCase(id, body, actorUserId);
  }

  @Get('whatsapp-state')
  getWhatsAppState() {
    return this.demoService.getWhatsAppState();
  }

  @Post('whatsapp-send')
  @HttpCode(HttpStatus.OK)
  sendWhatsAppMessage(@Body() body: DemoWhatsAppSendDto) {
    return this.demoService.sendWhatsAppMessage(body);
  }

  @Post('place-bid')
  @HttpCode(HttpStatus.OK)
  placeBid(@Body() body: DemoPlaceBidDto) {
    return this.demoService.placeBid(body);
  }

  @Post('produce-listings/:id/human-verify')
  @HttpCode(HttpStatus.OK)
  humanVerifyProduceListing(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DemoHumanVerifyProduceDto,
  ) {
    return this.demoService.humanVerifyProduceListing(id, body);
  }

  @Post('gemini-key')
  @HttpCode(HttpStatus.OK)
  configureAndTestGeminiKey(@Body() body: DemoSetGeminiKeyDto) {
    return this.demoService.configureAndTestGeminiKey(body.apiKey);
  }

  private tryExtractUserId(authorization?: string): string | null {
    if (!authorization?.startsWith('Bearer ')) {
      return null;
    }
    try {
      const claims = this.authCrypto.verifyAccessToken(authorization.slice(7));
      return claims.sub;
    } catch {
      return null;
    }
  }
}
