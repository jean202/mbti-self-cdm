import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';

import { AuthGuard } from '../../common/auth/auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user.type';
import { CreateRoutineDto } from './dto/create-routine.dto';
import { ScheduleRoutineDto } from './dto/schedule-routine.dto';
import { UpdateRecommendationWindowDto } from './dto/update-recommendation-window.dto';
import { UpdateRoutineDto } from './dto/update-routine.dto';
import { RoutinesService } from './routines.service';

@ApiTags('Routines')
@ApiBearerAuth()
@Controller('routines')
@UseGuards(AuthGuard)
export class RoutinesController {
  constructor(private readonly routinesService: RoutinesService) {}

  @Post()
  @ApiOperation({ summary: '새 반복 루틴 생성' })
  createRoutine(
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateRoutineDto,
  ) {
    return this.routinesService.createRoutine(user.userId, dto);
  }

  @Patch(':routine_id')
  @ApiOperation({
    summary: '루틴 수정 (이름·메모·반복 설정·추천 시간) / 일시중지(보관)·재개',
    description: '보낸 필드만 바뀝니다. 내용 수정은 이미 만들어진 Task를 건드리지 않습니다. isActive=false면 일시중지: 오늘 이후 아직 안 한 루틴 Task를 지우고 새로 만들지 않습니다. 완료·건너뜀 기록은 유지됩니다.',
  })
  updateRoutine(
    @CurrentUser() user: RequestUser,
    @Param('routine_id', new ParseUUIDPipe()) routineId: string,
    @Body() dto: UpdateRoutineDto,
  ) {
    return this.routinesService.updateRoutine(user.userId, routineId, dto);
  }

  @Post(':routine_id/end')
  @HttpCode(200)
  @ApiOperation({ summary: '루틴 종료 (비활성화, 기존 기록 유지)' })
  endRoutine(
    @CurrentUser() user: RequestUser,
    @Param('routine_id', new ParseUUIDPipe()) routineId: string,
  ) {
    return this.routinesService.endRoutine(user.userId, routineId);
  }

  @Delete(':routine_id')
  @ApiOperation({
    summary: '루틴 삭제',
    description: '아직 안 한 루틴 Task도 함께 지웁니다. 완료·건너뜀 기록은 남습니다.',
  })
  deleteRoutine(
    @CurrentUser() user: RequestUser,
    @Param('routine_id', new ParseUUIDPipe()) routineId: string,
  ) {
    return this.routinesService.deleteRoutine(user.userId, routineId);
  }

  @Patch(':routine_id/recommendation-window')
  @ApiOperation({ summary: '루틴 추천 시간 설정 또는 제거' })
  updateRecommendationWindow(
    @CurrentUser() user: RequestUser,
    @Param('routine_id', new ParseUUIDPipe()) routineId: string,
    @Body() dto: UpdateRecommendationWindowDto,
  ) {
    return this.routinesService.updateRecommendationWindow(user.userId, routineId, dto);
  }

  @Post(':routine_id/schedule')
  @ApiOperation({ summary: '선택한 시각에 루틴 Task 예약' })
  scheduleRoutine(
    @CurrentUser() user: RequestUser,
    @Param('routine_id', new ParseUUIDPipe()) routineId: string,
    @Body() dto: ScheduleRoutineDto,
  ) {
    return this.routinesService.scheduleRoutine(user.userId, routineId, dto.dueAt);
  }

  @Get()
  @ApiOperation({ summary: '내 루틴 목록 조회' })
  @ApiQuery({ name: 'local_date', required: false, example: '2026-10-11' })
  getRoutines(@CurrentUser() user: RequestUser, @Query('local_date') localDate?: string) {
    return this.routinesService.getRoutines(user.userId, localDate);
  }

  @Post('generate-today')
  @ApiOperation({ summary: '오늘 요일에 맞는 루틴을 기반으로 Task 생성' })
  @ApiQuery({ name: 'local_date', required: false, example: '2026-10-11' })
  generateTodayTasks(@CurrentUser() user: RequestUser, @Query('local_date') localDate?: string) {
    return this.routinesService.generateTodayTasks(user.userId, localDate);
  }

  @Post(':routine_id/skip-today')
  @ApiOperation({ summary: '오늘 루틴 건너뛰기' })
  @ApiQuery({ name: 'local_date', required: false, example: '2026-10-11' })
  skipTodayRoutine(
    @CurrentUser() user: RequestUser,
    @Param('routine_id', new ParseUUIDPipe()) routineId: string,
    @Query('local_date') localDate?: string,
  ) {
    return this.routinesService.skipTodayRoutine(user.userId, routineId, localDate);
  }

  @Post(':routine_id/check-today')
  @ApiOperation({ summary: '주 N회 루틴 오늘 수행 기록' })
  @ApiQuery({ name: 'local_date', required: false, example: '2026-10-11' })
  checkTodayRoutine(
    @CurrentUser() user: RequestUser,
    @Param('routine_id', new ParseUUIDPipe()) routineId: string,
    @Query('local_date') localDate?: string,
  ) {
    return this.routinesService.checkTodayRoutine(user.userId, routineId, localDate);
  }
}
