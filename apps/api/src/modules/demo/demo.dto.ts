import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { DemoPersonaKey } from './demo-seed.util';

export const DEMO_PERSONA_KEYS: DemoPersonaKey[] = [
  'FARMER_VERIFIED',
  'BUYER_DRAFT',
  'BUYER_PENDING_KYC',
  'BUYER_MORE_INFO',
  'BUYER_VERIFIED',
  'VERIFICATION_OFFICER',
];

export class SwitchDemoPersonaDto {
  @IsIn(DEMO_PERSONA_KEYS)
  persona!: DemoPersonaKey;
}

export class DemoVerificationDecisionDto {
  @IsIn(['APPROVED', 'MORE_INFO_REQUESTED', 'REJECTED'])
  decision!: 'APPROVED' | 'MORE_INFO_REQUESTED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  officerNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class DemoWhatsAppSendDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  buttonAction?: string;

  @IsOptional()
  @IsIn(['en', 'hi', 'kn'])
  locale?: 'en' | 'hi' | 'kn';

  @IsOptional()
  @IsString()
  @MaxLength(15_000_000)
  mediaBase64?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  mediaMimeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(260)
  mediaFileName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  mediaVisualStats?: string;
}

export class DemoPlaceBidDto {
  @IsUUID()
  listingId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  bidderName!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  bidPerKg!: number;

  @IsOptional()
  @IsIn(['FARM_GATE_PICKUP', 'HUB_DELIVERY'])
  deliveryMode?: 'FARM_GATE_PICKUP' | 'HUB_DELIVERY';
}

export class DemoHumanVerifyProduceDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  inspectorNotes?: string;
}

export class DemoSetGeminiKeyDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  apiKey?: string;
}
