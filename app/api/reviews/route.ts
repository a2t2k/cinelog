// 리뷰 API (SQLite 저장)
// GET  /api/reviews          → 최신순 리뷰 목록
// POST /api/reviews  body: { movieId, movieTitle, moviePoster, moviePlatform, title, text, rating, spoiler, captchaToken }
//   → captchaToken(Cloudflare Turnstile) 확인 실패 시 403
//   → 서버에서 감성 분석 후 저장 (클라이언트가 감성 결과를 조작할 수 없도록)
//     분석이 늦어지면 '분석 중'(senClass: pending)으로 먼저 저장하고 응답 뒤에 결과를 채움 (lib/reviewSentiment)
//   → 응답의 editToken 은 작성자만 받는 수정·삭제용 토큰 (DB에는 해시만 저장, 다시 조회 불가)
//   → 같은 작성자(IP)가 같은 작품에 5분 안에 다시 쓰면 429 + retryAfter(초). 수정·삭제는 제한 없음
// 수정·삭제는 /api/reviews/[id] 참고

import { NextRequest, NextResponse } from "next/server";
import { insertReview, listReviews, releaseReviewSlot, reserveReviewSlot } from "@/lib/db";
import { startSentiment } from "@/lib/reviewSentiment";
import { createEditToken, getAuthorKey, getClientIp, REVIEW_COOLDOWN_MS } from "@/lib/reviewAuth";
import { parseReviewContent } from "@/lib/reviewInput";
import { verifyTurnstile } from "@/lib/turnstile";

export async function GET() {
  try {
    return NextResponse.json({ success: true, data: await listReviews() });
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

    // 봇 방지: Cloudflare Turnstile 토큰 확인 (5분 제한 예약·감성 분석보다 먼저 → 봇 요청은 비용 없이 거절)
    const captchaError = await verifyTurnstile(body.captchaToken, getClientIp(req));
    if (captchaError) {
      return NextResponse.json({ success: false, error: captchaError, captchaFailed: true }, { status: 403 });
    }

    // 도배 방지: 같은 작성자가 같은 작품에 REVIEW_COOLDOWN_MS 안에 다시 쓰면 거절
    // (감성 분석 전에 자리를 먼저 예약해 동시에 여러 번 보내도 하나만 통과)
    const authorKey = getAuthorKey(req);
    const waitMs = await reserveReviewSlot(authorKey, movieId, REVIEW_COOLDOWN_MS);
    if (waitMs > 0) {
      const retryAfter = Math.ceil(waitMs / 1000);
      return NextResponse.json(
        {
          success: false,
          error: `도배 방지를 위해 ${REVIEW_COOLDOWN_MS / 60000}분 뒤 작성 가능합니다. 단, 수정 및 삭제는 가능합니다. (${formatWait(retryAfter)} 남음)`,
          retryAfter,
        },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    let review;
    let token;
    try {
      const s = await startSentiment(text, rating);
      const edit = createEditToken();
      token = edit.token;

      review = await insertReview(
        {
          uuid: "UUID-" + Math.random().toString(36).substring(2, 6),
          movieId,
          movieTitle,
          moviePoster: String(body.moviePoster ?? ""),
          moviePlatform: String(body.moviePlatform ?? ""),
          title,
          text,
          rating,
          ...s.fields,
          spoiler,
        },
        edit.hash
      );
      s.finishLater(review.id);
    } catch (error) {
      // 저장 실패 → 예약을 풀어 바로 다시 시도할 수 있게
      await releaseReviewSlot(authorKey, movieId);
      throw error;
    }

    return NextResponse.json({ success: true, data: review, editToken: token }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}

// 남은 시간(초) → "3분 20초" / "40초"
function formatWait(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}분${s > 0 ? ` ${s}초` : ""}` : `${s}초`;
}
