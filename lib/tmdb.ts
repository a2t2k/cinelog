// TMDB API 클라이언트
// API 키는 .env.local의 TMDB_API_KEY에서 읽어옵니다

export const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p";

export interface TMDBMovie {
  id: number;
  title?: string;
  name?: string; // TV 시리즈
  original_title?: string;
  original_name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  vote_count: number;
  genre_ids: number[];
  media_type?: "movie" | "tv";
  popularity?: number;
}

export interface TMDBResponse {
  page: number;
  results: TMDBMovie[];
  total_pages: number;
  total_results: number;
}

/**
 * TMDB API 키를 환경변수에서 가져옵니다
 * 키가 없으면 에러를 던집니다
 */
export function getApiKey(): string {
  const key = process.env.TMDB_API_KEY;
  if (!key) {
    throw new Error(
      "TMDB_API_KEY가 설정되지 않았습니다. .env.local 파일을 확인하세요."
    );
  }
  return key;
}

/**
 * 포스터 이미지 전체 URL을 만듭니다
 * @param path TMDB가 준 짧은 경로 (예: /abc.jpg)
 * @param size w200, w300, w500, original 중 선택
 */
export function getPosterUrl(
  path: string | null,
  size: "w200" | "w300" | "w500" | "original" = "w500"
): string {
  if (!path) {
    // 포스터 없을 때 placeholder
    return "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 300'><rect width='200' height='300' fill='%231e2842'/><text x='100' y='150' fill='%236b7a99' font-size='14' text-anchor='middle'>No Image</text></svg>";
  }
  return `${TMDB_IMG}/${size}${path}`;
}

export function getBackdropUrl(
  path: string | null,
  size: "w780" | "w1280" | "original" = "w1280"
): string {
  if (!path) return "";
  return `${TMDB_IMG}/${size}${path}`;
}

/**
 * 장르 ID 매핑 (TMDB 영화 + TV 공통 사용 가능한 것 위주)
 * https://developer.themoviedb.org/reference/genre-movie-list
 */
export const GENRE_IDS: Record<string, { movie: number; tv: number }> = {
  "action": { movie: 28, tv: 10759 },     // 액션 / Action & Adventure
  "drama": { movie: 18, tv: 18 },         // 드라마
  "comedy": { movie: 35, tv: 35 },        // 코미디
  "thriller": { movie: 53, tv: 9648 },    // 스릴러 / Mystery
  "sf": { movie: 878, tv: 10765 },        // SF / Sci-Fi & Fantasy
  "romance": { movie: 10749, tv: 18 },    // 로맨스 (TV는 드라마로 fallback)
  "fantasy": { movie: 14, tv: 10765 },    // 판타지
  "horror": { movie: 27, tv: 9648 },      // 공포 (TV는 미스터리로 fallback)
};

/**
 * 특정 장르의 인기 작품 가져오기
 */
export async function fetchByGenre(genreKey: string, page = 1): Promise<PagedResult> {
  const genreIds = GENRE_IDS[genreKey];

  if (!genreIds) {
    throw new Error(`알 수 없는 장르: ${genreKey}`);
  }

  return discoverMoviesAndTv(`with_genres=${genreIds.movie}`, `with_genres=${genreIds.tv}`, page);
}

export interface PagedResult {
  items: TMDBMovie[];
  hasMore: boolean; // 영화·TV 중 하나라도 다음 페이지가 있으면 true
}

/**
 * discover API로 영화 + TV를 같은 조건으로 한 페이지씩 가져와 합침 (장르·플랫폼 공통)
 * movieQuery / tvQuery: 장르 id 가 영화·TV 에서 다르기 때문에 따로 받음
 */
async function discoverMoviesAndTv(movieQuery: string, tvQuery: string, page: number): Promise<PagedResult> {
  const apiKey = getApiKey();
  const base = `api_key=${apiKey}&language=ko-KR&sort_by=popularity.desc&page=${page}`;

  const [movieRes, tvRes] = await Promise.all([
    fetch(`${TMDB_BASE}/discover/movie?${base}&${movieQuery}`, { next: { revalidate: 3600 } }),
    fetch(`${TMDB_BASE}/discover/tv?${base}&${tvQuery}`, { next: { revalidate: 3600 } }),
  ]);

  if (!movieRes.ok || !tvRes.ok) {
    throw new Error("TMDB discover 호출 실패");
  }

  const movies: TMDBResponse = await movieRes.json();
  const tvs: TMDBResponse = await tvRes.json();

  const combined = [
    ...movies.results.map((m) => ({ ...m, media_type: "movie" as const })),
    ...tvs.results.map((t) => ({ ...t, media_type: "tv" as const })),
  ];

  return {
    items: combined
      .filter((item) => item.poster_path && item.vote_average > 0)
      .sort((a, b) => b.vote_average - a.vote_average),
    hasMore: page < Math.max(movies.total_pages, tvs.total_pages),
  };
}

/**
 * 한국에서 인기 있는 영화 + TV 시리즈를 가져옵니다 (페이지네이션 지원)
 */
export async function fetchPopular(page: number = 1): Promise<TMDBMovie[]> {
  const apiKey = getApiKey();

  const [movieRes, tvRes] = await Promise.all([
    fetch(
      `${TMDB_BASE}/movie/popular?api_key=${apiKey}&language=ko-KR&region=KR&page=${page}`,
      { next: { revalidate: 3600 } }
    ),
    fetch(
      `${TMDB_BASE}/tv/popular?api_key=${apiKey}&language=ko-KR&page=${page}`,
      { next: { revalidate: 3600 } }
    ),
  ]);

  if (!movieRes.ok || !tvRes.ok) {
    throw new Error("TMDB API 호출 실패");
  }

  const movies: TMDBResponse = await movieRes.json();
  const tvs: TMDBResponse = await tvRes.json();

  const combined = [
    ...movies.results.map((m) => ({ ...m, media_type: "movie" as const })),
    ...tvs.results.map((t) => ({ ...t, media_type: "tv" as const })),
  ];

  return combined
    .filter((item) => item.poster_path && item.vote_average > 0)
    .sort((a, b) => b.vote_average - a.vote_average);
}

/**
 * 자동완성용 빠른 검색 (영화+TV만, 적은 결과)
 */
export async function fetchAutocomplete(query: string): Promise<TMDBMovie[]> {
  if (!query.trim() || query.length < 1) return [];
  const apiKey = getApiKey();

  const res = await fetch(
    `${TMDB_BASE}/search/multi?api_key=${apiKey}&language=ko-KR&query=${encodeURIComponent(query)}&page=1`,
    { next: { revalidate: 60 } }
  );

  if (!res.ok) return [];

  const data: TMDBResponse = await res.json();
  return data.results
    .filter((item: any) =>
      (item.media_type === "movie" || item.media_type === "tv") &&
      item.poster_path
    )
    .slice(0, 8);
}

/**
 * 특정 작품의 상세 정보 (감독, 배우 포함)
 */
export async function fetchDetailWithCast(
  id: string,
  mediaType: "movie" | "tv" = "movie"
) {
  const apiKey = getApiKey();

  const [detailRes, creditsRes, providersRes] = await Promise.all([
    fetch(
      // 영화는 개봉일 목록(release_dates)도 함께 받아 한국 극장 상영 여부를 판단
      `${TMDB_BASE}/${mediaType}/${id}?api_key=${apiKey}&language=ko-KR${mediaType === "movie" ? "&append_to_response=release_dates" : ""}`,
      { next: { revalidate: 3600 } }
    ),
    fetch(
      `${TMDB_BASE}/${mediaType}/${id}/credits?api_key=${apiKey}&language=ko-KR`,
      { next: { revalidate: 3600 } }
    ),
    fetch(
      `${TMDB_BASE}/${mediaType}/${id}/watch/providers?api_key=${apiKey}`,
      { next: { revalidate: 3600 } }
    ),
  ]);

  const detail = await detailRes.json();
  const credits = await creditsRes.json();
  const providers = await providersRes.json();

  // 감독 추출 (영화는 crew에 있음, TV는 created_by)
  let director = "정보 없음";
  if (mediaType === "movie" && credits.crew) {
    const dir = credits.crew.find((c: any) => c.job === "Director");
    director = dir?.name || "정보 없음";
  } else if (mediaType === "tv" && detail.created_by?.length > 0) {
    director = detail.created_by.map((c: any) => c.name).join(", ");
  }

  // 주연 배우 상위 5명
  const cast = (credits.cast || []).slice(0, 5).map((c: any) => ({
    name: c.name,
    character: c.character,
    profile: c.profile_path
      ? `${TMDB_IMG}/w185${c.profile_path}`
      : null,
  }));

  // 한국에서 볼 수 있는 플랫폼 전부 (구독 / 대여·구매 구분)
  const { streaming, rental } = toKrPlatforms(providers.results?.KR);

  return {
    id: String(detail.id),
    title: detail.title || detail.name,
    titleEn: detail.original_title || detail.original_name,
    overview: detail.overview || "줄거리 정보가 없습니다.",
    posterUrl: getPosterUrl(detail.poster_path, "w500"),
    backdropUrl: getBackdropUrl(detail.backdrop_path),
    score: detail.vote_average?.toFixed(1) || "0.0",
    voteCount: detail.vote_count || 0,
    year: (detail.release_date || detail.first_air_date || "").slice(0, 4),
    mediaType,
    director,
    cast,
    genres: (detail.genres || []).map((g: any) => g.name),
    runtime: detail.runtime || detail.episode_run_time?.[0],
    platform: streaming.length > 0 ? streaming.join(", ") : "정보 없음", // 리뷰 저장 등 한 줄 표기용
    platforms: streaming, // 구독(정액제)으로 시청 가능
    rentPlatforms: rental, // 대여·구매로만 시청 가능
    // 한국 극장 상영 상태 (영화만). OTT 정보는 위 platforms 로 매번 새로 받아오므로 공개되면 자동으로 함께 표시됨
    theater: mediaType === "movie" ? krTheaterStatus(detail.release_dates?.results, streaming.length > 0) : null,
  };
}

export interface TheaterStatus {
  status: "showing" | "upcoming" | "no-ott"; // 상영 중 / 개봉 예정 / 극장 개봉 후 아직 OTT 없음
  date: string; // 한국 극장 개봉일 (YYYY-MM-DD)
}

// TMDB "현재 상영작"(now_playing)과 같은 기준: 개봉 후 6주 동안을 상영 중으로 봄
const NOW_SHOWING_DAYS = 42;
// 이 기간 안에 극장 개봉했는데 OTT 가 없으면 "아직 OTT 에서 볼 수 없음" 안내 (오래된 영화는 안내하지 않음)
const NO_OTT_NOTICE_DAYS = 365;

/** 한국 극장 개봉(type 2·3) 날짜로 상영 상태 판단. 해당 없으면 null */
export function krTheaterStatus(
  releaseResults: { iso_3166_1: string; release_dates: { release_date: string; type: number }[] }[] | undefined,
  hasStreaming: boolean,
  now = new Date()
): TheaterStatus | null {
  const kr = releaseResults?.find((r) => r.iso_3166_1 === "KR");
  const dates = (kr?.release_dates ?? [])
    .filter((d) => d.type === 2 || d.type === 3)
    .map((d) => d.release_date.slice(0, 10))
    .sort();
  if (dates.length === 0) return null;

  const today = now.toISOString().slice(0, 10);
  const daysSince = (d: string) => (now.getTime() - new Date(d + "T00:00:00Z").getTime()) / 86400000;

  const upcoming = dates.find((d) => d > today);
  const latestPast = dates.filter((d) => d <= today).pop(); // 재개봉이면 가장 최근 개봉일

  if (latestPast && daysSince(latestPast) <= NOW_SHOWING_DAYS) return { status: "showing", date: latestPast };
  if (upcoming) return { status: "upcoming", date: upcoming };
  if (latestPast && !hasStreaming && daysSince(latestPast) <= NO_OTT_NOTICE_DAYS) return { status: "no-ott", date: latestPast };
  return null;
}

interface TMDBProviderEntry {
  provider_name: string;
}

interface TMDBKrProviders {
  flatrate?: TMDBProviderEntry[];
  free?: TMDBProviderEntry[];
  ads?: TMDBProviderEntry[];
  rent?: TMDBProviderEntry[];
  buy?: TMDBProviderEntry[];
}

// TMDB 플랫폼 이름 → 한국에서 쓰는 이름. "Netflix Standard with Ads" 같은 요금제별 항목도 하나로 합침
function koreanPlatformName(name: string): string {
  const n = name.toLowerCase();
  if (n.startsWith("netflix")) return "Netflix";
  if (n.startsWith("disney")) return "Disney+";
  if (n.startsWith("apple tv plus") || n.startsWith("apple tv+")) return "Apple TV+";
  if (n.startsWith("apple tv")) return "Apple TV"; // 애플 스토어(대여·구매)
  if (n.startsWith("watcha")) return "왓챠";
  if (n.startsWith("wavve")) return "웨이브";
  if (n.startsWith("coupang")) return "쿠팡플레이";
  if (n.startsWith("tving")) return "TVING";
  if (n.startsWith("google play")) return "Google Play";
  return name;
}

/** TMDB watch/providers 의 KR 결과 → 구독 플랫폼 / 대여·구매 플랫폼 (중복 제거, TMDB 순서 유지) */
export function toKrPlatforms(kr?: TMDBKrProviders): { streaming: string[]; rental: string[] } {
  const names = (list?: TMDBProviderEntry[]) => (list ?? []).map((p) => koreanPlatformName(p.provider_name));
  const streaming = [...new Set([...names(kr?.flatrate), ...names(kr?.free), ...names(kr?.ads)])];
  // 구독으로 이미 볼 수 있는 곳은 대여·구매 목록에서 뺌
  const rental = [...new Set([...names(kr?.rent), ...names(kr?.buy)])].filter((n) => !streaming.includes(n));
  return { streaming, rental };
}

/**
 * 플랫폼(OTT) Provider ID 매핑 (한국 기준)
 * https://developer.themoviedb.org/reference/watch-providers-tv-list
 */
export const PROVIDER_IDS: Record<string, number> = {
  "Netflix": 8,
  "Disney+": 337,
  "Apple TV+": 350,
  "왓챠": 97, // Watcha
  "웨이브": 356, // Wavve
  "TVING": 1883,
};

/**
 * 특정 플랫폼에서 볼 수 있는 인기 작품 가져오기
 * 한국 OTT는 결과가 적을 수 있음 (TMDB 데이터 한계)
 */
export async function fetchByPlatform(platformName: string, page = 1): Promise<PagedResult> {
  const providerId = PROVIDER_IDS[platformName];

  if (!providerId) {
    throw new Error(`알 수 없는 플랫폼: ${platformName}`);
  }

  const query = `watch_region=KR&with_watch_providers=${providerId}`;
  return discoverMoviesAndTv(query, query, page);
}

/**
 * 작품 검색 (multi: 영화 + TV + 인물 모두 검색)
 * 검색 결과는 실제 watch provider 정보를 포함
 */
export async function searchMulti(query: string): Promise<TMDBMovie[]> {
  if (!query.trim()) return [];

  const apiKey = getApiKey();
  const res = await fetch(
    `${TMDB_BASE}/search/multi?api_key=${apiKey}&language=ko-KR&query=${encodeURIComponent(query)}&page=1`,
    { next: { revalidate: 300 } } // 5분 캐싱
  );

  if (!res.ok) {
    throw new Error("TMDB 검색 실패");
  }

  const data: TMDBResponse = await res.json();

  // 영화/TV만 필터링 (인물 제외) + 포스터 있는 것만
  const filtered = data.results.filter(
    (item: any) =>
      (item.media_type === "movie" || item.media_type === "tv") &&
      item.poster_path
  );

  return filtered;
}

/**
 * 작품의 실제 플랫폼(OTT) 정보 가져오기
 */
export async function fetchWatchProvider(
  id: number,
  mediaType: "movie" | "tv"
): Promise<string> {
  const apiKey = getApiKey();
  try {
    const res = await fetch(
      `${TMDB_BASE}/${mediaType}/${id}/watch/providers?api_key=${apiKey}`,
      { next: { revalidate: 3600 } }
    );
    if (!res.ok) return "TMDB";

    const data = await res.json();
    // 구독으로 볼 수 있는 플랫폼 전부 (예: "Netflix, 왓챠")
    const { streaming } = toKrPlatforms(data.results?.KR);
    return streaming.length > 0 ? streaming.join(", ") : "TMDB";
  } catch {
    return "TMDB";
  }
}

/**
 * 작품 상세 정보 가져오기
 */
export async function fetchDetail(
  id: string,
  mediaType: "movie" | "tv" = "movie"
) {
  const apiKey = getApiKey();
  const res = await fetch(
    `${TMDB_BASE}/${mediaType}/${id}?api_key=${apiKey}&language=ko-KR`,
    { next: { revalidate: 3600 } }
  );

  if (!res.ok) {
    throw new Error("작품 상세 정보 가져오기 실패");
  }

  return res.json();
}

/**
 * 감성 분석용 - TMDB 데이터를 우리 앱의 Movie 타입으로 변환
 * (랜덤 감성은 나중에 실제 AI 분석으로 교체 예정)
 */
export function toAppMovie(tmdb: TMDBMovie, platformName: string = "TMDB") {
  const sentimentLabels = { pos: "긍정", neg: "부정", neu: "보통" } as const;
  // 평점 기반으로 감성 추정 (임시 — 나중에 실제 리뷰 분석으로 교체)
  let sClass: "pos" | "neg" | "neu";
  if (tmdb.vote_average >= 7.5) sClass = "pos";
  else if (tmdb.vote_average < 6) sClass = "neg";
  else sClass = "neu";

  return {
    id: String(tmdb.id),
    title: tmdb.title || tmdb.name || "제목 없음",
    titleEn: tmdb.original_title || tmdb.original_name,
    overview: tmdb.overview,
    posterUrl: getPosterUrl(tmdb.poster_path, "w500"),
    backdropUrl: getBackdropUrl(tmdb.backdrop_path),
    score: tmdb.vote_average.toFixed(1),
    voteCount: tmdb.vote_count,
    releaseDate: tmdb.release_date || tmdb.first_air_date,
    year: (tmdb.release_date || tmdb.first_air_date || "").slice(0, 4),
    mediaType: tmdb.media_type || "movie",
    sentiment: sentimentLabels[sClass],
    sClass,
    platform: platformName,
  };
}

export type AppMovie = ReturnType<typeof toAppMovie>;

// TMDB 사용자 리뷰 (대부분 영어, 한국어 리뷰는 거의 없음)
export interface TMDBReview {
  id: string;
  author: string;
  content: string;
  rating: number | null; // 작성자 평점 (1~10)
  createdAt: string;
}

export async function fetchTmdbReviews(
  id: string,
  mediaType: "movie" | "tv" = "movie",
  maxPages: number = 3
): Promise<{ reviews: TMDBReview[]; total: number }> {
  const apiKey = getApiKey();
  const reviews: TMDBReview[] = [];
  let total = 0;

  for (let page = 1; page <= maxPages; page++) {
    const res = await fetch(
      `${TMDB_BASE}/${mediaType}/${id}/reviews?api_key=${apiKey}&page=${page}`,
      { next: { revalidate: 3600 } }
    );
    if (!res.ok) throw new Error(`TMDB 리뷰 요청 실패: ${res.status}`);
    const data = await res.json();
    total = data.total_results ?? 0;
    for (const r of data.results ?? []) {
      reviews.push({
        id: r.id,
        author: r.author,
        content: r.content,
        rating: r.author_details?.rating ?? null,
        createdAt: r.created_at,
      });
    }
    if (page >= (data.total_pages ?? 1)) break;
  }
  return { reviews, total };
}
