import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../infra/prisma/prisma.service';
import { RegisterDeviceTokenDto } from './dto/register-device-token.dto';

@Injectable()
export class NotificationsService {
  constructor(private readonly prismaService: PrismaService) {}

  async registerDeviceToken(userId: string, input: RegisterDeviceTokenDto) {
    const deviceToken = await this.prismaService.deviceToken.upsert({
      where: { token: input.token },
      create: {
        userId,
        token: input.token,
        platform: input.platform,
      },
      update: {
        // 기기 소유자가 바뀐 경우(재로그인 등)에도 최신 사용자를 따라간다.
        userId,
        platform: input.platform,
        lastSeenAt: new Date(),
      },
    });

    return {
      id: deviceToken.id,
      platform: deviceToken.platform,
      created_at: deviceToken.createdAt.toISOString(),
    };
  }
}
