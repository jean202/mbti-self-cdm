import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BehaviorEventType, Prisma } from '@prisma/client';

import { PrismaService } from '../../infra/prisma/prisma.service';
import { RecordBehaviorEventsDto } from './dto/record-behavior-events.dto';

const RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class BehaviorEventsService {
  private readonly logger = new Logger(BehaviorEventsService.name);

  constructor(private readonly prismaService: PrismaService) {}

  // 클라이언트 생성 id를 그대로 PK로 써서 재전송을 멱등 처리한다.
  async recordEvents(userId: string, input: RecordBehaviorEventsDto) {
    const result = await this.prismaService.behaviorEvent.createMany({
      data: input.events.map((event) => ({
        id: event.id,
        userId,
        eventType: event.event_type as BehaviorEventType,
        payloadJson: (event.payload ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
        occurredAt: new Date(event.occurred_at),
      })),
      skipDuplicates: true,
    });
    return { accepted: result.count };
  }

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgeOldEvents(now = new Date()): Promise<number> {
    const result = await this.prismaService.behaviorEvent.deleteMany({
      where: { occurredAt: { lt: new Date(now.getTime() - RETENTION_DAYS * DAY_MS) } },
    });
    if (result.count > 0) {
      this.logger.log(`Purged ${result.count} old behavior events`);
    }
    return result.count;
  }
}
