# Run Persona Lab: Static HTML + Cloud API Server

이 프로젝트는 **정적 HTML 프론트 + 클라우드 API 서버** 구조입니다.

- 브라우저는 `/api/*`만 호출
- OpenAI API 호출은 서버에서만 수행
- OpenAI API 키는 서버 환경변수(`OPENAI_API_KEY`)로만 관리
- 배포 URL 1개로 접속하면 프론트/백엔드가 같은 origin에서 자동 연결

## 왜 클라이언트에 OpenAI API key를 넣으면 안 되나?

클라이언트(HTML/JS)에 키를 넣으면 브라우저 개발자 도구/네트워크 탭에서 누구나 키를 추출할 수 있습니다.
이 키가 유출되면 무단 호출, 과금 폭증, 계정 리스크가 발생합니다.

중요:
- 클라이언트(HTML/JS)에는 키 입력 UI를 만들지 않습니다.
- 키는 반드시 서버 환경변수(`OPENAI_API_KEY`)에만 넣습니다.

## 왜 서버 프록시가 필요한가?

서버 프록시를 두면 다음이 가능합니다.

1. API 키 비공개 유지
2. 요청 검증, CORS, rate-limit 같은 보안 가드 적용
3. 에러 처리/로깅/세션 관리 중앙화
4. 이후 DB/인증/권한 구조 확장 용이

## 배포 후 내 컴이 꺼져도 동작하나?

네. 이 서버를 클라우드(예: Render, Railway, Fly.io, VM, Kubernetes, Vercel server runtime 등)에 배포하면,
서비스는 해당 클라우드 인프라에서 계속 실행되므로 **내 개인 컴퓨터 전원이 꺼져 있어도** 다른 사용자가 계속 사용할 수 있습니다.

---

## 실행 방법

1. 의존성 설치

```bash
npm install
```

2. 환경변수 파일 생성

```bash
cp .env.example .env
```

3. `.env`에 키 입력

```env
OPENAI_API_KEY=sk-...
HOST=0.0.0.0
PORT=8787
RUN_PERSONA_MODEL=gpt-5.4-mini
ALLOW_ALL_ORIGINS=true
```

4. 서버 실행

```bash
npm run dev
```

5. 접속

- 앱: `http://localhost:8787/run-persona-lab-standalone.html`
- 헬스체크: `http://localhost:8787/api/health`

---

## 클라우드 배포 (Render 권장)

이 저장소에는 `render.yaml`이 포함되어 있어 Render에서 바로 배포할 수 있습니다.

1. GitHub에 이 프로젝트를 push
2. Render에서 **New + > Blueprint** 선택
3. 이 저장소 연결 후 `render.yaml`로 생성
4. 환경변수 `OPENAI_API_KEY` 입력
5. `ALLOWED_ORIGINS`를 실제 프론트 도메인으로 변경

배포 완료 후:
- 앱 URL: `https://<your-render-domain>/run-persona-lab-standalone.html`
- API URL: `https://<your-render-domain>/api/health`

같은 origin으로 배포하면 별도 설정 없이 바로 질문할 수 있습니다.

---

## 로컬 키를 Render로 그대로 반영해 배포하기

로컬 `.env.local`의 `OPENAI_API_KEY`를 Render 서비스 환경변수로 동기화한 뒤, 배포를 트리거할 수 있습니다.

필요 값:
- `RENDER_API_KEY` (Render API key)
- `RENDER_SERVICE_ID`는 선택값(없으면 서비스 이름 `run-persona-lab-api`로 자동 탐색)
- 필요하면 `RENDER_SERVICE_NAME`으로 이름 변경 가능

실행:

```bash
export RENDER_API_KEY=...
./scripts/render_sync_local_key_and_deploy.sh
```

스크립트 동작:
1. `.env.local`에서 `OPENAI_API_KEY` 읽기
2. Render 서비스 env로 `OPENAI_API_KEY` 업데이트
3. (있으면) `RUN_PERSONA_MODEL`도 동기화
4. Render deploy 트리거

중요:
- 키 값은 여전히 클라이언트가 아닌 서버 env에만 저장됩니다.
- 이 스크립트는 키를 출력하지 않습니다.

---

## 엔드포인트

### `POST /api/interview`
질문 실행 + 퍼소나 응답 + 인사이트 생성

Request body 예시:

```json
{
  "sessionId": "sess_abc123",
  "question": "러닝 앱 첫 화면에서 가장 먼저 보고 싶은 정보가 뭐예요?",
  "responseLength": "medium",
  "filter": "all"
}
```

### `GET /api/session?sessionId=...`
현재 세션의 turn 목록 조회

### `DELETE /api/session?sessionId=...`
세션 초기화

### `GET /api/health`
연결 상태 확인

---

## 세션 저장 구조

현재는 `InMemorySessionStore` 기반입니다.

- 빠른 시작용 메모리 저장
- 서버 재시작/재배포 시 초기화됨
- 구조를 분리해둬서 이후 Redis/DB로 교체하기 쉽게 설계

관련 파일: `server/session-store.js`

---

## 프론트 모드

HTML 파일은 두 모드를 지원합니다.

1. **같은 origin 배포 모드**
- API 서버가 동일 도메인에 있을 때
- 자동으로 현재 도메인의 `/api/*`를 사용
- 연결 설정 UI는 기본적으로 숨김
- 일반 사용자는 배포 URL 접속 후 바로 인터뷰 가능

2. **HTML 단독 파일 모드 (`file://`)**
- 자동 도메인 추론 금지
- 연결 설정 UI가 자동으로 열림
- 사용자가 서버 주소를 직접 입력해야 인터뷰 가능

---

## 연결 상태 배너

세 가지 상태를 표시합니다.

- 준비 완료
- 연결 문제
- 주소 입력 필요(`file://`에서만)

`/api/health`를 주기적으로 호출해 상태를 갱신합니다.

---

## fetch 에러 처리

브라우저 코드에서 아래 케이스를 분리 처리합니다.

- 네트워크 오류
- CORS 차단
- 404
- JSON 아님
- 서버 오류 메시지(`payload.error`)

관련 파일: `public/run-persona-lab-standalone.html`

---

## CORS 설정

`server/cors.js`

- 개발용 전체 허용(기본)
- 운영에서는 `ALLOW_ALL_ORIGINS=false` + `ALLOWED_ORIGINS`로 특정 origin만 허용
- 나중에 정책 강화하기 쉽게 분리됨

---

## 최소 보안 가드

1. 환경변수 검증 (`server/config.js`)
2. `OPENAI_API_KEY` 누락 시 `/api/interview` 503 처리
3. 간단한 in-memory rate limit placeholder (`server/rate-limit.js`)

---

## 산출물

- 프론트 HTML: `public/run-persona-lab-standalone.html`
- API 서버 코드: `server.js` + `server/*`
- 배포 설정: `render.yaml`, `Procfile`
- `package.json`
- `.env.example`
- `README.md`
