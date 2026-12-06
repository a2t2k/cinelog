// 리뷰 작성·수정 때의 감성 분석 — 등록을 기다리게 하지 않도록
// 서버가 이미 모델을 들고 있으면(대부분) 바로 결과를 넣고, 서버가 막 켜져 모델을 받는 중이면
// '분석 중'으로 먼저 저장해 응답한 뒤 같은 서버에서 분석을 마저 끝내 저장 (after)
// 화면은 '분석 중' 리뷰를 GET /api/reviews/:id 로 잠깐씩 다시 불러와 결과로 바꿈

import { after } from "next/server";
import { analyzeSentiment } from "@/lib/sentiment";
import { getReview, updateReviewSentiment, type ReviewRow, type SentimentFields } from "@/lib/db";

// sentimentMethod 에 '분석 중'으로 바꾼 시각을 함께 저장 (수정 때도 다시 '분석 중'이 되므로 작성 시각으로는 판단 불가)
const pendingSentiment = (): SentimentFields => ({
  sentiment: "분석 중",
  senClass: "pending",
  sentimentScore: 0,
  sentimentMethod: `pending:${Date.now()}`,
});

// 이 시간 안에 끝나면 결과를 바로 응답에 담음 (모델이 올라와 있으면 0.1초 안팎)
const QUICK_MS = Number(process.env.SENTIMENT_QUICK_MS || 1500);
// 이보다 오래 '분석 중'이면 응답 뒤 분석이 중간에 끊긴 것으로 보고 다시 분석
const STALE_MS = 120_000; // 서버가 막 켜져 모델을 받는 시간(수십 초)보다 넉넉히

async function analyze(text: string, rating: number): Promise<SentimentFields> {
  const s = await analyzeSentiment(text, rating);
  return { sentiment: s.sentiment, senClass: s.sClass, sentimentScore: s.score, sentimentMethod: s.method };
}

/**
 * 감성 분석을 시작해 QUICK_MS 안에 끝나면 결과를, 아니면 '분석 중'을 돌려줌.
 * '분석 중'이면 리뷰를 저장한 뒤 finishLater(id) 를 불러 응답 후에 결과를 저장하게 함.
 */
export async function startSentiment(text: string, rating: number) {
  const task = analyze(text, rating);
  const quick = await Promise.race([task, new Promise<null>((r) => setTimeout(() => r(null), QUICK_MS))]);
  return {
    fields: quick ?? pendingSentiment(),
    finishLater: (id: number) => {
      if (quick) return;
      after(async () => {
        try {
          await updateReviewSentiment(id, await task, { text, rating });
        } catch (e) {
          console.warn("[sentiment] 응답 후 분석 저장 실패:", e);
        }
      });
    },
  };
}

// '분석 중'인 채로 오래 남은 리뷰(응답 뒤 분석이 끊긴 경우)를 다시 분석해 저장
export async function healStaleSentiment(review: ReviewRow): Promise<ReviewRow> {
  if (review.senClass !== "pending") return review;
  const since = Number(review.sentimentMethod.split(":")[1]) || 0;
  if (Date.now() - since < STALE_MS) return review;
  await updateReviewSentiment(review.id, await analyze(review.text, review.rating), review);
  return (await getReview(review.id)) ?? review;
}
