import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsString, Matches, MinLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { AuthRequest } from '../auth/auth.types';
import { OrganisationsService } from './organisations.service';
class CreateOrganisationDto { @IsString() @MinLength(2) legalName!: string; }
class InviteDto { @IsString() @Matches(/^\+[1-9]\d{7,14}$/) phoneNumber!: string; }
class AcceptInvitationDto { @IsString() token!: string; }
@Controller()
export class OrganisationsController {
  constructor(private readonly organisations: OrganisationsService) {}
  @Post('organisations') @UseGuards(AuthGuard) create(@Body() body: CreateOrganisationDto, @Req() request: AuthRequest) { return this.organisations.create(request.auth!.userId, body.legalName); }
  @Post('organisations/:id/invitations') @UseGuards(AuthGuard) invite(@Param('id') id: string, @Body() body: InviteDto, @Req() request: AuthRequest) { return this.organisations.invite(id, request.auth!.userId, body.phoneNumber); }
  @Post('organisation-invitations/accept') @UseGuards(AuthGuard) accept(@Body() body: AcceptInvitationDto, @Req() request: AuthRequest): Promise<void> { return this.organisations.accept(body.token, request.auth!.userId); }
  @Get('organisations/:id/members') @UseGuards(AuthGuard) members(@Param('id') id: string, @Req() request: AuthRequest) { return this.organisations.listMembers(id, request.auth!.userId); }
  @Delete('organisations/:organisationId/members/:memberId') @UseGuards(AuthGuard) revokeMember(@Param('organisationId') organisationId: string, @Param('memberId') memberId: string, @Req() request: AuthRequest): Promise<void> { return this.organisations.revokeMember(organisationId, memberId, request.auth!.userId); }
  @Delete('organisations/:organisationId/invitations/:invitationId') @UseGuards(AuthGuard) revoke(@Param('organisationId') organisationId: string, @Param('invitationId') invitationId: string, @Req() request: AuthRequest): Promise<void> { return this.organisations.revokeInvitation(organisationId, invitationId, request.auth!.userId); }
}
