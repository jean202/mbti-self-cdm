import { Module } from '@nestjs/common';

import { BehaviorEventsModule } from '../behavior-events/behavior-events.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';
import { TodayFocusController } from './today-focus.controller';

@Module({
  imports: [BehaviorEventsModule],
  controllers: [HomeController, TodayFocusController],
  providers: [HomeService],
})
export class HomeModule {}
