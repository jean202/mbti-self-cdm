# API 계약 초안

마지막 업데이트: 2026-03-26

기준 문서:

- [agent.md](/Users/admin/IdeaProjects/mbti-self-cdm/agent.md)
- [mvp-screen-spec.md](/Users/admin/IdeaProjects/mbti-self-cdm/docs/mvp-screen-spec.md)
- [technical-stack-decision.md](/Users/admin/IdeaProjects/mbti-self-cdm/docs/technical-stack-decision.md)
- [db-schema.md](/Users/admin/IdeaProjects/mbti-self-cdm/docs/db-schema.md)

## 1. 문서 목적

- 이 문서는 Flutter 클라이언트와 별도 API 서버 사이의 `v1` 논리 계약 초안이다
- 특정 서버 프레임워크나 DB 벤더에 종속되지 않는 수준으로 작성한다
- 서버 내부 전용 OAuth callback route는 포함하지 않고, 모바일 클라이언트가 직접 호출하는 API만 다룬다

## 2. 공통 규칙

Base path:

- `/v1`

전송 형식:

- 요청과 응답 본문은 `application/json`
- 성공 응답은 기본적으로 `{ "data": ... }`
- 실패 응답은 기본적으로 `{ "error": { ... } }`

인증:

- 인증이 필요한 API는 `Authorization: Bearer <access_token>` 사용
- refresh는 별도 엔드포인트에서 처리

권장 헤더:

- `Authorization`
- `X-Device-Id`
- `X-App-Version`
- `Idempotency-Key`

시간 규칙:

- `timestamp`는 ISO 8601 UTC 문자열
- `local_date`는 `YYYY-MM-DD`
- `local_date`는 사용자 `timezone` 기준으로 해석

페이징:

- 목록 API는 기본적으로 `cursor` 기반
- 응답 `meta` 예시:

```json
{
  "data": [],
  "meta": {
    "next_cursor": "abc123"
  }
}
```

에러 형식:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "title is required",
    "details": {
      "field": "title"
    }
  }
}
```

대표 에러 코드:

- `UNAUTHORIZED`
- `TOKEN_EXPIRED`
- `FORBIDDEN`
- `NOT_FOUND`
- `VALIDATION_ERROR`
- `CONFLICT`
- `ONBOARDING_INCOMPLETE`
- `PROVIDER_AUTH_FAILED`
- `CALENDAR_SYNC_FAILED`

## 3. 공통 응답 오브젝트

### 3.1 `UserSummary`

```json
{
  "id": "uuid",
  "display_name": "홍길동",
  "primary_email": "user@example.com",
  "locale": "ko-KR",
  "timezone": "Asia/Seoul",
  "onboarding_status": "MBTI_PENDING"
}
```

### 3.2 `OnboardingState`

```json
{
  "status": "MBTI_PENDING",
  "next_step": "MBTI_ENTRY",
  "is_completed": false
}
```

허용 `next_step` 초안:

- `SOCIAL_LOGIN`
- `MBTI_ENTRY`
- `MBTI_CONFIRMATION`
- `CALENDAR_CONNECT`
- `HOME`

### 3.3 `MBTIProfileSummary`

```json
{
  "type_code": "INFJ",
  "source": "FINDER_RESULT",
  "is_user_confirmed": true,
  "confidence_score": 0.82,
  "profile_version": "2026-03-v1"
}
```

### 3.4 `TokenBundle`

```json
{
  "access_token": "jwt",
  "access_token_expires_in": 3600,
  "refresh_token": "opaque-or-jwt",
  "refresh_token_expires_in": 2592000,
  "session_id": "uuid"
}
```

## 4. 인증 / 세션 API

### 4.1 `POST /v1/auth/social/login`

목적:

- 소셜 provider 인증 결과를 앱 세션으로 교환한다

인증:

- 불필요

요청:

```json
{
  "provider": "GOOGLE",
  "provider_payload": {
    "id_token": "id-token",
    "nonce": "optional-nonce"
  },
  "device": {
    "device_id": "device-123",
    "platform": "IOS",
    "app_version": "1.0.0"
  }
}
```

노트:

- `provider_payload`는 provider별로 다를 수 있다
- 현재 운영 기준 입력은 `id_token`이다
- `authorization_code` exchange는 아직 구현하지 않았다
- 개발 환경에서만 `provider_user_id` 또는 `provider_email` 우회 입력을 허용할 수 있다
- Kakao, Google, Apple, Naver SDK가 넘겨주는 결과를 서버가 검증 가능한 형태로 받는다

응답:

```json
{
  "data": {
    "tokens": {
      "access_token": "jwt",
      "access_token_expires_in": 3600,
      "refresh_token": "refresh",
      "refresh_token_expires_in": 2592000,
      "session_id": "uuid"
    },
    "user": {
      "id": "uuid",
      "display_name": "홍길동",
      "primary_email": "user@example.com",
      "locale": "ko-KR",
      "timezone": "Asia/Seoul",
      "onboarding_status": "MBTI_PENDING"
    },
    "onboarding": {
      "status": "MBTI_PENDING",
      "next_step": "MBTI_ENTRY",
      "is_completed": false
    }
  }
}
```

### 4.2 `POST /v1/auth/refresh`

목적:

- refresh token으로 access token과 refresh token을 회전시킨다

인증:

- 불필요

요청:

```json
{
  "refresh_token": "refresh",
  "session_id": "uuid",
  "device_id": "device-123"
}
```

응답:

```json
{
  "data": {
    "tokens": {
      "access_token": "jwt",
      "access_token_expires_in": 3600,
      "refresh_token": "refresh-rotated",
      "refresh_token_expires_in": 2592000,
      "session_id": "uuid"
    }
  }
}
```

### 4.3 `POST /v1/auth/logout`

목적:

- 현재 세션 또는 전체 세션을 폐기한다

인증:

- 필요

요청:

```json
{
  "refresh_token": "refresh",
  "logout_all_devices": false
}
```

응답:

```json
{
  "data": {
    "success": true
  }
}
```

### 4.4 `GET /v1/app/bootstrap`

목적:

- 앱 실행 시 현재 세션과 onboarding 진행 상태를 확인한다

인증:

- 필요

응답:

```json
{
  "data": {
    "user": {
      "id": "uuid",
      "display_name": "홍길동",
      "primary_email": "user@example.com",
      "locale": "ko-KR",
      "timezone": "Asia/Seoul",
      "onboarding_status": "CALENDAR_PENDING"
    },
    "onboarding": {
      "status": "CALENDAR_PENDING",
      "next_step": "CALENDAR_CONNECT",
      "is_completed": false
    },
    "mbti_profile": {
      "type_code": "INFJ",
      "source": "SELF_SELECTED",
      "is_user_confirmed": true,
      "confidence_score": null,
      "profile_version": "2026-03-v1"
    },
    "has_calendar_connection": false
  }
}
```

## 5. MBTI / 온보딩 API

### 5.1 `GET /v1/mbti/type-catalog`

목적:

- 직접 유형 선택 화면에 필요한 16개 유형의 짧은 요약 정보를 제공한다

인증:

- 필요

응답:

```json
{
  "data": [
    {
      "type_code": "INFJ",
      "title": "INFJ",
      "summary": "짧은 설명",
      "cognitive_stack": ["Ni", "Fe", "Ti", "Se"]
    }
  ]
}
```

### 5.2 `POST /v1/mbti/profile/self-selection`

목적:

- 사용자가 직접 선택한 유형으로 임시 profile을 만든다

인증:

- 필요

요청:

```json
{
  "type_code": "INFJ"
}
```

응답:

```json
{
  "data": {
    "mbti_profile": {
      "type_code": "INFJ",
      "source": "SELF_SELECTED",
      "is_user_confirmed": false,
      "confidence_score": null,
      "profile_version": "2026-03-v1"
    },
    "onboarding": {
      "status": "MBTI_PENDING",
      "next_step": "MBTI_CONFIRMATION",
      "is_completed": false
    }
  }
}
```

### 5.3 `POST /v1/mbti/finder/attempts`

목적:

- type finder 세션을 시작하거나 새 시도를 만든다

인증:

- 필요

요청:

```json
{
  "question_set_version": "2026-03-v1"
}
```

응답:

```json
{
  "data": {
    "attempt_id": "uuid",
    "status": "IN_PROGRESS",
    "question_set_version": "2026-03-v1",
    "questions": [
      {
        "question_id": "q1",
        "prompt": "질문 문구",
        "scale": [1, 2, 3, 4, 5],
        "order": 1
      }
    ],
    "progress": {
      "answered_count": 0,
      "total_count": 28
    }
  }
}
```

### 5.4 `GET /v1/mbti/finder/attempts/{attempt_id}`

목적:

- 중단된 type finder 세션을 재개한다

인증:

- 필요

응답:

```json
{
  "data": {
    "attempt_id": "uuid",
    "status": "IN_PROGRESS",
    "question_set_version": "2026-03-v1",
    "answers": [
      {
        "question_id": "q1",
        "answer_value": 4
      }
    ],
    "questions": [
      {
        "question_id": "q1",
        "prompt": "질문 문구",
        "scale": [1, 2, 3, 4, 5],
        "order": 1
      }
    ],
    "progress": {
      "answered_count": 7,
      "total_count": 28
    }
  }
}
```

### 5.5 `POST /v1/mbti/finder/attempts/{attempt_id}/answers`

목적:

- finder 답변을 저장한다

인증:

- 필요

요청:

```json
{
  "answers": [
    {
      "question_id": "q8",
      "answer_value": 5
    }
  ]
}
```

응답:

```json
{
  "data": {
    "attempt_id": "uuid",
    "progress": {
      "answered_count": 8,
      "total_count": 28
    }
  }
}
```

### 5.6 `POST /v1/mbti/finder/attempts/{attempt_id}/complete`

목적:

- 답변 완료 후 예측 결과를 계산한다

인증:

- 필요

응답:

```json
{
  "data": {
    "attempt_id": "uuid",
    "predicted_type_code": "INFJ",
    "confidence_score": 0.82,
    "alternative_types": ["INFP", "INTJ"],
    "result_summary": {
      "cognitive_stack": ["Ni", "Fe", "Ti", "Se"],
      "planning_summary": "계획 설명",
      "capture_summary": "캡처 설명",
      "reflection_summary": "회고 설명"
    },
    "onboarding": {
      "status": "MBTI_PENDING",
      "next_step": "MBTI_CONFIRMATION",
      "is_completed": false
    }
  }
}
```

### 5.7 `POST /v1/mbti/profile/confirm`

목적:

- 직접 선택 또는 finder 결과를 최종 확정한다

인증:

- 필요

요청:

```json
{
  "type_code": "INFJ",
  "source": "FINDER_RESULT"
}
```

응답:

```json
{
  "data": {
    "mbti_profile": {
      "type_code": "INFJ",
      "source": "FINDER_RESULT",
      "is_user_confirmed": true,
      "confidence_score": 0.82,
      "profile_version": "2026-03-v1"
    },
    "onboarding": {
      "status": "CALENDAR_PENDING",
      "next_step": "CALENDAR_CONNECT",
      "is_completed": false
    }
  }
}
```

### 5.8 `PATCH /v1/mbti/profile`

목적:

- 설정 화면에서 사용자가 명시적으로 유형을 변경한다

인증:

- 필요

요청:

```json
{
  "type_code": "INFP",
  "reason": "MANUAL_CHANGE"
}
```

응답:

```json
{
  "data": {
    "mbti_profile": {
      "type_code": "INFP",
      "source": "MANUAL_CHANGE",
      "is_user_confirmed": true,
      "confidence_score": null,
      "profile_version": "2026-03-v1"
    }
  }
}
```

## 6. 캘린더 연결 / 동기화 API

### 6.1 `POST /v1/calendar/connections/oauth/start`

목적:

- 캘린더 provider 연결 플로우를 시작한다

인증:

- 필요

요청:

```json
{
  "provider": "GOOGLE",
  "redirect_uri": "myapp://calendar-connect"
}
```

응답:

```json
{
  "data": {
    "provider": "GOOGLE",
    "flow_id": "uuid",
    "authorize_url": "https://provider.example.com/oauth/authorize"
  }
}
```

노트:

- 실제 provider callback은 서버 내부 route에서 처리한다
- Flutter 앱은 `authorize_url`을 열고, 연결 완료 후 내부 bootstrap 또는 연결 목록 API를 다시 조회한다
- `redirect_uri`는 앱 주소만 받는다. 콜백이 인증 없이 이 주소로 302를 보내므로 웹 주소를 허용하면 오픈 리다이렉트가 된다.
  `CALENDAR_OAUTH_ALLOWED_REDIRECT_URIS`가 비어 있으면 http/https 등 웹 스킴을 거부하고, 설정돼 있으면 그 목록(스킴+호스트+경로 접두어)만 허용한다.
  허용되지 않으면 `400 INVALID_CALENDAR_REDIRECT_URI`

### 6.2 `GET /v1/calendar/connections`

목적:

- 사용자의 캘린더 연결 상태를 조회한다

인증:

- 필요

응답:

```json
{
  "data": [
    {
      "id": "uuid",
      "provider": "GOOGLE",
      "account_label": "user@gmail.com",
      "status": "ACTIVE",
      "last_synced_at": "2026-03-26T00:00:00Z"
    }
  ]
}
```

### 6.3 `POST /v1/onboarding/calendar/skip`

목적:

- onboarding 중 캘린더 연결을 건너뛴다

인증:

- 필요

응답:

```json
{
  "data": {
    "onboarding": {
      "status": "COMPLETED",
      "next_step": "HOME",
      "is_completed": true
    }
  }
}
```

### 6.4 `POST /v1/calendar/connections/{connection_id}/sync`

목적:

- 연결된 캘린더를 수동 동기화한다

인증:

- 필요

응답:

```json
{
  "data": {
    "connection_id": "uuid",
    "status": "SYNCING",
    "queued": true
  }
}
```

### 6.5 `POST /v1/calendar/connections/{connection_id}/revoke`

목적:

- 캘린더 연결을 해제한다

인증:

- 필요

응답:

```json
{
  "data": {
    "connection_id": "uuid",
    "status": "REVOKED"
  }
}
```

### 6.6 `GET /v1/calendar/events`

목적:

- 정규화된 캘린더 이벤트를 조회한다

인증:

- 필요

쿼리 파라미터:

- `from`
- `to`
- `connection_id`

응답:

```json
{
  "data": [
    {
      "id": "uuid",
      "connection_id": "uuid",
      "title": "회의",
      "starts_at": "2026-03-26T01:00:00Z",
      "ends_at": "2026-03-26T02:00:00Z",
      "is_all_day": false,
      "event_status": "CONFIRMED",
      "calendar_name": "Personal"
    }
  ]
}
```

## 7. Home / Plan API

### 7.1 `GET /v1/home`

목적:

- Home 화면에 필요한 집계 데이터를 한 번에 제공한다

인증:

- 필요

쿼리 파라미터:

- `local_date`

응답:

```json
{
  "data": {
    "today_focus": {
      "id": "uuid",
      "local_date": "2026-03-26",
      "title": "핵심 한 가지",
      "note": "설명",
      "status": "ACTIVE"
    },
    "top_tasks": [
      {
        "id": "uuid",
        "title": "발표 자료 수정",
        "status": "PLANNED",
        "due_at": "2026-03-26T03:00:00Z"
      }
    ],
    "calendar_summary": {
      "has_connection": true,
      "items": [
        {
          "id": "uuid",
          "title": "회의",
          "starts_at": "2026-03-26T01:00:00Z",
          "ends_at": "2026-03-26T02:00:00Z"
        }
      ]
    },
    "personalized_prompt": {
      "title": "오늘은 한 가지를 먼저 끝내세요",
      "body": "유형별 행동 프롬프트"
    },
    "trajectory_gap_card": {
      "title": "이 패턴이면 목표 도달이 늦어집니다",
      "current_eta_days": 132,
      "improved_eta_days": 74,
      "productivity_ratio": 0.56,
      "confidence": "MEDIUM",
      "current_summary": "최근 14일 패턴을 유지하면 이 목표는 약 132일 뒤에 닿습니다.",
      "improved_summary": "권장 패턴으로 회복하면 약 74일 수준까지 줄일 수 있습니다.",
      "primary_action": {
        "label": "오늘 바꿀 한 가지 정하기",
        "action_key": "set_today_focus"
      }
    },
    "recovery_card": {
      "stress_signal_key": "OVERPLANNING",
      "title": "잠깐 정리 시간",
      "body": "회복 제안"
    },
    "video_suggestion": {
      "state": "LOW_MOOD",
      "type_code": "INFP",
      "title": "자책은 잠시 내려놓아요",
      "body": "마음이 무거운 날에는 스스로에게 조금 더 다정해져도 괜찮아요.",
      "videos": [
        {
          "video_id": "abcdEFGH123",
          "title": "영상 제목",
          "channel_title": "채널 이름",
          "thumbnail_url": "https://i.ytimg.com/vi/abcdEFGH123/mqdefault.jpg",
          "url": "https://www.youtube.com/watch?v=abcdEFGH123"
        }
      ],
      "search_url": "https://www.youtube.com/results?search_query=...",
      "source": "YOUTUBE_SEARCH",
      "support_notice": null
    }
  }
}
```

응답 규칙:

- `trajectory_gap_card`는 nullable이며, 최근 행동 데이터와 활성 목표 데이터가 충분할 때만 내려준다
- ETA와 `productivity_ratio`는 최근 행동 데이터 기반 추정치이며, 유형 자체를 계수로 사용해 직접 계산하지 않는다
- 유형 profile은 이 카드의 카피 톤, 숫자 강조 정도, CTA 문구만 제어한다
- 특정 유형의 `forbidden_patterns`에 따라 클라이언트는 숫자보다 요약 문장을 더 크게 노출할 수 있다
- `video_suggestion`은 nullable이며, 아래 상태 중 하나일 때만 내려준다 (위에서부터 우선)
  - `LOW_MOOD`: 최근 3일 안의 가장 최근 기분 체크가 `mood_score <= 2`
  - `OVERAROUSED`: 최근 3일 안의 가장 최근 기분 체크가 `energy_score = 5`이고 `mood_score >= 4`
  - `UNRESPONSIVE`: 마지막 접속 후 3일 이상 지남
- 문구와 검색어는 16개 유형 각각의 `copy.<locale>.video_suggestions.<state>`에서 온다
- `source`
  - `CURATED`: type profile에 직접 넣은 영상
  - `YOUTUBE_SEARCH`: `YOUTUBE_API_KEY`가 설정되어 YouTube Data API로 찾은 영상 (safeSearch strict, 24시간 캐시)
  - `SEARCH_LINK`: 영상을 찾지 못했거나 API 키가 없음. `videos`는 비어 있고 클라이언트는 `search_url`을 연다
- 같은 상태에 대해 사용자가 닫으면 3일, 영상을 열면 1일 동안 다시 내려주지 않는다
- `support_notice`는 `LOW_MOOD`이면서 최근 7일 안의 최근 3번 체크가 모두 `mood_score <= 2`일 때만 채운다 (상담전화 109, 1577-0199)

### 7.1.1 `POST /v1/home/video-suggestion/feedback`

목적:

- 영상 추천을 열었거나 닫았는지 기록한다. 닫은 기록은 같은 상태의 재노출을 막는 데 쓴다

인증:

- 필요

요청:

```json
{
  "state": "LOW_MOOD",
  "action": "DISMISSED",
  "video_id": "abcdEFGH123"
}
```

- `action`: `OPENED` | `DISMISSED`
- `video_id`: 선택. `OPENED`일 때 연 영상 id

응답:

```json
{
  "data": {
    "id": "uuid",
    "state": "LOW_MOOD",
    "action": "DISMISSED",
    "video_id": null,
    "created_at": "2026-09-28T09:00:00.000Z"
  }
}
```

### 7.2 `PUT /v1/today-focus`

목적:

- 특정 날짜의 Today Focus를 생성하거나 수정한다

인증:

- 필요

요청:

```json
{
  "local_date": "2026-03-26",
  "title": "오늘 꼭 끝낼 일",
  "note": "설명",
  "linked_task_id": "uuid"
}
```

응답:

```json
{
  "data": {
    "id": "uuid",
    "local_date": "2026-03-26",
    "title": "오늘 꼭 끝낼 일",
    "note": "설명",
    "linked_task_id": "uuid",
    "status": "ACTIVE"
  }
}
```

### 7.3 `GET /v1/plan/today`

목적:

- Today 뷰의 Task와 Today Focus를 조회한다

인증:

- 필요

쿼리 파라미터:

- `local_date`

### 7.4 `GET /v1/plan/week`

목적:

- Week 뷰에서 Task와 CalendarEvent를 함께 조회한다

인증:

- 필요

쿼리 파라미터:

- `week_start`

### 7.5 `GET /v1/plan/backlog`

목적:

- 미배정 Task와 변환 후보 Idea를 조회한다

인증:

- 필요

쿼리 파라미터:

- `cursor`
- `limit`

### 7.6 `POST /v1/tasks/reorder`

목적:

- Today 또는 Plan 목록에서 Task 순서를 저장한다

인증:

- 필요

요청:

```json
{
  "local_date": "2026-03-26",
  "items": [
    {
      "task_id": "uuid-1",
      "sort_order": 10
    },
    {
      "task_id": "uuid-2",
      "sort_order": 20
    }
  ]
}
```

## 8. Quick Capture / Task / Idea API

### 8.1 `POST /v1/capture/analyze`

목적:

- 자유 입력을 기준으로 Task/Idea 추천 라우팅을 계산한다

인증:

- 필요

요청:

```json
{
  "input_text": "다음 주 발표 아이디어 정리",
  "local_date": "2026-03-26"
}
```

응답:

```json
{
  "data": {
    "suggested_target": "IDEA",
    "reason": "exploratory",
    "normalized_title": "다음 주 발표 아이디어 정리",
    "capture_hints": {
      "placeholder": "무엇을 하시겠어요?",
      "task_hint": "할 일을 적어주세요",
      "idea_hint": "떠오르는 생각을 적어주세요"
    }
  }
}
```

노트:

- `capture_hints`는 사용자의 MBTI 프로필에 따라 개인화된 캡처 안내 문구를 제공한다
- 프로필이 없는 경우 `capture_hints`는 `null`이다

노트:

- 이 API는 편의용이며, 클라이언트가 항상 먼저 호출할 필요는 없다

### 8.2 `POST /v1/tasks`

목적:

- Task를 생성한다

인증:

- 필요

요청:

```json
{
  "title": "발표 자료 수정",
  "note": "3페이지부터 다시",
  "source_type": "QUICK_CAPTURE",
  "today_focus_id": "uuid",
  "due_at": "2026-03-26T03:00:00Z",
  "reminder_at": "2026-03-26T02:30:00Z",
  "energy_estimate": 3
}
```

응답:

```json
{
  "data": {
    "id": "uuid",
    "title": "발표 자료 수정",
    "status": "INBOX",
    "today_focus_id": "uuid",
    "due_at": "2026-03-26T03:00:00Z"
  }
}
```

### 8.3 `GET /v1/tasks`

목적:

- Task 목록을 조회한다

인증:

- 필요

쿼리 파라미터:

- `status`
- `local_date`
- `today_focus_id`
- `cursor`
- `limit`

### 8.4 `GET /v1/tasks/{task_id}`

목적:

- Task 상세를 조회한다

인증:

- 필요

### 8.5 `PATCH /v1/tasks/{task_id}`

목적:

- Task를 수정한다

인증:

- 필요

요청 예시:

```json
{
  "title": "발표 자료 최종 수정",
  "note": "결론 슬라이드 추가",
  "status": "PLANNED",
  "today_focus_id": "uuid",
  "due_at": "2026-03-26T04:00:00Z",
  "reminder_at": "2026-03-26T03:30:00Z",
  "energy_estimate": 4
}
```

### 8.6 `POST /v1/tasks/{task_id}/complete`

목적:

- Task를 완료 처리한다

인증:

- 필요

### 8.7 `POST /v1/tasks/{task_id}/reschedule`

목적:

- Task 일정을 다시 잡는다

인증:

- 필요

요청:

```json
{
  "due_at": "2026-03-27T03:00:00Z",
  "local_due_date": "2026-03-27"
}
```

### 8.8 `POST /v1/ideas`

목적:

- Idea를 생성한다

인증:

- 필요

요청:

```json
{
  "title": "다음 주 발표 아이디어 정리",
  "note": "오프닝 구조 다시 생각",
  "tags": ["work", "presentation"]
}
```

### 8.9 `GET /v1/ideas`

인증된 사용자 본인의 Idea 목록을 조회한다.

쿼리 파라미터:

- `status`: `ACTIVE` / `ARCHIVED` / `CONVERTED`. 생략 시 ARCHIVED 제외.
- `q`: 제목·본문의 대소문자 무관 부분 검색(최대 4,000자). `%`, `_`도 문자 그대로 검색.
- `review_before`: 유효한 `YYYY-MM-DD`. 해당 날짜 이하의 review_on이 있는 ACTIVE만 반환한다. ARCHIVED/CONVERTED status와 함께 지정하면 빈 목록.
- `cursor`: 응답의 `meta.next_cursor`를 가공 없이 전달하는 불투명 문자열.
- `limit`: 1~100, 기본 50.

정렬은 `updated_at DESC, id DESC`이며 커서는 마지막 행의 시각·ID·사용자 범위를 포함한다. 기존 UUID 커서도 본인 소유 행에 한해 지원한다. 잘못된/다른 계정 불투명 커서는 400, 없는/다른 계정 UUID 커서는 404. 종료 페이지의 next_cursor는 null이다.

목록 응답은 `{ "items": [...], "meta": { "next_cursor": "..." } }`. 생성·상세·수정·목록의 Idea 응답에는 기존 필드와 함께 `created_at`, `updated_at`(ISO 시각), `review_on`(`YYYY-MM-DD` 또는 null)이 포함된다. review_on은 푸시 예약이 아닌 앱 내 다시 보기 날짜이며, 다음 날에도 만료되지 않는다.

### 8.10 `GET /v1/ideas/{idea_id}`

목적:

- Idea 상세를 조회한다

인증:

- 필요

### 8.11 `PATCH /v1/ideas/{idea_id}`

인증된 소유자만 미전환 Idea의 내용·다시 보기 날짜·보관 상태를 수정한다.

- `title`, `note`, `tags`: 기존 필드. note: null은 본문 제거, 생략은 유지.
- `review_on`: 유효한 `YYYY-MM-DD` 또는 null. 생략은 유지, null은 다시 보기 해제.
- `status`: `ACTIVE` 또는 `ARCHIVED`만 허용. ACTIVE로 복원할 수 있으나 이전 review_on은 자동 복원하지 않는다.
- ARCHIVED 상태로 변경/수정하면 review_on을 지운다. 동일 요청에 날짜를 보내도 보관 상태가 우선한다.
- CONVERTED의 PATCH는 메타데이터까지 모두 거부한다. PATCH로 CONVERTED를 지정할 수 없으며 전환 API를 사용해야 한다.
- 소유자가 아닌 경우 404. 동시에 보관/전환/삭제된 행의 변경은 거부하므로 재조회 후 재시도한다.

```json
{
  "title": "발표 도입부 아이디어",
  "note": "질문형 오프닝 검토",
  "review_on": "2026-10-20",
  "tags": ["presentation"]
}
```

### 8.12 `POST /v1/ideas/{idea_id}/convert-to-task`

목적:

- Idea를 Task로 전환한다

인증:

- 필요

요청:

```json
{
  "today_focus_id": "uuid",
  "due_at": "2026-03-27T03:00:00Z"
}
```

응답:

```json
{
  "data": {
    "idea_id": "uuid",
    "task": {
      "id": "uuid-task",
      "title": "발표 도입부 아이디어",
      "status": "INBOX"
    }
  }
}
```

전환은 기존 Idea 내용으로 Task를 만들고 review_on과 archived_at을 지운다. 이미 전환했거나 읽은 뒤 내용이 변경된 경우 전환을 거부하며 트랜잭션 전체를 취소한다.

### 8.13 `DELETE /v1/ideas/{idea_id}`

인증된 소유자만 영구 삭제할 수 있다. ACTIVE, ARCHIVED, CONVERTED 모두 삭제 가능하다. 삭제 확인 UI는 클라이언트 책임이며 보관과 별도 동작이다.

성공: 200 `{ "data": { "id": "uuid" } }`. 없는 행과 다른 계정 행은 모두 404, UUID 형식 오류는 400이다. 연결된 Task는 삭제하지 않는다. 초기 마이그레이션에 배포된 `tasks.linked_idea_id ON DELETE SET NULL`을 그대로 사용하며 FK 변경은 없다.

## 9. Reflect API

### 9.1 `GET /v1/reflect/daily`

목적:

- Reflect 화면에 필요한 집계 데이터와 질문, 회복 제안을 제공한다

인증:

- 필요

쿼리 파라미터:

- `local_date`

응답:

```json
{
  "data": {
    "today_focus": {
      "id": "uuid",
      "local_date": "2026-03-26",
      "title": "핵심 한 가지",
      "status": "ACTIVE"
    },
    "task_summary": {
      "completed_count": 3,
      "incomplete_count": 2
    },
    "mood_energy_check": {
      "id": "uuid",
      "mood_score": 3,
      "energy_score": 2,
      "context": "EVENING"
    },
    "reflection_prompts": [
      {
        "key": "prompt_1",
        "label": "오늘 무엇이 잘 맞았나요?"
      }
    ],
    "mindfulness_recommendation": {
      "title": "짧은 정리 시간",
      "body": "3분 동안 머릿속을 비워보세요",
      "duration_minutes": 3
    },
    "existing_reflection_id": "uuid | null",
    "already_submitted": false
  }
}
```

### 9.2 `POST /v1/mood-energy-checks`

목적:

- mood/energy check를 기록한다

인증:

- 필요

요청:

```json
{
  "local_date": "2026-03-26",
  "context": "EVENING",
  "mood_score": 3,
  "energy_score": 2,
  "note": "조금 지침"
}
```

### 9.3 `PUT /v1/reflections/{local_date}`

목적:

- 날짜 단위 reflection을 생성하거나 갱신한다

인증:

- 필요

요청:

```json
{
  "today_focus_id": "uuid",
  "mood_energy_check_id": "uuid",
  "mindfulness_prompt_id": "uuid",
  "completed_summary": "핵심 업무를 마침",
  "carry_forward_note": "나머지는 내일 오전 처리",
  "prompt_answers": {
    "prompt_1": "집중 시간이 좋았다",
    "prompt_2": "오후에는 피로가 컸다"
  }
}
```

응답:

```json
{
  "data": {
    "id": "uuid",
    "local_date": "2026-03-26",
    "submitted_at": "2026-03-26T12:00:00Z"
  }
}
```

## 10. Me / 설정 API

### 10.1 `GET /v1/me`

목적:

- Me 화면에서 사용할 사용자, MBTI profile, 연결 상태를 조회한다

인증:

- 필요

응답:

```json
{
  "data": {
    "user": {
      "id": "uuid",
      "display_name": "홍길동",
      "primary_email": "user@example.com",
      "locale": "ko-KR",
      "timezone": "Asia/Seoul",
      "onboarding_status": "COMPLETED"
    },
    "mbti_profile": {
      "type_code": "INFJ",
      "source": "FINDER_RESULT",
      "is_user_confirmed": true,
      "confidence_score": 0.82,
      "profile_version": "2026-03-v1"
    },
    "calendar_connections": [
      {
        "id": "uuid",
        "provider": "GOOGLE",
        "account_label": "user@gmail.com",
        "status": "ACTIVE"
      }
    ]
  }
}
```

### 10.2 `PATCH /v1/me/preferences`

목적:

- 사용자 알림 및 기본 선호를 수정한다

인증:

- 필요

요청:

```json
{
  "notification_prefs": {
    "enabled": true,
    "quiet_hours": {
      "start": "22:00",
      "end": "07:00"
    }
  }
}
```

## 11. 서버 내부 전용 플로우

모바일 클라이언트가 직접 호출하지 않지만 서버에 필요한 내부 route는 별도로 존재한다.

- provider OAuth callback
- provider token refresh
- scheduled calendar sync job
- webhook 또는 push 기반 calendar change 처리

이 route들은 모바일 계약 문서의 범위 밖이다.

## 12. 열린 계약 메모

- `provider_payload`의 필수 필드는 provider별로 세분화해 후속 문서에서 확정해야 한다
- `type-catalog`와 `result_summary`의 실제 문구 구조는 `type-profile JSON/data model`에서 세분화된다
- `capture/analyze`는 편의 API이므로, 초기 구현에서 제외하고 클라이언트 단순 분기만으로 시작할 수도 있다
- `plan/today`, `plan/week`, `plan/backlog`의 상세 응답 구조는 Flutter 화면 wireframe이 생기면 더 구체화할 수 있다
- background job 방식이 확정되면 `calendar sync` API의 `queued` semantics를 더 명확히 정리해야 한다
