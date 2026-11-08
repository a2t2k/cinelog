// 검색 자동완성 API
// 호출 예: fetch('/api/autocomplete?q=오')

import { NextRequest, NextResponse } from "next/server";
import { fetchAutocomplete, toAppMovie } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q") || "";

  if (!query.trim() || query.length < 1) {
    return NextResponse.json({ success: true, data: [] });
  }

  try {
    const results = await fetchAutocomplete(query);
    const movies = results.map((m) => toAppMovie(m));

    return NextResponse.json({
      success: true,
      query,
      count: movies.length,
      data: movies,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}
