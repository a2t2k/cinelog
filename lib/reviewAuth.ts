// 익명 리뷰 작성자 확인 (서버 전용)
// 리뷰 등록 시 무작위 수정 토큰을 발급해 작성자 브라우저에만 돌려주고, DB에는 해시만 저장
// 수정·삭제 요청은 X-Edit-Token 헤더의 토큰이 해시와 일치할 때만 허용

import crypto from "crypto";
import { NextRequest } from "next/server";
import { getReviewOwnerHash } from "@/lib/db";

export const EDIT_TOKEN_HEADER = "x-edit-token";

// 같은 작품에 리뷰를 다시 쓰려면 기다려야 하는 시간 (도배 방지). 수정·삭제에는 적용 안 됨
export const REVIEW_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * 도배 방지용 작성자 식별 키 (로그인이 없으므로 IP 기준, 원본 IP는 저장하지 않고 해시만 사용)
 * Next 서버는 x-forwarded-for 가 없으면 접속한 소켓 주소로 채워줌.
 * 앞단 프록시(nginx 등)는 실제 IP를 마지막에 덧붙이므로 마지막 값을 사용.
 * ※ 프록시 없이 직접 공개하면 클라이언트가 헤더를 위조할 수 있음 → 배포 시 프록시 뒤에 둘 것
 * ※ Cloudflare 뒤에 두면 위 헤더에는 Cloudflare 서버 IP 가 들어가므로 CLIENT_IP_HEADER=cf-connecting-ip 로 설정
 */
export function getAuthorKey(req: NextRequest): string {
  return crypto.createHash("sha256").update(`cinelog-author:${getClientIp(req) ?? "unknown"}`).digest("hex");
}

/** 요청한 클라이언트 IP (위 getAuthorKey 설명 참고). 알 수 없으면 undefined */
export function getClientIp(req: NextRequest): string | undefined {
  // 앞단 프록시가 넣어주는 실제 IP 헤더 (예: Cloudflare 의 cf-connecting-ip)
  // 그 프록시를 거쳐야만 들어올 수 있을 때만 설정할 것 — 아니면 누구나 헤더를 위조해 5분 제한을 피할 수 있음
  const trusted = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (trusted) {
    const ip = req.headers.get(trusted)?.split(",")[0].trim();
    if (ip) return ip;
  }
  const forwarded = req.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return req.headers.get("x-real-ip") || forwarded?.[forwarded.length - 1] || undefined;
}

export function createEditToken() {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** 요청이 해당 리뷰 작성자의 것인지 확인 → "ok" | "not_found" | "forbidden" */
export async function checkReviewOwner(req: NextRequest, reviewId: number): Promise<"ok" | "not_found" | "forbidden"> {
  const stored = await getReviewOwnerHash(reviewId);
  if (stored === undefined) return "not_found";

  const token = req.headers.get(EDIT_TOKEN_HEADER);
  if (!stored || !token) return "forbidden";

  // 해시끼리 상수 시간 비교 (타이밍으로 토큰을 추측할 수 없도록)
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? "ok" : "forbidden";
}
