// 감성 분석 API (Next.js → FastAPI 프록시)
// 호출: fetch('/api/sentiment', { method:'POST', body: JSON.stringify({ text, rating }) })
// rating(1~5, 선택)은 애매한 리뷰를 '보통'으로 판정할 때 보조 신호로 사용

import { NextRequest, NextResponse } from "next/server";
import { analyzeSentiment } from "@/lib/sentiment";

export async function POST(req: NextRequest) {
  try {
    const { text, rating } = await req.json();

    if (!text || text.trim().length < 1) {
      return NextResponse.json(
        { success: false, error: "분석할 텍스트가 없습니다" },
        { status: 400 }
      );
    }

    const result = await analyzeSentiment(text, rating);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}
