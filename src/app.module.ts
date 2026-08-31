import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';

import { validateEnv } from './common/config/env.validation';
import { AppFeatureModule } from './modules/app/app.module';
import { AuthModule } from './modules/auth/auth.module';
import { BehaviorEventsModule } from './modules/behavior-events/behavior-events.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { CaptureModule } from './modules/capture/capture.module';
import { HealthModule } from './modules/health/health.module';
import { HomeModule } from './modules/home/home.module';
import { GoalsModule } from './modules/goals/goals.module';
import { IdeasModule } from './modules/ideas/ideas.module';
import { MbtiModule } from './modules/mbti/mbti.module';
import { MeModule } from './modules/me/me.module';
import { PlanModule } from './modules/plan/plan.module';
import { ReflectModule } from './modules/reflect/reflect.module';
import { SessionModule } from './modules/session/session.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RoutinesModule } from './modules/routines/routines.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { TypeProfilesModule } from './modules/type-profiles/type-profiles.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './infra/prisma/prisma.module';
import { QueueModule } from './infra/queue/queue.module';
import { RedisModule } from './infra/redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      expandVariables: true,
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    RedisModule,
    QueueModule,
    HealthModule,
    AppFeatureModule,
    AuthModule,
    SessionModule,
    UsersModule,
    MbtiModule,
    TypeProfilesModule,
    HomeModule,
    GoalsModule,
    PlanModule,
    TasksModule,
    IdeasModule,
    RoutinesModule,
    ReflectModule,
    NotificationsModule,
    BehaviorEventsModule,
    CalendarModule,
    CaptureModule,
    MeModule,
  ],
})
export class AppModule {}
