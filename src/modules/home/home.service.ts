import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CalendarConnectionStatus,
  CalendarEventStatus,
  TaskStatus,
  TodayFocusStatus,
} from '@prisma/client';

import {
  buildUtcDayRangeForTimezone,
  formatLocalDate,
  parseLocalDate,
  resolveRequestedLocalDate,
} from '../../common/utils/local-date.util';
import { PersonalizationStateService } from '../behavior-events/personalization-state.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  HomeContext,
  MicroAdjustmentBounds,
  PersonalizationEngineService,
} from '../type-profiles/personalization-engine.service';
import { TypeProfileLoaderService } from '../type-profiles/type-profile-loader.service';
import { UpsertTodayFocusDto } from './dto/upsert-today-focus.dto';

interface TypeProfileCopyLocale {
  type_title?: string;
  home?: {
    opening_prompt?: string;
    empty_state_prompt?: string;
    overload_prompt?: string;
  };
  reminders?: {
    samples?: string[];
  };
  recovery?: {
    card_title?: string;
    card_body?: string;
  };
}

interface TypeProfileDocument {
  copy?: Record<string, TypeProfileCopyLocale>;
  cognitive_stack?: {
    dominant?: string;
  };
  home_mode?: {
    mode_key?: string;
    default_interaction?: string;
    card_priority?: string[];
    empty_state_route?: string;
    overload_card_priority?: string;
  };
  planning_style?: {
    default_sort?: string[];
  };
  stress_signals?: Array<{
    key?: string;
    trigger_hint?: string;
    ui_escalation?: string;
  }>;
  reminder_tone?: {
    tone_key?: string;
    intensity_floor?: string;
    intensity_ceiling?: string;
    cadence_bias?: string;
  };
  micro_adjustment_bounds?: MicroAdjustmentBounds;
}

@Injectable()
export class HomeService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly typeProfileLoaderService: TypeProfileLoaderService,
    private readonly personalizationEngine: PersonalizationEngineService,
    private readonly personalizationStateService: PersonalizationStateService,
  ) {}

  async getHome(userId: string, requestedLocalDate?: string) {
    const now = new Date();
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        locale: true,
        timezone: true,
        lastActiveAt: true,
        mbtiProfile: {
          select: {
            typeCode: true,
            profileVersion: true,
            confidenceScore: true,
          },
        },
        calendarConnections: {
          where: {
            status: {
              not: CalendarConnectionStatus.REVOKED,
            },
          },
          orderBy: {
            connectedAt: 'desc',
          },
          select: {
            id: true,
            status: true,
            lastSyncedAt: true,
            lastErrorCode: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User was not found.');
    }

    const localDate = resolveRequestedLocalDate(
      requestedLocalDate,
      user.timezone,
    );
    const localDateValue = parseLocalDate(localDate);
    const calendarRange = buildUtcDayRangeForTimezone(
      localDate,
      user.timezone,
    );
    const connectionIds = user.calendarConnections.map((connection) => connection.id);
    const primaryCalendarConnection = user.calendarConnections[0];

    const [todayFocus, candidateTasks, calendarItems, morningCheck] =
      await Promise.all([
        this.prismaService.todayFocus.findUnique({
          where: {
            userId_localDate: {
              userId,
              localDate: localDateValue,
            },
          },
        }),
        this.prismaService.task.findMany({
          where: {
            userId,
            status: {
              in: [
                TaskStatus.INBOX,
                TaskStatus.PLANNED,
                TaskStatus.IN_PROGRESS,
              ],
            },
          },
          orderBy: [
            { sortOrder: 'asc' },
            { dueAt: 'asc' },
            { updatedAt: 'desc' },
          ],
          take: 10,
          select: {
            id: true,
            title: true,
            status: true,
            dueAt: true,
            localDueDate: true,
            createdAt: true,
            energyEstimate: true,
            sortOrder: true,
          },
        }),
        connectionIds.length === 0
          ? []
          : this.prismaService.calendarEvent.findMany({
              where: {
                userId,
                connectionId: {
                  in: connectionIds,
                },
                startsAt: {
                  gte: calendarRange.start,
                  lt: calendarRange.end,
                },
                eventStatus: {
                  not: CalendarEventStatus.CANCELLED,
                },
              },
              orderBy: {
                startsAt: 'asc',
              },
              take: 3,
              select: {
                id: true,
                title: true,
                startsAt: true,
                endsAt: true,
              },
            }),
        this.prismaService.moodEnergyCheck.findFirst({
          where: {
            userId,
            localDate: localDateValue,
            context: 'MORNING',
          },
          select: {
            moodScore: true,
            energyScore: true,
          },
        }),
      ]);

    const profile = user.mbtiProfile
      ? ((await this.typeProfileLoaderService.getProfile(
          user.mbtiProfile.typeCode,
          user.mbtiProfile.profileVersion ?? undefined,
        )) as TypeProfileDocument)
      : null;

    const adjustments = profile
      ? await this.personalizationStateService.getAdjustments(
          userId,
          profile,
          user.mbtiProfile?.confidenceScore
            ? Number(user.mbtiProfile.confidenceScore)
            : null,
        )
      : null;

    const homeContext = this.personalizationEngine.resolveHomeContext({
      hasTodayFocus: Boolean(todayFocus),
      taskCount: candidateTasks.length,
      calendarEventCount: calendarItems.length,
      moodScore: morningCheck?.moodScore ?? null,
      energyScore: morningCheck?.energyScore ?? null,
    });

    const topTasks = this.personalizationEngine
      .orderTasksByProfile(candidateTasks, profile?.planning_style?.default_sort, {
        focusLinkedTaskId: todayFocus?.linkedTaskId ?? null,
        userEnergyScore: morningCheck?.energyScore ?? null,
      })
      .slice(0, 3);

    const profilePresentation =
      profile && user.mbtiProfile
        ? this.buildProfilePresentation(
            user.locale,
            user.mbtiProfile.typeCode,
            profile,
            homeContext,
          )
        : {
            personalizedPrompt: null,
            recoveryCard: null,
            homeMode: null,
            engagementNudge: null,
            inactivityReminder: null,
          };

    if (adjustments?.cardOrder && profilePresentation.homeMode) {
      profilePresentation.homeMode.card_priority = adjustments.cardOrder;
    }

    const suppressExtraPrompts = this.personalizationEngine
      .shouldSuppressExtraPrompts(profile?.stress_signals, homeContext);
    const engagementNudge = suppressExtraPrompts
      ? null
      : this.selectEngagementNudge({
          profilePresentation,
          typeCode: user.mbtiProfile?.typeCode ?? null,
          dominantFunction: profile?.cognitive_stack?.dominant ?? null,
          previousLastActiveAt: user.lastActiveAt,
          now,
          hasTodayFocus: Boolean(todayFocus),
          topTaskCount: topTasks.length,
          hasCalendarConnection: connectionIds.length > 0,
        });

    await this.prismaService.user.update({
      where: { id: userId },
      data: { lastActiveAt: now },
    });

    return {
      today_focus: todayFocus
        ? {
            id: todayFocus.id,
            local_date: formatLocalDate(todayFocus.localDate),
            title: todayFocus.title,
            note: todayFocus.note,
            status: todayFocus.status,
          }
        : null,
      top_tasks: topTasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        due_at: task.dueAt?.toISOString() ?? null,
      })),
      calendar_summary: {
        has_connection: connectionIds.length > 0,
        connection_id: primaryCalendarConnection?.id ?? null,
        connection_status: primaryCalendarConnection?.status ?? null,
        last_synced_at:
          primaryCalendarConnection?.lastSyncedAt?.toISOString() ?? null,
        last_error_code: primaryCalendarConnection?.lastErrorCode ?? null,
        items: calendarItems.map((item) => ({
          id: item.id,
          title: item.title,
          starts_at: item.startsAt.toISOString(),
          ends_at: item.endsAt.toISOString(),
        })),
      },
      trajectory_gap_card: null,
      home_context: homeContext,
      personalized_prompt: profilePresentation.personalizedPrompt,
      recovery_card: profilePresentation.recoveryCard,
      engagement_nudge: engagementNudge,
      inactivity_reminder: profilePresentation.inactivityReminder,
      home_mode: profilePresentation.homeMode,
      personalization_state: adjustments
        ? {
            reminder_intensity: adjustments.reminderIntensity,
            task_granularity: adjustments.taskGranularity,
          }
        : null,
    };
  }

  async upsertTodayFocus(userId: string, input: UpsertTodayFocusDto) {
    if (input.linked_task_id) {
      const linkedTask = await this.prismaService.task.findFirst({
        where: {
          id: input.linked_task_id,
          userId,
        },
        select: {
          id: true,
        },
      });

      if (!linkedTask) {
        throw new NotFoundException('Linked task was not found.');
      }
    }

    const localDateValue = parseLocalDate(input.local_date);

    const todayFocus = await this.prismaService.todayFocus.upsert({
      where: {
        userId_localDate: {
          userId,
          localDate: localDateValue,
        },
      },
      create: {
        userId,
        localDate: localDateValue,
        title: input.title,
        note: input.note ?? null,
        linkedTaskId: input.linked_task_id ?? null,
        status: TodayFocusStatus.ACTIVE,
      },
      update: {
        title: input.title,
        note: input.note ?? null,
        linkedTaskId: input.linked_task_id ?? null,
        status: TodayFocusStatus.ACTIVE,
      },
    });

    return {
      id: todayFocus.id,
      local_date: formatLocalDate(todayFocus.localDate),
      title: todayFocus.title,
      note: todayFocus.note,
      linked_task_id: todayFocus.linkedTaskId,
      status: todayFocus.status,
    };
  }

  private buildProfilePresentation(
    locale: string,
    typeCode: string,
    profile: TypeProfileDocument,
    homeContext: HomeContext,
  ): {
    personalizedPrompt: {
      title: string;
      body: string;
    } | null;
    recoveryCard: {
      stress_signal_key: string | null;
      title: string;
      body: string;
    } | null;
    homeMode: {
      mode_key: string;
      default_interaction: string;
      card_priority: string[];
      empty_state_route: string | null;
      overload_card_priority: string | null;
    } | null;
    engagementNudge: {
      tone_key: string | null;
      reminder_intensity_floor: string | null;
      reminder_intensity_ceiling: string | null;
      empty_state_prompt: string | null;
      reminder_samples: string[];
      recovery_prompt: string | null;
    } | null;
    inactivityReminder: {
      type_code: string;
      delay_days: number;
      tone_key: string | null;
      intensity: string;
      cadence_bias: string;
      title: string;
      body: string;
      action_label: string;
    } | null;
  } {
    const copy = this.pickLocaleCopy(profile.copy, locale);
    const promptVariant =
      this.personalizationEngine.selectHomePromptVariant(homeContext);
    const promptBody =
      promptVariant === 'empty_state'
        ? copy?.home?.empty_state_prompt ?? copy?.home?.opening_prompt
        : promptVariant === 'overload'
          ? copy?.home?.overload_prompt ?? copy?.home?.opening_prompt
          : copy?.home?.opening_prompt;
    const recoveryTitle = copy?.recovery?.card_title;
    const recoveryBody = copy?.recovery?.card_body;
    const matchedStressSignal = this.personalizationEngine.pickStressSignal(
      profile.stress_signals,
      homeContext,
    );
    const reminderTone = profile.reminder_tone;

    const hm = profile.home_mode;

    return {
      personalizedPrompt: promptBody
        ? {
            title: copy?.type_title ?? typeCode,
            body: promptBody,
          }
        : null,
      recoveryCard:
        matchedStressSignal && recoveryTitle && recoveryBody
          ? {
              stress_signal_key: matchedStressSignal.key ?? null,
              title: recoveryTitle,
              body: recoveryBody,
            }
          : null,
      homeMode:
        hm?.mode_key && hm?.card_priority
          ? {
              mode_key: hm.mode_key,
              default_interaction: hm.default_interaction ?? 'prompted',
              card_priority: hm.card_priority,
              empty_state_route: hm.empty_state_route ?? null,
              overload_card_priority: hm.overload_card_priority ?? null,
            }
          : null,
      engagementNudge:
        copy || reminderTone
          ? {
              tone_key: reminderTone?.tone_key ?? null,
              reminder_intensity_floor: reminderTone?.intensity_floor ?? null,
              reminder_intensity_ceiling: reminderTone?.intensity_ceiling ?? null,
              empty_state_prompt: copy?.home?.empty_state_prompt ?? null,
              reminder_samples: copy?.reminders?.samples ?? [],
              recovery_prompt: copy?.home?.overload_prompt ?? recoveryBody ?? null,
            }
          : null,
      inactivityReminder: this.buildInactivityReminder({
        typeCode,
        reminderTone,
      }),
    };
  }

  private buildInactivityReminder(input: {
    typeCode: string;
    reminderTone: TypeProfileDocument['reminder_tone'];
  }) {
    const { typeCode, reminderTone } = input;
    const isJudging = typeCode[3] === 'J';
    const isPerceiving = typeCode[3] === 'P';
    const isSensing = typeCode[1] === 'S';
    const isIntuitive = typeCode[1] === 'N';

    let title = '오늘의 시작점을 다시 잡아볼까요?';
    let body =
      '며칠 비워도 괜찮아요. 지금 떠오르는 일 하나만 남기면 다시 이어갈 수 있어요.';
    let actionLabel = '하나만 남기기';

    if (isSensing && isJudging) {
      title = '바빴다면 오늘 기준만 다시 정리해요';
      body =
        '할 일이 있어서 비어 있었을 수 있어요. 전체 계획 말고 오늘 확인할 일 하나만 다시 체크해보세요.';
      actionLabel = '오늘 할 일 확인';
    } else if (isIntuitive && isJudging) {
      title = '계획이 멈춘 지점만 다시 봐요';
      body =
        '바쁜 흐름 때문에 잠깐 끊겼을 수 있어요. 간섭처럼 밀어붙이기보다, 다시 잡을 방향 하나만 확인해볼까요?';
      actionLabel = '방향 하나 정하기';
    } else if (isSensing && isPerceiving) {
      title = '까먹은 일 하나만 다시 챙겨요';
      body =
        '흐름이 끊기는 건 자연스러워요. 지금 바로 처리할 수 있는 현실적인 일 하나만 다시 꺼내볼까요?';
      actionLabel = '잊은 일 확인';
    } else if (isIntuitive && isPerceiving) {
      title = '생각이 흩어졌다면 한 줄만 붙잡기';
      body =
        '관리받는 느낌보다는 가볍게 다시 여는 쪽이 낫습니다. 지금 머리에 남아 있는 생각 하나만 기록해보세요.';
      actionLabel = '생각 하나 남기기';
    }

    return {
      type_code: typeCode,
      delay_days: 3,
      tone_key: reminderTone?.tone_key ?? null,
      intensity: this.deEscalateIntensity(reminderTone?.intensity_floor ?? null),
      cadence_bias:
        reminderTone?.cadence_bias ??
        (isJudging ? 'steady' : 'adaptive'),
      title,
      body,
      action_label: actionLabel,
    };
  }

  private selectEngagementNudge(input: {
    profilePresentation: ReturnType<HomeService['buildProfilePresentation']>;
    typeCode: string | null;
    dominantFunction: string | null;
    previousLastActiveAt: Date | null;
    now: Date;
    hasTodayFocus: boolean;
    topTaskCount: number;
    hasCalendarConnection: boolean;
  }) {
    const {
      profilePresentation,
      typeCode,
      dominantFunction,
      previousLastActiveAt,
      now,
      hasTodayFocus,
      topTaskCount,
      hasCalendarConnection,
    } = input;
    const nudgeSource = profilePresentation.engagementNudge;

    if (!typeCode || !nudgeSource) {
      return null;
    }

    const inactiveDays = previousLastActiveAt
      ? Math.floor(
          (now.getTime() - previousLastActiveAt.getTime()) /
            (24 * 60 * 60 * 1000),
        )
      : 0;
    const isEmptySetup =
      !hasTodayFocus && topTaskCount === 0 && !hasCalendarConnection;
    const isReturningAfterBreak = inactiveDays >= 3;

    if (!isEmptySetup && !isReturningAfterBreak) {
      return null;
    }

    const state = isReturningAfterBreak
      ? 'RETURNING_AFTER_BREAK'
      : 'EMPTY_SETUP';
    const typeNudge = this.typeSpecificNudge(
      typeCode,
      dominantFunction,
      state,
      nudgeSource.empty_state_prompt,
      nudgeSource.reminder_samples,
      nudgeSource.recovery_prompt,
    );

    return {
      state,
      type_code: typeCode,
      inactive_days: inactiveDays,
      tone_key: nudgeSource.tone_key,
      intensity:
        state === 'RETURNING_AFTER_BREAK'
          ? this.deEscalateIntensity(nudgeSource.reminder_intensity_floor)
          : nudgeSource.reminder_intensity_floor ?? 'low',
      cadence_bias: state === 'RETURNING_AFTER_BREAK' ? 'gentle' : 'adaptive',
      title: typeNudge.title,
      body: typeNudge.body,
      action_label: typeNudge.actionLabel,
      suggested_entry: typeNudge.suggestedEntry,
    };
  }

  private typeSpecificNudge(
    typeCode: string,
    dominantFunction: string | null,
    state: 'EMPTY_SETUP' | 'RETURNING_AFTER_BREAK',
    emptyStatePrompt: string | null,
    reminderSamples: string[],
    recoveryPrompt: string | null,
  ) {
    if (state === 'RETURNING_AFTER_BREAK') {
      if (typeCode === 'ESTJ') {
        return {
          title: '재촉보다 재정렬이 먼저입니다',
          body:
            '평소처럼 정리하지 못할 정도였다면 무슨 일이 있었을 가능성이 큽니다. 새 계획을 더 얹지 말고, 지금 부담이 가장 큰 하나만 확인하세요.',
          actionLabel: '부담 큰 일 하나만 적기',
          suggestedEntry: 'quick_capture',
        };
      }

      if (typeCode === 'INFP') {
        return {
          title: '작게 다시 시작해도 됩니다',
          body:
            '오래 비어 있어도 괜찮아요. 완벽한 계획보다 지금 마음에 남아 있는 한 줄이면 다시 이어갈 수 있습니다.',
          actionLabel: '작은 한 줄 남기기',
          suggestedEntry: 'quick_capture',
        };
      }

      if (typeCode === 'INTJ') {
        return {
          title: '공백이 길었습니다',
          body:
            '감정 판단은 빼고 현재 병목 하나와 다음 행동 하나만 정리하세요. 계획은 그다음에 다시 세우면 됩니다.',
          actionLabel: '병목 하나 정리하기',
          suggestedEntry: 'quick_capture',
        };
      }

      const dominantReturningNudge = this.personalizationEngine
        .buildDominantNudge(dominantFunction, state);

      if (dominantReturningNudge) {
        return {
          ...dominantReturningNudge,
          suggestedEntry: 'quick_capture',
        };
      }

      if (this.isThinkingType(typeCode)) {
        return {
          title: '현재 상태만 다시 잡으세요',
          body:
            reminderSamples[0] ??
            '긴 공백 뒤에는 큰 계획보다 현재 제약과 다음 행동 하나를 확인하는 편이 낫습니다.',
          actionLabel: '다음 행동 하나 적기',
          suggestedEntry: 'quick_capture',
        };
      }

      if (this.isFeelingType(typeCode)) {
        return {
          title: '다시 이어갈 작은 단서',
          body:
            reminderSamples[0] ??
            '비어 있던 시간을 자책하지 말고, 지금 신경 쓰이는 일 하나부터 가볍게 남겨보세요.',
          actionLabel: '가볍게 남기기',
          suggestedEntry: 'quick_capture',
        };
      }

      return {
        title: '다시 시작할 작은 기준',
        body:
          recoveryPrompt ??
          '오래 비어 있었다면 오늘은 크게 밀지 말고 가장 작은 다음 행동 하나만 정리해보세요.',
        actionLabel: '하나만 적기',
        suggestedEntry: 'quick_capture',
      };
    }

    if (typeCode === 'INTJ') {
      return {
        title: '빈 상태입니다',
        body: '목표 하나, 제약 하나, 다음 행동 하나만 입력하세요.',
        actionLabel: '다음 행동 입력',
        suggestedEntry: 'quick_capture',
      };
    }

    const dominantEmptyNudge = this.personalizationEngine.buildDominantNudge(
      dominantFunction,
      state,
    );

    if (dominantEmptyNudge) {
      return {
        ...dominantEmptyNudge,
        suggestedEntry: 'quick_capture',
      };
    }

    return {
      title: '오늘의 시작점을 잡아보세요',
      body:
        emptyStatePrompt ??
        reminderSamples[0] ??
        '아직 설정된 내용이 없습니다. 지금 떠오르는 일 하나만 남겨도 홈이 맞춰지기 시작합니다.',
      actionLabel: '첫 항목 남기기',
      suggestedEntry: 'quick_capture',
    };
  }

  private deEscalateIntensity(intensity: string | null) {
    if (intensity === 'high' || intensity === 'medium') {
      return 'low';
    }

    return intensity ?? 'low';
  }

  private isThinkingType(typeCode: string) {
    return typeCode[2] === 'T';
  }

  private isFeelingType(typeCode: string) {
    return typeCode[2] === 'F';
  }

  private pickLocaleCopy(
    copyMap: Record<string, TypeProfileCopyLocale> | undefined,
    locale: string,
  ): TypeProfileCopyLocale | undefined {
    if (!copyMap) {
      return undefined;
    }

    return copyMap[locale] ?? copyMap['ko-KR'] ?? Object.values(copyMap)[0];
  }
}
