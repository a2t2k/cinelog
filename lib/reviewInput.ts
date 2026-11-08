// 리뷰 작성·수정 요청 공통 검증 (서버 전용)

export interface ReviewContent {
  title: string;
  text: string;
  rating: number;
  spoiler: boolean;
}

/** 제목·감상·별점·스포일러 검증 → 성공 시 정리된 값, 실패 시 에러 메시지 */
export function parseReviewContent(body: Record<string, unknown>): { value: ReviewContent } | { error: string } {
  const title = String(body.title ?? "").trim();
  const text = String(body.text ?? "").trim();
  const rating = Number(body.rating);

  if (!title || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { error: "제목과 별점(1~5)을 입력해주세요" };
  }
  if (text.length < 10 || text.length > 500) {
    return { error: "감상은 10~500자로 작성해주세요" };
  }
  return { value: { title: title.slice(0, 100), text, rating, spoiler: Boolean(body.spoiler) } };
}
