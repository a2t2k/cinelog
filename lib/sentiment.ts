// 감성 분석 (서버 전용) — Next.js 안에서 ONNX 모델을 직접 실행 (transformers.js)
// /api/reviews(작성·수정) 와 /api/report(리포트) 에서 공통 사용
//
// - 한국어: sangrimlee/bert-base-multilingual-cased-nsmc 를 ONNX 8bit 로 변환한 모델 (긍정/부정 2분류)
//   원본 모델에 라이선스 표기가 없어 공개하지 않고, 본인 Hugging Face 비공개 저장소에 올려 HF_TOKEN 으로 받음
// - 영어(TMDB 리뷰): Xenova/twitter-roberta-base-sentiment-latest (긍정/중립/부정 3분류, CC BY 4.0)
// - 모델은 처음 쓸 때 Hugging Face 에서 받아 캐시 (Vercel 은 /tmp). 이후 같은 서버 인스턴스에서는 바로 사용
// - 모델을 못 쓰면 단건은 키워드 분석으로 대체, 일괄 분석은 null (리포트가 503 으로 안내)

import type { PreTrainedModel, PreTrainedTokenizer, Tensor } from "@huggingface/transformers";

export interface SentimentResult {
  sentiment: "긍정" | "부정" | "보통";
  sClass: "pos" | "neg" | "neu";
  score: number;
  method: string;
}

const LABELS = { pos: "긍정", neg: "부정", neu: "보통" } as const;
type SClass = keyof typeof LABELS;

const MODEL_KO = process.env.SENTIMENT_MODEL_KO; // 예: 아이디/cinelog-nsmc-onnx (Hugging Face 저장소)
const MODEL_EN = process.env.SENTIMENT_MODEL_EN || "Xenova/twitter-roberta-base-sentiment-latest";
// 한국어 모델 확신도가 이 값보다 낮으면 '애매함' → 보통 (2분류 모델이라 '보통'을 직접 내지 못함)
const CONFIDENCE_THRESHOLD = Number(process.env.SENTIMENT_CONFIDENCE_THRESHOLD || 0.8);
// 리포트용 일괄 분석은 리뷰 앞부분만 사용 (감성은 대부분 앞부분에서 드러남, 연산량 절약)
const BATCH_MAX_CHARS = 1000;
const BATCH_SIZE = 8;
const MAX_TOKENS = 512; // 두 모델(BERT·RoBERTa)이 한 번에 읽을 수 있는 최대 토큰 수

// ── 모델 불러오기 (인스턴스당 한 번) ────────────────────────────────

interface Classifier {
  tokenizer: PreTrainedTokenizer;
  model: PreTrainedModel;
  id2label: Record<string, string>;
}

const globalForModels = globalThis as unknown as { sentimentModels?: Map<string, Promise<Classifier>> };
const models = (globalForModels.sentimentModels ??= new Map());

async function loadModel(id: string): Promise<Classifier> {
  let p = models.get(id);
  if (!p) {
    p = (async () => {
      const { AutoTokenizer, AutoModelForSequenceClassification, env } = await import("@huggingface/transformers");
      // Vercel 은 /tmp 만 쓸 수 있음. 로컬은 기본 캐시(node_modules/.cache)
      if (process.env.VERCEL) env.cacheDir = "/tmp/transformers-cache";
      // 로컬에서 변환한 모델 폴더를 바로 쓰고 싶을 때 (SENTIMENT_LOCAL_MODEL_DIR/<모델 id>)
      if (process.env.SENTIMENT_LOCAL_MODEL_DIR) env.localModelPath = process.env.SENTIMENT_LOCAL_MODEL_DIR;
      const [tokenizer, model] = await Promise.all([
        AutoTokenizer.from_pretrained(id),
        AutoModelForSequenceClassification.from_pretrained(id, { dtype: "q8" }), // onnx/model_quantized.onnx
      ]);
      const { id2label } = model.config as unknown as { id2label: Record<string, string> };
      return { tokenizer, model, id2label };
    })();
    p.catch(() => models.delete(id)); // 실패하면 다음 요청에서 다시 시도
    models.set(id, p);
  }
  return p;
}

const loadKo = () => {
  if (!MODEL_KO) throw new Error("SENTIMENT_MODEL_KO 가 설정되지 않았습니다");
  return loadModel(MODEL_KO);
};
const loadEn = () => loadModel(MODEL_EN);

// ── 공통 규칙 ───────────────────────────────────────────────────

// 모델마다 라벨 이름이 달라서 통일 (LABEL_1 / positive / 1 → pos)
function normalizeLabel(label: string): SClass {
  const l = label.toLowerCase();
  if (["label_1", "1", "positive", "pos"].includes(l)) return "pos";
  if (["label_0", "0", "negative", "neg"].includes(l)) return "neg";
  return "neu";
}

export function isKorean(text: string) {
  const hangul = [...text].filter((ch) => ch >= "가" && ch <= "힣").length;
  return hangul >= Math.max(5, text.length * 0.1);
}

// 한국어 모델 판정이 애매한지 — 확신도 + 별점으로 장단점이 섞인 리뷰를 '보통'으로 거름
function isAmbiguous(sClass: SClass, score: number, rating?: number) {
  if (score < CONFIDENCE_THRESHOLD) return true;
  if (!rating) return false;
  // 텍스트 판정과 별점이 정반대 (예: 부정 판정인데 별점 4~5)
  if ((sClass === "pos" && rating <= 2) || (sClass === "neg" && rating >= 4)) return true;
  // 별점 3점 + 아주 확실하진 않은 판정 → 장단점이 섞인 리뷰일 가능성
  return rating === 3 && score < 0.97;
}

const result = (sClass: SClass, score: number, method: string): SentimentResult => ({
  sentiment: LABELS[sClass],
  sClass,
  score: Math.round(score * 10000) / 10000,
  method,
});

// 여러 리뷰를 한 번에 분류 → 리뷰마다 가장 확률 높은 라벨과 그 확률
// 토크나이저에 최대 길이를 직접 넘겨 512 토큰에서 자름 (영어 RoBERTa 토크나이저는 최대 길이 설정이 비어 있어
// pipeline 을 그대로 쓰면 긴 리뷰가 모델 한도를 넘겨 실패함 — 원래 Python 서버의 max_length=512 와 같음)
async function classify(c: Classifier, texts: string[]): Promise<{ label: string; score: number }[]> {
  const inputs = c.tokenizer(texts, { padding: true, truncation: true, max_length: MAX_TOKENS });
  const { logits } = (await c.model(inputs)) as { logits: Tensor };
  const [rows, cols] = logits.dims;
  const data = logits.data as Float32Array;
  return Array.from({ length: rows }, (_, r) => {
    const row = data.subarray(r * cols, (r + 1) * cols);
    const max = Math.max(...row);
    const exp = Array.from(row, (v) => Math.exp(v - max)); // softmax
    const sum = exp.reduce((a, b) => a + b, 0);
    const best = exp.indexOf(Math.max(...exp));
    return { label: c.id2label[best] ?? String(best), score: exp[best] / sum };
  });
}

// ── 단건 분석 (리뷰 작성·수정) ─────────────────────────────────────

// rating(1~5, 선택)은 애매한 리뷰를 '보통'으로 판정할 때 보조 신호로 사용
export async function analyzeSentiment(text: string, rating?: number): Promise<SentimentResult> {
  // 별점 만점은 사용자가 직접 밝힌 확실한 호평 → 텍스트 분석과 상관없이 긍정
  // ("미쳤다.." 처럼 짧거나 중의적인 극찬을 모델이 보통·부정으로 오판하는 경우 방지)
  if (rating === 5) return result("pos", 1, "rating-5");

  try {
    if (isKorean(text) || !/[a-z]/i.test(text)) {
      const [r] = await classify(await loadKo(), [text]);
      const sClass = normalizeLabel(r.label);
      return isAmbiguous(sClass, r.score, rating)
        ? result("neu", r.score, "onnx-low-confidence")
        : result(sClass, r.score, "onnx");
    }
    const [r] = await classify(await loadEn(), [text]);
    return result(normalizeLabel(r.label), r.score, "onnx-en");
  } catch (e) {
    console.warn("[sentiment] 모델 분석 실패, 키워드 분석으로 대체:", e);
  }
  return { ...simpleFallback(text), method: "keyword-fallback" };
}

// 모델을 쓸 수 없을 때를 위한 초간단 키워드 기반 분석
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

// ── 일괄 분석 (작품 감성 리포트의 TMDB·Trakt 리뷰) ───────────────────

// 실패 시 null → 호출 측(리포트)이 안내
export async function analyzeSentimentBatch(texts: string[]): Promise<SentimentResult[] | null> {
  try {
    const cleaned = texts.map((t) => t.trim().slice(0, BATCH_MAX_CHARS) || "-");
    const results: SentimentResult[] = new Array(cleaned.length);
    // 길이순 정렬: 한 묶음 안의 패딩(가장 긴 리뷰에 맞춰 늘리는 부분)을 줄여 연산 절약
    const byLength = (idx: number[]) => idx.sort((a, b) => cleaned[a].length - cleaned[b].length);
    const ko = byLength(cleaned.map((_, i) => i).filter((i) => isKorean(cleaned[i])));
    const en = byLength(cleaned.map((_, i) => i).filter((i) => !isKorean(cleaned[i])));

    const run = async (idx: number[], model: Classifier, toResult: (r: { label: string; score: number }) => SentimentResult) => {
      for (let i = 0; i < idx.length; i += BATCH_SIZE) {
        const chunk = idx.slice(i, i + BATCH_SIZE);
        (await classify(model, chunk.map((j) => cleaned[j]))).forEach((r, k) => (results[chunk[k]] = toResult(r)));
      }
    };

    if (ko.length) {
      await run(ko, await loadKo(), (r) => {
        const sClass = normalizeLabel(r.label);
        return result(r.score < CONFIDENCE_THRESHOLD ? "neu" : sClass, r.score, "onnx");
      });
    }
    if (en.length) {
      await run(en, await loadEn(), (r) => result(normalizeLabel(r.label), r.score, "onnx-en"));
    }
    return results;
  } catch (e) {
    console.warn("[sentiment] 일괄 분석 실패:", e);
    return null;
  }
}
