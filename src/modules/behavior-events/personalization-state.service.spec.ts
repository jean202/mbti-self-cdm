import { PersonalizationEngineService } from '../type-profiles/personalization-engine.service';
import { PersonalizationStateService } from './personalization-state.service';

describe('PersonalizationStateService', () => {
  const findUnique = jest.fn();
  const findMany = jest.fn();
  const upsert = jest.fn();
  const prismaService = {
    personalizationState: { findUnique, upsert },
    behaviorEvent: { findMany },
  } as never;
  const engine = new PersonalizationEngineService();
  const profile = {
    home_mode: { card_priority: ['today_focus', 'priority_tasks', 'recovery_card'] },
    micro_adjustment_bounds: {
      reminder_intensity: { min: 'low', max: 'medium' },
      home_card_order: { fixed: ['today_focus'], mutable: ['priority_tasks', 'recovery_card'] },
    },
  };
  const now = new Date('2026-07-10T12:00:00.000Z');

  beforeEach(() => jest.clearAllMocks());

  it('returns fresh stored state without recomputing', async () => {
    findUnique.mockResolvedValue({
      userId: 'user-1', reminderIntensity: 'medium',
      cardOrderJson: ['today_focus', 'recovery_card', 'priority_tasks'],
      taskGranularity: 'small', recomputedAt: new Date('2026-07-10T02:00:00.000Z'),
    });
    const service = new PersonalizationStateService(prismaService, engine);

    const result = await service.getAdjustments('user-1', profile, null, now);

    expect(result).toEqual({
      reminderIntensity: 'medium',
      cardOrder: ['today_focus', 'recovery_card', 'priority_tasks'],
      taskGranularity: 'small',
    });
    expect(findMany).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('recomputes and upserts when state is stale', async () => {
    findUnique.mockResolvedValue({
      userId: 'user-1', reminderIntensity: 'low', cardOrderJson: null,
      taskGranularity: 'medium', recomputedAt: new Date('2026-07-08T00:00:00.000Z'),
    });
    findMany.mockResolvedValue(
      Array.from({ length: 25 }, () => ({ eventType: 'NOTIFICATION_RESPONSE', payloadJson: { action: 'opened' } })),
    );
    upsert.mockResolvedValue({});
    const service = new PersonalizationStateService(prismaService, engine);

    const result = await service.getAdjustments('user-1', profile, null, now);

    expect(result?.reminderIntensity).toBe('medium');
    expect(upsert).toHaveBeenCalled();
  });

  it('returns null on storage failure instead of throwing', async () => {
    findUnique.mockRejectedValue(new Error('db down'));
    const service = new PersonalizationStateService(prismaService, engine);

    await expect(service.getAdjustments('user-1', profile, null, now)).resolves.toBeNull();
  });
});
