"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AppMovie } from "@/lib/tmdb";
import MovieCard from "@/components/MovieCard";
import { SearchIcon } from "@/components/icons";

function SearchContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [movies, setMovies] = useState<AppMovie[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 500);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!debouncedQuery.trim()) {
      setLoading(true);
      fetch("/api/popular")
        .then((r) => r.json())
        .then((res) => res.success && setMovies(res.data))
        .finally(() => setLoading(false));
      return;
    }
    setLoading(true);
    fetch(`/api/search?q=${encodeURIComponent(debouncedQuery)}`)
      .then((r) => r.json())
      .then((res) => res.success && setMovies(res.data))
      .finally(() => setLoading(false));
  }, [debouncedQuery]);

  return (
    <div className="animate-fade-in" style={{ paddingTop: '64px' }}>
      <div className="container-x" style={{ paddingTop: '72px', paddingBottom: '8px' }}>
        <h1 className="text-[2rem] font-bold tracking-[-0.03em] mb-2">작품 검색</h1>
        <p className="mb-7 text-[0.95rem]" style={{ color: 'var(--txt2)' }}>
          영화, 시리즈, 다큐멘터리까지 OTT 작품을 찾아보세요.
        </p>
        <div className="relative max-w-2xl">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--txt3)' }}>
            <SearchIcon />
          </span>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="작품 제목으로 검색"
            className="field"
            style={{ height: 52, paddingLeft: 46, fontSize: '0.95rem', background: 'var(--card)' }}
            autoFocus
          />
          {loading && (
            <span className="absolute right-4 top-1/2 -translate-y-1/2" style={{ color: 'var(--txt3)' }}>
              <span className="spinner" />
            </span>
          )}
        </div>
      </div>

      <div className="container-x section" style={{ paddingTop: 40, paddingBottom: 96 }}>
        <div className="section-head">
          <h2 className="section-title">{debouncedQuery ? `'${debouncedQuery}' 검색 결과` : '인기 작품'}</h2>
          <span className="section-meta">{movies.length}편</span>
        </div>

        {loading && !movies.length && (
          <div className="poster-grid">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="skeleton aspect-[2/3]" />
            ))}
          </div>
        )}

        {movies.length > 0 && (
          <div className="poster-grid">
            {movies.map((m) => (
              <MovieCard key={`${m.mediaType}-${m.id}`} movie={m} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="container-x" style={{ paddingTop: 136, color: 'var(--txt3)' }}>불러오는 중</div>}>
      <SearchContent />
    </Suspense>
  );
}
