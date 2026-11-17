// CINELOG 로고 — 심볼(말풍선 안 재생 버튼 = 영상 + 리뷰) + 워드마크(CINE 흰색 / LOG 금색 그라데이션)
// 같은 심볼을 브라우저 탭 아이콘(app/icon.svg)으로도 사용

import { useId } from "react";

export function LogoMark({ size = 28 }: { size?: number }) {
  const id = useId(); // 한 페이지에 여러 번 그려도 그라데이션 id 가 겹치지 않도록
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6dc8c" />
          <stop offset="0.5" stopColor="#d4af37" />
          <stop offset="1" stopColor="#a8781f" />
        </linearGradient>
      </defs>
      {/* 말풍선 */}
      <path
        d="M10 4h12a7 7 0 0 1 7 7v6a7 7 0 0 1-7 7h-7l-5.4 4.4a.6.6 0 0 1-1-.47V23.7A7 7 0 0 1 3 17v-6a7 7 0 0 1 7-7z"
        fill={`url(#${id})`}
      />
      {/* 재생 버튼 */}
      <path d="M13.6 10.1v7.8a.8.8 0 0 0 1.2.68l6.4-3.9a.8.8 0 0 0 0-1.36l-6.4-3.9a.8.8 0 0 0-1.2.68z" fill="#0b0b0c" />
    </svg>
  );
}

export default function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="transition-[filter] duration-300 group-hover:drop-shadow-[0_0_8px_rgba(212,175,55,0.55)]">
        <LogoMark />
      </span>
      <span className="text-[1.15rem] font-extrabold tracking-[0.08em] leading-none">
        <span style={{ color: "var(--txt)" }}>CINE</span>
        <span className="text-gold-gradient">LOG</span>
      </span>
    </span>
  );
}
