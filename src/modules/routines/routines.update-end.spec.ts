import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { RoutineCadenceType, TaskSourceType, TaskStatus, type Routine, type Task } from '@prisma/client';

import { PrismaService } from '../../infra/prisma/prisma.service';
import { UpdateRoutineDto } from './dto/update-routine.dto';
import { RoutinesService } from './routines.service';

type Where = Record<string, unknown>;

function record(localDate: string, overrides: Partial<Task> = {}): Task {
  return {
    id: `task-${localDate}`, userId: 'user-1', title: '운동하기', note: null,
    status: TaskStatus.DONE, sourceType: TaskSourceType.ROUTINE,
    localDueDate: new Date(`${localDate}T00:00:00Z`), dueAt: null,
    completedAt: new Date(`${localDate}T03:00:00Z`), reminderAt: null, energyEstimate: null,
    sortOrder: null, linkedIdeaId: null, todayFocusId: null, linkedCalendarEventId: null,
    createdAt: new Date(`${localDate}T00:00:00Z`), updatedAt: new Date(`${localDate}T00:00:00Z`),
    ...overrides,
  };
}

function fieldMatches(actual: unknown, expected: unknown): boolean {
  if (expected instanceof Date) {
    return actual instanceof Date && actual.getTime() === expected.getTime();
  }
  if (expected && typeof expected === 'object' && 'in' in expected) {
    return (expected as { in: unknown[] }).in.includes(actual);
  }
  return actual === expected;
}

function setup(cadence: 'WEEKLY' | 'CUSTOM' = 'CUSTOM', records: Task[] = []) {
  let stored: Routine = {
    id: 'routine-1', userId: 'user-1', name: '운동하기', note: '메모',
    cadenceType: RoutineCadenceType[cadence],
    cadencePayloadJson: cadence === 'CUSTOM'
      ? { timesPerWeek: 3, recommendationWindow: { mode: 'ANYTIME' }, customKey: { keep: true } }
      : { daysOfWeek: [1, 5], recommendationWindow: { mode: 'ANYTIME' }, customKey: { keep: true } },
    isActive: true,
    createdAt: new Date('2026-05-01T00:00:00Z'),
    updatedAt: new Date('2026-05-01T00:00:00Z'),
  };
  const ownedBy = (where: Where) =>
    where.userId === stored.userId && (where.id === undefined || where.id === stored.id)
    && (where.isActive === undefined || where.isActive === stored.isActive);
  const prisma: any = {
    $transaction: jest.fn().mockImplementation((run) => run(prisma)),
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'user-1', timezone: 'Asia/Seoul' }) },
    routine: {
      findFirst: jest.fn().mockImplementation(({ where }) => (ownedBy(where) ? structuredClone(stored) : null)),
      findMany: jest.fn().mockImplementation(({ where }) => (ownedBy(where) ? [structuredClone(stored)] : [])),
      create: jest.fn(),
      update: jest.fn().mockImplementation(({ where, data }) => {
        if (!ownedBy(where)) throw new Error('Unscoped routine update');
        stored = { ...stored, ...data, updatedAt: new Date() };
        return structuredClone(stored);
      }),
    },
    task: {
      findMany: jest.fn().mockImplementation(({ where }) =>
        structuredClone(records.filter((task) =>
          Object.entries(where as Where).every(([key, value]) => fieldMatches(task[key as keyof Task], value))))),
      findFirst: jest.fn().mockImplementation(({ where }) =>
        records.find((task) =>
          Object.entries(where as Where).every(([key, value]) => fieldMatches(task[key as keyof Task], value))) ?? null),
      create: jest.fn().mockImplementation(({ data }) => {
        const created = record('2099-01-01', { ...data, id: `new-${records.length}` });
        records.push(created);
        return created;
      }),
      update: jest.fn(), delete: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn(),
    },
  };
  const service = new RoutinesService(prisma as unknown as PrismaService);
  const update = (dto: unknown, userId = 'user-1', routineId = 'routine-1') =>
    service.updateRoutine(userId, routineId, dto as UpdateRoutineDto);
  const expectNoTaskMutations = () => {
    for (const method of ['create', 'update', 'delete', 'deleteMany', 'updateMany'] as const) {
      expect(prisma.task[method]).not.toHaveBeenCalled();
    }
  };
  return { service, prisma, update, records, stored: () => structuredClone(stored), expectNoTaskMutations };
}

describe('Routine edit and end', () => {
  // 2026-05-29 09:30 Asia/Seoul (Friday)
  beforeEach(() => jest.useFakeTimers().setSystemTime(Date.parse('2026-05-29T00:30:00Z')));
  afterEach(() => jest.useRealTimers());

  describe('updateRoutine', () => {
    it('switches weekdays to times-per-week on the same routine id and keeps other payload keys', async () => {
      const { update, stored, expectNoTaskMutations } = setup('WEEKLY');
      const result = await update({ title: '운동하기', note: '새 메모', timesPerWeek: 4 });
      expect(result).toMatchObject({
        id: 'routine-1', name: '운동하기', note: '새 메모',
        cadenceType: RoutineCadenceType.CUSTOM,
        cadencePayloadJson: { timesPerWeek: 4, recommendationWindow: { mode: 'ANYTIME' }, customKey: { keep: true } },
      });
      expect(stored().cadencePayloadJson).not.toHaveProperty('daysOfWeek');
      expectNoTaskMutations();
    });

    it('switches times-per-week to weekdays and drops timesPerWeek', async () => {
      const { update, stored } = setup('CUSTOM');
      await update({ title: '운동하기', daysOfWeek: [2, 4] });
      expect(stored()).toMatchObject({
        cadenceType: RoutineCadenceType.WEEKLY,
        cadencePayloadJson: { daysOfWeek: [2, 4], recommendationWindow: { mode: 'ANYTIME' } },
      });
      expect(stored().cadencePayloadJson).not.toHaveProperty('timesPerWeek');
    });

    it('sets, keeps and clears the recommendation window', async () => {
      const { update, stored } = setup();
      await update({ title: '운동하기', timesPerWeek: 3, recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 30 } });
      expect(stored().cadencePayloadJson).toMatchObject({ recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 30 } });
      await update({ title: '운동하기', timesPerWeek: 3 });
      expect(stored().cadencePayloadJson).toMatchObject({ recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 30 } });
      await update({ title: '운동하기', timesPerWeek: 3, recommendationWindow: null });
      expect(stored().cadencePayloadJson).not.toHaveProperty('recommendationWindow');
    });

    it('changes only the fields that were sent', async () => {
      const { update, stored, expectNoTaskMutations } = setup('WEEKLY');
      const before = stored();
      await update({ title: '저녁 운동' });
      expect(stored()).toMatchObject({
        name: '저녁 운동', note: before.note, cadenceType: before.cadenceType, isActive: true,
        cadencePayloadJson: { ...(before.cadencePayloadJson as object), previousNames: ['운동하기'] },
      });
      await update({ recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 60 } });
      expect(stored().cadencePayloadJson).toMatchObject({
        daysOfWeek: [1, 5], recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 60 },
      });
      expectNoTaskMutations();
    });

    it('keeps already created tasks when their weekday is no longer selected', async () => {
      const records = [
        record('2026-06-05', { status: TaskStatus.PLANNED, completedAt: null }),
        record('2026-05-29', { status: TaskStatus.INBOX, completedAt: null }),
      ];
      const { update, stored, expectNoTaskMutations } = setup('WEEKLY', records);
      const before = structuredClone(records);
      await update({ daysOfWeek: [3, 1] });
      expect(stored().cadencePayloadJson).toMatchObject({ daysOfWeek: [1, 3] });
      expect(records).toEqual(before);
      expectNoTaskMutations();
    });

    it('keeps the note when omitted and clears it on null or blank', async () => {
      const { update, stored } = setup();
      await update({ title: '운동하기', timesPerWeek: 3 });
      expect(stored().note).toBe('메모');
      await update({ title: '운동하기', timesPerWeek: 3, note: '  ' });
      expect(stored().note).toBeNull();
      await update({ title: '운동하기', timesPerWeek: 3, note: '다시' });
      await update({ title: '운동하기', timesPerWeek: 3, note: null });
      expect(stored().note).toBeNull();
    });

    it.each([
      [{ title: '운동하기', daysOfWeek: [] }],
      [{ title: '운동하기', daysOfWeek: [1], timesPerWeek: 3 }],
      [{ title: '   ', timesPerWeek: 3 }],
      [{ title: '운동하기', timesPerWeek: 3, recommendationWindow: { mode: 'CLOCK', startMinutes: 60 } }],
    ])('rejects invalid input without touching the routine: %j', async (dto) => {
      const { update, prisma, stored, expectNoTaskMutations } = setup();
      const before = stored();
      await expect(update(dto)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.routine.update).not.toHaveBeenCalled();
      expect(stored()).toEqual(before);
      expectNoTaskMutations();
    });

    it.each([['user-2', 'routine-1'], ['user-1', 'missing']])('returns not found for another account or missing id (%s, %s)', async (userId, routineId) => {
      const { update, prisma, stored } = setup();
      const before = stored();
      await expect(update({ title: '남의 루틴', timesPerWeek: 2 }, userId, routineId)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.routine.findFirst).toHaveBeenCalledWith({ where: { id: routineId, userId } });
      expect(prisma.routine.update).not.toHaveBeenCalled();
      expect(stored()).toEqual(before);
    });

    it('is idempotent when the same edit is sent twice', async () => {
      const { update, stored } = setup();
      const dto = { title: '저녁 운동', timesPerWeek: 2 };
      await update(dto);
      const once = stored();
      await update(dto);
      expect({ ...stored(), updatedAt: null }).toEqual({ ...once, updatedAt: null });
      expect(stored().cadencePayloadJson).toMatchObject({ previousNames: ['운동하기'] });
    });

    it('keeps old-titled records in the history after a rename without rewriting them', async () => {
      // 실제 조회와 같이 최신 기록이 먼저 오도록 둔다.
      const records = [record('2026-05-26'), record('2026-05-25')];
      const { service, update, stored, expectNoTaskMutations } = setup('CUSTOM', records);
      const before = structuredClone(records);
      await update({ title: '저녁 운동', timesPerWeek: 3 });
      expect(stored()).toMatchObject({ id: 'routine-1', name: '저녁 운동' });

      const [read] = await service.getRoutines('user-1', '2026-05-29');
      expect(read).toMatchObject({ id: 'routine-1', name: '저녁 운동', week_done_count: 2, last_completed_local_date: '2026-05-26' });
      expect(records).toEqual(before);
      expectNoTaskMutations();

      // 원래 이름으로 되돌려도 중간 이름으로 남긴 기록은 계속 연결한다.
      records.unshift(record('2026-05-27', { title: '저녁 운동' }));
      await update({ title: '운동하기', timesPerWeek: 3 });
      expect(stored().cadencePayloadJson).toMatchObject({ previousNames: ['저녁 운동'] });
      const [restored] = await service.getRoutines('user-1', '2026-05-29');
      expect(restored).toMatchObject({ week_done_count: 3, last_completed_local_date: '2026-05-27' });
      expect(records[0].title).toBe('저녁 운동');
      expectNoTaskMutations();
    });

    it('rejects a new or changed name that would join records from separate routines', async () => {
      const { service, update, prisma, stored, expectNoTaskMutations } = setup();
      const own = stored();
      prisma.routine.findMany.mockResolvedValue([own, {
        ...own,
        id: 'routine-2',
        name: '오후 운동',
        isActive: false,
        cadencePayloadJson: { timesPerWeek: 3, previousNames: ['저녁 운동'] },
      }]);
      await expect(update({ title: '저녁 운동', timesPerWeek: 2 })).rejects.toBeInstanceOf(ConflictException);
      await expect(service.createRoutine('user-1', { title: '저녁 운동', timesPerWeek: 2 }))
        .rejects.toBeInstanceOf(ConflictException);
      expect(prisma.routine.findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(prisma.routine.update).not.toHaveBeenCalled();
      expect(prisma.routine.create).not.toHaveBeenCalled();
      expectNoTaskMutations();
    });

    it('does not generate a duplicate for today when today already has a task under the old name', async () => {
      const records = [record('2026-05-29', { status: TaskStatus.INBOX, completedAt: null })];
      const { service, update, prisma } = setup('WEEKLY', records);
      await update({ title: '아침 운동', daysOfWeek: [5] });
      const result = await service.generateTodayTasks('user-1', '2026-05-29');
      expect(result.generated_count).toBe(0);
      expect(prisma.task.create).not.toHaveBeenCalled();
      expect(records[0].title).toBe('운동하기');
    });
  });

  describe('endRoutine', () => {
    it('deactivates the routine and keeps the row and every record', async () => {
      const records = [record('2026-05-25'), record('2026-05-29', { status: TaskStatus.INBOX, completedAt: null })];
      const { service, stored, expectNoTaskMutations } = setup('CUSTOM', records);
      const before = structuredClone(records);
      const result = await service.endRoutine('user-1', 'routine-1');
      expect(result).toMatchObject({ id: 'routine-1', isActive: false, name: '운동하기' });
      expect(stored().cadencePayloadJson).toMatchObject({ timesPerWeek: 3 });
      expect(records).toEqual(before);
      expectNoTaskMutations();

      const [read] = await service.getRoutines('user-1', '2026-05-29');
      expect(read).toMatchObject({ id: 'routine-1', isActive: false, last_completed_local_date: '2026-05-25' });
    });

    it('is idempotent on repeated requests', async () => {
      const { service, prisma } = setup();
      await service.endRoutine('user-1', 'routine-1');
      const again = await service.endRoutine('user-1', 'routine-1');
      expect(again).toMatchObject({ isActive: false });
      expect(prisma.routine.update).toHaveBeenCalledTimes(1);
    });

    it('can be restarted later, with or without an edit', async () => {
      const { service, update, stored, expectNoTaskMutations } = setup('WEEKLY');
      await service.endRoutine('user-1', 'routine-1');
      await update({ isActive: true });
      expect(stored()).toMatchObject({ id: 'routine-1', name: '운동하기', isActive: true });
      await service.endRoutine('user-1', 'routine-1');
      await update({ isActive: true, title: '저녁 운동' });
      expect(stored()).toMatchObject({ name: '저녁 운동', isActive: true });
      expectNoTaskMutations();
      await expect(service.generateTodayTasks('user-1', '2026-05-29')).resolves.toEqual({ generated_count: 1 });
    });

    it.each([['user-2', 'routine-1'], ['user-1', 'missing']])('returns not found for another account or missing id (%s, %s)', async (userId, routineId) => {
      const { service, prisma, stored } = setup();
      await expect(service.endRoutine(userId, routineId)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.routine.update).not.toHaveBeenCalled();
      expect(stored().isActive).toBe(true);
    });

    it('stops generation, check-in, skip, edits and recommendation changes afterwards', async () => {
      const weekly = setup('WEEKLY');
      await weekly.service.endRoutine('user-1', 'routine-1');
      await expect(weekly.service.generateTodayTasks('user-1', '2026-05-29')).resolves.toEqual({ generated_count: 0 });
      await expect(weekly.service.skipTodayRoutine('user-1', 'routine-1', '2026-05-29'))
        .resolves.toMatchObject({ skipped: false, reason: 'not_due_today' });
      await expect(weekly.update({ title: '다시', daysOfWeek: [1] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(weekly.service.updateRecommendationWindow('user-1', 'routine-1', { recommendationWindow: null }))
        .rejects.toBeInstanceOf(BadRequestException);
      weekly.expectNoTaskMutations();

      const custom = setup('CUSTOM');
      await custom.service.endRoutine('user-1', 'routine-1');
      await expect(custom.service.checkTodayRoutine('user-1', 'routine-1', '2026-05-29')).rejects.toBeInstanceOf(BadRequestException);
      custom.expectNoTaskMutations();
    });
  });
});
