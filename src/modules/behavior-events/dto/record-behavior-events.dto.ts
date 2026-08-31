import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export const BEHAVIOR_EVENT_TYPES = [
  'NOTIFICATION_RESPONSE',
  'TASK_TRANSITION',
  'CARD_TAP',
  'SESSION_START',
] as const;

export class BehaviorEventItemDto {
  @ApiProperty({ description: 'Client-generated UUID (idempotency key)' })
  @IsUUID()
  id!: string;

  @ApiProperty({ enum: BEHAVIOR_EVENT_TYPES })
  @IsIn([...BEHAVIOR_EVENT_TYPES])
  event_type!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @ApiProperty({ description: 'Client-side occurrence time (ISO8601)' })
  @IsISO8601()
  occurred_at!: string;
}

export class RecordBehaviorEventsDto {
  @ApiProperty({ type: [BehaviorEventItemDto], maxItems: 50 })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => BehaviorEventItemDto)
  events!: BehaviorEventItemDto[];
}
