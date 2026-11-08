// 작품 상세 정보 API
// 호출 예: fetch('/api/detail?id=93405&type=tv')

import { NextRequest, NextResponse } from "next/server";
import { fetchDetailWithCast } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const mediaType = (req.nextUrl.searchParams.get("type") || "movie") as "movie" | "tv";

  if (!id) {
    return NextResponse.json(
      { success: false, error: "id가 필요합니다" },
      { status: 400 }
    );
  }

  try {
    const detail = await fetchDetailWithCast(id, mediaType);
    return NextResponse.json({ success: true, data: detail });
  } catch (error) {
    console.error("[/api/detail] 에러:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}
