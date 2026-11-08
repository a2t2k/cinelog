// 인기 작품 목록을 가져오는 API (페이지네이션 지원)
// 호출 방법: fetch('/api/popular?page=2')

import { NextRequest, NextResponse } from "next/server";
import { fetchPopular, toAppMovie } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const page = parseInt(req.nextUrl.searchParams.get("page") || "1", 10);

  try {
    const tmdbMovies = await fetchPopular(page);
    const movies = tmdbMovies.map((m) => toAppMovie(m));

    return NextResponse.json({
      success: true,
      page,
      count: movies.length,
      hasMore: movies.length >= 30, // 30개 미만이면 더 이상 없음
      data: movies,
    });
  } catch (error) {
    console.error("[/api/popular] 에러:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "알 수 없는 에러",
      },
      { status: 500 }
    );
  }
}
