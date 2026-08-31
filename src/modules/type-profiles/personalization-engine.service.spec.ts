import {
  PersonalizationEngineService,
  SortableTask,
} from './personalization-engine.service';

describe('PersonalizationEngineService', () => {
  const engine = new PersonalizationEngineService();

  const baseSignals = {
    hasTodayFocus: true,
    taskCount: 2,
    calendarEventCount: 1,
    moodScore: null,
    energyScore: null,
  };

  describe('resolveHomeContext', () => {
    it('returns EMPTY when nothing is set up', () => {
      expect(
        engine.resolveHomeContext({
          hasTodayFocus: false,
          taskCount: 0,
          calendarEventCount: 0,
          moodScore: null,
          energyScore: null,
        }),
      ).toBe('EMPTY');
    });

    it('returns OVERLOADED when tasks and events pile up', () => {
      expect(
        engine.resolveHomeContext({
          ...baseSignals,
          taskCount: 4,
          calendarEventCount: 3,
        }),
      ).toBe('OVERLOADED');
    });

    it('returns LOW_ENERGY when the morning check is low', () => {
      expect(
        engine.resolveHomeContext({ ...baseSignals, energyScore: 2 }),
      ).toBe('LOW_ENERGY');
    });

    it('returns NORMAL otherwise', () => {
      expect(
        engine.resolveHomeContext({ ...baseSignals, moodScore: 4 }),
      ).toBe('NORMAL');
    });
  });

  describe('pickStressSignal', () => {
    const signals = [
      { key: 'reflection_first', ui_escalation: 'raise_reflection_prompt' },
      { key: 'overload_signal', ui_escalation: 'show_recovery_card' },
    ];

    it('prefers the signal that escalates to a recovery card', () => {
      expect(engine.pickStressSignal(signals, 'OVERLOADED')?.key).toBe(
        'overload_signal',
      );
    });

    it('returns null when the context is normal', () => {
      expect(engine.pickStressSignal(signals, 'NORMAL')).toBeNull();
    });

    it('falls back to the first signal when none escalates to recovery', () => {
      expect(
        engine.pickStressSignal(
          [{ key: 'only', ui_escalation: 'raise_reflection_prompt' }],
          'LOW_ENERGY',
        )?.key,
      ).toBe('only');
    });
  });

  describe('shouldSuppressExtraPrompts', () => {
    it('suppresses when overloaded and the profile forbids extra prompts', () => {
      expect(
        engine.shouldSuppressExtraPrompts(
          [{ key: 'x', ui_escalation: 'suppress_extra_prompts' }],
          'OVERLOADED',
        ),
      ).toBe(true);
    });

    it('does not suppress in a normal context', () => {
      expect(
        engine.shouldSuppressExtraPrompts(
          [{ key: 'x', ui_escalation: 'suppress_extra_prompts' }],
          'NORMAL',
        ),
      ).toBe(false);
    });
  });

  describe('rankReviewPrompts', () => {
    const prompts = [
      { key: 'leverage_check' },
      { key: 'signal_vs_noise' },
      { key: 'tomorrow_bottleneck' },
    ];

    it('boosts reset-style prompts after an incomplete-heavy day', () => {
      const ranked = engine.rankReviewPrompts(
        prompts,
        {
          completedCount: 1,
          incompleteCount: 4,
          moodScore: null,
          energyScore: null,
        },
        '2026-07-08',
      );

      expect(ranked[0].key).toBe('tomorrow_bottleneck');
    });

    it('boosts win-style prompts after a fully completed day', () => {
      const ranked = engine.rankReviewPrompts(
        prompts,
        {
          completedCount: 3,
          incompleteCount: 0,
          moodScore: 4,
          energyScore: 4,
        },
        '2026-07-08',
      );

      expect(ranked[0].key).toBe('leverage_check');
    });

    it('rotates deterministically by date on neutral days', () => {
      const neutral = {
        completedCount: 1,
        incompleteCount: 1,
        moodScore: 3,
        energyScore: 3,
      };
      const dayOne = engine.rankReviewPrompts(prompts, neutral, '2026-07-08');
      const dayOneAgain = engine.rankReviewPrompts(
        prompts,
        neutral,
        '2026-07-08',
      );
      const dayTwo = engine.rankReviewPrompts(prompts, neutral, '2026-07-09');

      expect(dayOne.map((p) => p.key)).toEqual(dayOneAgain.map((p) => p.key));
      expect(dayOne[0].key).not.toBe(dayTwo[0].key);
    });
  });

  describe('buildRecoveryTrigger', () => {
    it('flags low energy first', () => {
      expect(
        engine.buildRecoveryTrigger({
          completedCount: 3,
          incompleteCount: 0,
          moodScore: 4,
          energyScore: 1,
        }),
      ).toBe('low_energy');
    });

    it('flags an incomplete-heavy day', () => {
      expect(
        engine.buildRecoveryTrigger({
          completedCount: 1,
          incompleteCount: 3,
          moodScore: 4,
          energyScore: 4,
        }),
      ).toBe('incomplete_heavy_day');
    });

    it('returns null on a fine day', () => {
      expect(
        engine.buildRecoveryTrigger({
          completedCount: 2,
          incompleteCount: 1,
          moodScore: 4,
          energyScore: 4,
        }),
      ).toBeNull();
    });
  });

  describe('buildRecoverySteps', () => {
    it('merges protocol steps with localized labels in order', () => {
      const steps = engine.buildRecoverySteps(
        [
          { order: 2, action_key: 'second', duration_minutes: 3 },
          { order: 1, action_key: 'first', duration_minutes: 2 },
        ],
        { first: '첫 단계', second: '둘째 단계' },
      );

      expect(steps.map((s) => s.label)).toEqual(['첫 단계', '둘째 단계']);
      expect(steps[0].duration_minutes).toBe(2);
    });
  });

  describe('orderTasksByProfile', () => {
    function task(overrides: Partial<SortableTask>): SortableTask {
      return {
        id: 'task',
        dueAt: null,
        localDueDate: null,
        createdAt: new Date('2026-07-01T00:00:00Z'),
        energyEstimate: null,
        sortOrder: null,
        ...overrides,
      };
    }

    it('keeps manually sorted tasks ahead of profile heuristics', () => {
      const ordered = engine.orderTasksByProfile(
        [
          task({ id: 'b', dueAt: new Date('2026-07-08T01:00:00Z') }),
          task({ id: 'a', sortOrder: 1 }),
        ],
        ['due_soon'],
        { focusLinkedTaskId: null, userEnergyScore: null },
      );

      expect(ordered.map((t) => t.id)).toEqual(['a', 'b']);
    });

    it('orders unsorted tasks by due_soon with nulls last', () => {
      const ordered = engine.orderTasksByProfile(
        [
          task({ id: 'no-due' }),
          task({ id: 'later', dueAt: new Date('2026-07-08T09:00:00Z') }),
          task({ id: 'sooner', dueAt: new Date('2026-07-08T01:00:00Z') }),
        ],
        ['due_soon'],
        { focusLinkedTaskId: null, userEnergyScore: null },
      );

      expect(ordered.map((t) => t.id)).toEqual(['sooner', 'later', 'no-due']);
    });

    it('puts the focus-linked task first for today_focus_linked profiles', () => {
      const ordered = engine.orderTasksByProfile(
        [
          task({ id: 'other', dueAt: new Date('2026-07-08T01:00:00Z') }),
          task({ id: 'linked' }),
        ],
        ['today_focus_linked', 'due_soon'],
        { focusLinkedTaskId: 'linked', userEnergyScore: null },
      );

      expect(ordered[0].id).toBe('linked');
    });

    it('prefers light tasks when energy is low for energy_fit profiles', () => {
      const ordered = engine.orderTasksByProfile(
        [
          task({ id: 'heavy', energyEstimate: 5 }),
          task({ id: 'light', energyEstimate: 1 }),
        ],
        ['energy_fit'],
        { focusLinkedTaskId: null, userEnergyScore: 2 },
      );

      expect(ordered[0].id).toBe('light');
    });

    it('returns tasks unchanged without a profile sort', () => {
      const tasks = [task({ id: 'a' }), task({ id: 'b' })];

      expect(
        engine.orderTasksByProfile(tasks, undefined, {
          focusLinkedTaskId: null,
          userEnergyScore: null,
        }),
      ).toBe(tasks);
    });
  });

  describe('buildInactivityPushMessage', () => {
    it('returns null between milestones so pushes follow the type cadence', () => {
      expect(
        engine.buildInactivityPushMessage({
          typeCode: 'INTJ',
          dominant: 'Ni',
          cadenceBias: 'sparse',
          daysInactive: 5,
        }),
      ).toBeNull();
    });

    it('uses the dominant-function nudge on early milestones', () => {
      const message = engine.buildInactivityPushMessage({
        typeCode: 'INTJ',
        dominant: 'Ni',
        cadenceBias: 'sparse',
        daysInactive: 3,
      });

      expect(message?.milestoneIndex).toBe(0);
      expect(message?.title).toBe('방향만 다시 잡으면 됩니다');
    });

    it('switches to temperament copy on late milestones', () => {
      const message = engine.buildInactivityPushMessage({
        typeCode: 'ISTJ',
        dominant: 'Si',
        cadenceBias: 'steady',
        daysInactive: 13,
      });

      expect(message?.milestoneIndex).toBe(3);
      expect(message?.title).toBe('루틴이 끊긴 지 오래됐어요');
    });

    it('keeps sparse types waiting longer than steady types', () => {
      const sparseDay6 = engine.buildInactivityPushMessage({
        typeCode: 'INTP',
        dominant: 'Ti',
        cadenceBias: 'sparse',
        daysInactive: 6,
      });
      const steadyDay6 = engine.buildInactivityPushMessage({
        typeCode: 'ESTJ',
        dominant: 'Te',
        cadenceBias: 'steady',
        daysInactive: 6,
      });

      expect(sparseDay6).toBeNull();
      expect(steadyDay6).not.toBeNull();
    });
  });

  describe('buildDominantNudge', () => {
    it('returns dominant-function copy for a returning user', () => {
      const nudge = engine.buildDominantNudge('Te', 'RETURNING_AFTER_BREAK');

      expect(nudge?.title).toBe('기준만 다시 세우면 됩니다');
    });

    it('returns null for an unknown dominant function', () => {
      expect(engine.buildDominantNudge('Xx', 'EMPTY_SETUP')).toBeNull();
      expect(engine.buildDominantNudge(null, 'EMPTY_SETUP')).toBeNull();
    });
  });

  describe('computeAdjustments', () => {
    const bounds = {
      reminder_intensity: { min: 'low', max: 'medium' },
      task_granularity: { min: 'small', max: 'medium' },
      home_card_order: {
        fixed: ['today_focus'],
        mutable: ['priority_tasks', 'personalized_prompt', 'calendar_summary', 'recovery_card'],
      },
    };
    const cardPriority = ['today_focus', 'priority_tasks', 'personalized_prompt', 'calendar_summary', 'recovery_card'];
    const richAggregates = {
      eventCount: 30,
      notificationOpenedCount: 0,
      notificationDismissedCount: 0,
      cardTapCounts: {},
      completedEnergyEstimates: [],
    };

    it('returns clamped defaults when sample is too small', () => {
      const result = engine.computeAdjustments({
        aggregates: { ...richAggregates, eventCount: 5 },
        bounds, cardPriority, confidence: null, current: null,
      });
      expect(result).toEqual({ reminderIntensity: 'low', cardOrder: null, taskGranularity: 'medium' });
    });

    it('keeps current state when confidence is low', () => {
      const current = { reminderIntensity: 'medium', cardOrder: null, taskGranularity: 'small' };
      const result = engine.computeAdjustments({
        aggregates: { ...richAggregates, notificationOpenedCount: 5 },
        bounds, cardPriority, confidence: 0.4, current,
      });
      expect(result).toEqual(current);
    });

    it('steps intensity up on opened notifications but clamps to ceiling', () => {
      const result = engine.computeAdjustments({
        aggregates: { ...richAggregates, notificationOpenedCount: 2 },
        bounds, cardPriority, confidence: 0.9,
        current: { reminderIntensity: 'medium', cardOrder: null, taskGranularity: 'medium' },
      });
      expect(result.reminderIntensity).toBe('medium');
    });

    it('steps intensity down when notifications are dismissed and never opened', () => {
      const result = engine.computeAdjustments({
        aggregates: { ...richAggregates, notificationDismissedCount: 3 },
        bounds, cardPriority, confidence: null,
        current: { reminderIntensity: 'medium', cardOrder: null, taskGranularity: 'medium' },
      });
      expect(result.reminderIntensity).toBe('low');
    });

    it('reorders mutable cards by tap count while pinning fixed cards', () => {
      const result = engine.computeAdjustments({
        aggregates: { ...richAggregates, cardTapCounts: { recovery_card: 4, calendar_summary: 2 } },
        bounds, cardPriority, confidence: null, current: null,
      });
      expect(result.cardOrder).toEqual([
        'today_focus', 'recovery_card', 'calendar_summary', 'priority_tasks', 'personalized_prompt',
      ]);
    });

    it('lowers task granularity from completed low-energy tasks', () => {
      const result = engine.computeAdjustments({
        aggregates: { ...richAggregates, completedEnergyEstimates: [1, 2, 1, 2] },
        bounds, cardPriority, confidence: null, current: null,
      });
      expect(result.taskGranularity).toBe('small');
    });

    it('clamps granularity to bounds max on high-energy pattern', () => {
      const result = engine.computeAdjustments({
        aggregates: { ...richAggregates, completedEnergyEstimates: [4, 5, 4] },
        bounds, cardPriority, confidence: null, current: null,
      });
      expect(result.taskGranularity).toBe('medium');
    });
  });
});
