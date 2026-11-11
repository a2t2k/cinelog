// 개봉 예정 달력 API — 해당 월에 한국에서 공개되는 작품 (극장 개봉 영화 + OTT 영화·시리즈, 인기순)
// 호출 예: fetch('/api/upcoming?month=2026-12')  (month 생략 시 이번 달)
// 각 작품: kind("theater" | "ott"), platforms(OTT 플랫폼), releaseDate(한국 공개일), rerelease, season

import { NextRequest, NextResponse } from "next/server";
import { fetchMonthReleases } from "@/lib/releases";

export async function GET(req: NextRequest) {
  const now = new Date();
  const param = req.nextUrl.searchParams.get("month") || `${now.getFullYear()}-${now.getMonth() + 1}`;
  const match = /^(\d{4})-(\d{1,2})$/.exec(param);
  const year = match ? Number(match[1]) : NaN;
  const month = match ? Number(match[2]) : NaN;

  if (!match || month < 1 || month > 12 || year < 1900 || year > 2100) {
    return NextResponse.json({ success: false, error: "month 는 YYYY-MM 형식이어야 합니다" }, { status: 400 });
  }

  try {
    const releases = await fetchMonthReleases(year, month);
    return NextResponse.json({ success: true, year, month, count: releases.length, data: releases });
  } catch (error) {
    console.error("[/api/upcoming] 에러:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "알 수 없는 에러" },
      { status: 500 }
    );
  }
}
