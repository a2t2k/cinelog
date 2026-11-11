"use client";

// 리뷰 입력 항목 (제목·별점·감상·스포일러) — 리뷰 게시판, 작품 상세 모달, 리뷰 수정에서 공통 사용

import { StarIcon } from "@/components/icons";
import { findProfanity } from "@/lib/profanity";

export interface ReviewDraft {
  title: string;
  text: string;
  rating: number;
  spoiler: boolean;
}

export const EMPTY_DRAFT: ReviewDraft = { title: "", text: "", rating: 0, spoiler: false };

/** 등록 전 검사 → 문제 있으면 안내 문구, 없으면 null */
export function validateDraft(d: ReviewDraft): string | null {
  // 제목은 선택 사항
  if (!d.text.trim() || d.rating === 0) return "별점과 감상을 입력해주세요!";
  if (d.text.trim().length < 10) return "감상은 10자 이상 작성해주세요!";
  return null;
}

export default function ReviewFields({
  value,
  onChange,
  compact = false, // 리뷰 수정처럼 좁은 곳: 라벨 없이 작게
}: {
  value: ReviewDraft;
  onChange: (d: ReviewDraft) => void;
  compact?: boolean;
}) {
  const set = (patch: Partial<ReviewDraft>) => onChange({ ...value, ...patch });
  // 작성 중인 리뷰(제목+감상)의 욕설 개수 — 등록 전에 미리 안내
  const profanityCount = findProfanity(value.title).length + findProfanity(value.text).length;
  const gap = compact ? "mt-3" : "mt-5";

  return (
    <>
      <div>
        {!compact && (
          <label className="label">
            제목 <span className="font-normal" style={{ color: "var(--txt3)" }}>(선택 사항)</span>
          </label>
        )}
        <input
          type="text"
          value={value.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder={compact ? "제목 (선택 사항)" : "한 줄로 표현해보세요"}
          maxLength={100}
          className="field"
          aria-label="제목 (선택 사항)"
        />
      </div>

      <div className={gap}>
        {!compact && <label className="label">별점</label>}
        <div className="flex gap-1" role="radiogroup" aria-label="별점">
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => set({ rating: i })}
              className="cursor-pointer p-0.5"
              style={{ color: i <= value.rating ? "var(--gold)" : "var(--txt3)" }}
              role="radio"
              aria-checked={value.rating === i}
              aria-label={`${i}점`}
            >
              <StarIcon size={compact ? 20 : 24} filled={i <= value.rating} />
            </button>
          ))}
        </div>
      </div>

      <div className={gap}>
        {!compact && <label className="label">감상</label>}
        <textarea
          value={value.text}
          onChange={(e) => set({ text: e.target.value })}
          placeholder="10자 이상 자유롭게 작성해주세요"
          maxLength={500}
          className="field resize-y"
          style={{ minHeight: compact ? 100 : 120 }}
          aria-label="감상"
        />
        <div className="flex justify-between gap-3 text-xs mt-1.5" style={{ color: "var(--txt3)" }}>
          <span style={{ color: "var(--neg)" }} role="status">
            {profanityCount > 0 && `욕설·비속어 ${profanityCount}건이 감지되어 블러 처리된 채로 표시됩니다`}
          </span>
          <span className="tabular-nums flex-shrink-0">{value.text.length} / 500</span>
        </div>
      </div>

      <label className="flex items-center gap-2 mt-3 cursor-pointer select-none text-sm" style={{ color: "var(--txt2)" }}>
        <input
          type="checkbox"
          checked={value.spoiler}
          onChange={(e) => set({ spoiler: e.target.checked })}
          style={{ accentColor: "var(--gold)", width: 15, height: 15 }}
        />
        스포일러 포함
        {!compact && <span className="text-xs" style={{ color: "var(--txt3)" }}>(내용이 가려서 표시됩니다)</span>}
      </label>
    </>
  );
}
