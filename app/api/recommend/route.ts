// 감성 점수 기반 인기 추천 API
// 리뷰들의 감성 데이터를 받아 작품별 긍정 비율을 계산해 추천 순위 생성
// 호출: POST /api/recommend  body: { reviews: [...] }

import { NextRequest, NextResponse } from "next/server";

interface ReviewData {
  movieId: string;
  movieTitle: string;
  moviePoster: string;
  moviePlatform: string;
  sClass: string; // pos | neg | neu
  rating: number;
}

export async function POST(req: NextRequest) {
  try {
    const { reviews } = (await req.json()) as { reviews: ReviewData[] };

    if (!reviews || reviews.length === 0) {
      return NextResponse.json({ success: true, data: [] });
    }

    // 작품별로 리뷰 집계
    const movieMap = new Map<
      string,
      {
        movieId: string;
        movieTitle: string;
        moviePoster: string;
        moviePlatform: string;
        pos: number;
        neg: number;
        neu: number;
        ratingSum: number;
        count: number;
      }
    >();

    for (const r of reviews) {
      const existing = movieMap.get(r.movieId) || {
        movieId: r.movieId,
        movieTitle: r.movieTitle,
        moviePoster: r.moviePoster,
        moviePlatform: r.moviePlatform,
        pos: 0, neg: 0, neu: 0, ratingSum: 0, count: 0,
      };
      if (r.sClass === "pos") existing.pos++;
      else if (r.sClass === "neg") existing.neg++;
      else existing.neu++;
      existing.ratingSum += r.rating;
      existing.count++;
      movieMap.set(r.movieId, existing);
    }

    // 추천 점수 계산
    // 점수 = 긍정비율(0~1) × 0.7 + 평균별점(0~1로 정규화) × 0.3
    const ranked = Array.from(movieMap.values())
      .map((m) => {
        const posRatio = m.pos / m.count;
        const avgRating = m.ratingSum / m.count / 5; // 0~1 정규화
        const recommendScore = posRatio * 0.7 + avgRating * 0.3;
        return {
          movieId: m.movieId,
          movieTitle: m.movieTitle,
          moviePoster: m.moviePoster,
          moviePlatform: m.moviePlatform,
          posRatio: Math.round(posRatio * 100),
          avgRating: (m.ratingSum / m.count).toFixed(1),
          reviewCount: m.count,
          recommendScore: Math.round(recommendScore * 100),
        };
      })
      // 리뷰 1개 이상 + 추천점수 순 정렬
      .sort((a, b) => b.recommendScore - a.recommendScore)
      .slice(0, 10);

    return NextResponse.json({ success: true, data: ranked });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}
