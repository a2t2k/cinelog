// 메인 상단(히어로) 배경 — 인기작 포스터가 비스듬한 3줄로 천천히 흘러가는 포스터 벽
// 왼쪽(글자 영역)과 아래쪽은 배경색으로 서서히 덮어 글자가 잘 읽히게 하고, 제목 뒤에 은은한 금색 조명
// 움직임 줄이기 설정을 켠 사용자에게는 멈춘 상태로 보여줌 (globals.css 의 .poster-row)

import Image from "next/image";

const ROWS = 3;
const PER_ROW = 8;

export default function HeroBackdrop({ posters }: { posters: string[] }) {
  // 작은 포스터면 충분하므로 w500 → w185 로 가볍게
  const list = posters.filter(Boolean).map((p) => p.replace("/w500/", "/w185/"));
  const rows = Array.from({ length: ROWS }, (_, r) => {
    const row = list.slice(r * PER_ROW, (r + 1) * PER_ROW);
    return row.length >= 4 ? row : [];
  });

  return (
    <div className="absolute inset-x-0 -top-16 bottom-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      {/* 포스터 벽 (오른쪽에 무게, 살짝 기울임) */}
      <div className="absolute -right-24 -top-10 w-[150%] sm:w-[85%] flex flex-col gap-3 opacity-[0.38]" style={{ transform: "rotate(-7deg)" }}>
        {rows.map((row, r) => (
          <div key={r} className="flex overflow-hidden">
            {/* 같은 줄을 두 번 이어 붙여 끊김 없이 흐르게 (절반만큼 이동하면 처음과 같은 모습) */}
            <div className={`poster-row flex gap-3 shrink-0 ${r % 2 ? "poster-row-reverse" : ""}`} style={{ animationDuration: `${90 + r * 25}s` }}>
              {[...row, ...row].map((src, i) => (
                <div key={i} className="relative w-[96px] h-[144px] sm:w-[120px] sm:h-[180px] rounded-md overflow-hidden flex-shrink-0" style={{ background: "var(--card)" }}>
                  <Image src={src} alt="" fill sizes="120px" className="object-cover" unoptimized />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* 글자 쪽(왼쪽)·위·아래를 배경색으로 덮어 자연스럽게 녹아들게 */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            "linear-gradient(90deg, var(--bg) 0%, rgba(11,11,12,0.92) 30%, rgba(11,11,12,0.55) 60%, rgba(11,11,12,0.35) 100%)",
            "linear-gradient(180deg, rgba(11,11,12,0.6) 0%, transparent 25%, transparent 60%, var(--bg) 100%)",
          ].join(", "),
        }}
      />
      {/* 제목 뒤 금색 조명 */}
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse 50% 60% at 12% 45%, rgba(212,175,55,0.13), transparent 70%)" }}
      />
    </div>
  );
}
