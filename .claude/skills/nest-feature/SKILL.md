---
name: nest-feature
description: MBTI 서버에 기능을 추가하거나 바꾼다. NestJS + Fastify + Prisma 백엔드 패턴.
argument-hint: "[기능 설명 - 예: 루틴 주 N회 반복]"
---

## NestJS 기능 작업 워크플로우

대상: **$ARGUMENTS**

### 프로젝트 정보
- NestJS + Fastify + TypeScript
- Prisma ORM + PostgreSQL
- Redis (세션)
- 클라이언트: Flutter 앱 (별도 저장소 `mbti-self-cdm-app`)

### 구현 순서
1. **기존 모듈 확장 검토** — `git fetch` 후 열린 PR과 원격 브랜치에 같은 작업이 있는지 본다. `src/modules/`에서 관련 모듈을 찾고 그 안에서 확장한다. 새 모듈은 이유를 적고 승인받은 뒤 만든다.
2. **Prisma 스키마** — 필요할 때만 `prisma/schema.prisma`를 바꾸고 새 마이그레이션을 만든다(`npx prisma migrate dev`). 적용된 마이그레이션은 수정하지 않는다.
3. **DTO** — Request/Response DTO + class-validator 검증
4. **Service** — 비즈니스 로직 (Prisma Client 주입)
5. **Controller** — REST 엔드포인트. 설치된 옛 앱이 쓰는 경로와 필드는 지우지 않는다.
6. **테스트** — 모듈 옆 `*.spec.ts` 단위 테스트, API·DB가 바뀌면 `test/*.e2e-spec.ts`
7. **API 문서** — `npm run export:openapi`로 `docs/openapi.json`을 갱신한다.

### 완료 확인
- `npm run typecheck`, `npm test`
- API·DB 변경은 CI의 E2E 통과
