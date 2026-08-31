import { Module } from '@nestjs/common';

import { TypeProfilesModule } from '../type-profiles/type-profiles.module';
import { BehaviorEventsController } from './behavior-events.controller';
import { BehaviorEventsService } from './behavior-events.service';
import { PersonalizationStateService } from './personalization-state.service';

@Module({
  imports: [TypeProfilesModule],
  controllers: [BehaviorEventsController],
  providers: [BehaviorEventsService, PersonalizationStateService],
  exports: [PersonalizationStateService],
})
export class BehaviorEventsModule {}
