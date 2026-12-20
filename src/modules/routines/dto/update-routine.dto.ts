import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { IsRecommendationWindow, type RecommendationWindow } from './recommendation-window';
import { DaysOfWeekField, TimesPerWeekField } from './routine-cadence';

/**
 * 루틴 부분 수정. 보내지 않은 필드는 그대로 둔다.
 * 반복 방식을 바꿀 때는 생성과 같이 daysOfWeek/timesPerWeek 중 하나만 보낸다.
 */
export class UpdateRoutineDto {
  @ApiPropertyOptional({ description: '루틴 제목', example: '저녁 산책' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional({
    description: '설명 및 메모. 생략하면 유지, null 또는 빈 문자열이면 제거',
    example: '무릎 회복될 때까지 가볍게',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  note?: string | null;

  @DaysOfWeekField()
  @ArrayMinSize(1)
  daysOfWeek?: number[];

  @TimesPerWeekField()
  timesPerWeek?: number;

  @ApiPropertyOptional({
    description: '추천 시간. 생략하면 유지, null이면 제거',
    type: Object,
    nullable: true,
    example: { mode: 'AFTER_WAKE', durationMinutes: 60 },
  })
  @IsOptional()
  @IsRecommendationWindow()
  recommendationWindow?: RecommendationWindow | null;

  @ApiPropertyOptional({
    description: 'false면 일시중지(보관): 오늘 이후 아직 안 한 루틴 Task를 지우고 더 이상 생성하지 않음. true면 재개. Task를 남기고 멈추려면 POST /routines/:id/end를 쓴다',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
