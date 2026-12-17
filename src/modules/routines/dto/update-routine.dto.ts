import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * Partial update of a routine. Omitted fields are kept as they are.
 * Recommendation window has its own endpoint and is never touched here.
 */
export class UpdateRoutineDto {
  @ApiPropertyOptional({ description: '루틴 제목', example: '저녁 산책' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional({
    description: '설명 및 메모. null이면 메모 제거',
    example: '무릎 회복될 때까지 가볍게',
    nullable: true,
    type: String,
  })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  note?: string | null;

  @ApiPropertyOptional({
    description: '반복할 요일 (0:일 ~ 6:토). 반복 방식을 바꿀 때 timesPerWeek와 둘 중 하나만 지정',
    example: [1, 3, 5],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek?: number[];

  @ApiPropertyOptional({
    description: '요일 없이 주 N회 반복 (1~6). 반복 방식을 바꿀 때 daysOfWeek와 둘 중 하나만 지정',
    example: 3,
    minimum: 1,
    maximum: 6,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  timesPerWeek?: number;

  @ApiPropertyOptional({
    description: 'false면 일시중지(보관): 오늘 이후 아직 안 한 루틴 Task를 지우고 더 이상 생성하지 않음. true면 재개',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
