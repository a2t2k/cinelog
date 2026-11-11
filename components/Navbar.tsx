"use client";

const LINKS = [
  { id: "trending", label: "인기" },
  { id: "genres", label: "장르" },
  { id: "toprated", label: "TOP 10" },
  { id: "reviews", label: "리뷰" },
];

// 개봉 예정 달력 열기 — 달력은 홈 화면(page.tsx)이 이 이벤트를 받아 띄움 (작품 상세 모달과 연결하기 위해)
export const OPEN_RELEASE_CALENDAR = "cinelog:open-release-calendar";

export default function Navbar() {
  const goTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-[100] backdrop-blur-md"
      style={{ background: "rgba(11,11,12,0.85)", borderBottom: "1px solid var(--border)" }}
    >
      <div className="container-x relative flex items-center justify-between h-16">
        <button
          className="text-[1.1rem] font-bold tracking-[0.18em] cursor-pointer"
          style={{ color: "var(--gold)" }}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          CINELOG
        </button>

        {/* 메뉴는 내비게이션 가운데에 고정 */}
        <ul className="hidden md:flex gap-8 list-none absolute left-1/2 -translate-x-1/2">
          {LINKS.map((l) => (
            <li key={l.id}>
              <button onClick={() => goTo(l.id)} className="link-muted text-sm font-medium" style={{ color: "var(--txt2)" }}>
                {l.label}
              </button>
            </li>
          ))}
          <li>
            <button
              onClick={() => window.dispatchEvent(new Event(OPEN_RELEASE_CALENDAR))}
              className="link-muted text-sm font-medium"
              style={{ color: "var(--txt2)" }}
            >
              개봉 예정
            </button>
          </li>
        </ul>

        {/* 좁은 화면에서는 위 메뉴가 숨겨지므로 리뷰·개봉 예정만 따로 노출 (넓은 화면은 메뉴에 이미 있음) */}
        <div className="flex items-center gap-2 md:hidden">
          <button onClick={() => goTo("reviews")} className="btn btn-ghost" style={{ height: 36, padding: "0 12px" }}>
            리뷰
          </button>
          <button
            onClick={() => window.dispatchEvent(new Event(OPEN_RELEASE_CALENDAR))}
            className="btn btn-ghost"
            style={{ height: 36, padding: "0 12px" }}
          >
            개봉 예정
          </button>
        </div>
      </div>
    </nav>
  );
}
