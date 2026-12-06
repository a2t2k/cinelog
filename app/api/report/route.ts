// 작품 감성 리포트 API
// 호출 예: fetch('/api/report?id=299534&type=movie')
// TMDB 사용자 리뷰 + Trakt 코멘트 + CINELOG 자체 리뷰를 감성 분석해 긍정/중립/부정 분포, 종합 점수, 핵심 키워드, 요약 생성

import { NextRequest, NextResponse } from "next/server";
import { fetchTmdbReviews } from "@/lib/tmdb";
import { fetchTraktComments } from "@/lib/trakt";
import { getCachedSentiments, listReviewsByMovie, saveCachedSentiments } from "@/lib/db";
import { analyzeSentimentBatch } from "@/lib/sentiment";
import { extractKeywords, KeywordStat } from "@/lib/keywords";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const mediaType = (req.nextUrl.searchParams.get("type") || "movie") as "movie" | "tv";

  if (!id) {
    return NextResponse.json({ success: false, error: "id가 필요합니다" }, { status: 400 });
  }

  try {
    // 1) 외부 리뷰: TMDB 리뷰(최대 60개) + Trakt 코멘트(최대 200개) — 캐시에 없는 것만 분석
    const [{ reviews: tmdbReviews, total: tmdbTotal }, { comments: traktComments, total: traktTotal }] = await Promise.all([
      fetchTmdbReviews(id, mediaType),
      fetchTraktComments(id, mediaType),
    ]);
    const external: ExternalReview[] = [
      ...tmdbReviews.map((r) => ({ id: r.id, content: r.content })),
      ...traktComments.map((c) => ({ id: c.id, content: c.content })),
    ];
    const cached = await getCachedSentiments(external.map((r) => r.id));
    const uncached = external.filter((r) => !cached.has(r.id));

    if (uncached.length > 0) {
      const ok = await analyzeOnce(`${mediaType}-${id}`, uncached);
      if (!ok) {
        return NextResponse.json(
          { success: false, error: "감성 분석 모델을 불러오지 못했어요. 잠시 후 다시 시도해주세요." },
          { status: 503 }
        );
      }
      (await getCachedSentiments(uncached.map((r) => r.id))).forEach((v, k) => cached.set(k, v));
    }

    // 2) CINELOG 자체 리뷰 (작성 시 이미 분석됨)
    // '분석 중'(아직 결과 없음)인 리뷰는 빼고 집계
    const ownReviews = (await listReviewsByMovie(id)).filter((r) => r.senClass !== "pending");

    const items = [
      ...external.map((r) => ({ text: r.content, sClass: cached.get(r.id)!.senClass })),
      ...ownReviews.map((r) => ({ text: `${r.title} ${r.text}`, sClass: r.senClass })),
    ];

    const counts = { pos: 0, neu: 0, neg: 0 };
    items.forEach((it) => counts[it.sClass as keyof typeof counts]++);
    const total = items.length;

    if (total === 0) {
      return NextResponse.json({ success: true, data: { total: 0 } });
    }

    const pct = (n: number) => Math.round((n / total) * 100);
    const posPct = pct(counts.pos);
    const negPct = pct(counts.neg);
    const neuPct = 100 - posPct - negPct;
    // 종합 점수: 긍정 1점, 중립 0.5점, 부정 0점의 평균 (0~100)
    const score = Math.round(((counts.pos + counts.neu * 0.5) / total) * 100);
    const keywords = extractKeywords(items);

    return NextResponse.json({
      success: true,
      data: {
        total,
        tmdbCount: tmdbReviews.length,
        tmdbTotal,
        traktCount: traktComments.length,
        traktTotal,
        ownCount: ownReviews.length,
        score,
        verdict: verdictOf(score),
        distribution: { pos: posPct, neu: neuPct, neg: negPct },
        counts,
        keywords,
        summary: summarize(posPct, negPct, keywords),
      },
    });
  } catch (error) {
    console.error("[/api/report] 에러:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}

// 같은 작품을 동시에 요청하면(미리 분석 + 클릭) 분석은 한 번만 하고 결과를 공유
const inflight = new Map<string, Promise<boolean>>();

interface ExternalReview {
  id: string;
  content: string;
}

function analyzeOnce(key: string, uncached: ExternalReview[]): Promise<boolean> {
  const running = inflight.get(key);
  if (running) return running;

  const job = (async () => {
    const results = await analyzeSentimentBatch(uncached.map((r) => r.content));
    if (!results) return false;
    await saveCachedSentiments(
      uncached.map((r, i) => ({ reviewId: r.id, senClass: results[i].sClass, score: results[i].score, method: results[i].method }))
    );
    return true;
  })().finally(() => inflight.delete(key));

  inflight.set(key, job);
  return job;
}

function verdictOf(score: number) {
  if (score >= 75) return "긍정 신호가 우세한 작품";
  if (score >= 55) return "대체로 호평이지만 호불호가 있는 작품";
  if (score >= 40) return "평가가 엇갈리는 작품";
  return "부정 신호가 우세한 작품";
}

// 분포 + 키워드별 호감도로 한 줄 요약 생성 (규칙 기반)
function summarize(posPct: number, negPct: number, keywords: KeywordStat[]) {
  const lead =
    posPct >= 70 ? `긍정 반응이 ${posPct}%로 압도적`
    : posPct >= 50 && posPct > negPct ? `긍정 반응이 ${posPct}%로 우세`
    : negPct >= 50 && negPct > posPct ? `부정 반응이 ${negPct}%로 우세`
    : `긍정 ${posPct}% · 부정 ${negPct}%로 평가가 엇갈림`;

  const mentioned = keywords.filter((k) => k.count >= 2);
  const best = [...mentioned].sort((a, b) => b.posRatio - a.posRatio)[0];
  const worst = [...mentioned].sort((a, b) => a.posRatio - b.posRatio)[0];

  const parts = [lead];
  if (best && best.posRatio >= 60) parts.push(`'${best.label}'에 대한 호평이 두드러짐`);
  if (worst && worst !== best && worst.posRatio < 50) parts.push(`'${worst.label}'${topicParticle(worst.label)} 아쉽다는 반응`);
  return parts.join(" — ");
}

// 받침 유무에 따라 은/는 선택
function topicParticle(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? "은" : "는";
}
