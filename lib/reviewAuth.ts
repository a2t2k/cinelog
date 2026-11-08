// 익명 리뷰 작성자 확인 (서버 전용)
// 리뷰 등록 시 무작위 수정 토큰을 발급해 작성자 브라우저에만 돌려주고, DB에는 해시만 저장
// 수정·삭제 요청은 X-Edit-Token 헤더의 토큰이 해시와 일치할 때만 허용

import crypto from "crypto";
import { NextRequest } from "next/server";
import { getReviewOwnerHash } from "@/lib/db";

export const EDIT_TOKEN_HEADER = "x-edit-token";

export function createEditToken() {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** 요청이 해당 리뷰 작성자의 것인지 확인 → "ok" | "not_found" | "forbidden" */
export function checkReviewOwner(req: NextRequest, reviewId: number): "ok" | "not_found" | "forbidden" {
  const stored = getReviewOwnerHash(reviewId);
  if (stored === undefined) return "not_found";

  const token = req.headers.get(EDIT_TOKEN_HEADER);
  if (!stored || !token) return "forbidden";

  // 해시끼리 상수 시간 비교 (타이밍으로 토큰을 추측할 수 없도록)
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? "ok" : "forbidden";
}
