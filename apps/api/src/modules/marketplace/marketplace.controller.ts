import { createReadStream, existsSync, statSync } from 'node:fs';
import * as path from 'node:path';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  DeliveryMode,
  MarketChannel,
  VerificationSubjectType,
  VerificationSubmissionStatus,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthGuard } from '../auth/auth.guard';
import { AuthRequest } from '../auth/auth.types';
import { DemoVerificationDecisionDto } from '../demo/demo.dto';
import { MarketplaceService } from './marketplace.service';

class SaveFarmerDraftDto {
  @IsOptional() @IsString() @MaxLength(160) cropName?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) quantityKg?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) reservePricePerKg?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) biddingDurationHours?: number;
  @IsOptional() @IsString() @MaxLength(200) location?: string;
  @IsOptional() @IsIn(['en', 'hi', 'kn']) preferredLocale?: 'en' | 'hi' | 'kn';
  @IsOptional() @IsString() @MaxLength(40) step?: string;
}

class CreateFarmerListingDto {
  @IsString() @MinLength(2) @MaxLength(160) cropName!: string;
  @Type(() => Number) @IsInt() @Min(1) quantityKg!: number;
  @Type(() => Number) @IsInt() @Min(1) reservePricePerKg!: number;
  @Type(() => Number) @IsInt() @Min(1) biddingDurationHours!: number;
  @IsOptional() @IsString() @MaxLength(200) location?: string;
  @IsString() @MaxLength(15_000_000) mediaBase64!: string;
  @IsOptional() @IsString() @MaxLength(128) mediaMimeType?: string;
  @IsOptional() @IsBoolean() forceForwardToInspector?: boolean;
}

class ConfirmPublishDto {
  @IsIn(['CONFIRM', 'CANCEL']) decision!: 'CONFIRM' | 'CANCEL';
}

class FarmerBidDecisionDto {
  @IsIn(['ACCEPT_BID', 'WITHDRAW_SELL_ELSEWHERE'])
  decision!: 'ACCEPT_BID' | 'WITHDRAW_SELL_ELSEWHERE';

  @IsOptional() @IsString() @MaxLength(80) bidId?: string;
  @IsOptional() @IsString() @MaxLength(80) aliasCode?: string;
}

class PlaceBuyerBidDto {
  @Type(() => Number) @IsInt() @Min(1) amountPerKg!: number;
  @IsIn(['FARM_GATE_PICKUP', 'HUB_DELIVERY']) deliveryMode!: DeliveryMode;
}

class InspectorReviewListingDto {
  @IsIn(['APPROVE', 'REJECT']) decision!: 'APPROVE' | 'REJECT';
  @IsOptional() @IsString() @MaxLength(32) verifiedGrade?: string;
  @IsOptional() @IsString() @MaxLength(2000) inspectorNotes?: string;
}

interface CropImageStreamWriter {
  status(code: number): CropImageStreamWriter;
  setHeader(name: string, value: string | number): void;
  end(body?: string): void;
}

function resolveCropPhotoPath(slug: string): string | null {
  if (!/^[a-z0-9-]+(?:\.jpg)?$/i.test(slug)) return null;
  const normalized = slug.toLowerCase().endsWith('.jpg')
    ? slug.toLowerCase()
    : `${slug.toLowerCase()}.jpg`;
  const candidates = [
    path.resolve(__dirname, '../../../assets/crops', normalized),
    path.resolve(__dirname, '../../../../assets/crops', normalized),
    path.resolve(process.cwd(), 'apps/api/assets/crops', normalized),
    path.resolve(process.cwd(), 'assets/crops', normalized),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

@Controller('marketplace')
export class MarketplaceController {
  constructor(
    private readonly marketplace: MarketplaceService,
    private readonly prisma: PrismaService,
  ) {}

  // ================= FARMER ENDPOINTS =================

  @Get('farmer/dashboard')
  @UseGuards(AuthGuard)
  getFarmerDashboard(@Req() req: AuthRequest) {
    return this.marketplace.getFarmerDashboard(req.auth!.userId);
  }

  @Put('farmer/draft')
  @UseGuards(AuthGuard)
  saveFarmerDraft(@Req() req: AuthRequest, @Body() body: SaveFarmerDraftDto) {
    return this.marketplace.saveFarmerDraft(req.auth!.userId, body);
  }

  @Post('farmer/listings')
  @UseGuards(AuthGuard)
  async createFarmerListing(
    @Req() req: AuthRequest,
    @Body() body: CreateFarmerListingDto,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.userId },
    });
    return this.marketplace.createFarmerListing({
      farmerUserId: user.id,
      farmerPhone: user.phoneNumber,
      farmerName: user.displayName ?? 'Farmer',
      location: body.location?.trim() || 'Haveri, Karnataka',
      sourceChannel: MarketChannel.WEB,
      cropName: body.cropName.trim(),
      quantityKg: body.quantityKg,
      reservePricePerKg: body.reservePricePerKg,
      biddingDurationHours: body.biddingDurationHours,
      mediaBase64: body.mediaBase64,
      mediaMimeType: body.mediaMimeType,
      forceForwardToInspector: body.forceForwardToInspector,
    });
  }

  @Post('farmer/listings/:id/confirm-publish')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  async confirmPublish(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ConfirmPublishDto,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.userId },
    });
    return this.marketplace.confirmOrCancelFarmerPublish({
      listingId: id,
      actorPhoneOrUserId: { userId: user.id, phoneNumber: user.phoneNumber },
      decision: body.decision,
    });
  }

  @Post('farmer/listings/:id/decide')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  async decideBid(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: FarmerBidDecisionDto,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.userId },
    });
    return this.marketplace.decideFarmerBidOrWithdraw({
      listingId: id,
      actorPhoneOrUserId: { userId: user.id, phoneNumber: user.phoneNumber },
      decision: body.decision,
      bidId: body.bidId,
      aliasCode: body.aliasCode,
    });
  }

  // ================= BUYER ENDPOINTS =================

  @Get('crop-photo/:slug')
  streamCropPhoto(
    @Param('slug') slug: string,
    @Res() res: CropImageStreamWriter,
  ): void {
    const filePath = resolveCropPhotoPath(slug);
    if (!filePath) {
      res.status(HttpStatus.NOT_FOUND).end('Crop photo not found');
      return;
    }
    const stat = statSync(filePath);
    res.status(HttpStatus.OK);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    createReadStream(filePath).pipe(res as unknown as NodeJS.WritableStream);
  }

  @Get('buyer/listings')
  listLiveBuyerLots(
    @Query('crop') crop?: string,
    @Query('grade') grade?: string,
  ) {
    return this.marketplace.listLiveBuyerLots({ crop, grade });
  }

  @Get('buyer/me')
  @UseGuards(AuthGuard)
  getBuyerActivity(@Req() req: AuthRequest) {
    return this.marketplace.getBuyerActivity(req.auth!.userId);
  }

  @Post('buyer/listings/:id/bids')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  placeBuyerBid(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: PlaceBuyerBidDto,
  ) {
    return this.marketplace.placeBuyerBid({
      listingId: id,
      buyerUserId: req.auth!.userId,
      amountPerKg: body.amountPerKg,
      deliveryMode: body.deliveryMode,
    });
  }

  // ================= INSPECTOR & COORDINATOR ENDPOINTS =================

  @Get('inspector/queue')
  @UseGuards(AuthGuard)
  getInspectorQueue(
    @Query('kycStatus') kycStatus?: VerificationSubmissionStatus,
    @Query('subjectType') subjectType?: VerificationSubjectType,
  ) {
    return this.marketplace.getInspectorQueue({ kycStatus, subjectType });
  }

  @Post('inspector/listings/:id/review')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  reviewCropListing(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: InspectorReviewListingDto,
  ) {
    return this.marketplace.reviewCropListingAsInspector({
      listingId: id,
      inspectorUserId: req.auth!.userId,
      decision: body.decision,
      verifiedGrade: body.verifiedGrade,
      inspectorNotes: body.inspectorNotes,
    });
  }

  @Post('inspector/kyc/:id/decision')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  decideKycCase(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DemoVerificationDecisionDto,
  ) {
    return this.marketplace.decideKycCaseAsInspector({
      caseId: id,
      decision: body.decision,
      officerNotes: body.officerNotes,
      notes: body.notes,
      inspectorUserId: req.auth!.userId,
    });
  }
}
