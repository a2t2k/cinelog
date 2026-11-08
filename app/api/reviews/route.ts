// 리뷰 API (SQLite 저장)
// GET  /api/reviews          → 최신순 리뷰 목록
// POST /api/reviews  body: { movieId, movieTitle, moviePoster, moviePlatform, title, text, rating, spoiler }
//   → 서버에서 감성 분석 후 저장 (클라이언트가 감성 결과를 조작할 수 없도록)

import { NextRequest, NextResponse } from "next/server";
import { insertReview, listReviews } from "@/lib/db";
import { analyzeSentiment } from "@/lib/sentiment";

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
    const title = String(body.title ?? "").trim();
    const text = String(body.text ?? "").trim();
    const rating = Number(body.rating);
    const movieId = String(body.movieId ?? "");
    const movieTitle = String(body.movieTitle ?? "");

    if (!movieId || !movieTitle || !title || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ success: false, error: "작품, 제목, 별점(1~5)을 입력해주세요" }, { status: 400 });
    }
    if (text.length < 10 || text.length > 500) {
      return NextResponse.json({ success: false, error: "감상은 10~500자로 작성해주세요" }, { status: 400 });
    }

    const s = await analyzeSentiment(text, rating);

    const review = insertReview({
      uuid: "UUID-" + Math.random().toString(36).substring(2, 6),
      movieId,
      movieTitle,
      moviePoster: String(body.moviePoster ?? ""),
      moviePlatform: String(body.moviePlatform ?? ""),
      title: title.slice(0, 100),
      text,
      rating,
      sentiment: s.sentiment,
      senClass: s.sClass,
      sentimentScore: s.score,
      sentimentMethod: s.method,
      spoiler: Boolean(body.spoiler),
    });

    return NextResponse.json({ success: true, data: review }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}
