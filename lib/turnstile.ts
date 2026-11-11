// Cloudflare Turnstile 봇 확인 (서버 전용)
// 클라이언트 위젯이 발급한 토큰을 Cloudflare 에 보내 사람인지 확인. 토큰은 1회용(재사용 시 실패)
// 키 발급: Cloudflare 대시보드 → Turnstile → 사이트 추가 → .env.local 의 TURNSTILE_SECRET_KEY / NEXT_PUBLIC_TURNSTILE_SITE_KEY

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// Cloudflare 공식 테스트 비밀키 (항상 통과) — 키를 설정하지 않은 개발 환경에서만 사용
const DEV_TEST_SECRET = "1x0000000000000000000000000000000AA";

function getSecret(): string | null {
  if (process.env.TURNSTILE_SECRET_KEY) return process.env.TURNSTILE_SECRET_KEY;
  // 배포 환경에서 키가 없으면 확인을 건너뛰지 않고 실패 처리 (봇이 그대로 통과하지 않도록)
  return process.env.NODE_ENV === "production" ? null : DEV_TEST_SECRET;
}

/** 토큰 확인 → 통과면 null, 실패면 사용자에게 보여줄 안내 문구 */
export async function verifyTurnstile(token: unknown, ip?: string): Promise<string | null> {
  if (typeof token !== "string" || !token) return "보안 확인을 완료한 뒤 다시 등록해주세요.";

  const secret = getSecret();
  if (!secret) {
    console.error("[turnstile] TURNSTILE_SECRET_KEY 가 설정되지 않았습니다");
    return "보안 확인 설정에 문제가 있어 리뷰를 등록할 수 없어요. 잠시 후 다시 시도해주세요.";
  }

  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(10000) });
    const data: { success: boolean; "error-codes"?: string[] } = await res.json();
    if (data.success) return null;
    console.warn("[turnstile] 확인 실패:", data["error-codes"]);
    return "보안 확인에 실패했어요. 새로고침 후 다시 시도해주세요.";
  } catch (e) {
    console.error("[turnstile] Cloudflare 확인 요청 실패:", e);
    return "보안 확인 서버에 연결할 수 없어요. 잠시 후 다시 시도해주세요.";
  }
}
