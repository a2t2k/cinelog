// 리뷰 조회·수정·삭제 API — 수정·삭제는 작성자 본인만 가능 (헤더 X-Edit-Token: 작성 시 받은 수정 토큰)
// GET    /api/reviews/:id  → 리뷰 하나 ('분석 중' 리뷰의 감성 결과를 화면이 다시 확인할 때 사용)
// PATCH  /api/reviews/:id  body: { title, text, rating, spoiler } → 감성 분석을 다시 해서 저장
// DELETE /api/reviews/:id  → 삭제하면 그 작품의 5분 작성 대기도 풀림 (바로 다시 작성 가능)

import { NextRequest, NextResponse } from "next/server";
import { deleteReview, getReview, releaseReviewSlot, updateReview } from "@/lib/db";
import { healStaleSentiment, startSentiment } from "@/lib/reviewSentiment";
import { checkReviewOwner, getAuthorKey } from "@/lib/reviewAuth";
import { parseReviewContent } from "@/lib/reviewInput";

type Ctx = { params: Promise<{ id: string }> };

// 작성자가 아니면 에러 응답, 맞으면 리뷰 id 반환
async function authorize(req: NextRequest, ctx: Ctx): Promise<number | NextResponse> {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ success: false, error: "잘못된 리뷰 id 입니다" }, { status: 400 });
  }
  const owner = await checkReviewOwner(req, id);
  if (owner === "not_found") {
    return NextResponse.json({ success: false, error: "리뷰를 찾을 수 없습니다" }, { status: 404 });
  }
  if (owner === "forbidden") {
    return NextResponse.json({ success: false, error: "본인이 작성한 리뷰만 수정·삭제할 수 있습니다" }, { status: 403 });
  }
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const id = Number((await ctx.params).id);
    const review = Number.isInteger(id) && id > 0 ? await getReview(id) : null;
    if (!review) {
      return NextResponse.json({ success: false, error: "리뷰를 찾을 수 없습니다" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: await healStaleSentiment(review) });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const id = await authorize(req, ctx);
    if (id instanceof NextResponse) return id;

    const parsed = parseReviewContent(await req.json());
    if ("error" in parsed) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    }
    const content = parsed.value;

    const s = await startSentiment(content.text, content.rating);
    const review = await updateReview(id, { ...content, ...s.fields });
    s.finishLater(id);
    return NextResponse.json({ success: true, data: review });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const id = await authorize(req, ctx);
    if (id instanceof NextResponse) return id;

    const review = await getReview(id);
    await deleteReview(id);
    // 자기 리뷰를 지웠으면 그 작품의 5분 대기를 풀어 바로 다시 쓸 수 있게 (요청한 작성자 본인의 대기만 해제)
    if (review) await releaseReviewSlot(getAuthorKey(req), review.movieId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "에러" },
      { status: 500 }
    );
  }
}
