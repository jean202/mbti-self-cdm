import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Get()
  getHealth() {
    return {
      service: 'mbti-self-cdm-backend',
      status: 'ok',
      timestamp: new Date().toISOString(),
      // Railway가 GitHub 트리거 배포에 주입한다. 운영 버전 확인용.
      commit: process.env.RAILWAY_GIT_COMMIT_SHA || 'unknown',
    };
  }
}
