# CINELOG 배포 가이드 (무료 구성)

| 역할 | 서비스 | 비고 |
|---|---|---|
| 사이트 (Next.js) | **Vercel** (Hobby, 무료) | GitHub 저장소를 연결하면 push 할 때마다 자동 배포 |
| 리뷰 DB | **Turso** (무료) | SQLite 호환 원격 DB. Vercel 은 서버 파일이 유지되지 않아 필요 |
| 감성 분석 | **Vercel 함수 안에서 직접 실행** (ONNX, transformers.js) | 별도 서버 없음. 한국어 모델은 Hugging Face **비공개** 저장소에서 처음 한 번 받아 씀 |
| 봇 방지 | **Cloudflare Turnstile** | 사이트 키·비밀 키 |

> ⚠️ 비밀 키·토큰은 코드, git, 채팅에 붙여넣지 말고 각 서비스의 환경변수 설정에만 넣으세요.
> 환경변수 전체 목록과 설명은 `.env.local.example` 에 있습니다.

---

## 0. 준비: GitHub 에 코드 올리기

Vercel 은 GitHub 저장소를 가져와 배포합니다.

1. GitHub 에서 새 저장소(예: `cinelog`, Private 가능)를 만듭니다.
2. 이 폴더를 그 저장소에 push 합니다. (`.env.local`, `data/`, `.models/` 는 `.gitignore` 로 제외되어 올라가지 않습니다)

## 1. Turso — 리뷰 DB 만들기

1. https://turso.tech 가입 → 대시보드에서 **Create Database** (이름 예: `cinelog`, 지역은 한국과 가까운 **도쿄** 권장)
2. 데이터베이스 화면에서 두 값을 복사해 둡니다.
   - **Database URL** — `libsql://cinelog-아이디.turso.io` 형태 → `TURSO_DATABASE_URL`
   - **Create Token** 으로 만든 토큰 → `TURSO_AUTH_TOKEN`
3. (선택) 지금 로컬에 있는 리뷰를 옮기려면 프로젝트 폴더에 `.env.turso` 파일을 만들고
   ```
   TURSO_DATABASE_URL=libsql://...
   TURSO_AUTH_TOKEN=...
   ```
   를 적은 뒤 `npm run db:migrate-turso` 를 실행합니다. (`.env.turso` 는 git 에 올라가지 않습니다)
   옮기지 않아도 사이트가 처음 접속될 때 빈 DB 에 표가 자동으로 만들어집니다.

## 2. Hugging Face — 한국어 감성 모델 올리기 (비공개)

한국어 모델(`sangrimlee/bert-base-multilingual-cased-nsmc`)을 사이트에서 바로 돌릴 수 있게 ONNX 8bit 로 변환한 파일이
프로젝트의 `.models/cinelog-nsmc-onnx/` 폴더에 있습니다. (없으면 `python scripts/convert-nsmc-onnx.py` 로 다시 만듭니다)
원본 모델에 라이선스 표기가 없어서 **반드시 비공개(Private)** 저장소에 올립니다. git 에도 올라가지 않습니다.

1. https://huggingface.co 가입 → 오른쪽 위 **+ New → Model**
   - Model name: `cinelog-nsmc-onnx` / License: 비워둠 / 공개 범위: **Private**
2. 만든 저장소의 **Files and versions → Add file → Upload files** 에 `.models/cinelog-nsmc-onnx/` 안의 내용을 폴더 구조 그대로 올립니다.
   - `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json`, `vocab.txt`, `README.md`
   - `onnx/model_quantized.onnx` (약 170MB) — 반드시 `onnx` 폴더 안에 있어야 합니다
3. https://huggingface.co/settings/tokens → **Create new token** → 종류 **Read** → 토큰 복사 → `HF_TOKEN`
4. 저장소 이름 `아이디/cinelog-nsmc-onnx` → `SENTIMENT_MODEL_KO`

영어 모델(`Xenova/twitter-roberta-base-sentiment-latest`, CC BY 4.0)은 공개 모델이라 따로 올릴 필요가 없습니다.
모델은 서버가 처음 감성 분석을 할 때 받아 두므로 **배포 직후 첫 요청은 몇 초 더 걸립니다.**

## 3. Vercel — 사이트 배포

1. https://vercel.com 에 GitHub 계정으로 가입 → **Add New → Project** → 0번 저장소 **Import**
   (Framework 는 Next.js 로 자동 인식, 빌드 설정은 그대로)
2. **Environment Variables** 에 추가 (Production)

   | 이름 | 값 |
   |---|---|
   | `TMDB_API_KEY` | TMDB API 키 |
   | `TRAKT_CLIENT_ID` | Trakt Client ID (선택) |
   | `TURSO_DATABASE_URL` | 1번의 Database URL |
   | `TURSO_AUTH_TOKEN` | 1번의 토큰 |
   | `SENTIMENT_MODEL_KO` | 2번의 저장소 이름 (예: `아이디/cinelog-nsmc-onnx`) |
   | `HF_TOKEN` | 2번의 Read 토큰 |
   | `ONNXRUNTIME_NODE_INSTALL` | `skip` (빌드 때 쓰지 않는 GPU 파일을 받지 않도록) |
   | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile 사이트 키 |
   | `TURNSTILE_SECRET_KEY` | Turnstile 비밀 키 |

   - `CLIENT_IP_HEADER` 는 Vercel 에서는 **설정하지 않습니다** (Vercel 이 실제 사용자 IP 를 알아서 넘겨줌)
   - **Preview** 환경(코드를 올릴 때마다 생기는 미리보기 주소)에는 Turnstile 을 Cloudflare **테스트 키**로 넣으세요.
     미리보기 주소는 Turnstile Hostname 에 없어 실제 키로는 보안 확인이 실패합니다.
     - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = `1x00000000000000000000AA`
     - `TURNSTILE_SECRET_KEY` = `1x0000000000000000000000000000000AA`
3. **Deploy** → 완료되면 `○○○.vercel.app` 주소가 생깁니다.
   - `NEXT_PUBLIC_` 로 시작하는 값은 빌드할 때 코드에 들어갑니다. 나중에 바꾸면 **Redeploy** 해야 반영됩니다.

## 4. 도메인 연결 (cinelog.com)

1. 도메인을 구매합니다 (아직이라면).
2. Vercel 프로젝트 **Settings → Domains** 에 `cinelog.com` 추가 → Vercel 이 알려주는 DNS 값을 도메인 업체의 DNS 설정에 그대로 입력
3. HTTPS 인증서는 Vercel 이 자동으로 발급합니다.

## 5. Turnstile Hostname 확인

Cloudflare 대시보드 → Turnstile → 사이트 설정의 Hostname 에
- `cinelog.com` (이미 등록) — `www.cinelog.com` 도 자동 포함
- 도메인 없이 `○○○.vercel.app` 로도 접속하게 할 거면 그 주소도 추가 (`vercel.app` 자체는 넣지 마세요)

## 6. 배포 후 확인

- [ ] 메인 화면, 작품 목록, 작품 상세가 열린다
- [ ] 리뷰를 쓸 때 "보안 확인 완료"가 뜨고, 빨간 "테스트 전용" 문구가 **없다**
- [ ] 리뷰가 등록되고, 새로고침해도 남아 있다 (Turso 저장 확인)
- [ ] 한국어 리뷰를 쓰면 긍정/부정/보통이 표시된다 (Vercel 로그에 `keyword-fallback` 경고가 없으면 모델 정상)
- [ ] 작품 상세의 감성 리포트가 나온다 (첫 요청은 모델을 받느라 조금 느릴 수 있음)

---

## 배포 후 수정하기

- 코드를 고친 뒤 GitHub 에 push 하면 Vercel 이 **자동으로 다시 배포**합니다. 리뷰 데이터(Turso)는 그대로 유지됩니다.
- 한국어 모델을 바꿨다면 Hugging Face 저장소에 파일을 다시 올리면 됩니다 (새로 뜨는 서버부터 새 모델을 받음).
- 환경변수를 바꿨다면 Vercel 에서 **Redeploy** 해야 반영됩니다.
- DB 표 구조를 바꿀 때는 `lib/db.ts` 의 `ensureSchema` 처럼 기존 데이터를 지우지 않는 방식(컬럼 추가)으로 바꿉니다.

## 로컬 개발

- `.env.local` 에 Turso·Turnstile 실제 키를 넣지 않으면 로컬은 `data/reviews.db` 파일과 Turnstile 테스트 키로 동작합니다.
- 한국어 감성 분석: `.env.local` 에 `SENTIMENT_MODEL_KO` + `HF_TOKEN` 을 넣거나,
  `SENTIMENT_LOCAL_MODEL_DIR=<프로젝트 절대 경로>/.models` + `SENTIMENT_MODEL_KO=cinelog-nsmc-onnx` 로 로컬 폴더를 바로 씁니다.
  둘 다 없으면 한국어는 키워드 분석으로 대체됩니다.
- 실행: `npm run dev`
