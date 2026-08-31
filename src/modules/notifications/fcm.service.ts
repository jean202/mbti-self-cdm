import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';

@Injectable()
export class FcmService {
  private readonly logger = new Logger(FcmService.name);
  private app: admin.app.App | null = null;
  private initAttempted = false;

  constructor(private readonly configService: ConfigService) {}

  get isEnabled(): boolean {
    return this.getApp() !== null;
  }

  /**
   * 토큰별 발송 결과를 돌려준다. 무효 토큰(등록 해제된 기기)은
   * invalidTokens로 분리해 호출부가 정리할 수 있게 한다.
   */
  async sendToTokens(
    tokens: string[],
    message: { title: string; body: string },
    options?: { quiet?: boolean },
  ): Promise<{ sentCount: number; invalidTokens: string[] }> {
    const app = this.getApp();

    if (!app || tokens.length === 0) {
      if (!app) {
        this.logger.debug(
          `FCM disabled — skipped push "${message.title}" to ${tokens.length} token(s)`,
        );
      }

      return { sentCount: 0, invalidTokens: [] };
    }

    const response = await app.messaging().sendEachForMulticast({
      tokens,
      notification: {
        title: message.title,
        body: message.body,
      },
      android: {
        priority: options?.quiet ? 'normal' : 'high',
      },
    });

    const invalidTokens: string[] = [];

    response.responses.forEach((result, index) => {
      const code = result.error?.code;

      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        invalidTokens.push(tokens[index]);
      }
    });

    return { sentCount: response.successCount, invalidTokens };
  }

  private getApp(): admin.app.App | null {
    if (this.app || this.initAttempted) {
      return this.app;
    }

    this.initAttempted = true;
    const rawCredentials = this.configService.get<string>(
      'FIREBASE_SERVICE_ACCOUNT_JSON',
    );

    if (!rawCredentials) {
      this.logger.log(
        'FIREBASE_SERVICE_ACCOUNT_JSON is not set — push notifications are disabled.',
      );

      return null;
    }

    try {
      const parsed = JSON.parse(
        rawCredentials.trim().startsWith('{')
          ? rawCredentials
          : Buffer.from(rawCredentials, 'base64').toString('utf8'),
      ) as admin.ServiceAccount;

      this.app = admin.initializeApp({
        credential: admin.credential.cert(parsed),
      });
    } catch (error) {
      this.logger.error('Failed to initialize Firebase Admin SDK', error);
    }

    return this.app;
  }
}
