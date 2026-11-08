"use client";

// 작품 상세 감성 리포트 (TMDB 리뷰 + CINELOG 리뷰 기반)
// 종합 점수 · 긍정/중립/부정 분포 · 핵심 키워드 · 리뷰 요약

import { useEffect, useState } from "react";

interface Report {
  total: number;
  tmdbCount: number;
  tmdbTotal: number;
  traktCount: number;
  traktTotal: number;
  ownCount: number;
  score: number;
  verdict: string;
  distribution: { pos: number; neu: number; neg: number };
  keywords: { label: string; count: number; posRatio: number }[];
  summary: string;
}

const BARS = [
  { key: "pos", label: "긍정", color: "var(--pos)" },
  { key: "neu", label: "중립", color: "var(--neu)" },
  { key: "neg", label: "부정", color: "var(--neg)" },
] as const;

export default function SentimentReport({ id, mediaType }: { id: string; mediaType: "movie" | "tv" }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/report?id=${id}&type=${mediaType}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success) setReport(data.data);
        else setError(data.error || "리포트를 불러오지 못했습니다");
      })
      .catch(() => !cancelled && setError("리포트를 불러오지 못했습니다"));
    return () => { cancelled = true; };
  }, [id, mediaType]);

  const subHead = "text-xs font-semibold tracking-wide";

  return (
    <div className="mb-10">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h3 className={subHead} style={{ color: "var(--txt3)" }}>감성 리포트</h3>
        {report && report.total > 0 && (
          <span className="text-xs" style={{ color: "var(--txt3)" }}>리뷰 {report.total}건 분석</span>
        )}
      </div>

      {!report && !error && (
        <div className="surface py-12 flex justify-center">
          <span className="inline-flex items-center gap-2 text-sm" style={{ color: "var(--txt2)" }}>
            <span className="spinner" /> 리뷰를 분석하고 있습니다
          </span>
        </div>
      )}

      {error && (
        <div className="surface px-5 py-4 text-sm" style={{ color: "var(--txt2)" }}>{error}</div>
      )}

      {report && report.total === 0 && (
        <div className="surface px-5 py-8 text-center text-sm" style={{ color: "var(--txt3)" }}>
          아직 분석할 리뷰가 없습니다. 첫 리뷰를 남겨보세요.
        </div>
      )}

      {report && report.total > 0 && (
        <div className="surface grid md:grid-cols-2">
          {/* 종합 점수 + 분포 */}
          <div className="p-6">
            <div className="flex items-end gap-1.5">
              <span className="text-[3.25rem] font-bold leading-none tracking-[-0.04em] tabular-nums" style={{ color: "var(--gold)" }}>
                {report.score}
              </span>
              <span className="text-sm mb-1.5" style={{ color: "var(--txt3)" }}>/ 100</span>
            </div>
            <div className="text-sm mt-2" style={{ color: "var(--txt2)" }}>{report.verdict}</div>

            <div className="flex flex-col gap-3.5 mt-7">
              {BARS.map((b) => (
                <div key={b.key} className="grid items-center gap-3" style={{ gridTemplateColumns: "36px 1fr 40px" }}>
                  <span className="text-sm" style={{ color: "var(--txt2)" }}>{b.label}</span>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg2)" }}>
                    <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${report.distribution[b.key]}%`, background: b.color }} />
                  </div>
                  <span className="text-sm font-semibold text-right tabular-nums">{report.distribution[b.key]}%</span>
                </div>
              ))}
            </div>
          </div>

          {/* 키워드 + 요약 */}
          <div className="p-6 flex flex-col border-t md:border-t-0 md:border-l" style={{ borderColor: "var(--border)" }}>
            <div className="text-sm font-semibold mb-3">자주 언급된 요소</div>
            {report.keywords.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {report.keywords.map((k) => (
                  <span
                    key={k.label}
                    className="inline-flex items-center gap-2 text-[0.8rem] px-2.5 py-1.5 rounded-md"
                    style={{ border: "1px solid var(--border2)", color: "var(--txt)" }}
                    title={`${k.count}개 리뷰에서 언급 · 그중 긍정 ${k.posRatio}%`}
                  >
                    {k.label}
                    <span className="text-xs tabular-nums" style={{ color: k.posRatio >= 60 ? "var(--pos)" : k.posRatio < 40 ? "var(--neg)" : "var(--txt3)" }}>
                      {k.posRatio}%
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-sm" style={{ color: "var(--txt3)" }}>추출된 요소가 없습니다</div>
            )}

            <p className="text-[0.9rem] leading-relaxed mt-6 pl-3.5" style={{ borderLeft: "2px solid var(--gold)", color: "var(--txt)" }}>
              {report.summary}
            </p>

            <div className="mt-auto pt-6 text-xs leading-relaxed" style={{ color: "var(--txt3)" }}>
              TMDB {report.tmdbCount}건 · Trakt {report.traktCount}건
              {report.traktCount >= 200 && report.traktTotal > report.traktCount && ` (좋아요 순 상위, 전체 약 ${report.traktTotal.toLocaleString()}건 중)`} · CINELOG {report.ownCount}건 기준.
              요소 옆 수치는 해당 요소를 언급한 리뷰 중 긍정 비율입니다.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
