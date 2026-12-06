# 감성 분석 FastAPI 서버
# 1차: HuggingFace 한국어 영화리뷰(NSMC) 파인튜닝 모델
# 2차: 확신도가 애매하거나 HF 모델 실패 시 Claude 로 재판정 (ANTHROPIC_API_KEY 있을 때만)
# 실행: uvicorn main:app --port 8000   (sentiment-api 폴더에서)
# 배포: Hugging Face Spaces (Dockerfile, 포트 7860) — DEPLOY.md 참고

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

import secrets

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

# Next.js 프로젝트의 .env.local 을 같이 사용 (키를 한 곳에서 관리)
load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")

HF_MODEL = os.getenv("SENTIMENT_MODEL", "sangrimlee/bert-base-multilingual-cased-nsmc")
# TMDB 리뷰는 대부분 영어 → 영어 3분류(긍정/중립/부정) 모델 별도 사용
HF_MODEL_EN = os.getenv("SENTIMENT_MODEL_EN", "cardiffnlp/twitter-roberta-base-sentiment-latest")
CLAUDE_MODEL = os.getenv("CLAUDE_SENTIMENT_MODEL", "claude-opus-5-5")
# HF 확신도가 이 값보다 낮으면 '애매함' 으로 보고 Claude 에게 재판정 요청
CONFIDENCE_THRESHOLD = float(os.getenv("SENTIMENT_CONFIDENCE_THRESHOLD", "0.8"))
# 배치(리포트용) 분석 시 리뷰당 최대 토큰 수 (단건 분석은 512 유지)
BATCH_MAX_TOKENS = int(os.getenv("SENTIMENT_BATCH_MAX_TOKENS", "256"))
# 추론 장치: auto(GPU 있으면 GPU) | cpu
DEVICE = os.getenv("SENTIMENT_DEVICE", "auto").lower()
# 설정하면 X-API-Key 헤더가 일치하는 요청만 분석 (Hugging Face Spaces 처럼 주소가 공개되는 곳에 배포할 때)
API_KEY = os.getenv("SENTIMENT_API_KEY", "")


def require_api_key(x_api_key: str | None = Header(default=None)):
    if API_KEY and not (x_api_key and secrets.compare_digest(x_api_key, API_KEY)):
        raise HTTPException(status_code=401, detail="API 키가 올바르지 않습니다")

log = logging.getLogger("sentiment")

LABELS = {"pos": "긍정", "neg": "부정", "neu": "보통"}

state: dict = {"hf": None, "hf_en": None, "claude": None, "device": None}


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 모델은 서버 시작 시 한 번만 로드 (첫 실행 시 HuggingFace 에서 다운로드)
    # GPU(CUDA)가 있으면 GPU + 반정밀도(fp16)로 실행, 없으면 CPU
    import torch
    from transformers import pipeline

    use_gpu = DEVICE != "cpu" and torch.cuda.is_available()
    device_opts = {"device": 0, "dtype": torch.float16} if use_gpu else {"device": -1}
    state["device"] = torch.cuda.get_device_name(0) if use_gpu else "cpu"
    log.info("추론 장치: %s", state["device"])

    try:
        state["hf"] = pipeline("text-classification", model=HF_MODEL, truncation=True, max_length=512, **device_opts)
        log.info("HF 모델 로드 완료: %s", HF_MODEL)
    except Exception as e:
        log.error("HF 모델 로드 실패: %s", e)

    try:
        state["hf_en"] = pipeline("text-classification", model=HF_MODEL_EN, truncation=True, max_length=512, **device_opts)
        log.info("HF 영어 모델 로드 완료: %s", HF_MODEL_EN)
    except Exception as e:
        log.error("HF 영어 모델 로드 실패: %s", e)

    if os.getenv("ANTHROPIC_API_KEY"):
        import anthropic

        state["claude"] = anthropic.Anthropic(timeout=10.0, max_retries=1)
        log.info("Claude 폴백 활성화: %s", CLAUDE_MODEL)
    yield


app = FastAPI(title="OTT Review Sentiment API", lifespan=lifespan)


class SentimentRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    rating: int | None = Field(default=None, ge=1, le=5)  # 사용자가 준 별점 (보조 신호)


class SentimentResponse(BaseModel):
    sentiment: str  # 긍정 | 부정 | 보통
    s_class: Literal["pos", "neg", "neu"]
    score: float  # 판정 확신도 0~1
    method: str  # huggingface | claude | huggingface-low-confidence


class ClaudeVerdict(BaseModel):
    s_class: Literal["pos", "neg", "neu"]
    score: float


def normalize_label(label: str) -> str:
    # 모델마다 라벨 이름이 달라서 통일 (LABEL_1 / positive / 1 → pos)
    l = label.lower()
    if l in ("label_1", "1", "positive", "pos", "긍정"):
        return "pos"
    if l in ("label_0", "0", "negative", "neg", "부정"):
        return "neg"
    return "neu"


def analyze_hf(text: str) -> tuple[str, float]:
    result = state["hf"](text)[0]
    return normalize_label(result["label"]), float(result["score"])


def is_ambiguous(s_class: str, score: float, rating: int | None) -> bool:
    # NSMC 모델은 긍/부정 2분류라 '보통' 을 직접 못 냄 → 확신도 + 별점으로 애매한 리뷰를 걸러냄
    if score < CONFIDENCE_THRESHOLD:
        return True
    if rating is None:
        return False
    # 텍스트 판정과 별점이 정반대 (예: 부정 판정인데 별점 4~5)
    if (s_class == "pos" and rating <= 2) or (s_class == "neg" and rating >= 4):
        return True
    # 별점 3점 + 아주 확실하진 않은 판정 → 장단점이 섞인 리뷰일 가능성
    return rating == 3 and score < 0.97


def analyze_claude(text: str, rating: int | None) -> tuple[str, float] | None:
    import anthropic

    content = f"<review>{text}</review>"
    if rating is not None:
        content += f"\n<rating>{rating}/5</rating>"
    try:
        response = state["claude"].messages.parse(
            model=CLAUDE_MODEL,
            max_tokens=1024,
            output_config={"effort": "low"},
            system=(
                "당신은 OTT 작품 리뷰의 감성을 분류합니다. "
                "작품에 대한 리뷰어의 전반적인 평가를 기준으로 pos(긍정), neg(부정), neu(보통/복합) 중 하나를 고르고, "
                "그 판정의 확신도를 0~1 사이 score 로 주세요. 반어법과 줄임말·신조어(노잼, 꿀잼 등)도 고려하세요. "
                "별점이 함께 주어지면 참고하되, 판정은 리뷰 본문을 우선합니다."
            ),
            messages=[{"role": "user", "content": content}],
            output_format=ClaudeVerdict,
        )
    except anthropic.APIError as e:
        log.warning("Claude 호출 실패: %s", e)
        return None

    if response.stop_reason == "refusal" or response.parsed_output is None:
        return None
    verdict = response.parsed_output
    return verdict.s_class, max(0.0, min(1.0, verdict.score))


@app.post("/api/sentiment", response_model=SentimentResponse, dependencies=[Depends(require_api_key)])
def sentiment(req: SentimentRequest):
    text = req.text.strip()
    hf = None
    if state["hf"] is not None:
        try:
            hf = analyze_hf(text)
        except Exception as e:
            log.warning("HF 추론 실패: %s", e)

    # HF 결과가 확실하면 바로 반환
    if hf and not is_ambiguous(*hf, req.rating):
        s_class, score = hf
        return SentimentResponse(sentiment=LABELS[s_class], s_class=s_class, score=round(score, 4), method="huggingface")

    # 애매하거나 HF 실패 → Claude 재판정
    if state["claude"] is not None:
        verdict = analyze_claude(text, req.rating)
        if verdict:
            s_class, score = verdict
            return SentimentResponse(sentiment=LABELS[s_class], s_class=s_class, score=round(score, 4), method="claude")

    # Claude 도 못 쓰면: 애매한 리뷰는 '보통' 으로 처리
    if hf:
        return SentimentResponse(sentiment=LABELS["neu"], s_class="neu", score=round(hf[1], 4), method="huggingface-low-confidence")

    # 둘 다 불가 → Next.js 가 키워드 폴백을 쓰도록 503
    raise HTTPException(status_code=503, detail="감성 분석 모델을 사용할 수 없습니다")


class BatchRequest(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=100)


def is_korean(text: str) -> bool:
    hangul = sum(1 for ch in text if "가" <= ch <= "힣")
    return hangul >= max(5, len(text) * 0.1)


# 여러 리뷰 일괄 분석 (TMDB 리뷰 리포트용) — 비용 문제로 Claude 재판정 없이 HF 모델만 사용
@app.post("/api/sentiment/batch", response_model=list[SentimentResponse], dependencies=[Depends(require_api_key)])
def sentiment_batch(req: BatchRequest):
    texts = [t.strip()[:4000] or "-" for t in req.texts]
    ko_idx = [i for i, t in enumerate(texts) if is_korean(t)]
    en_idx = [i for i in range(len(texts)) if i not in set(ko_idx)]
    results: list[SentimentResponse | None] = [None] * len(texts)

    # 길이순 정렬: 배치 안의 패딩(가장 긴 리뷰에 맞춰 늘리는 부분)을 줄여 CPU 연산 절약
    ko_idx.sort(key=lambda i: len(texts[i]))
    en_idx.sort(key=lambda i: len(texts[i]))
    # 배치 분석은 리뷰 앞부분만 사용 (감성은 대부분 앞부분에서 드러남, 연산량 약 절반)
    opts = {"batch_size": 8, "truncation": True, "max_length": BATCH_MAX_TOKENS}

    if ko_idx and state["hf"] is not None:
        for i, r in zip(ko_idx, state["hf"]([texts[i] for i in ko_idx], **opts)):
            s_class, score = normalize_label(r["label"]), float(r["score"])
            if score < CONFIDENCE_THRESHOLD:  # 2분류 모델이라 애매한 건 '보통'
                s_class = "neu"
            results[i] = SentimentResponse(sentiment=LABELS[s_class], s_class=s_class, score=round(score, 4), method="huggingface")

    if en_idx and state["hf_en"] is not None:
        for i, r in zip(en_idx, state["hf_en"]([texts[i] for i in en_idx], **opts)):
            s_class = normalize_label(r["label"])
            results[i] = SentimentResponse(sentiment=LABELS[s_class], s_class=s_class, score=round(float(r["score"]), 4), method="huggingface-en")

    if any(r is None for r in results):
        raise HTTPException(status_code=503, detail="감성 분석 모델을 사용할 수 없습니다")
    return results


@app.get("/health")
def health():
    return {
        "hf_model": HF_MODEL if state["hf"] else None,
        "hf_model_en": HF_MODEL_EN if state["hf_en"] else None,
        "claude": CLAUDE_MODEL if state["claude"] else None,
        "device": state["device"],
    }
