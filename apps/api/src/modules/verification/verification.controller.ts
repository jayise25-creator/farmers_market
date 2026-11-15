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
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthCryptoService } from '../auth/auth-crypto.service';
import { AuthGuard } from '../auth/auth.guard';
import { AuthRequest } from '../auth/auth.types';
import {
  AddVerificationDocumentDto,
  ListVerificationCasesQueryDto,
  RecordVerificationDecisionDto,
} from './verification.dto';
import { VerificationService } from './verification.service';

@Controller('verification')
export class VerificationController {
  constructor(
    private readonly verificationService: VerificationService,
    private readonly authCrypto: AuthCryptoService,
  ) {}

  @Get('my-case')
  @UseGuards(AuthGuard)
  getMyCase(@Req() request: AuthRequest) {
    return this.verificationService.getMyCase(request.auth!.userId);
  }

  @Post('my-case/documents')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.CREATED)
  addDocumentToMyCase(
    @Req() request: AuthRequest,
    @Body() body: AddVerificationDocumentDto,
  ) {
    return this.verificationService.addDocumentToMyCase(request.auth!.userId, body);
  }

  @Get('cases')
  listCases(@Query() query: ListVerificationCasesQueryDto) {
    return this.verificationService.listCases(query);
  }

  @Get('cases/:id')
  getCaseById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.verificationService.getCaseById(id);
  }

  @Post('cases/:id/decision')
  @HttpCode(HttpStatus.OK)
  recordDecision(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: RecordVerificationDecisionDto,
    @Headers('authorization') authorization?: string,
  ) {
    const actorUserId = this.tryExtractUserId(authorization);
    return this.verificationService.recordDecision(id, body, actorUserId);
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
