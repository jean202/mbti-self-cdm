import { type ExecutionContext, ValidationPipe } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { AuthGuard } from '../../common/auth/auth.guard';
import { RoutinesController } from './routines.controller';
import { RoutinesService } from './routines.service';

describe('RoutinesController recommendation-window HTTP contract', () => {
  const routineId = '4cbb9435-c649-4fae-8bb5-487e70393f27';
  const url = `/v1/routines/${routineId}/recommendation-window`;
  const service = {
    updateRecommendationWindow: jest.fn(),
    updateRoutine: jest.fn(),
    deleteRoutine: jest.fn(),
  };
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [RoutinesController],
      providers: [{ provide: RoutinesService, useValue: service }],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          context.switchToHttp().getRequest().user = { userId: 'user-1', sessionId: 'session-1' };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: false }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  it.each([
    { mode: 'CLOCK', startMinutes: 0, endMinutes: 1439 },
    { mode: 'CLOCK', startMinutes: 1439, endMinutes: 0 },
    { mode: 'AFTER_WAKE', durationMinutes: 1 },
    { mode: 'AFTER_WAKE', durationMinutes: 1440 },
    { mode: 'BEFORE_SLEEP', durationMinutes: 1 },
    { mode: 'BEFORE_SLEEP', durationMinutes: 1440 },
    { mode: 'ANYTIME' },
    null,
  ])('accepts valid PATCH including explicit null and uses the authenticated user: %j', async (window) => {
    service.updateRecommendationWindow.mockResolvedValue({ id: routineId, cadencePayloadJson: { timesPerWeek: 3 } });
    const response = await app.inject({ method: 'PATCH', url, payload: { recommendationWindow: window } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: routineId, cadencePayloadJson: { timesPerWeek: 3 } });
    expect(service.updateRecommendationWindow).toHaveBeenCalledWith('user-1', routineId, { recommendationWindow: window });
  });

  it.each([
    {},
    { unrelated: null },
    { recommendationWindow: 'ANYTIME' },
    { recommendationWindow: [] },
    { recommendationWindow: {} },
    { recommendationWindow: { mode: 'UNKNOWN' } },
    { recommendationWindow: { mode: 'CLOCK', startMinutes: 0 } },
    { recommendationWindow: { mode: 'CLOCK', startMinutes: 60, endMinutes: 60 } },
    { recommendationWindow: { mode: 'CLOCK', startMinutes: '0', endMinutes: 60 } },
    { recommendationWindow: { mode: 'CLOCK', startMinutes: 0, endMinutes: 1440 } },
    { recommendationWindow: { mode: 'CLOCK', startMinutes: 0, endMinutes: 60, durationMinutes: 1 } },
    { recommendationWindow: { mode: 'AFTER_WAKE' } },
    { recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 0 } },
    { recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 1441 } },
    { recommendationWindow: { mode: 'BEFORE_SLEEP', durationMinutes: 1.5 } },
    { recommendationWindow: { mode: 'BEFORE_SLEEP', durationMinutes: '60' } },
    { recommendationWindow: { mode: 'ANYTIME', durationMinutes: 1 } },
    { recommendationWindow: { mode: 'ANYTIME', extra: true } },
  ])('rejects malformed PATCH before invoking the service: %j', async (payload) => {
    const response = await app.inject({ method: 'PATCH', url, payload });
    expect(response.statusCode).toBe(400);
    expect(service.updateRecommendationWindow).not.toHaveBeenCalled();
  });

  it('rejects a malformed routine UUID before invoking the service', async () => {
    const response = await app.inject({
      method: 'PATCH', url: '/v1/routines/not-a-uuid/recommendation-window',
      payload: { recommendationWindow: null },
    });
    expect(response.statusCode).toBe(400);
    expect(service.updateRecommendationWindow).not.toHaveBeenCalled();
  });

  describe('PATCH /v1/routines/:id and DELETE', () => {
    const base = `/v1/routines/${routineId}`;

    it.each([
      { isActive: false },
      { title: '가벼운 걷기', note: null },
      { daysOfWeek: [1, 3, 5] },
      { timesPerWeek: 2 },
    ])('accepts %j', async (payload) => {
      service.updateRoutine.mockResolvedValue({ id: routineId });
      const res = await app.inject({ method: 'PATCH', url: base, payload });
      expect(res.statusCode).toBe(200);
      expect(service.updateRoutine).toHaveBeenCalledWith('user-1', routineId, expect.objectContaining(payload));
    });

    it.each([
      { isActive: 'no' },
      { title: '' },
      { daysOfWeek: [7] },
      { daysOfWeek: [] },
      { timesPerWeek: 7 },
    ])('rejects %j', async (payload) => {
      const res = await app.inject({ method: 'PATCH', url: base, payload });
      expect(res.statusCode).toBe(400);
      expect(service.updateRoutine).not.toHaveBeenCalled();
    });

    it('deletes', async () => {
      service.deleteRoutine.mockResolvedValue({ deleted: true });
      const res = await app.inject({ method: 'DELETE', url: base });
      expect(res.statusCode).toBe(200);
      expect(service.deleteRoutine).toHaveBeenCalledWith('user-1', routineId);
    });
  });
});

describe('RoutinesController edit/end HTTP contract', () => {
  const routineId = '4cbb9435-c649-4fae-8bb5-487e70393f27';
  const service = { updateRoutine: jest.fn(), endRoutine: jest.fn(), updateRecommendationWindow: jest.fn() };
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [RoutinesController],
      providers: [{ provide: RoutinesService, useValue: service }],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          context.switchToHttp().getRequest().user = { userId: 'user-1', sessionId: 'session-1' };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: false }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  it.each([
    { title: '운동하기', timesPerWeek: 3 },
    { title: '운동하기', daysOfWeek: [0, 6], note: '주말', recommendationWindow: null },
    { title: '운동하기', timesPerWeek: 6, note: null, recommendationWindow: { mode: 'ANYTIME' } },
    { recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 60 } },
  ])('passes a valid edit to the service for the authenticated user: %j', async (payload) => {
    service.updateRoutine.mockResolvedValue({ id: routineId });
    const response = await app.inject({ method: 'PATCH', url: `/v1/routines/${routineId}`, payload });
    expect(response.statusCode).toBe(200);
    expect(service.updateRoutine).toHaveBeenCalledWith('user-1', routineId, payload);
    expect(service.updateRecommendationWindow).not.toHaveBeenCalled();
  });

  it.each([
    { title: '', timesPerWeek: 3 },
    { title: '가'.repeat(256) },
    { daysOfWeek: [] },
    { isActive: 'no' },
    { title: '운동하기', timesPerWeek: 0 },
    { title: '운동하기', timesPerWeek: 7 },
    { title: '운동하기', daysOfWeek: [7] },
    { title: '운동하기', daysOfWeek: [1, 1] },
    { title: '운동하기', daysOfWeek: ['1'] },
    { title: '운동하기', timesPerWeek: 3, recommendationWindow: { mode: 'UNKNOWN' } },
  ])('rejects malformed edits before invoking the service: %j', async (payload) => {
    const response = await app.inject({ method: 'PATCH', url: `/v1/routines/${routineId}`, payload });
    expect(response.statusCode).toBe(400);
    expect(service.updateRoutine).not.toHaveBeenCalled();
  });

  it('ends a routine with 200 and the authenticated user', async () => {
    service.endRoutine.mockResolvedValue({ id: routineId, isActive: false });
    const response = await app.inject({ method: 'POST', url: `/v1/routines/${routineId}/end` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: routineId, isActive: false });
    expect(service.endRoutine).toHaveBeenCalledWith('user-1', routineId);
  });

  it.each([
    ['PATCH', '/v1/routines/not-a-uuid'],
    ['POST', '/v1/routines/not-a-uuid/end'],
  ])('rejects a malformed routine UUID (%s %s)', async (method, url) => {
    const response = await app.inject({
      method: method as 'PATCH' | 'POST', url, payload: { title: '운동하기', timesPerWeek: 3 },
    });
    expect(response.statusCode).toBe(400);
    expect(service.updateRoutine).not.toHaveBeenCalled();
    expect(service.endRoutine).not.toHaveBeenCalled();
  });
});
