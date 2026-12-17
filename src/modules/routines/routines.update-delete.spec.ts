import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { RoutineCadenceType, TaskSourceType, TaskStatus } from '@prisma/client';

import { RoutinesService } from './routines.service';

const ROUTINE = {
  id: 'routine-1',
  userId: 'user-1',
  name: '매일 달리기',
  note: null,
  cadenceType: RoutineCadenceType.WEEKLY,
  cadencePayloadJson: {
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 60 },
  },
  isActive: true,
  createdAt: new Date('2026-05-01T00:00:00.000Z'),
  updatedAt: new Date('2026-05-01T00:00:00.000Z'),
};

const PENDING = { in: [TaskStatus.INBOX, TaskStatus.PLANNED, TaskStatus.IN_PROGRESS] };

function setup({ routine = ROUTINE as any, clash = null as any, pending = [] as any[] } = {}) {
  const tx = {
    routine: {
      // 1st call: the routine itself; later calls: title clash / shared-title checks.
      findFirst: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 'routine-1') return routine;
        return where.name === routine?.name ? null : clash;
      }),
      update: jest.fn().mockImplementation(({ data }) => ({ ...routine, ...data })),
      delete: jest.fn().mockResolvedValue(routine),
    },
    task: {
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 5 }),
      findMany: jest.fn().mockResolvedValue(pending),
    },
  };
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'user-1', timezone: 'Asia/Seoul' }) },
    $transaction: jest.fn().mockImplementation((fn) => fn(tx)),
  } as any;
  return { service: new RoutinesService(prisma), tx };
}

describe('RoutinesService update / pause / delete', () => {
  beforeEach(() => {
    // 2026-05-29 09:30 KST (Friday)
    jest.useFakeTimers().setSystemTime(Date.parse('2026-05-29T00:30:00.000Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('pauses: removes pending routine tasks from today on and keeps the rest', async () => {
    const { service, tx } = setup();

    const result = await service.updateRoutine('user-1', 'routine-1', { isActive: false });

    expect(tx.task.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        sourceType: TaskSourceType.ROUTINE,
        title: '매일 달리기',
        status: PENDING,
        localDueDate: { gte: new Date('2026-05-29T00:00:00.000Z') },
      },
    });
    expect(tx.routine.update).toHaveBeenCalledWith({
      where: { id: 'routine-1', userId: 'user-1' },
      data: { isActive: false },
    });
    expect(result.isActive).toBe(false);
  });

  it('resumes without touching tasks', async () => {
    const { service, tx } = setup({ routine: { ...ROUTINE, isActive: false } });

    await service.updateRoutine('user-1', 'routine-1', { isActive: true });

    expect(tx.task.deleteMany).not.toHaveBeenCalled();
    expect(tx.routine.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: true } }),
    );
  });

  it('renames the routine and its tasks so history stays attached', async () => {
    const { service, tx } = setup();

    await service.updateRoutine('user-1', 'routine-1', { title: '  가벼운 걷기 ' });

    expect(tx.task.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', sourceType: TaskSourceType.ROUTINE, title: '매일 달리기' },
      data: { title: '가벼운 걷기' },
    });
    expect(tx.routine.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: '가벼운 걷기' } }),
    );
  });

  it('rejects a title another routine already uses', async () => {
    const { service, tx } = setup({ clash: { id: 'routine-2' } });

    await expect(
      service.updateRoutine('user-1', 'routine-1', { title: '명상' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.routine.update).not.toHaveBeenCalled();
  });

  it('switches cadence, keeps the recommendation window and drops tasks no longer due', async () => {
    const pending = [
      { id: 'fri', localDueDate: new Date('2026-05-29T00:00:00.000Z') },
      { id: 'mon', localDueDate: new Date('2026-06-01T00:00:00.000Z') },
    ];
    const { service, tx } = setup({ pending });

    await service.updateRoutine('user-1', 'routine-1', { daysOfWeek: [3, 1, 1] });

    expect(tx.routine.update).toHaveBeenCalledWith(expect.objectContaining({
      data: {
        cadenceType: RoutineCadenceType.WEEKLY,
        cadencePayloadJson: {
          daysOfWeek: [1, 3],
          recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 60 },
        },
      },
    }));
    expect(tx.task.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', id: { in: ['fri'] } },
    });
  });

  it('switches to times-per-week', async () => {
    const { service, tx } = setup();

    await service.updateRoutine('user-1', 'routine-1', { timesPerWeek: 3, note: '  ' });

    expect(tx.routine.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        note: null,
        cadenceType: RoutineCadenceType.CUSTOM,
        cadencePayloadJson: expect.objectContaining({ timesPerWeek: 3 }),
      }),
    }));
  });

  it('rejects both cadence kinds at once and unknown routines', async () => {
    const { service } = setup({ routine: null });

    await expect(service.updateRoutine('user-1', 'routine-1', {
      daysOfWeek: [1], timesPerWeek: 2,
    })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateRoutine('user-1', 'routine-1', { isActive: false }))
      .rejects.toBeInstanceOf(NotFoundException);
    await expect(service.deleteRoutine('user-1', 'routine-1'))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes the routine with its unfinished tasks only', async () => {
    const { service, tx } = setup();

    const result = await service.deleteRoutine('user-1', 'routine-1');

    expect(tx.task.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        sourceType: TaskSourceType.ROUTINE,
        title: '매일 달리기',
        status: PENDING,
      },
    });
    expect(tx.routine.delete).toHaveBeenCalledWith({ where: { id: 'routine-1', userId: 'user-1' } });
    expect(result).toEqual({ routine_id: 'routine-1', deleted: true, removed_task_count: 2 });
  });
});
