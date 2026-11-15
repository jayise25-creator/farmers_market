import { IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class SaveIndividualDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  contactName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  operatingState?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  operatingDistrict?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  preferredLocale?: string;
}

export class SaveOrganisationDraftDto {
  @IsOptional()
  @IsUUID()
  organisationId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  tradeName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  organisationType?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  businessAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  registeredAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  operatingState?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  operatingDistrict?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  contactName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  buyerContactEmail?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  preferredLocale?: string;
}

export class UpdateBuyerProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  contactName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  preferredLocale?: string;
}
