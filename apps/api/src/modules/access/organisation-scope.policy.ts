import { ForbiddenException, Injectable } from '@nestjs/common';

export interface OrganisationScope {
  organisationId?: string | null;
  isActive?: boolean;
}

@Injectable()
export class OrganisationScopePolicy {
  assertSameActiveOrganisation(actor: OrganisationScope, targetOrganisationId: string | null | undefined): void {
    if (!actor.organisationId || actor.isActive !== true || !targetOrganisationId || actor.organisationId !== targetOrganisationId) {
      throw new ForbiddenException('Organisation access is not permitted.');
    }
  }

  assertOwnedByFarmer(actorFarmerProfileId: string | null | undefined, targetFarmerProfileId: string | null | undefined): void {
    if (!actorFarmerProfileId || !targetFarmerProfileId || actorFarmerProfileId !== targetFarmerProfileId) {
      throw new ForbiddenException('Resource access is not permitted.');
    }
  }

  assertOwnedByBuyer(actorUserId: string | null | undefined, buyerProfileUserId: string | null | undefined): void {
    if (!actorUserId || !buyerProfileUserId || actorUserId !== buyerProfileUserId) {
      throw new ForbiddenException('Resource access is not permitted.');
    }
  }
}
