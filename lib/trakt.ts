// Trakt 사용자 코멘트 (서버 전용)
// TMDB 리뷰가 적은 작품을 보완하기 위한 추가 리뷰 소스
// 문서: https://trakt.docs.apiary.io  (헤더: trakt-api-key, trakt-api-version: 2, User-Agent 필수)

const TRAKT_BASE = "https://api.trakt.tv";

export interface TraktComment {
  id: string; // 캐시 키 충돌 방지를 위해 "trakt-" 접두사
  content: string;
  spoiler: boolean;
  rating: number | null; // 작성자 평점 (1~10)
}

function headers() {
  return {
    "Content-Type": "application/json",
    "trakt-api-version": "2",
    "trakt-api-key": process.env.TRAKT_CLIENT_ID ?? "",
    "User-Agent": "CINELOG/1.0",
  };
}

// TMDB ID → Trakt ID
async function lookupTraktId(tmdbId: string, mediaType: "movie" | "tv"): Promise<number | null> {
  const type = mediaType === "tv" ? "show" : "movie";
  const res = await fetch(`${TRAKT_BASE}/search/tmdb/${tmdbId}?type=${type}`, {
    headers: headers(),
    next: { revalidate: 86400 },
  });
  if (!res.ok) throw new Error(`Trakt ID 조회 실패: ${res.status}`);
  const data = await res.json();
  return data[0]?.[type]?.ids?.trakt ?? null;
}

// 좋아요 많은 순으로 최대 maxItems개. 키가 없거나 실패하면 빈 결과 (리포트는 TMDB만으로 계속 동작)
export async function fetchTraktComments(
  tmdbId: string,
  mediaType: "movie" | "tv",
  maxItems: number = 200
): Promise<{ comments: TraktComment[]; total: number }> {
  if (!process.env.TRAKT_CLIENT_ID) return { comments: [], total: 0 };

  try {
    const traktId = await lookupTraktId(tmdbId, mediaType);
    if (!traktId) return { comments: [], total: 0 };

    const path = mediaType === "tv" ? "shows" : "movies";
    const limit = 100;
    const comments: TraktComment[] = [];
    let total = 0;

    for (let page = 1; comments.length < maxItems; page++) {
      const res = await fetch(`${TRAKT_BASE}/${path}/${traktId}/comments/likes?page=${page}&limit=${limit}`, {
        headers: headers(),
        next: { revalidate: 3600 },
      });
      if (!res.ok) throw new Error(`Trakt 코멘트 요청 실패: ${res.status}`);
      total = Number(res.headers.get("X-Pagination-Item-Count") ?? 0);
      const pageCount = Number(res.headers.get("X-Pagination-Page-Count") ?? 1);

      const data: { id: number; comment: string; spoiler: boolean; user_stats?: { rating: number | null } }[] = await res.json();
      for (const c of data) {
        comments.push({ id: `trakt-${c.id}`, content: c.comment, spoiler: c.spoiler, rating: c.user_stats?.rating ?? null });
      }
      if (page >= pageCount || data.length === 0) break;
    }
    return { comments: comments.slice(0, maxItems), total };
  } catch (e) {
    console.warn("[trakt] 코멘트 가져오기 실패:", e);
    return { comments: [], total: 0 };
  }
}
