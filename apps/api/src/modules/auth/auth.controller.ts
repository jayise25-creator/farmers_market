import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, NotFoundException, Param, Patch, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { IsEmail, IsEnum, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { OtpPurpose } from '@prisma/client';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { AuthRequest } from './auth.types';
import {
  ConsoleDevOtpDeliveryAdapter,
  TestOtpCaptureAdapter,
} from './otp-delivery.adapters';

class RequestOtpDto { @IsString() @Matches(/^\+[1-9]\d{7,14}$/) phoneNumber!: string; @IsEnum(OtpPurpose) purpose!: OtpPurpose; }
class RequestEmailOtpDto {
  @IsEmail() @MaxLength(320) email!: string;
  @IsEnum(OtpPurpose) purpose!: OtpPurpose;
}
class VerifyOtpDto {
  @IsString() challengeId!: string;
  @IsString() @Length(6, 6) code!: string;
  @IsString() @Matches(/^\+[1-9]\d{7,14}$/) phoneNumber!: string;
  @IsOptional() @IsEnum(['FARMER', 'BUYER', 'VERIFICATION_OFFICER'] as const) registrationRole?: 'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER';
  @IsOptional() @IsString() @MaxLength(160) displayName?: string;
}
class VerifyEmailOtpDto {
  @IsString() challengeId!: string;
  @IsString() @Length(6, 6) code!: string;
  @IsEmail() @MaxLength(320) email!: string;
  @IsOptional() @IsEnum(['FARMER', 'BUYER', 'VERIFICATION_OFFICER'] as const) registrationRole?: 'FARMER' | 'BUYER' | 'VERIFICATION_OFFICER';
  @IsOptional() @IsString() @MaxLength(160) displayName?: string;
  @IsOptional() @IsString() @Matches(/^\+[1-9]\d{7,14}$/) phoneNumber?: string;
}
class RefreshDto { @IsString() refreshToken!: string; }
class UpdateMeDto {
  @IsOptional() @IsString() @MaxLength(160) displayName?: string;
  @IsOptional() @IsIn(['en', 'hi', 'kn']) preferredLocale?: 'en' | 'hi' | 'kn';
  @IsOptional() @IsString() @MaxLength(200) location?: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly testOtpAdapter: TestOtpCaptureAdapter,
    private readonly consoleOtpAdapter: ConsoleDevOtpDeliveryAdapter,
  ) {}
  @Post('otp/challenges')
  async requestOtp(@Body() body: RequestOtpDto, @Headers('x-forwarded-for') forwardedFor: string | undefined, @Headers('user-agent') userAgent: string | undefined, @Req() request: { requestId?: string }): Promise<{ challengeId: string; expiresAt: Date }> {
    return this.auth.requestOtp(body.phoneNumber, body.purpose, forwardedFor?.split(',')[0]?.trim() ?? 'unknown', { userAgent, requestId: request.requestId });
  }
  @Get('otp/challenges/:id/test-code')
  getTestOtpCode(@Param('id') challengeId: string): { code: string } {
    if (process.env.NODE_ENV !== 'test') {
      throw new NotFoundException('Not found.');
    }
    const code = this.testOtpAdapter.peek(challengeId) ?? this.consoleOtpAdapter.peekTestCode(challengeId);
    if (!code) {
      throw new NotFoundException('OTP code not found.');
    }
    return { code };
  }
  @Post('otp/challenges/:id/verify')
  async verifyOtp(@Param('id') challengeId: string, @Body() body: VerifyOtpDto, @Headers('user-agent') userAgent: string | undefined, @Req() request: { requestId?: string; ip?: string }) {
    if (challengeId !== body.challengeId) throw new UnauthorizedException('OTP challenge is invalid.');
    return this.auth.verifyOtp({ ...body, challengeId, metadata: { ip: request.ip, userAgent, requestId: request.requestId } });
  }
  @Post('email-otp/challenges')
  async requestEmailOtp(
    @Body() body: RequestEmailOtpDto,
    @Headers('x-forwarded-for') forwardedFor: string | undefined,
    @Headers('user-agent') userAgent: string | undefined,
    @Req() request: { requestId?: string },
  ): Promise<{ challengeId: string; expiresAt: Date }> {
    return this.auth.requestEmailOtp(
      body.email,
      body.purpose,
      forwardedFor?.split(',')[0]?.trim() ?? 'unknown',
      { userAgent, requestId: request.requestId },
    );
  }
  @Post('email-otp/challenges/:id/verify')
  async verifyEmailOtp(
    @Param('id') challengeId: string,
    @Body() body: VerifyEmailOtpDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Req() request: { requestId?: string; ip?: string },
  ) {
    if (challengeId !== body.challengeId) throw new UnauthorizedException('OTP challenge is invalid.');
    return this.auth.verifyEmailOtp({
      ...body,
      challengeId,
      metadata: { ip: request.ip, userAgent, requestId: request.requestId },
    });
  }
  @Get('me') @UseGuards(AuthGuard)
  me(@Req() request: AuthRequest) {
    return this.auth.getMe(request.auth!.userId);
  }
  @Patch('me') @UseGuards(AuthGuard)
  updateMe(@Req() request: AuthRequest, @Body() body: UpdateMeDto) {
    return this.auth.updateMe(request.auth!.userId, body);
  }
  @Post('refresh') @HttpCode(HttpStatus.OK)
  async refresh(@Body() body: RefreshDto, @Headers('user-agent') userAgent: string | undefined, @Req() request: { requestId?: string; ip?: string }): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> { return this.auth.refresh(body.refreshToken, { ip: request.ip, userAgent, requestId: request.requestId }); }
  @Post('logout') @UseGuards(AuthGuard) @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: AuthRequest & { requestId?: string }): Promise<void> { await this.auth.logout(request.auth!.sessionId, request.auth!.userId, request.requestId); }
  @Get('sessions') @UseGuards(AuthGuard)
  sessions(@Req() request: AuthRequest): Promise<Array<{ id: string; deviceName: string | null; createdAt: Date; lastUsedAt: Date; expiresAt: Date }>> { return this.auth.listSessions(request.auth!.userId); }
  @Delete('sessions/:id') @UseGuards(AuthGuard) @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(@Param('id') sessionId: string, @Req() request: AuthRequest & { requestId?: string }): Promise<void> { if (sessionId === sessionId && sessionId === request.auth!.sessionId) await this.auth.logout(sessionId, request.auth!.userId, request.requestId); else await this.auth.revokeOwnedSession(sessionId, request.auth!.userId, 'USER_REVOCATION', request.requestId); }
  @Post('sessions/revoke-others') @UseGuards(AuthGuard) @HttpCode(HttpStatus.NO_CONTENT)
  async revokeOthers(@Req() request: AuthRequest & { requestId?: string }): Promise<void> { await this.auth.revokeOtherSessions(request.auth!.userId, request.auth!.sessionId, request.requestId); }
}
