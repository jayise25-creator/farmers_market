import { ForbiddenException } from '@nestjs/common';
import { OrganisationScopePolicy } from '../../src/modules/access/organisation-scope.policy';

describe('OrganisationScopePolicy', () => {
  const policy = new OrganisationScopePolicy();

  it('allows only an active actor in the same organisation', () => {
    expect(() => policy.assertSameActiveOrganisation({ organisationId: 'org-a', isActive: true }, 'org-a')).not.toThrow();
  });

  it.each([
    [{ organisationId: 'org-a', isActive: true }, 'org-b'],
    [{ organisationId: 'org-a', isActive: false }, 'org-a'],
    [{}, 'org-a'],
  ])('denies cross-organisation or missing scope access', (actor, target) => {
    expect(() => policy.assertSameActiveOrganisation(actor, target)).toThrow(ForbiddenException);
  });

  it('allows a buyer to access their own buyer profile', () => {
    expect(() => policy.assertOwnedByBuyer('user-1', 'user-1')).not.toThrow();
  });

  it.each([
    ['user-1', 'user-2'],
    ['', 'user-1'],
    ['user-1', ''],
    [null, 'user-1'],
    ['user-1', undefined],
  ])('denies access when buyer profile ownership does not match', (actorUserId, buyerProfileUserId) => {
    expect(() => policy.assertOwnedByBuyer(actorUserId, buyerProfileUserId)).toThrow(ForbiddenException);
  });
});
