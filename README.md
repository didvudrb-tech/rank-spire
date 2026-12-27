# 순위탑: Rank Spire

![순위탑: Rank Spire 프로토타입 미리보기](docs/preview.png)

> **이번 주 AI가 고른 순위표가 5분 액션 던전이 됩니다.**
> GenRank.com API v2의 주간 AI 순위·AI별 언급·인용 출처·주간 이력·질문을 **게임 규칙으로 변환한** 웹 액션 로그라이트 프로토타입.

- **현재 상태(2026-12-28): 실데이터 배포 완료** — 라이브 사이트 https://didvudrb-tech.github.io/rank-spire/ , 공개 저장소 https://github.com/didvudrb-tech/rank-spire . `data/genrank-snapshot.json` 은 GenRank API v2 실데이터입니다(`"sample": false`, 측정 주 `2026-12-27`, 방법론 v7.3, 첫 화면 탑 3개: `software-ai-assistants` AI 어시스턴트 및 챗봇 / `places-travel` 여행지 및 관광 / `content-gaming-indie` 인디 게임 — 실제 API `/categories` 657개 중 선택).
- 샘플 표시(`[샘플 데이터 · API 연결 전]`)는 실데이터 연결로 화면에서 사라졌습니다. 스냅샷을 다시 만드는 명령은 `scripts/fetch_genrank.mjs` 하나이며 게임 코드는 수정하지 않습니다.
- 데이터 출처: **출처: GenRank.com** · API 문서: https://www.genrank.com/api/v2/docs.md

---

## 1. 바로 실행하기

정적 웹 프로젝트입니다(빌드 도구 필요 없음). ES 모듈을 쓰므로 `file://` 이 아닌 로컬 HTTP 서버로 엽니다.

```bash
cd build/rank-spire
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/ 열기
```

### 조작

| 행동 | 키보드 / 마우스 | 모바일(390×844) |
|---|---|---|
| 이동 | `WASD` 또는 방향키 | 왼쪽 아래 가상 스틱(터치한 곳이 중심) |
| 대시(무적 0.34초) | `Space` | `대시` 버튼 |
| 검풍(기본 공격·3타 콤보) | `J` 또는 마우스 좌클릭(조준 방향) | `검풍` 버튼(가까운 적 자동 조준) |
| 파이어볼(화염·화상) | `K` | `파이어볼` 버튼 |
| 낙뢰(연쇄 번개) | `L` (마우스 위치/가까운 적) | `낙뢰` 버튼 |
| 성광(범위 공격 + 체력 회복) | `I` | `성광` 버튼 |
| 유물 선택 | 카드 클릭 또는 `1` `2` `3` | 카드 탭 |
| 결과 화면 즉시 재시작 | `R` | `다시 오르기` 버튼 |

### 한 판의 흐름 (프로토타입 5층)

1. **타이틀** — 오늘의 탑 3개 카테고리(실데이터: AI 어시스턴트 및 챗봇 / 여행지 및 관광 / 인디 게임), 측정 주, `출처: GenRank.com`.
2. **탑 입구** — 5층 단면도(1위는 `???`), 층별 순위·직전 주 변동 태그(▲ 돌풍 정예 / ▼ 흔들리는 자 / NEW 새 얼굴 / –), 약점 룬 미리보기, 영웅 3종(기사·협객·천마) 선택.
3. **전투(1~4층)** — 각 층의 수호자는 그 순위 이름을 문패로 단 존재. `rankings`의 순위 = 층, `previous_rank` 변동 = 정예/흔들림 변형, `matrix`의 지배 서페이스 = 공격 패턴, **가장 적게 부른 서페이스 = 약점 룬**. 약점 룬으로 실드를 깨면 `실드 브레이크!` → 1.2~1.6초 무방비(피해 1.5배).
4. **층 클리어 → 데이터 스냅샷 팝업** — 순위·점수·직전 주 변동, AI 6곳별 멘션 수/시도 수(막대), 5주 순위 추이 그래프, 이 층의 인용 출처 Top 3(대표 페이지 링크), `GenRank에서 이 이름 보기`(`/ko-kr/e/{slug}`)·`질문 원문`(`/ko-kr/q/{slug}`)·`카테고리 전체 순위`(`/ko-kr/c/{key}`) 원문 링크, 측정 주·출처·면책.
5. **유물 3택1** — `citations`의 인용 도메인이 유물이 됩니다(등급=응답 수, 계열=출처 유형, 효과=게임 자체 설계, 대표 페이지 링크·인용 응답 수 표기). 2호 도트 아이콘 + 10호 슬롯 프레임.
6. **5층 보스전** — 이번 주 1위(`???`). 체력 66%·33%에서 **지지 페이즈**가 바뀌며, `matrix`에서 지지가 낮은 서페이스부터 약점 룬이 3단으로 교체됩니다. 배너에 근거 수치를 그대로 표시: *"네이버 AI 브리핑은 18번 중 7번(38.9%)만 이 이름을 불렀습니다"*.
7. **결과** — 탑 정복/쓰러짐, 오른 층·시간·격파 수·유물, 1위 공개(승리 시), 최고 기록(localStorage), 원문 링크, 즉시 재시작.

---

## 2. 폴더 구조

```
build/rank-spire/
├─ index.html                  # 첫 HTML에 제목·한 줄 소개·샘플 표시·출처·meta/OG 포함(정적)
├─ src/
│  ├─ data-adapter.js          # ★ 데이터 계층: GenRank API v2 스냅샷 → 탑/층/약점/유물/링크 (게임 규칙 변환 전부)
│  ├─ game.js                  # Canvas 2D 액션 로그라이트 엔진(전투·AI·보스 3페이즈·VFX·HUD 상태)
│  ├─ assets.js                # 에셋 로더 + 수호자 색조 램프(히어로 시트 → 수호자 팔레트)
│  ├─ audio.js                 # 3호 SFX(WebAudio) + 5호 BGM 루프
│  ├─ ui.js                    # 타이틀/탑 입구/데이터 팝업/유물 3택1/결과 DOM 렌더
│  ├─ main.js                  # 화면 상태 기계·입력 연결·검증 훅(window.__rankspire)
│  └─ styles.css               # 다크 판타지 + 골드/크림슨, 10호 9-slice UI, 1280×720 / 390×844 반응형
├─ data/
│  └─ genrank-snapshot.json    # API v2 응답 구조 스냅샷(현재 sample:true) ← fetch_genrank.mjs 가 갱신
├─ scripts/
│  └─ fetch_genrank.mjs        # 서버용 스냅샷 갱신 스크립트(API 키는 환경 변수로만)
├─ public/assets/              # 경량 추출 에셋(총 4.8MB): heroes(3) vfx(26) ui/dark_fantasy(69) icons(42) sfx(42) bgm(5) licenses/
├─ .github/workflows/genrank-weekly.yml  # 월요일 09:00 KST 주간 갱신 + GitHub Pages 배포 골격
├─ package.json · robots.txt · sitemap.xml · .gitignore
├─ CREDITS.md                  # 활용 에셋 목록·출처·라이선스
└─ README.md
```

---

## 3. 데이터 → 게임 규칙 변환 (핵심)

`src/data-adapter.js` 하나가 스냅샷을 게임 모델로 바꿉니다. **이름·순위·점수·멘션·출처·질문은 스냅샷 JSON에서만 나오고 손으로 적은 데이터는 0건**입니다. 밸런스 수치(체력·공격력 등)만 게임 고유 규칙입니다.

| 게임 요소 | GenRank API v2 원천 | 변환 규칙(게임 자체 설계) | 화면에 함께 보이는 근거 |
|---|---|---|---|
| 탑의 층(1~5층) | `GET /categories/{key}/rankings` → `rankings[]` | 프로토타입은 상위 5개. **1층 = 5위 … 5층 = 1위(보스)** | 순위·점수·측정 주·원문 링크 |
| 수호자 이름·문패 | 같은 응답 `name`·`slug`·`id` | 이름 그대로. 1위는 격파 전까지 `???` | `GenRank에서 보기` → `/ko-kr/e/{slug}` |
| 정예 / 흔들림 변형 | 같은 응답 `previous_rank` | 직전 주보다 **+2 이상 상승 → 돌풍 정예**(빠름·공격적), **하락 → 흔들리는 자**(체력·실드↑), `null` → 새 얼굴, 변동 없음 → 자리 지킨 자 | 직전 주 → 이번 주 순위·변동 태그 |
| 약점 룬(수호자 실드) | `GET /categories/{key}/matrix` → `surfaces[]`·`rows[].cells[]`의 `mentions/trials` | 그 이름의 **멘션 비율이 가장 낮은 서페이스**의 룬(화염·낙뢰·검풍·성광). 약점 룬 피해는 실드를 2.4배 빠르게 깎음 | 멘션/시도 수와 %, 4주 창, 서페이스 이름 |
| 공격 패턴 | 같은 `matrix` 행 | **멘션 비율이 가장 높은 서페이스**(지배)의 룬 → 화염=불꽃 돌진, 낙뢰=연쇄 뇌격, 검풍=연속 검풍, 성광=심판의 빛 | "가장 많이 부른 곳은 …이며 공격 패턴의 근거" 문구 |
| 보스 3페이즈 | 같은 `matrix` (약점 룬 중복 제거) | 체력 66%·33%에서 약점 룬·패턴이 **지지가 낮은 서페이스부터 3단 교체** | 페이즈 배너에 해당 서페이스의 멘션 수·비율 그대로 표시 |
| 수호자 위력 | 인접 순위와의 `score` 차 | 체력 보정(`scoreGap`)에만 사용 | 점수·간격 표시 |
| 유물(3택1) | `GET /categories/{key}/citations` → `domains[]` | 도메인=유물 이름, `type`=계열(효과 자체 설계), `responses`=등급(일반~신화) | 응답 수·질문 수·AI 수·대표 인용 페이지 링크 |
| 층 제목 | `GET /categories/{key}/questions` → `questions[].text` | 실제 질문 문장을 그대로 층 제목으로 | `질문 원문 보기` → `/ko-kr/q/{slug}` |
| 주간 추이 | `GET /categories/{key}/history` → `weeks[]`·`points[]` | 데이터 팝업의 5주 순위 그래프 | 측정 주·점수·방법론 버전 |
| 측정 주·갱신 | `GET /runs`의 `status: completed`인 최신 `week_start` | 에디션이 바뀌면 스냅샷이 통째로 새 탑이 됨 | 측정 주 표기, `출처: GenRank.com` |

### AI 서페이스 → 룬 고정 매핑 (게임 자체 설계)

| 서페이스(샘플 `model_id`) | 룬 | 플레이어 스킬 |
|---|---|---|
| ChatGPT (`openai/chatgpt`) | 화염 | `K` 파이어볼 |
| 네이버 AI 브리핑 (`naver/ai-briefing`) | 화염 | `K` 파이어볼 |
| Claude (`anthropic/claude`) | 검풍 | `J` 검풍 |
| 네이버 AI탭 (`naver/ai-tab`) | 검풍 | `J` 검풍 |
| Gemini (`google/gemini`) | 낙뢰 | `L` 낙뢰 |
| 구글 AI 개요 (`google/ai-overviews`) | 성광 | `I` 성광 |

- 실제 `/models` 응답의 `model_id`로 먼저 찾고, 표시 이름(`ChatGPT`, `Claude`, `Gemini`, `네이버 AI 브리핑`, `네이버 AI탭`, `구글 AI 개요`)으로 다시 찾고, 그래도 모르는 새 서페이스는 `model_id` 해시로 4개 룬 중 하나에 자동 배정합니다(새 AI 패널이 생겨도 코드 수정 불필요).
- 룬 이름은 게임 속성이며 AI 서비스의 성격을 뜻하지 않습니다.

---

## 4. GenRank API v2 연동 아키텍처 (서버비 0원 · 키 노출 0)

```
[GenRank API v2]  --(Bearer grk_… , 서버/GitHub Actions 에서만)-->  scripts/fetch_genrank.mjs
                                                                          │ 같은 스키마로 덮어쓰기
                                                                          ▼
[브라우저: 정적 사이트]  ◀── data/genrank-snapshot.json ◀── src/data-adapter.js ◀── game.js / ui.js
   (런타임 API 호출 0 · 키 0 · 스냅샷만으로 동작 → 빠르고 심사 기간에도 안정)
```

- **CORS 없음 / 키 보호**: GenRank API는 브라우저에서 직접 호출할 수 없고(CORS 헤더 없음), 키는 `GENRANK_API_KEY` 환경 변수(로컬 셸 또는 GitHub Actions Secret)로만 들어갑니다. 저장소·화면·번들에 `grk_` 키가 0건임을 검증했습니다(검증 A6).
- **스냅샷 스키마** (`data/genrank-snapshot.json`): `kind: "genrank-snapshot"`, `sample`, `sampleLabel`, `source{attribution, apiBase, language, siteBase, licenseNote}`, `week_start`, `previous_week`, `methodology_version`, `featured[]`, `runs`(=`/runs` 응답), `models`(=`/models` 응답), `categories{ key: { summary, detail, rankings, matrix, citations, history, questions, icon } }`, `errors[]`. `rankings/matrix/citations/history/questions` 는 **API v2 응답 객체를 그대로** 담습니다.
- **한도 대응**: 요청 간 2.2초 스로틀(개발 트랙 30 req/min 안전, 카테고리 3개 기준 약 21회 호출), ETag/`If-None-Match`(304 시 캐시 본문 재사용, `data/.etag-cache.json`·커밋 제외), 429/503 시 `Retry-After` 만큼 대기 후 최대 3회 재시도, 부분 실패 시 직전 스냅샷 값 유지 + `errors[]` 기록, 일요일(KST, 측정일·일 한도 기본값)을 피해 **월요일 09:00 KST** 실행.
- **갱신 규칙**: `/runs` 에서 `scope=national·language=ko·status=completed` 인 최신 주를 찾아 스냅샷을 씁니다. 완료된 주가 없으면 직전 스냅샷을 유지하고 종료 코드 2로 실패합니다(배포는 직전 스냅샷 유지).

### 실제 API 키 연결 — 사용자가 할 일 3단계

1. **참가 등록 + API 키 발급 (사용자 본인)**
   - https://www.genrank.com/ko-kr/contest → Google 로그인 → **개발 트랙** 선택 → 휴대전화 문자 인증 → 참가 번호 발급.
   - https://www.genrank.com/api-key → Google 로그인(필요 시 문자 인증) → 한 번만 표시되는 `grk_…` 키를 복사. (채팅·파일·저장소에 붙여넣지 말고 곧바로 2단계 Secret 에.)
2. **GitHub 공개 저장소 + Secret 등록**
   - 공개 저장소: https://github.com/didvudrb-tech/rank-spire (이 폴더 `build/rank-spire/` 내용이 `main` 브랜치에 push되어 있습니다)
   - 라이브 사이트: https://didvudrb-tech.github.io/rank-spire/ (GitHub Pages, 소스: GitHub Actions)
   - **API 키를 받으면 (사용자 본인)**: 저장소 **Settings → Secrets and variables → Actions → New repository secret**: Name `GENRANK_API_KEY`, Value `grk_…` 를 등록하면 다음 실행부터 자동으로 실데이터 스냅샷이 갱신됩니다. 아직 시크릿이 없으면 워크플로는 fetch 단계를 건너뛰고 저장소에 커밋된 `data/genrank-snapshot.json` 을 그대로 배포합니다.
   - **Settings → Pages → Source: GitHub Actions** 로 설정되어 있습니다. (`.github/workflows/genrank-weekly.yml` 이 포함되어 있습니다.)
   - (선택) **Settings → Variables** 에 `GENRANK_FEATURED_KEYS = software-ai-assistants,places-travel,content-gaming-indie` — 실제 657개 카테고리 중 어떤 3개를 첫 화면 탑으로 쓸지 지정. `GET /categories` 로 키를 고를 수 있습니다.
3. **스냅샷 갱신 실행 → 확인**
   - 저장소 **Actions → "GenRank weekly snapshot + Pages" → Run workflow** 1회 수동 실행(월요일이 아니어도 됩니다; 일요일 KST 는 일 한도가 낮으니 피하세요). 이후 매주 월요일 09:00 KST 자동 실행.
   - `data/genrank-snapshot.json` 이 커밋되며 `"sample": false`, `featured` 가 실제 카테고리로 바뀌면 화면의 `[샘플 데이터 · API 연결 전]` 표시가 사라지고 실제 순위·멘션·인용으로 탑이 세워집니다. 배포 URL(Actions 의 pages URL)에서 플레이 확인. (2026-12-28 현재 이 스냅샷은 이미 실데이터로 커밋되어 있습니다.)
   - 로컬에서 먼저 확인하려면 Node 20+ 로:
     ```bash
     cd build/rank-spire
     GENRANK_API_KEY=grk_... node scripts/fetch_genrank.mjs --dry-run   # 호출·검증만
     GENRANK_API_KEY=grk_... node scripts/fetch_genrank.mjs             # 스냅샷 덮어쓰기
     ```

> ⚠️ 이 프로토타입은 **GitHub 공개 저장소 + Pages(실데이터 스냅샷)** 로 배포된 상태입니다. **공모전 최종 접수·YouTube 업로드**는 아직 하지 않았고 사용자 계정으로 직접 하실 단계입니다. API 키·`.env` 등 민감 정보는 저장소에 넣지 않았습니다(`grk_` 실제 키 0건).

### 사용한 GenRank API v2 경로

| 용도 | 경로 (모두 GET · `language=ko`) | 파라미터 |
|---|---|---|
| 측정 상태·최신 완료 주 | `/runs` | `weeks=4`, `scope=national` |
| AI 패널(서페이스·가중치) | `/models` | — |
| 카테고리 목록·leaders | `/categories` | `limit=1000` |
| 카테고리 상세 | `/categories/{key}` | — |
| 순위(층·정예 변형·점수 간격) | `/categories/{key}/rankings` | `limit=10` |
| AI별 멘션 행렬(약점·패턴·보스 페이즈) | `/categories/{key}/matrix` | `limit=10` |
| 인용 출처(유물) | `/categories/{key}/citations` | `limit=20`, `urls=3` |
| 주간 이력(추이 그래프) | `/categories/{key}/history` | `weeks=8`, `top=10` |
| 질문(층 제목) | `/categories/{key}/questions` | `limit=20` |

---

## 5. 활용 에셋 (자체 제작 팩 · 원본 `downloads/` 무수정)

| 팩 | 사용처 | `public/assets/` |
|---|---|---|
| **6호** 3D 히어로 스프라이트(무료 샘플: 기사·협객·천마) | 플레이어 3영웅 + 수호자(같은 시트를 명도 램프로 다시 칠해 진홍·호박·금 수호자로) | `heroes/*.webp` 3(144×144 셀, 6모션×4방향), `heroes/heroes.json`, `heroes/portraits/*` |
| **11호** 전투·마법 VFX | 검기·파이어볼·화염 폭발·낙뢰·연쇄 번개·성광 기둥·치유·연기·차원문 등 26종 | `vfx/*.webp` 26 + `vfx/vfx.json` |
| **10호** Dark Fantasy UI/HUD | 패널(9-slice), 버튼 3종 4상태, HP/MP/XP 게이지, 슬롯(희귀도), 초상 프레임, 아이콘 | `ui/dark_fantasy/**` 69 |
| **2호** 도트 아이콘 | 룬 4종·카테고리 3종·유물 30여 종(이모지 대신) | `icons/*.png` 42 (64×64) |
| **3호** SFX | 검기·타격·치명타·대시·실드 파괴·낙뢰·성광·보스 포효·UI 등 42종 | `sfx/*.ogg` 42 |
| **5호** BGM | 타이틀(duskkeep)·층(dungeon)·보스(boss)·승리·게임오버 | `bgm/*.ogg` 5 |

- 원본 팩 파일은 손대지 않았고, 필요한 부분만 추출·재패킹했습니다. 히어로 시트는 모션별 자동 카메라 줌을 발 피벗 기준으로 되돌려(GLOBAL_SCALE 0.78) 한 캐릭터 스케일로 통일했고, WebP(q88)로 줄여 히어로 3종 합계 1.6MB 입니다. 에셋 총량 **4.80MB**.
- 라이선스 원문은 `public/assets/licenses/`, 목록은 `CREDITS.md`.

---

## 6. 디자인 노트

- **금지 스타일 회피**: 보라·파랑 그라데이션, 빛나는 유리 상자, 이모지 남발 없음(검증 A10: CSS 그라데이션에 보라/파랑 0건). 색은 흑갈색 바탕 + 골드(#cba24b·#f3d98f) + 크림슨(#b3242c·#e8535e) + 불씨(#ff8a3d)로 통일. 아이콘은 전부 2호 도트 아이콘.
- **순위 대시보드가 아니라 게임**: 첫 화면부터 '오늘의 탑 → 탑 입구(층 단면도) → 전투'. 데이터 표·차트는 게임 캔버스를 대체하지 않고, 전투를 이긴 뒤의 **보상 근거(데이터 스냅샷)** 로만 나옵니다.
- **브랜드 존중**: 수호자는 브랜드를 몬스터로 묘사하지 않습니다("이 이름을 문패로 단 수호자"). 문구·면책에 "AI 추천 순위는 품질·판매 순위가 아님", "점수는 같은 카테고리·같은 주 안에서만 비교", "게임 규칙 변환은 자체 설계이며 GenRank.com의 결론이 아님"을 고정 표기합니다. 1위 이름은 격파 전까지 `???`.
- **가독성·접근성**: `prefers-reduced-motion` 시 전환/애니메이션 제거, 키보드 전용 조작(J/K/L/I/Space, 1/2/3, R), 버튼 `aria-label`, 데이터 팝업에 같은 내용의 텍스트 DOM, `towerTextSummary()` 로 시맨틱 요약 제공.
- **반응형**: PC 1280×720(가로 HUD 3분할)과 모바일 390×844(세로 HUD 2단 + 가상 스틱 + 스킬 그리드) 모두 가로 넘침 0(검증 E1·E2·E4).

---

## 7. 검증 내역 (헤드리스 Chromium · Playwright)

이 환경에서 로컬 정적 서버(`python3 -m http.server`) + Playwright Chromium(헤드리스)으로 실제 구동해 검증했습니다. 자동 플레이는 **실제 키보드/터치 이벤트**로 조작하는 봇이 수행했습니다(게임 상태 강제 조작 없음).

- **최종 검증 스위트**: `A 정적 점검` + `B 어댑터 불변식` + `C PC 전체 플로우(승리)` + `D 패배·즉시 재시작` + `E 모바일 390×844` — **44/44 PASS** (콘솔/페이지 오류 0)
- PC 1280×720: 타이틀 → 카테고리(AI 검색 도구) → 탑 입구 → 1~5층 전투(이동·대시·검풍·파이어볼·낙뢰·성광·실드 브레이크·보스 3페이즈) → 층마다 데이터 스냅샷 팝업 → 유물 3택1(키보드 1/2/3) → 4개 유물 → 5층 보스 격파 → **탑 정복 결과** → `한 번 더 오르기` 즉시 재시작 → 무입력 패배 → `R` 즉시 재시작. 콘솔/페이지 오류 0.
- 모바일 390×844(touch): 타이틀 → 탑 입구 → 전투, 가상 스틱 이동, 터치 스킬 버튼(파이어볼·낙뢰·성광·검풍·대시), HUD 가로 넘침 0, 콘솔 오류 0.
- 밸런스 참고(자동 플레이): 기사로 AI 검색 도구 탑 약 50~75초 클리어(전투 시간 약 60초), 천마·협객 봇은 조작에 따라 보스에서 패배하는 런도 확인했습니다. 사람이 직접 하면 예고 표시를 피하기 쉬워 더 여유 있습니다. 층 클리어 시 체력 30% 회복, 성광 `I` 는 마나 20으로 체력 14 회복(쿨 2.8초), 보스 페이즈 전환 때 8% 회복.
- 스크린샷 합성: `downloads/rank-spire-proto-preview.png` (타이틀·보스전·유물 3택1·데이터 스냅샷·결과·모바일 3컷).
- **실데이터 스냅샷 확인(2026-12-28)**: Node.js 20.18.1 로 `scripts/fetch_genrank.mjs --dry-run` → 실제 갱신(요청 21회, `errors: 0`, 최신 완료 주 `2026-12-27`·직전 주 `2026-12-20`·방법론 `v7.3`, featured 3개 카테고리). 이전에 샘플 스냅샷의 가상 키(`ai-search-tools` 등)를 쓰던 기본값을 실제 API 카테고리 키로 바꾸고, 같은 주의 완료 run이 여러 개일 때 직전 주를 잘못 잡던 부분을 고쳤습니다. 샘플 카테고리가 실데이터 스냅샷에 섞여 들어가지 않도록 정리했습니다. `docs/preview.png` 와 `downloads/rank-spire-proto-preview.png` 는 샘플 데이터 시절 캡처입니다.

---

## 8. 면책·라이선스·AI 사용 범위

- **데이터**: GenRank.com Data(GenRank API v2 응답). 출처 표기 `출처: GenRank.com`. 현재 파일은 2026-12-27 측정 주 실데이터(`sample: false`)이고, 화면의 게임 규칙 변환은 자체 설계이며 GenRank.com의 결론이 아닙니다. API 문서의 라이선스 규칙에 따라 ① 변형·재가중 값을 GenRank.com의 결론처럼 제시하지 않고(화면마다 "게임 규칙 변환은 자체 설계" 명시), ② 브랜드 보증을 암시하지 않으며, ③ 지수 전체 목록·덤프·내보내기 기능을 만들지 않고(스냅샷은 상위 항목만, 전체 순위는 항상 GenRank.com 원문 링크로), ④ 키는 서버 측에만 둡니다.
- **에셋**: 자체 제작 에셋팩(6·11·10·2·3·5호) 라이선스 원문 `public/assets/licenses/`. 원작 게임 리소스 0바이트, 외부 이미지 0, 생성형 AI 이미지·오디오 0.
- **폰트**: 웹폰트 미사용, 시스템 폰트만 참조(Noto CJK 계열은 SIL OFL 1.1).
- **AI 도구 사용 범위**: 기획·코드 작성·문서·검증 스크립트에 AI 도우미(Pickle/Claude 계열 코딩 도우미)를 사용했습니다. 코드·설계·에셋 선별은 이 저장소에 그대로 공개되며, 게임 런타임에는 LLM·외부 API 호출이 없습니다(정적 스냅샷만 사용).

## 9. 알려진 한계 / 다음 단계

- 프로토타입은 **5층 · 카테고리 3개(실데이터, 2026-12-27 주)** 입니다. 첫 화면 탑은 `GENRANK_FEATURED_KEYS`(기본 `software-ai-assistants,places-travel,content-gaming-indie`)로 고른 3개 카테고리이며, 657개 전체 카테고리 검색·선택 UI 는 다음 단계입니다.
- 카테고리·브랜드·질문별 정적 페이지(`/tower/{key}`·`/brand/{slug}`·`/q/{slug}`)와 페이지별 OG·`sitemap.xml` 자동 생성, 공유 카드 PNG 는 아직 없습니다(현재 `sitemap.xml` 은 루트 1개, OG 는 대표 1장).
- BGM 은 5호 팩의 짧은 2마디 루프를 그대로 반복합니다.
- 공모전 제출물(배포 URL·GitHub 커밋 주소·시연 영상·작품 설명)은 아직 만들지 않았습니다 — 사용자 계정 작업이 필요한 단계입니다.
