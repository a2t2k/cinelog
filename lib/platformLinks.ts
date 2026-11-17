// 플랫폼 바로가기 주소 — TMDB 는 플랫폼별 작품 페이지 주소를 주지 않으므로 각 플랫폼의 검색 결과로 연결
// (검색 주소는 2026-11 에 실제로 열리는지 확인함. 디즈니+·쿠팡플레이는 로그인 없이 검색 주소가 열리지 않아 홈으로 연결)

type LinkKind = "search" | "home";

const SEARCH: Record<string, (q: string) => string> = {
  Netflix: (q) => `https://www.netflix.com/search?q=${q}`, // 로그인 안 했으면 로그인 후 검색 결과로 이동
  왓챠: (q) => `https://watcha.com/search?query=${q}`,
  웨이브: (q) => `https://www.wavve.com/search?searchWord=${q}`,
  TVING: (q) => `https://www.tving.com/search?keyword=${q}`,
  "Apple TV+": (q) => `https://tv.apple.com/kr/search?term=${q}`,
  "Apple TV": (q) => `https://tv.apple.com/kr/search?term=${q}`,
  "Google Play": (q) => `https://play.google.com/store/search?q=${q}&c=movies`,
  Crunchyroll: (q) => `https://www.crunchyroll.com/search?q=${q}`,
};

const HOME: Record<string, string> = {
  "Disney+": "https://www.disneyplus.com/ko-kr",
  쿠팡플레이: "https://www.coupangplay.com",
};

// 플랫폼 대표 색 (바로가기 버튼 앞의 작은 점) — 로고 대신 색으로만 구분
const BRAND_COLOR: Record<string, string> = {
  Netflix: "#e50914",
  "Disney+": "#1b5cf5",
  "Apple TV+": "#d4d4d4",
  "Apple TV": "#d4d4d4",
  왓챠: "#ff0558",
  웨이브: "#1f6bff",
  TVING: "#ff153c",
  쿠팡플레이: "#9a9a9a",
  "Google Play": "#01875f",
  Crunchyroll: "#f47521",
};

export function platformColor(platform: string): string {
  return BRAND_COLOR[platform] ?? "var(--txt3)";
}

/**
 * 극장 상영작 예매 바로가기 (3사)
 * 메가박스만 작품 검색 주소가 열리고, CGV 는 검색 주소가 홈으로 넘어가며, 롯데시네마는 검색 주소가 없어 현재상영작 목록으로 연결
 */
export function theaterLinks(title: string): { name: string; url: string; color: string }[] {
  return [
    { name: "CGV", url: "https://www.cgv.co.kr", color: "#e71a0f" },
    { name: "롯데시네마", url: "https://www.lottecinema.co.kr/NLCHS/Movie/List?flag=1", color: "#f0a1a1" },
    { name: "메가박스", url: `https://www.megabox.co.kr/movie?searchText=${encodeURIComponent(title)}`, color: "#7a5cf0" },
  ];
}

/** 플랫폼에서 이 작품을 보러 가는 주소. 모르는 플랫폼이면 null */
export function platformLink(platform: string, title: string): { url: string; kind: LinkKind } | null {
  const search = SEARCH[platform];
  if (search) return { url: search(encodeURIComponent(title)), kind: "search" };
  const home = HOME[platform];
  return home ? { url: home, kind: "home" } : null;
}
