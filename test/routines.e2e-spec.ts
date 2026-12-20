import {
  authed,
  createE2eApp,
  expectStatus,
  loginOnboardedUser,
  type E2eApp,
  type LoggedInUser,
} from './support/e2e-app';

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

describe('Routine edit, end, restart and delete (e2e)', () => {
  let ctx: E2eApp;
  let user: LoggedInUser;
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const today = new Date(`${localDate}T00:00:00Z`).getUTCDay();

  beforeAll(async () => {
    ctx = await createE2eApp();
  });
  beforeEach(async () => {
    user = await loginOnboardedUser(ctx.app);
  });
  afterAll(async () => {
    await ctx.close();
  });

  const call = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    status: number,
    payload?: Record<string, unknown>,
    as = user,
  ) => expectStatus(authed(ctx.app, as, { method, url, payload }), status);

  async function createRoutine(title: string) {
    const response = await call('POST', '/v1/routines', 201, {
      title, daysOfWeek: EVERY_DAY, isActive: true,
    });
    return response.json().data.id as string;
  }

  const generate = async () =>
    (await call('POST', `/v1/routines/generate-today?local_date=${localDate}`, 201))
      .json().data.generated_count as number;
  const listed = async (id: string) =>
    (await call('GET', `/v1/routines?local_date=${localDate}`, 200))
      .json().data.find((item: { id: string }) => item.id === id);
  const tasks = () => ctx.prisma.task.findMany({
    where: { userId: user.userId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, title: true, status: true },
  });

  it('edits every field on the same routine without touching the task already made today', async () => {
    const id = await createRoutine('아침 달리기');
    expect(await generate()).toBe(1);
    const before = await tasks();

    // 앱의 수정 화면이 보내는 형식. 오늘 요일은 반복에서 뺀다.
    await call('PATCH', `/v1/routines/${id}`, 200, {
      title: '저녁 달리기',
      note: null,
      daysOfWeek: EVERY_DAY.filter((day) => day !== today),
      recommendationWindow: { mode: 'AFTER_WAKE', durationMinutes: 60 },
    });

    expect(await tasks()).toEqual(before);
    expect(await listed(id)).toMatchObject({
      name: '저녁 달리기',
      recommendation_window: { mode: 'AFTER_WAKE', durationMinutes: 60 },
      today_task_id: before[0].id,
      is_due_today: false,
    });

    await call('PATCH', `/v1/routines/${id}`, 200, {
      title: '저녁 달리기', note: null, timesPerWeek: 3, recommendationWindow: null,
    });
    const switched = await listed(id);
    expect(switched).toMatchObject({ times_per_week: 3, recommendation_window: null });
    expect(switched.cadencePayloadJson).not.toHaveProperty('daysOfWeek');
    expect(await tasks()).toEqual(before);
  });

  it('keeps counting records made under the former name', async () => {
    const id = await createRoutine('아침 달리기');
    await generate();
    const [task] = await tasks();
    await call('POST', `/v1/tasks/${task.id}/complete`, 201);

    await call('PATCH', `/v1/routines/${id}`, 200, { title: '저녁 달리기' });

    expect(await listed(id)).toMatchObject({ today_task_status: 'DONE', streak_count: 1 });
    expect(await generate()).toBe(0);
    expect((await tasks())[0].title).toBe('아침 달리기');
  });

  it('ends without removing tasks, stops generation, and restarts', async () => {
    const id = await createRoutine('명상');
    await generate();
    const before = await tasks();

    const ended = await call('POST', `/v1/routines/${id}/end`, 200);
    expect(ended.json().data).toMatchObject({ id, isActive: false });
    await call('POST', `/v1/routines/${id}/end`, 200);
    expect(await tasks()).toEqual(before);
    await call('PATCH', `/v1/routines/${id}`, 400, { title: '다른 이름' });

    await ctx.prisma.task.deleteMany({ where: { userId: user.userId } });
    expect(await generate()).toBe(0);

    await call('PATCH', `/v1/routines/${id}`, 200, { isActive: true });
    expect(await generate()).toBe(1);
  });

  it('deletes the routine with its unfinished tasks but keeps completed ones', async () => {
    const done = await createRoutine('물 마시기');
    const pending = await createRoutine('책 읽기');
    await generate();
    const doneTask = (await tasks()).find((task) => task.title === '물 마시기')!;
    await call('POST', `/v1/tasks/${doneTask.id}/complete`, 201);

    const kept = await call('DELETE', `/v1/routines/${done}`, 200);
    expect(kept.json().data).toMatchObject({ deleted: true, removed_task_count: 0 });
    const removed = await call('DELETE', `/v1/routines/${pending}`, 200);
    expect(removed.json().data).toMatchObject({ deleted: true, removed_task_count: 1 });

    expect(await tasks()).toEqual([{ id: doneTask.id, title: '물 마시기', status: 'DONE' }]);
    expect(await listed(done)).toBeUndefined();
  });

  it('rejects names that belong to another routine and hides routines from other accounts', async () => {
    const id = await createRoutine('산책');
    await createRoutine('요가');
    await call('PATCH', `/v1/routines/${id}`, 409, { title: '요가' });

    const other = await loginOnboardedUser(ctx.app);
    await call('PATCH', `/v1/routines/${id}`, 404, { title: '남의 루틴' }, other);
    await call('POST', `/v1/routines/${id}/end`, 404, undefined, other);
    await call('DELETE', `/v1/routines/${id}`, 404, undefined, other);
    expect(await listed(id)).toMatchObject({ name: '산책', isActive: true });
  });
});
