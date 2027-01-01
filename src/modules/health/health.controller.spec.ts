import { HealthController } from './health.controller';

describe('HealthController', () => {
  const original = process.env.RAILWAY_GIT_COMMIT_SHA;
  afterEach(() => {
    if (original === undefined) delete process.env.RAILWAY_GIT_COMMIT_SHA;
    else process.env.RAILWAY_GIT_COMMIT_SHA = original;
  });

  it('reports the deployed commit from Railway', () => {
    process.env.RAILWAY_GIT_COMMIT_SHA = '9d68563abc';
    expect(new HealthController().getHealth()).toMatchObject({
      service: 'mbti-self-cdm-backend',
      status: 'ok',
      commit: '9d68563abc',
    });
  });

  it('reports unknown when the commit is not provided', () => {
    delete process.env.RAILWAY_GIT_COMMIT_SHA;
    expect(new HealthController().getHealth().commit).toBe('unknown');
  });
});
