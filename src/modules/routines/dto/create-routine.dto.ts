import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

import { IsRecommendationWindow, type RecommendationWindow } from './recommendation-window';
import { DaysOfWeekField, TimesPerWeekField } from './routine-cadence';

export class CreateRoutineDto {
  @ApiProperty({ description: '루틴 제목', example: '아침 10분 명상' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional({ description: '설명 및 메모', example: '호흡에 집중하기' })
  @IsString()
  @IsOptional()
  note?: string;

  @DaysOfWeekField()
  daysOfWeek?: number[];

  @TimesPerWeekField()
  timesPerWeek?: number;

  @ApiPropertyOptional({
    description: '추천 시간. CLOCK: startMinutes/endMinutes(0~1439, 서로 다름), AFTER_WAKE/BEFORE_SLEEP: durationMinutes(1~1440), ANYTIME: 기상 시간 내 언제든지. 생략/null이면 자동 추천 없음',
    type: Object,
    nullable: true,
    example: { mode: 'AFTER_WAKE', durationMinutes: 60 },
  })
  @IsOptional()
  @IsRecommendationWindow()
  recommendationWindow?: RecommendationWindow | null;

  @ApiPropertyOptional({ description: '활성화 여부', default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
