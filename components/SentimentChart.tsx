"use client";

// 리뷰 게시판 전체 감성 분포 (누적 막대 + 범례)

interface SentimentChartProps {
  positive: number;  // 개수
  negative: number;
  neutral: number;
}

export default function SentimentChart({ positive, negative, neutral }: SentimentChartProps) {
  const total = positive + negative + neutral;
  if (total === 0) return null;

  const posPct = Math.round((positive / total) * 100);
  const negPct = Math.round((negative / total) * 100);
  const neuPct = 100 - posPct - negPct;

  // 종합 판정
  const overall = posPct >= 60 ? '대체로 긍정적' : negPct >= 40 ? '대체로 부정적' : '평가가 엇갈림';

  const parts = [
    { label: '긍정', pct: posPct, count: positive, color: 'var(--pos)' },
    { label: '보통', pct: neuPct, count: neutral, color: 'var(--neu)' },
    { label: '부정', pct: negPct, count: negative, color: 'var(--neg)' },
  ];

  return (
    <div className="surface p-5">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <div className="text-sm font-semibold">리뷰 감성 분포</div>
        <div className="text-xs" style={{ color: 'var(--txt3)' }}>
          {overall} · 리뷰 {total}개 분석
        </div>
      </div>

      <div className="flex h-2 rounded-full overflow-hidden gap-[2px]" style={{ background: 'var(--bg2)' }}>
        {parts.map((p) => p.pct > 0 && (
          <div key={p.label} className="transition-[width] duration-700" style={{ width: `${p.pct}%`, background: p.color }} />
        ))}
      </div>

      <div className="flex gap-6 mt-4 flex-wrap">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center gap-2 text-sm">
            <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
            <span style={{ color: 'var(--txt2)' }}>{p.label}</span>
            <span className="font-semibold tabular-nums">{p.pct}%</span>
            <span className="text-xs tabular-nums" style={{ color: 'var(--txt3)' }}>{p.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
