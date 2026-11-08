// 내가 쓴 리뷰의 수정 토큰 보관 (브라우저 localStorage)
// 토큰이 있는 리뷰만 수정·삭제 버튼이 보이고, 서버도 이 토큰으로 작성자를 확인함
// 브라우저 데이터를 지우거나 다른 기기에서는 수정·삭제할 수 없음

const KEY = "cinelog-edit-tokens";

export function loadEditTokens(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

function save(tokens: Record<string, string>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(tokens));
  } catch {
    // 시크릿 모드 등 저장 불가 → 이번 세션 동안만 메모리에서 유지
  }
}

export function saveEditToken(reviewId: string, token: string): Record<string, string> {
  const tokens = { ...loadEditTokens(), [reviewId]: token };
  save(tokens);
  return tokens;
}

export function removeEditToken(reviewId: string): Record<string, string> {
  const tokens = loadEditTokens();
  delete tokens[reviewId];
  save(tokens);
  return tokens;
}
