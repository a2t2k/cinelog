// 특정 장르의 인기 작품 가져오기
// 호출 예: fetch('/api/genre?key=action')

import { NextRequest, NextResponse } from "next/server";
import { fetchByGenre, toAppMovie } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const genreKey = req.nextUrl.searchParams.get("key");

  if (!genreKey) {
    return NextResponse.json(
      { success: false, error: "장르 키가 필요합니다" },
      { status: 400 }
    );
  }

  try {
    const tmdbMovies = await fetchByGenre(genreKey);
    const movies = tmdbMovies.map((m) => toAppMovie(m));

    return NextResponse.json({
      success: true,
      genre: genreKey,
      count: movies.length,
      data: movies,
    });
  } catch (error) {
    console.error("[/api/genre] 에러:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "알 수 없는 에러",
      },
      { status: 500 }
    );
  }
}
