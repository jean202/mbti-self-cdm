import { BehaviorEventsService } from './behavior-events.service';

describe('BehaviorEventsService', () => {
  const createMany = jest.fn();
  const deleteMany = jest.fn();
  const prismaService = { behaviorEvent: { createMany, deleteMany } } as never;

  beforeEach(() => jest.clearAllMocks());

  it('stores events idempotently with skipDuplicates', async () => {
    createMany.mockResolvedValue({ count: 2 });
    const service = new BehaviorEventsService(prismaService);

    const result = await service.recordEvents('user-1', {
      events: [
        { id: '11111111-1111-4111-8111-111111111111', event_type: 'SESSION_START', occurred_at: '2026-07-10T01:00:00.000Z' },
        { id: '22222222-2222-4222-8222-222222222222', event_type: 'CARD_TAP', payload: { card_key: 'recovery_card' }, occurred_at: '2026-07-10T01:01:00.000Z' },
      ],
    });

    expect(result).toEqual({ accepted: 2 });
    expect(createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
    const rows = createMany.mock.calls[0][0].data;
    expect(rows[0]).toMatchObject({ id: '11111111-1111-4111-8111-111111111111', userId: 'user-1', eventType: 'SESSION_START' });
    expect(rows[1].payloadJson).toEqual({ card_key: 'recovery_card' });
  });

  it('purges events older than 90 days', async () => {
    deleteMany.mockResolvedValue({ count: 7 });
    const service = new BehaviorEventsService(prismaService);
    const now = new Date('2026-07-10T00:00:00.000Z');

    const purged = await service.purgeOldEvents(now);

    expect(purged).toBe(7);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { occurredAt: { lt: new Date('2026-04-11T00:00:00.000Z') } },
    });
  });
});
