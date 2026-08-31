import { Injectable } from '@nestjs/common';

export type HomeContext = 'EMPTY' | 'OVERLOADED' | 'LOW_ENERGY' | 'NORMAL';

export type HomePromptVariant = 'opening' | 'empty_state' | 'overload';

export interface HomeSignals {
  hasTodayFocus: boolean;
  taskCount: number;
  calendarEventCount: number;
  moodScore: number | null;
  energyScore: number | null;
}

export interface StressSignal {
  key?: string;
  trigger_hint?: string;
  ui_escalation?: string;
}

export interface ReviewPromptDef {
  key?: string;
  intent?: string;
  surface?: string;
}

export interface DaySignals {
  completedCount: number;
  incompleteCount: number;
  moodScore: number | null;
  energyScore: number | null;
}

export interface RecoveryStepDef {
  order?: number;
  action_key?: string;
  duration_minutes?: number;
}

export interface SortableTask {
  id: string;
  dueAt: Date | null;
  localDueDate: Date | null;
  createdAt: Date;
  energyEstimate: number | null;
  sortOrder: number | null;
}

export interface TaskSortContext {
  focusLinkedTaskId: string | null;
  userEnergyScore: number | null;
}

interface NudgeCopy {
  title: string;
  body: string;
  actionLabel: string;
}

export interface MicroAdjustmentBounds {
  reminder_intensity?: { min?: string; max?: string };
  task_granularity?: { min?: string; max?: string };
  home_card_order?: { fixed?: string[]; mutable?: string[] };
}

export interface BehaviorAggregates {
  eventCount: number;
  notificationOpenedCount: number;
  notificationDismissedCount: number;
  cardTapCounts: Record<string, number>;
  completedEnergyEstimates: number[];
}

export interface PersonalizationAdjustments {
  reminderIntensity: string;
  cardOrder: string[] | null;
  taskGranularity: string;
}

const LOW_SCORE_THRESHOLD = 2;
const HIGH_ENERGY_THRESHOLD = 4;
const OVERLOAD_ITEM_THRESHOLD = 5;

const INTENSITY_LEVELS = ['low', 'medium', 'high'];
const GRANULARITY_LEVELS = ['small', 'medium', 'large'];
const MIN_SAMPLE_EVENT_COUNT = 20;
const MIN_CONFIDENCE = 0.6;
const MIN_ENERGY_SAMPLES = 3;
const OPENED_STEP_UP_THRESHOLD = 2;
const DISMISSED_STEP_DOWN_THRESHOLD = 3;
const LOW_ENERGY_MEDIAN = 2;
const HIGH_ENERGY_MEDIAN = 4;

const RESET_KEYWORDS = [
  'bottleneck',
  'tomorrow',
  'carry',
  'reset',
  'restart',
  'recover',
  'unfinished',
  'block',
];
const ENERGY_KEYWORDS = ['energy', 'recharge', 'rest', 'mood', 'drain'];
const WIN_KEYWORDS = [
  'leverage',
  'win',
  'best',
  'signal',
  'meaning',
  'value',
  'proud',
  'highlight',
];

const RETURNING_NUDGE_BY_DOMINANT: Record<string, NudgeCopy> = {
  Ni: {
    title: '방향만 다시 잡으면 됩니다',
    body: '밀린 일 전부가 아니라, 지금 가장 중요한 방향 하나만 다시 확인해보세요.',
    actionLabel: '방향 하나 적기',
  },
  Ne: {
    title: '새로 시작할 단서 하나',
    body: '멈춘 계획을 다시 여는 건 부담스럽죠. 지금 가장 흥미로운 것 하나만 가볍게 남겨보세요.',
    actionLabel: '흥미 하나 남기기',
  },
  Si: {
    title: '익숙한 루틴부터 하나',
    body: '큰 계획보다 평소 하던 익숙한 일 하나로 돌아오는 게 가장 빠릅니다.',
    actionLabel: '루틴 하나 체크',
  },
  Se: {
    title: '지금 바로 되는 것 하나',
    body: '길게 생각할 필요 없어요. 지금 5분 안에 처리할 수 있는 일 하나만 골라보세요.',
    actionLabel: '바로 할 일 고르기',
  },
  Ti: {
    title: '끊긴 원인 한 가지만',
    body: '다시 시작하기 전에, 흐름이 끊긴 이유 하나만 짧게 정리하면 재발을 줄일 수 있어요.',
    actionLabel: '원인 한 줄 정리',
  },
  Te: {
    title: '기준만 다시 세우면 됩니다',
    body: '밀린 목록을 다 볼 필요 없어요. 오늘 기준으로 가장 중요한 일 하나만 다시 정하세요.',
    actionLabel: '오늘 기준 정하기',
  },
  Fi: {
    title: '마음에 남아 있는 것부터',
    body: '해야 해서가 아니라, 지금 마음에 걸리는 일 하나부터 가볍게 다시 시작해보세요.',
    actionLabel: '마음 가는 일 하나',
  },
  Fe: {
    title: '가까운 사람과 얽힌 일부터',
    body: '다른 사람과 연결된 일 하나를 챙기면 자연스럽게 흐름이 돌아옵니다.',
    actionLabel: '연결된 일 확인',
  },
};

const EMPTY_NUDGE_BY_DOMINANT: Record<string, NudgeCopy> = {
  Ni: {
    title: '핵심 하나만 정의해보세요',
    body: '오늘 가장 의미 있는 결과 하나를 한 줄로 적으면 나머지가 정렬됩니다.',
    actionLabel: '핵심 한 줄 적기',
  },
  Ne: {
    title: '떠오르는 것 아무거나',
    body: '완성된 계획이 아니어도 됩니다. 지금 떠오르는 아이디어 하나면 충분해요.',
    actionLabel: '아이디어 남기기',
  },
  Si: {
    title: '늘 하던 일부터 등록',
    body: '매일 반복하는 일 하나를 먼저 등록하면 홈이 익숙한 리듬으로 맞춰집니다.',
    actionLabel: '반복 일 등록',
  },
  Se: {
    title: '지금 눈앞의 일 하나',
    body: '멀리 볼 필요 없이 오늘 실제로 처리할 일 하나부터 시작하세요.',
    actionLabel: '오늘 일 하나 적기',
  },
  Ti: {
    title: '문제 하나를 정의해보세요',
    body: '해결하고 싶은 문제 하나를 적으면 필요한 작업이 자연스럽게 보입니다.',
    actionLabel: '문제 한 줄 적기',
  },
  Te: {
    title: '목표와 다음 행동 순서로',
    body: '목표 하나와 다음 행동 하나만 입력하면 실행 구조가 만들어집니다.',
    actionLabel: '다음 행동 입력',
  },
  Fi: {
    title: '중요하게 여기는 것부터',
    body: '남의 기준 말고, 당신에게 의미 있는 일 하나를 먼저 남겨보세요.',
    actionLabel: '의미 있는 일 적기',
  },
  Fe: {
    title: '함께하는 일부터 시작',
    body: '주변 사람과 연결된 약속이나 할 일 하나부터 채우면 자연스럽습니다.',
    actionLabel: '약속 하나 적기',
  },
};

const PUSH_MILESTONES_BY_CADENCE: Record<string, number[]> = {
  sparse: [3, 7, 13, 22, 34],
  steady: [3, 6, 9, 13, 18],
  adaptive: [3, 6, 11, 18, 28],
  gentle: [3, 6, 11, 18, 28],
};

const LATE_PUSH_COPY_BY_TEMPERAMENT: Record<string, NudgeCopy> = {
  NT: {
    title: '기록이 끊긴 지 꽤 됐습니다',
    body: '지금 상태를 한 줄로만 남겨두면, 돌아왔을 때 다시 세우는 비용이 훨씬 줄어듭니다.',
    actionLabel: '한 줄 남기기',
  },
  NF: {
    title: '자책 없이 다시 열어도 됩니다',
    body: '오래 비워졌다고 처음부터 다시일 필요는 없어요. 지금의 당신에게 의미 있는 한 가지부터요.',
    actionLabel: '한 가지 남기기',
  },
  SJ: {
    title: '루틴이 끊긴 지 오래됐어요',
    body: '전부 복구하려 하지 말고, 가장 익숙한 루틴 하나부터 다시 체크해보세요.',
    actionLabel: '루틴 하나 체크',
  },
  SP: {
    title: '가볍게 한 번만 들여다봐요',
    body: '부담 없이 열어서 눈에 띄는 것 하나만 정리해도 충분합니다.',
    actionLabel: '가볍게 열기',
  },
};

@Injectable()
export class PersonalizationEngineService {
  resolveHomeContext(signals: HomeSignals): HomeContext {
    const totalItems = signals.taskCount + signals.calendarEventCount;

    if (!signals.hasTodayFocus && totalItems === 0) {
      return 'EMPTY';
    }

    if (totalItems >= OVERLOAD_ITEM_THRESHOLD) {
      return 'OVERLOADED';
    }

    if (
      this.isLowScore(signals.energyScore) ||
      this.isLowScore(signals.moodScore)
    ) {
      return 'LOW_ENERGY';
    }

    return 'NORMAL';
  }

  selectHomePromptVariant(context: HomeContext): HomePromptVariant {
    if (context === 'EMPTY') {
      return 'empty_state';
    }

    if (context === 'OVERLOADED') {
      return 'overload';
    }

    return 'opening';
  }

  pickStressSignal(
    stressSignals: StressSignal[] | undefined,
    context: HomeContext,
  ): StressSignal | null {
    if (
      !stressSignals ||
      stressSignals.length === 0 ||
      (context !== 'OVERLOADED' && context !== 'LOW_ENERGY')
    ) {
      return null;
    }

    return (
      stressSignals.find(
        (signal) => signal.ui_escalation === 'show_recovery_card',
      ) ?? stressSignals[0]
    );
  }

  shouldSuppressExtraPrompts(
    stressSignals: StressSignal[] | undefined,
    context: HomeContext,
  ): boolean {
    if (context !== 'OVERLOADED' || !stressSignals) {
      return false;
    }

    return stressSignals.some(
      (signal) => signal.ui_escalation === 'suppress_extra_prompts',
    );
  }

  rankReviewPrompts(
    prompts: ReviewPromptDef[],
    signals: DaySignals,
    localDate: string,
  ): ReviewPromptDef[] {
    const struggledDay =
      signals.incompleteCount > 0 &&
      signals.incompleteCount > signals.completedCount;
    const goodDay = signals.completedCount > 0 && signals.incompleteCount === 0;
    const lowEnergy =
      this.isLowScore(signals.energyScore) || this.isLowScore(signals.moodScore);
    const rotation = this.dayOfYear(localDate) % Math.max(prompts.length, 1);

    const scored = prompts.map((prompt, index) => {
      const haystack = `${prompt.key ?? ''} ${prompt.intent ?? ''}`.toLowerCase();
      let score = 0;

      if (struggledDay && this.matchesAny(haystack, RESET_KEYWORDS)) {
        score += 2;
      }

      if (goodDay && this.matchesAny(haystack, WIN_KEYWORDS)) {
        score += 2;
      }

      if (lowEnergy && this.matchesAny(haystack, ENERGY_KEYWORDS)) {
        score += 2;
      }

      // Deterministic date-based rotation so the first prompt varies day to day.
      const rotatedIndex = (index - rotation + prompts.length) % prompts.length;

      return { prompt, score, rotatedIndex };
    });

    return scored
      .sort((a, b) => b.score - a.score || a.rotatedIndex - b.rotatedIndex)
      .map((entry) => entry.prompt);
  }

  buildRecoveryTrigger(signals: DaySignals): string | null {
    if (this.isLowScore(signals.energyScore)) {
      return 'low_energy';
    }

    if (this.isLowScore(signals.moodScore)) {
      return 'low_mood';
    }

    if (
      signals.incompleteCount > 0 &&
      signals.incompleteCount > signals.completedCount
    ) {
      return 'incomplete_heavy_day';
    }

    return null;
  }

  buildRecoverySteps(
    steps: RecoveryStepDef[] | undefined,
    stepLabels: Record<string, string> | undefined,
  ): Array<{
    order: number;
    action_key: string;
    label: string | null;
    duration_minutes: number | null;
  }> {
    if (!steps) {
      return [];
    }

    return [...steps]
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((step, index) => ({
        order: step.order ?? index + 1,
        action_key: step.action_key ?? '',
        label: step.action_key ? stepLabels?.[step.action_key] ?? null : null,
        duration_minutes: step.duration_minutes ?? null,
      }));
  }

  orderTasksByProfile<T extends SortableTask>(
    tasks: T[],
    defaultSort: string[] | undefined,
    context: TaskSortContext,
  ): T[] {
    if (!defaultSort || defaultSort.length === 0 || tasks.length < 2) {
      return tasks;
    }

    return [...tasks].sort((a, b) => {
      // Manual ordering always wins over profile heuristics.
      if (a.sortOrder !== null && b.sortOrder !== null) {
        if (a.sortOrder !== b.sortOrder) {
          return a.sortOrder - b.sortOrder;
        }
      } else if (a.sortOrder !== null) {
        return -1;
      } else if (b.sortOrder !== null) {
        return 1;
      }

      for (const key of defaultSort) {
        const result = this.compareBySortKey(key, a, b, context);

        if (result !== 0) {
          return result;
        }
      }

      return this.compareNullableDates(this.dueDate(a), this.dueDate(b));
    });
  }

  buildDominantNudge(
    dominant: string | null,
    state: 'EMPTY_SETUP' | 'RETURNING_AFTER_BREAK',
  ): NudgeCopy | null {
    if (!dominant) {
      return null;
    }

    const table =
      state === 'RETURNING_AFTER_BREAK'
        ? RETURNING_NUDGE_BY_DOMINANT
        : EMPTY_NUDGE_BY_DOMINANT;

    return table[dominant] ?? null;
  }

  /// daysInactive가 타입 케이던스의 마일스톤일 때만 푸시 메시지를 돌려준다.
  /// 마일스톤이 아니면 null — 즉 "계속하되 타입에 맞는 빈도로"의 판정 지점.
  buildInactivityPushMessage(input: {
    typeCode: string;
    dominant: string | null;
    cadenceBias: string | null;
    daysInactive: number;
  }): { title: string; body: string; milestoneIndex: number } | null {
    const milestones =
      PUSH_MILESTONES_BY_CADENCE[input.cadenceBias ?? 'adaptive'] ??
      PUSH_MILESTONES_BY_CADENCE.adaptive;
    const milestoneIndex = milestones.indexOf(input.daysInactive);

    if (milestoneIndex < 0) {
      return null;
    }

    if (milestoneIndex <= 1) {
      const nudge = this.buildDominantNudge(
        input.dominant,
        'RETURNING_AFTER_BREAK',
      );

      if (nudge) {
        return {
          title: nudge.title,
          body: nudge.body,
          milestoneIndex,
        };
      }
    }

    const temperament = this.temperamentOf(input.typeCode);
    const copy =
      LATE_PUSH_COPY_BY_TEMPERAMENT[temperament] ??
      LATE_PUSH_COPY_BY_TEMPERAMENT.SP;

    return {
      title: copy.title,
      body: copy.body,
      milestoneIndex,
    };
  }

  /// 최근 행동 집계로 개인화 상태를 한 단계씩 보정한다.
  /// 어떤 결과든 micro_adjustment_bounds 범위를 벗어나지 않는다.
  computeAdjustments(input: {
    aggregates: BehaviorAggregates;
    bounds: MicroAdjustmentBounds | undefined;
    cardPriority: string[] | undefined;
    confidence: number | null;
    current: PersonalizationAdjustments | null;
  }): PersonalizationAdjustments {
    const { aggregates, bounds } = input;
    const base: PersonalizationAdjustments = input.current ?? {
      reminderIntensity: this.clampLevel(
        'low',
        INTENSITY_LEVELS,
        bounds?.reminder_intensity?.min,
        bounds?.reminder_intensity?.max,
      ),
      cardOrder: null,
      taskGranularity: this.clampLevel(
        'medium',
        GRANULARITY_LEVELS,
        bounds?.task_granularity?.min,
        bounds?.task_granularity?.max,
      ),
    };

    const lowConfidence = input.confidence !== null && input.confidence < MIN_CONFIDENCE;

    if (aggregates.eventCount < MIN_SAMPLE_EVENT_COUNT || lowConfidence) {
      return base;
    }

    return {
      reminderIntensity: this.adjustIntensity(base.reminderIntensity, aggregates, bounds),
      cardOrder: this.adjustCardOrder(input.cardPriority, aggregates.cardTapCounts, bounds),
      taskGranularity: this.adjustGranularity(
        base.taskGranularity,
        aggregates.completedEnergyEstimates,
        bounds,
      ),
    };
  }

  private adjustIntensity(
    current: string,
    aggregates: BehaviorAggregates,
    bounds: MicroAdjustmentBounds | undefined,
  ): string {
    let delta = 0;
    if (aggregates.notificationOpenedCount >= OPENED_STEP_UP_THRESHOLD) {
      delta = 1;
    } else if (
      aggregates.notificationDismissedCount >= DISMISSED_STEP_DOWN_THRESHOLD &&
      aggregates.notificationOpenedCount === 0
    ) {
      delta = -1;
    }
    const index = Math.max(INTENSITY_LEVELS.indexOf(current), 0);
    const next =
      INTENSITY_LEVELS[Math.min(Math.max(index + delta, 0), INTENSITY_LEVELS.length - 1)];
    return this.clampLevel(
      next,
      INTENSITY_LEVELS,
      bounds?.reminder_intensity?.min,
      bounds?.reminder_intensity?.max,
    );
  }

  private adjustCardOrder(
    cardPriority: string[] | undefined,
    tapCounts: Record<string, number>,
    bounds: MicroAdjustmentBounds | undefined,
  ): string[] | null {
    if (!cardPriority || cardPriority.length < 2) {
      return null;
    }
    const fixed = new Set(bounds?.home_card_order?.fixed ?? []);
    const mutableSlots = cardPriority
      .map((key, index) => ({ key, index }))
      .filter((slot) => !fixed.has(slot.key));
    const reordered = [...mutableSlots].sort(
      (a, b) => (tapCounts[b.key] ?? 0) - (tapCounts[a.key] ?? 0) || a.index - b.index,
    );
    const result = [...cardPriority];
    mutableSlots.forEach((slot, position) => {
      result[slot.index] = reordered[position].key;
    });
    return result;
  }

  private adjustGranularity(
    current: string,
    completedEnergyEstimates: number[],
    bounds: MicroAdjustmentBounds | undefined,
  ): string {
    if (completedEnergyEstimates.length < MIN_ENERGY_SAMPLES) {
      return current;
    }
    const sorted = [...completedEnergyEstimates].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const target =
      median <= LOW_ENERGY_MEDIAN ? 'small' : median >= HIGH_ENERGY_MEDIAN ? 'large' : 'medium';
    return this.clampLevel(
      target,
      GRANULARITY_LEVELS,
      bounds?.task_granularity?.min,
      bounds?.task_granularity?.max,
    );
  }

  private clampLevel(
    level: string,
    levels: string[],
    min: string | undefined,
    max: string | undefined,
  ): string {
    const index = Math.max(levels.indexOf(level), 0);
    const minIndex = min ? Math.max(levels.indexOf(min), 0) : 0;
    const maxIndex = max && levels.indexOf(max) >= 0 ? levels.indexOf(max) : levels.length - 1;
    return levels[Math.min(Math.max(index, minIndex), maxIndex)];
  }

  private temperamentOf(typeCode: string): string {
    if (typeCode.length !== 4) {
      return 'SP';
    }

    if (typeCode[1] === 'N') {
      return typeCode[2] === 'T' ? 'NT' : 'NF';
    }

    return typeCode[3] === 'J' ? 'SJ' : 'SP';
  }

  private compareBySortKey(
    key: string,
    a: SortableTask,
    b: SortableTask,
    context: TaskSortContext,
  ): number {
    switch (key) {
      case 'due_soon':
        return this.compareNullableDates(this.dueDate(a), this.dueDate(b));
      case 'oldest_open':
        return a.createdAt.getTime() - b.createdAt.getTime();
      case 'smallest_restart':
        return this.compareNullableNumbers(a.energyEstimate, b.energyEstimate);
      case 'energy_fit': {
        const energy = context.userEnergyScore;

        if (energy === null) {
          return 0;
        }

        if (energy <= LOW_SCORE_THRESHOLD) {
          return this.compareNullableNumbers(a.energyEstimate, b.energyEstimate);
        }

        if (energy >= HIGH_ENERGY_THRESHOLD) {
          return this.compareNullableNumbers(b.energyEstimate, a.energyEstimate);
        }

        return 0;
      }
      case 'today_focus_linked': {
        if (!context.focusLinkedTaskId) {
          return 0;
        }

        const aLinked = a.id === context.focusLinkedTaskId;
        const bLinked = b.id === context.focusLinkedTaskId;

        return aLinked === bLinked ? 0 : aLinked ? -1 : 1;
      }
      default:
        // strategic_value / meaning_fit / calendar_context have no
        // per-task data yet; they fall through to the next key.
        return 0;
    }
  }

  private dueDate(task: SortableTask): Date | null {
    return task.dueAt ?? task.localDueDate;
  }

  private compareNullableDates(a: Date | null, b: Date | null): number {
    if (a === null && b === null) {
      return 0;
    }

    if (a === null) {
      return 1;
    }

    if (b === null) {
      return -1;
    }

    return a.getTime() - b.getTime();
  }

  private compareNullableNumbers(a: number | null, b: number | null): number {
    if (a === null && b === null) {
      return 0;
    }

    if (a === null) {
      return 1;
    }

    if (b === null) {
      return -1;
    }

    return a - b;
  }

  private isLowScore(score: number | null): boolean {
    return score !== null && score <= LOW_SCORE_THRESHOLD;
  }

  private matchesAny(haystack: string, keywords: string[]): boolean {
    return keywords.some((keyword) => haystack.includes(keyword));
  }

  private dayOfYear(localDate: string): number {
    const parsed = new Date(`${localDate}T00:00:00Z`);

    if (Number.isNaN(parsed.getTime())) {
      return 0;
    }

    const startOfYear = Date.UTC(parsed.getUTCFullYear(), 0, 1);

    return Math.floor((parsed.getTime() - startOfYear) / (24 * 60 * 60 * 1000));
  }
}
