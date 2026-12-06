// 감성 분석 (서버 전용): FastAPI(HuggingFace + Claude) → 실패 시 키워드 폴백
// /api/reviews(작성·수정) 와 /api/report(리포트) 에서 공통 사용

const FASTAPI_URL = process.env.SENTIMENT_API_URL || "http://localhost:8000";
// 감성 분석 서버에 SENTIMENT_API_KEY 를 설정했으면 같은 값을 X-API-Key 로 보냄 (공개 주소에 배포했을 때 남이 쓰지 못하도록)
const SENTIMENT_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  ...(process.env.SENTIMENT_API_KEY ? { "X-API-Key": process.env.SENTIMENT_API_KEY } : {}),
};

export interface SentimentResult {
  sentiment: "긍정" | "부정" | "보통";
  sClass: "pos" | "neg" | "neu";
  score: number;
  method: string;
}

// rating(1~5, 선택)은 애매한 리뷰를 '보통'으로 판정할 때 보조 신호로 사용
export async function analyzeSentiment(text: string, rating?: number): Promise<SentimentResult> {
  // 별점 만점은 사용자가 직접 밝힌 확실한 호평 → 텍스트 분석과 상관없이 긍정
  // ("미쳤다.." 처럼 짧거나 중의적인 극찬을 모델이 보통·부정으로 오판하는 경우 방지)
  if (rating === 5) {
    return { sentiment: "긍정", sClass: "pos", score: 1, method: "rating-5" };
  }

  try {
    const res = await fetch(`${FASTAPI_URL}/api/sentiment`, {
      method: "POST",
      headers: SENTIMENT_HEADERS,
      body: JSON.stringify({ text, rating: Number.isInteger(rating) ? rating : undefined }),
      signal: AbortSignal.timeout(15000), // 15초 타임아웃
    });

    if (res.ok) {
      const data = await res.json();
      return { sentiment: data.sentiment, sClass: data.s_class, score: data.score, method: data.method };
    }
  } catch (e) {
    console.warn("[sentiment] FastAPI 연결 실패, 간단 폴백 사용:", e);
  }

  // FastAPI 서버가 꺼져있을 때의 최소 폴백 (키워드 기반)
  return { ...simpleFallback(text), method: "keyword-fallback" };
}

// FastAPI도 안 될 때를 위한 초간단 키워드 기반 분석
function simpleFallback(text: string): Omit<SentimentResult, "method"> {
  const positive = ["좋", "최고", "재밌", "감동", "훌륭", "명작", "추천", "완벽", "대박", "인생"];
  const negative = ["별로", "최악", "지루", "실망", "아쉽", "노잼", "후회", "낭비", "그닥", "비추"];

  let pos = 0, neg = 0;
  positive.forEach((w) => { if (text.includes(w)) pos++; });
  negative.forEach((w) => { if (text.includes(w)) neg++; });

  if (pos > neg) return { sentiment: "긍정", sClass: "pos", score: 0.7 };
  if (neg > pos) return { sentiment: "부정", sClass: "neg", score: 0.7 };
  return { sentiment: "보통", sClass: "neu", score: 0.5 };
}

// 여러 리뷰 일괄 분석 (FastAPI 배치 엔드포인트). 실패 시 null → 호출 측에서 처리
// FastAPI 배치 엔드포인트는 한 번에 최대 100개 → 100개씩 나눠 순서대로 요청
const BATCH_CHUNK = 100;

export async function analyzeSentimentBatch(texts: string[]): Promise<SentimentResult[] | null> {
  const results: SentimentResult[] = [];
  try {
    for (let i = 0; i < texts.length; i += BATCH_CHUNK) {
      const res = await fetch(`${FASTAPI_URL}/api/sentiment/batch`, {
        method: "POST",
        headers: SENTIMENT_HEADERS,
        body: JSON.stringify({ texts: texts.slice(i, i + BATCH_CHUNK) }),
        signal: AbortSignal.timeout(120000), // 긴 영어 리뷰 수십 개 → CPU 추론에 시간이 걸림
      });
      if (!res.ok) return null;
      const data: { sentiment: SentimentResult["sentiment"]; s_class: SentimentResult["sClass"]; score: number; method: string }[] =
        await res.json();
      results.push(...data.map((d) => ({ sentiment: d.sentiment, sClass: d.s_class, score: d.score, method: d.method })));
    }
    return results;
  } catch (e) {
    console.warn("[sentiment] 배치 분석 실패:", e);
    return null;
  }
}
