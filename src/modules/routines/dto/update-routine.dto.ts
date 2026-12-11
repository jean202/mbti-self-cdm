import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

import { IsRecommendationWindow, type RecommendationWindow } from './recommendation-window';
import { DaysOfWeekField, TimesPerWeekField } from './routine-cadence';

/** 루틴 수정. 반복 설정은 생성과 같이 daysOfWeek/timesPerWeek 중 하나만 보낸다. */
export class UpdateRoutineDto {
  @ApiProperty({ description: '루틴 제목', example: '아침 10분 명상' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional({
    description: '설명 및 메모. 생략하면 유지, null 또는 빈 문자열이면 제거',
    nullable: true,
  })
  @IsString()
  @IsOptional()
  note?: string | null;

  @DaysOfWeekField()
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
}
