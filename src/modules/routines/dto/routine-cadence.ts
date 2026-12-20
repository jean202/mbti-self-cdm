import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

// 생성과 수정이 같은 규칙으로 요일/주 N회를 검증하도록 공유한다.
export function DaysOfWeekField(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({
      description: '반복할 요일 (0:일 ~ 6:토). timesPerWeek와 둘 중 하나만 지정',
      example: [1, 3, 5],
    }),
    IsArray(),
    ArrayUnique(),
    IsInt({ each: true }),
    Min(0, { each: true }),
    Max(6, { each: true }),
    IsOptional(),
  );
}

export function TimesPerWeekField(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({
      description: '요일 없이 주 N회 반복 (1~6). daysOfWeek와 둘 중 하나만 지정',
      example: 3,
      minimum: 1,
      maximum: 6,
    }),
    IsInt(),
    Min(1),
    Max(6),
    IsOptional(),
  );
}

export type RoutineCadence =
  | { timesPerWeek: number }
  | { daysOfWeek: number[] };

/** daysOfWeek(비어 있지 않음)와 timesPerWeek 중 정확히 하나만 있으면 그 값을, 아니면 null. */
export function resolveRoutineCadence(input: {
  daysOfWeek?: number[] | null;
  timesPerWeek?: number | null;
}): RoutineCadence | null {
  const hasDays = Array.isArray(input.daysOfWeek) && input.daysOfWeek.length > 0;
  const hasTimesPerWeek = input.timesPerWeek !== undefined && input.timesPerWeek !== null;

  if (hasDays === hasTimesPerWeek) {
    return null;
  }

  return hasTimesPerWeek
    ? { timesPerWeek: input.timesPerWeek as number }
    : { daysOfWeek: [...new Set(input.daysOfWeek)].sort((a, b) => a - b) };
}
