import { PersonalizationEngineService } from '../type-profiles/personalization-engine.service';
import { InactivityPushService } from './inactivity-push.service';

describe('InactivityPushService', () => {
  const findMany = jest.fn();
  const findUniquePersonalization = jest.fn();
  const deleteMany = jest.fn();
  const prismaService = {
    user: { findMany },
    personalizationState: { findUnique: findUniquePersonalization },
    deviceToken: { deleteMany },
  } as never;

  const getProfile = jest.fn();
  const typeProfileLoaderService = { getProfile } as never;

  const engine = new PersonalizationEngineService();

  const sendToTokens = jest.fn();
  const fcmService = { isEnabled: true, sendToTokens } as never;

  const now = new Date('2026-07-13T10:00:00.000Z');
  const user = {
    id: 'user-1',
    timezone: 'UTC',
    lastActiveAt: new Date('2026-07-10T10:00:00.000Z'),
    mbtiProfile: { typeCode: 'INTJ', profileVersion: null },
    deviceTokens: [{ token: 'tok-1' }],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    findMany.mockResolvedValue([user]);
    getProfile.mockResolvedValue({
      cognitive_stack: { dominant: 'Ni' },
      reminder_tone: { cadence_bias: 'adaptive' },
    });
    sendToTokens.mockResolvedValue({ sentCount: 1, invalidTokens: [] });
  });

  it('sends a quiet push when adapted intensity is low', async () => {
    findUniquePersonalization.mockResolvedValue({ reminderIntensity: 'low' });
    const service = new InactivityPushService(
      prismaService,
      typeProfileLoaderService,
      engine,
      fcmService,
    );

    await service.sendInactivityPushes(now);

    expect(sendToTokens).toHaveBeenCalledWith(
      ['tok-1'],
      expect.objectContaining({ title: expect.any(String), body: expect.any(String) }),
      { quiet: true },
    );
  });

  it('sends a normal push when there is no adapted state', async () => {
    findUniquePersonalization.mockResolvedValue(null);
    const service = new InactivityPushService(
      prismaService,
      typeProfileLoaderService,
      engine,
      fcmService,
    );

    await service.sendInactivityPushes(now);

    expect(sendToTokens).toHaveBeenCalledWith(
      ['tok-1'],
      expect.objectContaining({ title: expect.any(String), body: expect.any(String) }),
      { quiet: false },
    );
  });
});
