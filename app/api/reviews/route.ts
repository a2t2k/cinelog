// 리뷰 API (SQLite 저장)
// GET  /api/reviews          → 최신순 리뷰 목록
// POST /api/reviews  body: { movieId, movieTitle, moviePoster, moviePlatform, title, text, rating, spoiler }
//   → 서버에서 감성 분석 후 저장 (클라이언트가 감성 결과를 조작할 수 없도록)
//   → 응답의 editToken 은 작성자만 받는 수정·삭제용 토큰 (DB에는 해시만 저장, 다시 조회 불가)
// 수정·삭제는 /api/reviews/[id] 참고

import { NextRequest, NextResponse } from "next/server";
import { insertReview, listReviews } from "@/lib/db";
import { analyzeSentiment } from "@/lib/sentiment";
import { createEditToken } from "@/lib/reviewAuth";
import { parseReviewContent } from "@/lib/reviewInput";

export async function GET() {
  try {
    return NextResponse.json({ success: true, data: listReviews() });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const movieId = String(body.movieId ?? "");
    const movieTitle = String(body.movieTitle ?? "");

    if (!movieId || !movieTitle) {
      return NextResponse.json({ success: false, error: "작품을 선택해주세요" }, { status: 400 });
    }
    const parsed = parseReviewContent(body);
    if ("error" in parsed) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    }
    const { title, text, rating, spoiler } = parsed.value;

    const s = await analyzeSentiment(text, rating);
    const { token, hash } = createEditToken();

    const review = insertReview(
      {
        uuid: "UUID-" + Math.random().toString(36).substring(2, 6),
        movieId,
        movieTitle,
        moviePoster: String(body.moviePoster ?? ""),
        moviePlatform: String(body.moviePlatform ?? ""),
        title,
        text,
        rating,
        sentiment: s.sentiment,
        senClass: s.sClass,
        sentimentScore: s.score,
        sentimentMethod: s.method,
        spoiler,
      },
      hash
    );

    return NextResponse.json({ success: true, data: review, editToken: token }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}
