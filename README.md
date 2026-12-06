# CINELOG — AI 감성 분석 익명 OTT 리뷰 플랫폼

> 로그인 없이 넷플릭스·디즈니+·왓챠·웨이브·티빙·Apple TV+ 작품에 리뷰를 남기고,
> 쌓인 리뷰를 **AI 감성 분석**으로 정리해 작품의 실제 평가를 보여주는 서비스입니다.

**🔗 배포 주소: https://cinelog-delta-roan.vercel.app**

![메인 화면](docs/screenshots/01-home.png)

---

## 목차
- [프로젝트 소개](#프로젝트-소개)
- [주요 기능](#주요-기능)
- [사용 기술](#사용-기술)
- [시스템 구조](#시스템-구조)
- [본인 역할](#본인-역할)
- [실행 화면](#실행-화면)
- [문제 해결 경험](#문제-해결-경험)
- [로컬 실행 방법](#로컬-실행-방법)

---

## 프로젝트 소개

OTT 작품의 평점만으로는 "왜 좋은지, 무엇이 아쉬운지"를 알기 어렵습니다.
CINELOG 는 누구나 **회원가입 없이 익명으로** 리뷰를 쓰고, 국내외 리뷰를 **감성 분석**해
긍정·중립·부정 분포, 종합 점수, 자주 언급된 요소(스토리·연기·음악 등)를 한눈에 보여줍니다.

| 항목 | 내용 |
|---|---|
| 개발 기간 | 2026.11 ~ 2026.12 |
| 개발 인원 | 1인 (개인 프로젝트) |
| 배포 | Vercel (무료 플랜) + Turso (무료 플랜) — 운영 비용 0원 |

## 주요 기능

### 🎬 작품 탐색
- TMDB 기반 인기 작품, **플랫폼별**(Netflix·Disney+·왓챠·웨이브·TVING·Apple TV+) / **장르별** 목록과 "더보기"
- 작품 상세: 줄거리, 출연진, **시청 가능한 플랫폼 전체 표시 + 바로가기 버튼**
- 극장 상영작은 "극장 상영 중 / 개봉 예정"으로 표시하고, OTT 공개 후에는 자동으로 플랫폼 표시
- **개봉 예정 달력**: 극장 개봉 + OTT 공개 일정을 월별 달력으로 (필터 지원)

### ✍️ 익명 리뷰
- 로그인 없이 리뷰 작성 (제목 선택, 별점, 스포일러 가림)
- **작성자 본인만 수정·삭제** — 작성 시 발급한 수정 토큰을 브라우저에 보관하고 서버엔 SHA-256 해시만 저장
- **욕설·비속어 자동 블러** 처리
- **도배 방지**: 같은 작품은 5분 뒤 재작성 가능 (본인이 삭제하면 즉시 해제)
- **봇 방지**: Cloudflare Turnstile (의심스러울 때만 체크박스 노출)

### 🤖 AI 감성 분석
- 리뷰를 작성하면 서버에서 **긍정 / 보통 / 부정** 자동 판정
  - 한국어: 다국어 BERT(NSMC 학습) / 영어: RoBERTa 감성 모델
  - 확신도가 낮거나 별점과 반대되는 판정은 '보통'으로 보정 (장단점이 섞인 리뷰 대응)
- **작품 감성 리포트**: TMDB·Trakt 리뷰 + CINELOG 리뷰를 일괄 분석해
  종합 점수(0~100), 감성 분포, 자주 언급된 요소별 호감도, 한 줄 요약 제공
- **리뷰 기반 추천**: 긍정 비율과 평균 별점으로 추천 작품 순위

## 사용 기술

| 구분 | 기술 |
|---|---|
| Frontend | **Next.js 16** (App Router), **React 19**, **TypeScript**, Tailwind CSS 4 |
| Backend | Next.js Route Handlers (REST API), `after()` 응답 후 처리 |
| Database | **Turso** (libSQL, 원격 SQLite) / 로컬 개발은 SQLite 파일 |
| AI / ML | **transformers.js** + **onnxruntime-node** (서버 내 ONNX 추론), Python `optimum`·`onnxruntime` (모델 변환·8bit 양자화) |
| 외부 API | TMDB API (작품·리뷰·스트리밍 정보), Trakt API (리뷰 보강), Cloudflare Turnstile (봇 방지) |
| 배포 | **Vercel** (서버리스 함수, Fluid Compute), Hugging Face Hub (모델 저장소, 비공개) |

**감성 분석 모델**
- 한국어: [`sangrimlee/bert-base-multilingual-cased-nsmc`](https://huggingface.co/sangrimlee/bert-base-multilingual-cased-nsmc) → ONNX 8bit 변환 (`scripts/convert-nsmc-onnx.py`)
- 영어: [`cardiffnlp/twitter-roberta-base-sentiment-latest`](https://huggingface.co/cardiffnlp/twitter-roberta-base-sentiment-latest) (CC BY 4.0, ONNX 버전 `Xenova/…` 사용)

## 시스템 구조

```mermaid
flowchart LR
  U[사용자 브라우저] -->|페이지·API 요청| V[Vercel<br/>Next.js 서버리스 함수]
  U -.->|보안 확인| CF[Cloudflare Turnstile]
  V -->|토큰 검증| CF
  V -->|작품·리뷰·스트리밍 정보| TMDB[TMDB API]
  V -->|리뷰 보강| TR[Trakt API]
  V <-->|리뷰·감성 캐시 저장| DB[(Turso<br/>libSQL)]
  V -->|최초 1회 모델 다운로드| HF[Hugging Face Hub<br/>비공개 모델 저장소]
  subgraph V2[Vercel 함수 내부]
    M[transformers.js + ONNX Runtime<br/>한국어 BERT · 영어 RoBERTa]
  end
  V --- M
```

- 감성 분석은 별도 AI 서버 없이 **Vercel 함수 안에서 직접 실행**합니다 (서버 비용 0원).
- 외부 리뷰의 감성 결과는 DB에 캐시해 같은 리뷰를 다시 분석하지 않습니다.

## 본인 역할

1인 개인 프로젝트로 **기획부터 배포·운영까지 전 과정**을 담당했습니다.

- **기획·UI 설계**: 익명 리뷰 + 감성 분석이라는 서비스 컨셉 정의, 메인·상세 모달·리뷰 게시판·개봉 달력 화면 설계
- **프론트엔드**: Next.js App Router 기반 화면 구현, 플랫폼·장르별 페이지네이션, 상세 모달 내 인라인 리뷰 작성, 감성 리포트 시각화
- **백엔드 / API**: 리뷰 CRUD API, 토큰 기반 작성자 인증(해시 저장), 5분 도배 제한(원자적 예약), Turnstile 검증, TMDB·Trakt 연동 및 감성 결과 캐시
- **AI 감성 분석**
  - 한국어 BERT 모델을 **ONNX 변환 + 8bit 동적 양자화**해 경량화
    (NSMC 1,000건 검증: 정확도 85.3% → **86.6%**, 추론 속도 **약 1.8배**, 원본과 라벨 일치 97.1%)
  - 2분류 모델의 한계를 확신도·별점 규칙으로 보완해 '보통' 판정 추가
- **배포·인프라**: Vercel + Turso + Hugging Face 무료 구성 설계, 함수 용량 한도 대응(바이너리 선별 포함), 환경변수·비밀키 관리

## 실행 화면

| 메인 화면 | 인기 작품 목록 (플랫폼별 필터) |
|---|---|
| ![메인](docs/screenshots/01-home.png) | ![인기 작품](docs/screenshots/02-popular.png) |

| 작품 상세 (시청 플랫폼 + 바로가기) | AI 감성 리포트 |
|---|---|
| ![작품 상세](docs/screenshots/03-detail.png) | ![감성 리포트](docs/screenshots/04-sentiment-report.png) |

| 상세 화면에서 바로 리뷰 작성 (봇 방지) | 개봉 예정 달력 (극장 + OTT) |
|---|---|
| ![리뷰 작성](docs/screenshots/05-review-form.png) | ![개봉 달력](docs/screenshots/06-release-calendar.png) |

| 리뷰 게시판 · 감성 표시 · 리뷰 기반 추천 |
|---|
| ![리뷰 게시판](docs/screenshots/07-review-board.png) |

## 문제 해결 경험

### 1. 무료로 AI 모델 서빙하기 — 별도 서버 없이 Vercel 함수 안에서 추론
- **문제**: 처음엔 Python(FastAPI) 감성 분석 서버를 Hugging Face Spaces(Docker)에 올리려 했으나 무료 Docker 환경이 유료화됨.
- **해결**: 모델을 **ONNX로 변환·8bit 양자화**(약 680MB → 170MB, 1/4 크기)하고, Node.js용 **transformers.js** 로 Next.js 서버 함수 안에서 직접 추론.
  변환 전후 결과를 1,000건으로 비교 검증해 정확도 저하가 없음을 확인.
- **결과**: AI 서버를 없애 구조가 단순해지고 운영 비용 0원.

### 2. 서버리스 함수 용량 한도(250MB) 초과
- **문제**: ONNX Runtime 패키지가 모든 OS용 바이너리(약 290MB)를 포함해 Vercel 함수 한도를 넘음.
  반대로 동적으로 불러오는 바이너리(onnxruntime, sharp/libvips)는 빌드 추적에서 빠져 배포 후 실행 오류 발생.
- **해결**: `outputFileTracingExcludes` 로 Linux x64 외 바이너리를 제외하고, `outputFileTracingIncludes` 로 실제 필요한 파일만 명시적으로 포함.
  배포 로그(`ERR_DLOPEN_FAILED: libvips…`)를 분석해 누락된 공유 라이브러리를 찾아 추가.

### 3. 긴 리뷰에서 모델 오류 (`invalid expand shape`)
- **문제**: 영어 모델의 토크나이저 설정에 최대 길이가 비어 있어 512 토큰을 넘는 리뷰가 잘리지 않고 모델에 들어감.
- **해결**: 파이프라인 대신 토크나이저·모델을 직접 호출해 `truncation: true, max_length: 512` 지정.

### 4. 서버리스 콜드 스타트로 리뷰 등록이 느려지는 문제
- **문제**: 한동안 요청이 없으면 서버가 내려가고, 다음 요청 때 모델(수백 MB)을 다시 받느라 리뷰 등록이 수십 초 지연.
- **해결**: 감성 분석을 1.5초만 기다리고, 늦어지면 **'분석 중'으로 먼저 저장해 즉시 응답** → Next.js `after()` 로 응답 뒤 분석을 마저 끝내 저장.
  화면은 '분석 중' 리뷰만 주기적으로 다시 확인해 결과로 교체. 분석 도중 수정되면 이전 결과를 버리도록 조건부 업데이트.
- **결과**: 리뷰 등록 대기 시간 수십 초 → **1초 이내**.

### 5. 로그인 없는 서비스에서 "본인 리뷰만 수정·삭제"
- 작성 시 무작위 토큰을 발급해 작성자 브라우저에만 저장하고, 서버에는 **SHA-256 해시만 저장** → 토큰이 있어야만 수정·삭제 가능.
- 도배 제한은 `INSERT OR IGNORE` 기반 **원자적 예약**으로 동시 요청에도 하나만 통과하도록 처리.

## 로컬 실행 방법

```bash
git clone https://github.com/a2t2k/cinelog.git
cd cinelog
npm install
cp .env.local.example .env.local   # TMDB_API_KEY 등 값 입력
npm run dev                        # http://localhost:3000
```

- 환경변수 설명: [`.env.local.example`](.env.local.example)
- 배포 가이드 (Vercel + Turso + Hugging Face): [`DEPLOY.md`](DEPLOY.md)
- 한국어 감성 모델 변환: `python scripts/convert-nsmc-onnx.py`
  (원본 모델에 라이선스 표기가 없어 변환본은 공개하지 않고 비공개 저장소에서 사용합니다. 설정이 없으면 한국어는 키워드 분석으로 대체됩니다.)

## 프로젝트 구조

```
app/
  page.tsx              메인 화면 (작품 목록, 상세 모달, 리뷰 게시판)
  api/                  REST API (reviews, report, detail, popular, platform, genre, upcoming …)
components/             화면 컴포넌트 (감성 리포트, 개봉 달력, Turnstile, 리뷰 폼 …)
lib/
  sentiment.ts          감성 분석 (transformers.js + ONNX)
  reviewSentiment.ts    리뷰 감성 분석 즉시/응답 후 처리
  db.ts                 Turso / SQLite 데이터 접근
  reviewAuth.ts         작성자 토큰 인증, 도배 제한
  tmdb.ts · trakt.ts    외부 API 연동
scripts/                모델 변환, DB 이전 스크립트
```

## 데이터 출처

- 작품 정보: [TMDB](https://www.themoviedb.org) — *이 서비스는 TMDB API를 사용하지만 TMDB의 보증이나 인증을 받지 않았습니다.*
- 스트리밍 정보: [JustWatch](https://www.justwatch.com) (TMDB 제공)
- 리뷰 데이터: [Trakt](https://trakt.tv)
- 영어 감성 모델: Cardiff NLP, *twitter-roberta-base-sentiment-latest* (CC BY 4.0)
