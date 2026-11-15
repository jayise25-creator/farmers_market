import { Module } from '@nestjs/common';
import { OrganisationScopePolicy } from './organisation-scope.policy';

@Module({ providers: [OrganisationScopePolicy], exports: [OrganisationScopePolicy] })
export class AccessModule {}
