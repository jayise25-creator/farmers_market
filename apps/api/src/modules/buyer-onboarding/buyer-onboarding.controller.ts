import { Body, Controller, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { AuthRequest } from '../auth/auth.types';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import {
  SaveIndividualDraftDto,
  SaveOrganisationDraftDto,
  UpdateBuyerProfileDto,
} from './buyer-onboarding.dto';
import { BuyerOnboardingService } from './buyer-onboarding.service';

@Controller('buyer')
@UseGuards(AuthGuard, PermissionsGuard)
export class BuyerOnboardingController {
  constructor(private readonly onboarding: BuyerOnboardingService) {}

  @Get('onboarding')
  @RequirePermissions('buyer.profile.read')
  getOnboarding(@Req() request: AuthRequest) {
    return this.onboarding.getOnboarding(request.auth!.userId);
  }

  @Patch('onboarding/individual')
  @RequirePermissions('buyer.profile.write')
  saveIndividualDraft(@Req() request: AuthRequest, @Body() body: SaveIndividualDraftDto) {
    return this.onboarding.saveIndividualDraft(request.auth!.userId, body);
  }

  @Post('onboarding/individual/submit')
  @RequirePermissions('buyer.onboarding.submit')
  submitIndividual(@Req() request: AuthRequest) {
    return this.onboarding.submitIndividual(request.auth!.userId);
  }

  @Patch('onboarding/organisation')
  @RequirePermissions('buyer.profile.write')
  saveOrganisationDraft(@Req() request: AuthRequest, @Body() body: SaveOrganisationDraftDto) {
    return this.onboarding.saveOrganisationDraft(request.auth!.userId, body);
  }

  @Post('onboarding/organisation/submit')
  @RequirePermissions('buyer.onboarding.submit')
  submitOrganisation(@Req() request: AuthRequest) {
    return this.onboarding.submitOrganisation(request.auth!.userId);
  }

  @Patch('profile')
  @RequirePermissions('buyer.profile.write')
  updateProfile(@Req() request: AuthRequest, @Body() body: UpdateBuyerProfileDto) {
    return this.onboarding.updateProfile(request.auth!.userId, body);
  }
}
