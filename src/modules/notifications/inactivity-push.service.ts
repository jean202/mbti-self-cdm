import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { PrismaService } from '../../infra/prisma/prisma.service';
import { PersonalizationEngineService } from '../type-profiles/personalization-engine.service';
import { TypeProfileLoaderService } from '../type-profiles/type-profile-loader.service';
import { FcmService } from './fcm.service';

interface TypeProfileDocument {
  cognitive_stack?: { dominant?: string };
  reminder_tone?: { cadence_bias?: string };
}

const LOCAL_SEND_HOUR = 10;
const MIN_INACTIVE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 매시 정각에 돌며, 사용자의 "현지 시각 10시"에 비활성 일수가
 * 타입 케이던스의 마일스톤과 일치하는 사용자에게만 푸시를 보낸다.
 * 마일스톤 판정이 멱등이라 시간당 1회 실행으로 중복 발송이 없다.
 */
@Injectable()
export class InactivityPushService {
  private readonly logger = new Logger(InactivityPushService.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly typeProfileLoaderService: TypeProfileLoaderService,
    private readonly personalizationEngine: PersonalizationEngineService,
    private readonly fcmService: FcmService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async sendInactivityPushes(now = new Date()): Promise<number> {
    if (!this.fcmService.isEnabled) {
      return 0;
    }

    const threshold = new Date(now.getTime() - MIN_INACTIVE_DAYS * DAY_MS);
    const users = await this.prismaService.user.findMany({
      where: {
        lastActiveAt: { lt: threshold },
        mbtiProfile: { isNot: null },
        deviceTokens: { some: {} },
      },
      select: {
        id: true,
        timezone: true,
        lastActiveAt: true,
        mbtiProfile: { select: { typeCode: true, profileVersion: true } },
        deviceTokens: { select: { token: true } },
      },
    });

    let sentUserCount = 0;

    for (const user of users) {
      if (!user.lastActiveAt || !user.mbtiProfile) {
        continue;
      }

      if (this.localHourOf(now, user.timezone) !== LOCAL_SEND_HOUR) {
        continue;
      }

      const daysInactive = Math.floor(
        (now.getTime() - user.lastActiveAt.getTime()) / DAY_MS,
      );

      const profile = (await this.typeProfileLoaderService.getProfile(
        user.mbtiProfile.typeCode,
        user.mbtiProfile.profileVersion ?? undefined,
      )) as TypeProfileDocument | null;

      const message = this.personalizationEngine.buildInactivityPushMessage({
        typeCode: user.mbtiProfile.typeCode,
        dominant: profile?.cognitive_stack?.dominant ?? null,
        cadenceBias: profile?.reminder_tone?.cadence_bias ?? null,
        daysInactive,
      });

      if (!message) {
        continue;
      }

      const personalization =
        await this.prismaService.personalizationState.findUnique({
          where: { userId: user.id },
          select: { reminderIntensity: true },
        });

      const tokens = user.deviceTokens.map((deviceToken) => deviceToken.token);
      const result = await this.fcmService.sendToTokens(tokens, message, {
        quiet: personalization?.reminderIntensity === 'low',
      });

      if (result.invalidTokens.length > 0) {
        await this.prismaService.deviceToken.deleteMany({
          where: { token: { in: result.invalidTokens } },
        });
      }

      if (result.sentCount > 0) {
        sentUserCount += 1;
        this.logger.log(
          `Sent inactivity push (day ${daysInactive}, milestone ${message.milestoneIndex}) to user ${user.id}`,
        );
      }
    }

    return sentUserCount;
  }

  private localHourOf(now: Date, timezone: string): number {
    try {
      const formatted = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: 'numeric',
        hour12: false,
      }).format(now);

      return Number.parseInt(formatted, 10) % 24;
    } catch {
      return now.getUTCHours();
    }
  }
}
