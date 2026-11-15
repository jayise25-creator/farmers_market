import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  VerificationDocumentType,
  VerificationSubjectType,
  VerificationSubmissionStatus,
} from '@prisma/client';

export class AddVerificationDocumentDto {
  @IsEnum(VerificationDocumentType)
  documentType!: VerificationDocumentType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  documentNumber!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1024)
  fileUrl?: string;
}

export class ListVerificationCasesQueryDto {
  @IsOptional()
  @IsEnum(VerificationSubmissionStatus)
  status?: VerificationSubmissionStatus;

  @IsOptional()
  @IsEnum(VerificationSubjectType)
  subjectType?: VerificationSubjectType;
}

export const VERIFICATION_DECISIONS = [
  'APPROVED',
  'REJECTED',
  'MORE_INFO_REQUESTED',
] as const;

export type VerificationDecisionValue = (typeof VERIFICATION_DECISIONS)[number];

export class RecordVerificationDecisionDto {
  @IsIn(VERIFICATION_DECISIONS)
  decision!: VerificationDecisionValue;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
