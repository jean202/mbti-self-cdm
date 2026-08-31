import { Module } from '@nestjs/common';

import { FcmService } from './fcm.service';
import { InactivityPushService } from './inactivity-push.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, FcmService, InactivityPushService],
})
export class NotificationsModule {}
