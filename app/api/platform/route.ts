// 특정 플랫폼의 인기 작품 가져오기
// 호출 예: fetch('/api/platform?name=Netflix&page=2')

import { NextRequest, NextResponse } from "next/server";
import { fetchByPlatform, toAppMovie } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const platform = req.nextUrl.searchParams.get("name");
  const page = Math.max(1, parseInt(req.nextUrl.searchParams.get("page") || "1", 10) || 1);

  if (!platform) {
    return NextResponse.json(
      { success: false, error: "플랫폼 이름이 필요합니다" },
      { status: 400 }
    );
  }

  try {
    const { items, hasMore } = await fetchByPlatform(platform, page);
    const movies = items.map((m) => toAppMovie(m, platform));

    return NextResponse.json({
      success: true,
      platform,
      page,
      count: movies.length,
      hasMore,
      data: movies,
    });
  } catch (error) {
    console.error("[/api/platform] 에러:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "알 수 없는 에러",
      },
      { status: 500 }
    );
  }
}
