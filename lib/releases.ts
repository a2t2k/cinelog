// 개봉 예정 달력 데이터 (서버 전용) — 한 달 동안 한국에서 공개되는 작품
//   1) 극장 개봉 영화  : discover(region=KR, 극장 개봉) → "극장 개봉"
//   2) OTT 공개 영화   : 한국 온라인 공개(type 4) 기록의 메모에 플랫폼 이름이 있는 영화만 (예: "Netflix")
//   3) OTT 시리즈      : 우리 플랫폼이 제작·방영하는 시리즈 중 그 달에 새 시즌이 시작하는 작품
// 공개 전 작품은 "어디서 볼 수 있는지"(watch/providers) 정보가 비어 있어서, 위처럼 제작 플랫폼·공개 메모를 기준으로 판단

import { getApiKey, TMDB_BASE, TMDBMovie, TMDBResponse, toAppMovie } from "@/lib/tmdb";

export type ReleaseKind = "theater" | "ott";

export interface MonthRelease extends ReturnType<typeof toAppMovie> {
  releaseDate: string; // 한국 공개일 (YYYY-MM-DD)
  kind: ReleaseKind;
  platforms: string[]; // OTT 공개 플랫폼 (극장 개봉이면 빈 배열)
  rerelease: boolean; // 재개봉
  season?: number; // 시리즈의 몇 번째 시즌인지
  popularity: number; // TMDB 인기도 (날짜별 정렬용)
}

// 시리즈를 만드는 플랫폼(TMDB network id) — 각 플랫폼 대표 오리지널로 확인한 값
const OTT_NETWORKS: Record<number, string> = {
  213: "Netflix",
  2739: "Disney+",
  453: "Disney+", // Hulu — 한국에서는 훌루 오리지널을 디즈니+에서 공개
  2552: "Apple TV+",
  3357: "웨이브",
  3897: "TVING",
  3898: "왓챠",
};

// 한국 온라인 공개 기록 메모 → 플랫폼 이름 (메모가 심의 번호 등이면 플랫폼을 알 수 없으므로 제외)
function platformFromNote(note: string): string | null {
  const n = note.toLowerCase();
  if (n.includes("netflix")) return "Netflix";
  if (n.includes("disney")) return "Disney+";
  if (n.includes("apple")) return "Apple TV+";
  if (n.includes("wavve")) return "웨이브";
  if (n.includes("tving")) return "TVING";
  if (n.includes("watcha")) return "왓챠";
  return null;
}

const pad = (n: number) => String(n).padStart(2, "0");

async function tmdb<T>(path: string, revalidate = 3600): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${TMDB_BASE}${path}${sep}api_key=${getApiKey()}`, { next: { revalidate } });
  if (!res.ok) throw new Error(`TMDB 호출 실패: ${path.split("?")[0]}`);
  return res.json();
}

// discover 결과를 인기순으로 최대 maxPages 페이지까지 (중복 제거)
async function discoverPages(query: string, maxPages: number): Promise<TMDBMovie[]> {
  const first = await tmdb<TMDBResponse>(`${query}&page=1`);
  const rest = await Promise.all(
    Array.from({ length: Math.min(first.total_pages, maxPages) - 1 }, (_, i) => tmdb<TMDBResponse>(`${query}&page=${i + 2}`))
  );
  const seen = new Set<number>();
  return [first, ...rest].flatMap((r) => r.results).filter((m) => m.poster_path && !seen.has(m.id) && seen.add(m.id));
}

interface KrReleaseDate {
  date: string;
  type: number; // 1 시사회, 2 제한 상영, 3 극장, 4 온라인, 5 DVD, 6 TV
  note: string;
}

async function fetchKrReleaseDates(movieId: number): Promise<KrReleaseDate[]> {
  try {
    const data = await tmdb<{ results: { iso_3166_1: string; release_dates: { release_date: string; type: number; note: string }[] }[] }>(
      `/movie/${movieId}/release_dates`,
      86400
    );
    const kr = data.results.find((r) => r.iso_3166_1 === "KR");
    return (kr?.release_dates ?? []).map((d) => ({ date: d.release_date.slice(0, 10), type: d.type, note: d.note || "" }));
  } catch {
    return [];
  }
}

const toRelease = (
  m: TMDBMovie,
  extra: Pick<MonthRelease, "releaseDate" | "kind" | "platforms" | "rerelease" | "season">,
  title?: string
): MonthRelease => ({
  ...toAppMovie(m),
  ...(title ? { title } : {}),
  ...extra,
  popularity: m.popularity ?? 0,
});

// 1) 극장 개봉 — region=KR 이면 release_date 가 한국 개봉일. 재개봉작은 첫 개봉일로 나오므로 그 달의 날짜를 따로 찾음
async function theaterReleases(from: string, to: string): Promise<MonthRelease[]> {
  const movies = await discoverPages(
    `/discover/movie?language=ko-KR&region=KR&with_release_type=2|3&release_date.gte=${from}&release_date.lte=${to}&sort_by=popularity.desc`,
    5
  );
  const list = await Promise.all(
    movies.map(async (m) => {
      const base = { ...m, media_type: "movie" as const };
      if (m.release_date && m.release_date >= from && m.release_date <= to) {
        return toRelease(base, { releaseDate: m.release_date, kind: "theater", platforms: [], rerelease: false });
      }
      const date = (await fetchKrReleaseDates(m.id))
        .filter((d) => (d.type === 2 || d.type === 3) && d.date >= from && d.date <= to)
        .map((d) => d.date)
        .sort()[0];
      return date ? toRelease(base, { releaseDate: date, kind: "theater", platforms: [], rerelease: true }) : null;
    })
  );
  return list.filter((r): r is MonthRelease => r !== null);
}

// 2) OTT 공개 영화 — 한국 온라인 공개(type 4) 기록 중 메모에 우리 플랫폼 이름이 있는 것
async function ottMovieReleases(from: string, to: string): Promise<MonthRelease[]> {
  const movies = await discoverPages(
    `/discover/movie?language=ko-KR&region=KR&with_release_type=4&release_date.gte=${from}&release_date.lte=${to}&sort_by=popularity.desc`,
    3
  );
  const list = await Promise.all(
    movies.map(async (m) => {
      const online = (await fetchKrReleaseDates(m.id)).find(
        (d) => d.type === 4 && d.date >= from && d.date <= to && platformFromNote(d.note)
      );
      return online
        ? toRelease({ ...m, media_type: "movie" }, { releaseDate: online.date, kind: "ott", platforms: [platformFromNote(online.note)!], rerelease: false })
        : null;
    })
  );
  return list.filter((r): r is MonthRelease => r !== null);
}

// 3) OTT 시리즈 — 그 달에 회차가 방영되는 우리 플랫폼 시리즈 중, 시즌 첫 방영일이 그 달인 것 (새 시리즈 + 새 시즌)
async function ottSeriesReleases(from: string, to: string): Promise<MonthRelease[]> {
  const shows = await discoverPages(
    `/discover/tv?language=ko-KR&with_networks=${Object.keys(OTT_NETWORKS).join("|")}&air_date.gte=${from}&air_date.lte=${to}&sort_by=popularity.desc`,
    3
  );
  const lists = await Promise.all(
    shows.map(async (show) => {
      try {
        const detail = await tmdb<{
          networks: { id: number }[];
          origin_country: string[];
          seasons: { season_number: number; air_date: string | null; poster_path: string | null }[];
        }>(`/tv/${show.id}?language=ko-KR`, 21600);
        const platforms = [...new Set(detail.networks.map((n) => OTT_NETWORKS[n.id]).filter(Boolean))];
        if (platforms.length === 0) return [];
        // 원 방송사가 일반 TV 채널이고 OTT 는 나중에 들어오는 해외 프로그램은 제외 (예: ABC → Disney+)
        // 한국 프로그램은 tvN → TVING 처럼 방송과 동시에 OTT 공개되는 경우가 많아 그대로 포함
        const primaryIsOtt = OTT_NETWORKS[detail.networks[0]?.id] !== undefined;
        if (!primaryIsOtt && !detail.origin_country.includes("KR")) return [];
        return detail.seasons
          .filter((s) => s.season_number > 0 && s.air_date && s.air_date >= from && s.air_date <= to)
          .map((s) =>
            toRelease(
              { ...show, media_type: "tv", poster_path: s.poster_path || show.poster_path },
              { releaseDate: s.air_date!, kind: "ott", platforms, rerelease: false, season: s.season_number },
              s.season_number > 1 ? `${show.name} 시즌 ${s.season_number}` : undefined
            )
          );
      } catch {
        return [];
      }
    })
  );
  return lists.flat();
}

/** 한 달 동안 한국에서 공개되는 작품 (극장 + OTT), 인기순 */
export async function fetchMonthReleases(year: number, month: number): Promise<MonthRelease[]> {
  const from = `${year}-${pad(month)}-01`;
  const to = `${year}-${pad(month)}-${pad(new Date(year, month, 0).getDate())}`;

  // 하나가 실패해도 나머지는 보여줌 (전부 실패하면 에러)
  const results = await Promise.allSettled([theaterReleases(from, to), ottMovieReleases(from, to), ottSeriesReleases(from, to)]);
  const ok = results.filter((r): r is PromiseFulfilledResult<MonthRelease[]> => r.status === "fulfilled");
  if (ok.length === 0) throw new Error("개봉 예정작을 불러오지 못했어요");
  results.forEach((r) => r.status === "rejected" && console.warn("[releases] 일부 실패:", r.reason));

  // 같은 영화가 극장·OTT 둘 다 이 달에 있으면 둘 다 표시 (서로 다른 날짜의 다른 공개)
  return ok.flatMap((r) => r.value).sort((a, b) => b.popularity - a.popularity);
}
