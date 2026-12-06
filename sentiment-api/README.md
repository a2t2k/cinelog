---
title: CINELOG Sentiment API
emoji: 🎬
colorFrom: yellow
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# CINELOG 감성 분석 서버

CINELOG 리뷰의 긍정·보통·부정을 판정하는 FastAPI 서버입니다.

- 한국어: `sangrimlee/bert-base-multilingual-cased-nsmc` (네이버 영화 리뷰로 학습)
- 영어(TMDB 리뷰): `cardiffnlp/twitter-roberta-base-sentiment-latest`
- 선택: `ANTHROPIC_API_KEY` 가 있으면 애매한 리뷰를 Claude 로 재판정

## 엔드포인트

| 경로 | 설명 |
|---|---|
| `POST /api/sentiment` | 리뷰 1개 분석 `{ text, rating? }` |
| `POST /api/sentiment/batch` | 여러 리뷰 일괄 분석 `{ texts: [...] }` |
| `GET /health` | 상태 확인 |

`SENTIMENT_API_KEY` 를 설정하면 분석 요청에 같은 값의 `X-API-Key` 헤더가 있어야 합니다.

## 실행

- 로컬: 프로젝트 루트에서 `npm run sentiment` (포트 8000)
- 배포: Hugging Face Spaces (Docker) — 위의 설정 블록이 Space 설정입니다. 자세한 순서는 저장소의 `DEPLOY.md` 참고
