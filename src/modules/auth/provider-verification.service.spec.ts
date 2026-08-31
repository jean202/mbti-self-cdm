import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthProvider } from '@prisma/client';

import { ProviderVerificationService } from './provider-verification.service';

describe('ProviderVerificationService', () => {
  const originalFetch = globalThis.fetch;

  let service: ProviderVerificationService;
  let fetchSpy: jest.MockedFunction<typeof fetch>;

  beforeEach(() => {
    service = new ProviderVerificationService({
      get: jest.fn(),
    } as unknown as ConfigService);

    // globalThis.fetch는 테스트 샌드박스의 own property가 아니라서
    // jest.spyOn + restoreAllMocks 조합이 복원 대신 삭제해 버린다.
    // 그러면 두 번째 테스트의 beforeEach에서 spyOn이 실패한다.
    fetchSpy = jest.fn() as jest.MockedFunction<typeof fetch>;
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('verifies Kakao access tokens through the Kakao user API', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 12345,
        kakao_account: {
          email: 'User@Example.com',
          profile: { nickname: 'Jean' },
        },
      }),
    } as Response);

    const result = await service.verify({
      provider: AuthProvider.KAKAO,
      provider_payload: {
        access_token: 'kakao-access-token',
      },
      device: {
        device_id: 'device-1',
        platform: 'ios',
        app_version: '1.0.0',
      },
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://kapi.kakao.com/v2/user/me',
      {
        headers: {
          Authorization: 'Bearer kakao-access-token',
        },
      },
    );
    expect(result).toMatchObject({
      provider: AuthProvider.KAKAO,
      providerUserId: '12345',
      providerEmail: 'user@example.com',
      providerDisplayName: 'Jean',
    });
    expect(result.rawProfileJson).toMatchObject({
      mode: 'kakao-access-token',
    });
  });

  it('rejects invalid Kakao access tokens', async () => {
    fetchSpy.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({}),
    } as Response);

    await expect(
      service.verify({
        provider: AuthProvider.KAKAO,
        provider_payload: {
          access_token: 'expired-token',
        },
        device: {
          device_id: 'device-1',
          platform: 'ios',
          app_version: '1.0.0',
        },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
