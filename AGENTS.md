# MBTI Self-CDM 서버

NestJS + Fastify, Prisma, PostgreSQL, Redis. 앱은 별도 저장소 `mbti-self-cdm-app`이다.
이 저장소는 공개다. 비밀값, 개인 기록, 사고 대응 기록을 커밋하지 않는다.

## 명령
- 타입 검사: `npm run typecheck`
- 단위 테스트: `npm test`
- E2E: `npm run test:e2e -- --ci` (로컬 PostgreSQL과 Redis 필요, 운영 DB 사용 금지)
- API 문서: `npm run export:openapi`

## 지킬 것
- `main` 병합은 운영 배포와 DB 마이그레이션을 일으킨다. 승인 없이 병합하거나 푸시하지 않는다.
- `main`은 PR과 CI 3개 작업 통과가 있어야 병합된다. Railway는 CI 완료 후 배포한다. 운영 커밋은 `/v1/health`의 `commit`으로 확인한다.
- 새 기능은 기존 모듈 확장부터 검토한다. 시작 전에 열린 PR과 원격 브랜치를 확인한다.
- 설치된 옛 앱이 쓰는 경로와 필드를 바로 지우지 않는다. 먼저 추가하고 나중에 제거한다.
- 적용된 마이그레이션 파일을 수정하지 않는다. 스키마 변경에는 새 마이그레이션을 만든다.
- API를 바꾸면 `docs/openapi.json`을 함께 갱신한다.
- 지침은 이 파일에만 쓴다. `CLAUDE.md`는 `@AGENTS.md` 한 줄로 둔다. 한 도구에서만 지킬 규칙은 여기에 도구 이름을 붙여 적고, 권한·훅 같은 도구 설정은 각 도구의 설정 파일에 둔다.

## 루틴 규칙
- 루틴과 할 일은 제목으로 연결된다. 이름을 바꿔도 기존 할 일 제목은 그대로 두고 이전 이름을 보존한다.
- `/end`는 기존 할 일을 모두 남긴다. `PATCH`의 `isActive: false`는 오늘 이후 미완료 할 일을 지운다.
- 삭제는 미완료만 지우고 완료·건너뜀 기록을 남긴다.
- 변경 시 `test/routines.e2e-spec.ts`를 확인한다.

## 문서
- 제품 방향: `docs/product-direction.md`
- 캘린더 연동: `docs/calendar-oauth-callback-integration.md`
