import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  BehaviorAggregates,
  MicroAdjustmentBounds,
  PersonalizationAdjustments,
  PersonalizationEngineService,
} from '../type-profiles/personalization-engine.service';

export interface PersonalizationProfileInput {
  home_mode?: { card_priority?: string[] };
  micro_adjustment_bounds?: MicroAdjustmentBounds;
}

interface StoredState {
  reminderIntensity: string;
  cardOrderJson: Prisma.JsonValue | null;
  taskGranularity: string | null;
  recomputedAt: Date;
}

const STALE_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class PersonalizationStateService {
  private readonly logger = new Logger(PersonalizationStateService.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly personalizationEngine: PersonalizationEngineService,
  ) {}

  /// 저장된 상태가 24시간 내면 그대로, 아니면 최근 14일 이벤트로 재계산한다.
  /// 어떤 실패도 홈 응답을 막지 않도록 null 폴백.
  async getAdjustments(
    userId: string,
    profile: PersonalizationProfileInput,
    confidence: number | null,
    now = new Date(),
  ): Promise<PersonalizationAdjustments | null> {
    try {
      const existing = (await this.prismaService.personalizationState.findUnique({
        where: { userId },
      })) as StoredState | null;

      if (existing && now.getTime() - existing.recomputedAt.getTime() < STALE_MS) {
        return this.toAdjustments(existing);
      }

      const events = await this.prismaService.behaviorEvent.findMany({
        where: { userId, occurredAt: { gte: new Date(now.getTime() - WINDOW_DAYS * DAY_MS) } },
        select: { eventType: true, payloadJson: true },
      });

      const next = this.personalizationEngine.computeAdjustments({
        aggregates: this.aggregate(events),
        bounds: profile.micro_adjustment_bounds,
        cardPriority: profile.home_mode?.card_priority,
        confidence,
        current: existing ? this.toAdjustments(existing) : null,
      });

      await this.prismaService.personalizationState.upsert({
        where: { userId },
        create: {
          userId,
          reminderIntensity: next.reminderIntensity,
          cardOrderJson: next.cardOrder ?? Prisma.JsonNull,
          taskGranularity: next.taskGranularity,
          recomputedAt: now,
        },
        update: {
          reminderIntensity: next.reminderIntensity,
          cardOrderJson: next.cardOrder ?? Prisma.JsonNull,
          taskGranularity: next.taskGranularity,
          recomputedAt: now,
        },
      });

      return next;
    } catch (error) {
      this.logger.warn(
        `Failed to resolve personalization state for user ${userId}`,
        error instanceof Error ? error.stack : undefined,
      );
      return null;
    }
  }

  private aggregate(
    events: Array<{ eventType: string; payloadJson: Prisma.JsonValue | null }>,
  ): BehaviorAggregates {
    const aggregates: BehaviorAggregates = {
      eventCount: events.length,
      notificationOpenedCount: 0,
      notificationDismissedCount: 0,
      cardTapCounts: {},
      completedEnergyEstimates: [],
    };

    for (const event of events) {
      const payload =
        event.payloadJson && typeof event.payloadJson === 'object'
          ? (event.payloadJson as Record<string, unknown>)
          : {};

      if (event.eventType === 'NOTIFICATION_RESPONSE') {
        if (payload.action === 'opened') {
          aggregates.notificationOpenedCount += 1;
        } else if (payload.action === 'dismissed') {
          aggregates.notificationDismissedCount += 1;
        }
      } else if (event.eventType === 'CARD_TAP') {
        if (typeof payload.card_key === 'string') {
          aggregates.cardTapCounts[payload.card_key] = (aggregates.cardTapCounts[payload.card_key] ?? 0) + 1;
        }
      } else if (event.eventType === 'TASK_TRANSITION') {
        if (payload.to === 'DONE' && typeof payload.energy_estimate === 'number') {
          aggregates.completedEnergyEstimates.push(payload.energy_estimate);
        }
      }
    }

    return aggregates;
  }

  private toAdjustments(state: StoredState): PersonalizationAdjustments {
    return {
      reminderIntensity: state.reminderIntensity,
      cardOrder: Array.isArray(state.cardOrderJson) ? (state.cardOrderJson as string[]) : null,
      taskGranularity: state.taskGranularity ?? 'medium',
    };
  }
}
