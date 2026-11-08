"use client";

const LINKS = [
  { id: "trending", label: "인기" },
  { id: "genres", label: "장르" },
  { id: "toprated", label: "TOP 10" },
  { id: "reviews", label: "리뷰" },
];

export default function Navbar() {
  const goTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-[100] backdrop-blur-md"
      style={{ background: "rgba(11,11,12,0.85)", borderBottom: "1px solid var(--border)" }}
    >
      <div className="container-x flex items-center justify-between h-16">
        <button
          className="text-[1.1rem] font-bold tracking-[0.18em] cursor-pointer"
          style={{ color: "var(--gold)" }}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          CINELOG
        </button>

        <ul className="hidden md:flex gap-8 list-none">
          {LINKS.map((l) => (
            <li key={l.id}>
              <button onClick={() => goTo(l.id)} className="link-muted text-sm font-medium" style={{ color: "var(--txt2)" }}>
                {l.label}
              </button>
            </li>
          ))}
        </ul>

        <button onClick={() => goTo("write")} className="btn btn-primary" style={{ height: 36, padding: "0 14px" }}>
          리뷰 쓰기
        </button>
      </div>
    </nav>
  );
}
