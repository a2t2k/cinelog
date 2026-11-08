// 작품 목록 + 더보기 (인기·플랫폼·장르 공통)
// 처음엔 pageSize 개만 보여주고, 더보기를 누를 때마다 pageSize 개씩 더 보여줌
// 이미 받아온 작품이 모자랄 때만 API 다음 페이지를 요청

import { useCallback, useRef, useState } from "react";
import type { AppMovie } from "@/lib/tmdb";

// page 번호 → API 주소 (응답: { success, data: AppMovie[], hasMore?, error? })
type UrlForPage = (page: number) => string;

async function fetchPage(urlFor: UrlForPage, page: number): Promise<{ data: AppMovie[]; hasMore: boolean }> {
  const res = await fetch(urlFor(page));
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "작품을 불러오지 못했어요");
  return { data: json.data, hasMore: Boolean(json.hasMore) };
}

const keyOf = (m: AppMovie) => `${m.mediaType}-${m.id}`;

export function usePagedMovies(pageSize: number) {
  const [items, setItems] = useState<AppMovie[]>([]);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const source = useRef<UrlForPage | null>(null);
  const page = useRef(1);
  // 탭을 빠르게 바꿀 때 늦게 도착한 이전 탭 응답을 무시하기 위한 요청 번호
  const requestId = useRef(0);

  /** 새 목록 불러오기 (탭 변경 등). emptyMessage: 결과가 0개일 때 보여줄 문구 */
  const load = useCallback(
    async (urlFor: UrlForPage, emptyMessage = "작품을 찾을 수 없어요"): Promise<AppMovie[] | null> => {
      const id = ++requestId.current;
      source.current = urlFor;
      page.current = 1;
      setLoading(true);
      setError(null);
      setVisibleCount(pageSize);
      try {
        const { data, hasMore } = await fetchPage(urlFor, 1);
        if (id !== requestId.current) return null;
        setItems(data);
        setHasMore(hasMore);
        if (data.length === 0) setError(emptyMessage);
        return data;
      } catch (e) {
        if (id === requestId.current) setError(e instanceof Error ? e.message : "알 수 없는 에러");
        return null;
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [pageSize]
  );

  /** 페이지 없이 정해진 목록만 보여줄 때 (검색 결과 등) */
  const show = useCallback(
    (data: AppMovie[]) => {
      requestId.current++;
      source.current = null;
      setItems(data);
      setHasMore(false);
      setError(null);
      setLoading(false);
      setVisibleCount(pageSize);
    },
    [pageSize]
  );

  const showMore = async () => {
    const target = visibleCount + pageSize;
    if (items.length < target && hasMore && source.current && !loadingMore) {
      const id = requestId.current;
      setLoadingMore(true);
      try {
        const next = page.current + 1;
        const { data, hasMore } = await fetchPage(source.current, next);
        if (id !== requestId.current) return;
        page.current = next;
        setItems((prev) => {
          const seen = new Set(prev.map(keyOf));
          return [...prev, ...data.filter((m) => !seen.has(keyOf(m)))];
        });
        setHasMore(hasMore && data.length > 0);
      } catch (e) {
        console.error("더보기 실패:", e);
      } finally {
        setLoadingMore(false);
      }
    }
    setVisibleCount(target);
  };

  return {
    items,
    visibleItems: items.slice(0, visibleCount),
    canShowMore: visibleCount < items.length || hasMore,
    loading,
    loadingMore,
    error,
    load,
    show,
    showMore,
  };
}
