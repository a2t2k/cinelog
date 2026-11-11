"use client";

// 개봉 예정 달력 — 월별로 한국 극장 개봉작 + OTT 공개작을 날짜 칸에 표시하고, 날짜를 고르면 그날 작품 목록을 보여줌
// 작품마다 "극장 개봉" 또는 공개 플랫폼(Netflix 등)을 표시. 작품을 누르면 onSelect 로 상세 모달을 띄움 (달력은 뒤에 남아 있음)

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MonthRelease, ReleaseKind } from "@/lib/releases";
import { ChevronIcon, CloseIcon } from "@/components/icons";

export type ReleaseMovie = MonthRelease;

const FILTERS: { value: "all" | ReleaseKind; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "theater", label: "극장 개봉" },
  { value: "ott", label: "OTT" },
];

const MONTHS_AHEAD = 5; // 이번 달 포함 6개월까지 볼 수 있음
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

function todayParts() {
  const t = new Date();
  return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
}

export default function ReleaseCalendar({
  onClose,
  onSelect,
  paused = false, // 위에 상세 모달이 떠 있으면 ESC 를 상세 모달에 양보
}: {
  onClose: () => void;
  onSelect: (m: ReleaseMovie) => void;
  paused?: boolean;
}) {
  const today = todayParts();
  const todayKey = ymd(today.y, today.m, today.d);
  const [offset, setOffset] = useState(0); // 이번 달로부터 몇 달 뒤인지
  const first = new Date(today.y, today.m - 1 + offset, 1);
  const year = first.getFullYear();
  const month = first.getMonth() + 1;
  const monthKey = `${year}-${pad(month)}`;

  // 월별 결과 (앞뒤로 넘겨도 다시 요청하지 않도록 받아온 달은 보관)
  const [months, setMonths] = useState<Record<string, ReleaseMovie[] | { error: string }>>({});
  const loaded = months[monthKey];
  const movies = Array.isArray(loaded) ? loaded : null;
  const error = loaded && !Array.isArray(loaded) ? loaded.error : null;
  // 사용자가 고른 날짜 (다른 달로 넘어가면 무시되고 기본 날짜가 선택됨)
  const [picked, setPicked] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | ReleaseKind>("all");

  const requested = useRef(new Set<string>());
  useEffect(() => {
    if (requested.current.has(monthKey)) return;
    requested.current.add(monthKey);
    fetch(`/api/upcoming?month=${monthKey}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.success) throw new Error(data.error);
        setMonths((prev) => ({ ...prev, [monthKey]: data.data }));
      })
      .catch((e) => {
        requested.current.delete(monthKey); // 다시 열면 재시도
        setMonths((prev) => ({ ...prev, [monthKey]: { error: e instanceof Error ? e.message : "개봉 예정작을 불러오지 못했어요" } }));
      });
  }, [monthKey]);

  // 날짜별 묶음 (선택한 종류만, 인기순 유지)
  const count = (kind: "all" | ReleaseKind) => (movies ?? []).filter((m) => kind === "all" || m.kind === kind).length;
  const byDate = new Map<string, ReleaseMovie[]>();
  for (const m of movies ?? []) {
    if (filter !== "all" && m.kind !== filter) continue;
    byDate.set(m.releaseDate, [...(byDate.get(m.releaseDate) ?? []), m]);
  }

  // 선택된 날짜: 고른 날짜가 이 달에 개봉작이 있으면 그 날짜, 아니면 오늘 이후 첫 개봉일 (없으면 그 달 첫 개봉일)
  const releaseDates = [...byDate.keys()].sort();
  const selected =
    picked && byDate.has(picked) ? picked : (releaseDates.find((d) => d >= todayKey) ?? releaseDates[0] ?? null);

  // 달력 칸: 1일 앞의 빈칸 + 날짜들 + 마지막 주 빈칸
  const daysInMonth = new Date(year, month, 0).getDate();
  const lead = first.getDay();
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);

  const requestClose = useCallback(() => onClose(), [onClose]);
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && requestClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paused, requestClose]);

  const selectedMovies = selected ? byDate.get(selected) ?? [] : [];
  const selectedLabel = selected
    ? (() => {
        const [, m, d] = selected.split("-").map(Number);
        return `${m}월 ${d}일 (${WEEKDAYS[new Date(selected + "T00:00:00").getDay()]})`;
      })()
    : "";

  return (
    <div
      className="fixed inset-0 z-[250] flex items-center justify-center p-3 sm:p-6 animate-fade-in"
      style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(6px)" }}
      onClick={(e) => e.target === e.currentTarget && requestClose()}
      role="dialog"
      aria-modal="true"
      aria-label="개봉 예정 달력"
    >
      <div
        className="relative rounded-lg max-w-4xl w-full max-h-[92vh] overflow-y-auto px-4 py-5 sm:px-8 sm:py-7"
        style={{ background: "var(--bg2)", border: "1px solid var(--border2)" }}
      >
        {/* 헤더: 제목 + 월 이동 + 닫기 */}
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em]">개봉 예정</h2>
            <p className="text-xs mt-1" style={{ color: "var(--txt3)" }}>한국 극장 개봉 · OTT 공개 기준 · 출처 TMDB</p>
          </div>
          <button
            onClick={requestClose}
            className="w-9 h-9 rounded-md flex items-center justify-center cursor-pointer flex-shrink-0"
            style={{ color: "var(--txt2)" }}
            aria-label="닫기"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="flex items-center justify-center gap-4 mb-4">
          <button
            onClick={() => setOffset((o) => o - 1)}
            disabled={offset === 0}
            className="chip w-9 px-0 flex items-center justify-center"
            aria-label="이전 달"
          >
            <ChevronIcon direction="left" size={16} />
          </button>
          <div className="text-base font-semibold tabular-nums min-w-[120px] text-center">
            {year}년 {month}월
          </div>
          <button
            onClick={() => setOffset((o) => o + 1)}
            disabled={offset >= MONTHS_AHEAD}
            className="chip w-9 px-0 flex items-center justify-center"
            aria-label="다음 달"
          >
            <ChevronIcon size={16} />
          </button>
        </div>

        {/* 종류 필터 */}
        <div className="flex justify-center gap-2 mb-4">
          {FILTERS.map((f) => (
            <button key={f.value} onClick={() => setFilter(f.value)} className="chip" data-active={filter === f.value}>
              {f.label}
              {movies && <span className="ml-1.5 tabular-nums" style={{ color: "var(--txt3)" }}>{count(f.value)}</span>}
            </button>
          ))}
        </div>

        {/* 달력 */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {WEEKDAYS.map((w, i) => (
            <div
              key={w}
              className="text-center text-[0.7rem] font-semibold py-1.5"
              style={{ color: i === 0 ? "var(--neg)" : "var(--txt3)" }}
            >
              {w}
            </div>
          ))}
          {cells.map((day, i) => {
            if (day === null) return <div key={`e${i}`} />;
            const key = ymd(year, month, day);
            const list = byDate.get(key) ?? [];
            const isPast = key < todayKey;
            const isToday = key === todayKey;
            const isSelected = key === selected;
            const has = list.length > 0;
            return (
              <button
                key={key}
                onClick={() => has && setPicked(key)}
                disabled={!has}
                className="relative text-left rounded-md p-1.5 sm:p-2 min-h-[54px] sm:min-h-[84px] flex flex-col transition-colors disabled:cursor-default"
                style={{
                  background: isSelected ? "var(--gold-soft)" : has ? "var(--card)" : "transparent",
                  border: `1px solid ${isSelected ? "var(--border-gold)" : has ? "var(--border)" : "transparent"}`,
                  opacity: isPast ? 0.45 : 1,
                  cursor: has ? "pointer" : "default",
                }}
                aria-label={`${month}월 ${day}일${has ? `, 개봉작 ${list.length}편` : ""}`}
                aria-pressed={isSelected}
              >
                <span
                  className="text-xs tabular-nums font-medium inline-flex items-center justify-center w-6 h-6 rounded-full -ml-0.5 -mt-0.5"
                  style={{
                    color: isToday ? "var(--bg)" : isSelected ? "var(--gold)" : "var(--txt2)",
                    background: isToday ? "var(--gold)" : "transparent",
                  }}
                >
                  {day}
                </span>
                {has && (
                  <>
                    {/* 넓은 화면: 대표작 제목 + 편수 / 좁은 화면: 편수만 */}
                    <span className="hidden sm:block text-[0.72rem] leading-snug mt-1 line-clamp-2" style={{ color: "var(--txt)" }}>
                      {list[0].title}
                    </span>
                    <span className="mt-auto text-[0.68rem] font-semibold tabular-nums" style={{ color: "var(--gold)" }}>
                      {list.length}편
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* 선택한 날짜의 개봉작 */}
        <div className="mt-7">
          {error ? (
            <div className="surface px-5 py-4 text-sm" style={{ color: "var(--txt2)" }}>{error}</div>
          ) : movies === null ? (
            <div className="py-10 flex justify-center">
              <span className="inline-flex items-center gap-2 text-sm" style={{ color: "var(--txt2)" }}>
                <span className="spinner" /> 개봉 예정작을 불러오는 중
              </span>
            </div>
          ) : !selected ? (
            <div className="py-10 text-center text-sm" style={{ color: "var(--txt3)" }}>
              이 달에 등록된 {filter === "theater" ? "극장 개봉작" : filter === "ott" ? "OTT 공개작" : "개봉작"}이 없어요.
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between mb-4">
                <h3 className="font-semibold">
                  {selectedLabel} {selected < todayKey ? "개봉" : "개봉 예정"}
                </h3>
                <span className="text-xs" style={{ color: "var(--txt3)" }}>{selectedMovies.length}편 · 인기순</span>
              </div>
              <div className="grid gap-x-3 gap-y-5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))" }}>
                {selectedMovies.map((m) => (
                  <button
                    key={`${m.mediaType}-${m.id}-${m.kind}-${m.season ?? 0}`}
                    onClick={() => onSelect(m)}
                    className="text-left cursor-pointer group min-w-0"
                  >
                    <div className="relative aspect-[2/3] rounded-md overflow-hidden" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
                      <Image src={m.posterUrl} alt={m.title} fill className="object-cover transition-transform group-hover:scale-[1.03]" sizes="140px" unoptimized />
                      {m.rerelease && (
                        <span
                          className="absolute top-1.5 left-1.5 text-[0.65rem] font-semibold px-1.5 py-0.5 rounded"
                          style={{ background: "rgba(11,11,12,0.85)", color: "var(--gold)", border: "1px solid var(--border-gold)" }}
                        >
                          재개봉
                        </span>
                      )}
                    </div>
                    <div className="text-[0.82rem] font-medium mt-2 line-clamp-2 leading-snug">{m.title}</div>
                    {/* 어디서 공개되는지: 극장 개봉 / OTT 플랫폼 + 영화·시리즈 */}
                    <div className="text-[0.72rem] mt-1 truncate">
                      {m.kind === "theater" ? (
                        <span style={{ color: "var(--txt3)" }}>극장 개봉</span>
                      ) : (
                        <>
                          <span style={{ color: "var(--gold)" }}>{m.platforms.join(" · ")}</span>
                          <span style={{ color: "var(--txt3)" }}> · {m.mediaType === "tv" ? "시리즈" : "영화"}</span>
                        </>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
