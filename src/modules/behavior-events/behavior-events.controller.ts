import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { AuthGuard } from '../../common/auth/auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user.type';
import { BehaviorEventsService } from './behavior-events.service';
import { RecordBehaviorEventsDto } from './dto/record-behavior-events.dto';

@ApiTags('BehaviorEvents')
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard)
export class BehaviorEventsController {
  constructor(private readonly behaviorEventsService: BehaviorEventsService) {}

  @Post('behavior-events')
  recordEvents(
    @CurrentUser() currentUser: RequestUser,
    @Body() input: RecordBehaviorEventsDto,
  ) {
    return this.behaviorEventsService.recordEvents(currentUser.userId, input);
  }
}
