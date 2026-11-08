// 작품 검색 API (실제 플랫폼 정보 포함)
// 호출 방법: fetch('/api/search?q=오징어')

import { NextRequest, NextResponse } from "next/server";
import { searchMulti, toAppMovie, fetchWatchProvider } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q") || "";

  if (!query.trim()) {
    return NextResponse.json({
      success: true,
      count: 0,
      data: [],
    });
  }

  try {
    const tmdbResults = await searchMulti(query);

    // 상위 12개에 대해서만 실제 플랫폼 정보 가져오기 (속도 위해)
    const topResults = tmdbResults.slice(0, 12);
    const restResults = tmdbResults.slice(12);

    const moviesWithPlatform = await Promise.all(
      topResults.map(async (m: any) => {
        const platform = await fetchWatchProvider(m.id, m.media_type);
        return toAppMovie(m, platform);
      })
    );

    const moviesWithoutPlatform = restResults.map((m) => toAppMovie(m));

    return NextResponse.json({
      success: true,
      query,
      count: moviesWithPlatform.length + moviesWithoutPlatform.length,
      data: [...moviesWithPlatform, ...moviesWithoutPlatform],
    });
  } catch (error) {
    console.error("[/api/search] 에러:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "알 수 없는 에러",
      },
      { status: 500 }
    );
  }
}
