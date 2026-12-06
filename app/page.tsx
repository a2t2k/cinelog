"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";
import { AppMovie } from "@/lib/tmdb";
import SentimentReport from "@/components/SentimentReport";
import { prefetchReports } from "@/lib/prefetchReport";
import MovieCard from "@/components/MovieCard";
import ProfanityText from "@/components/ProfanityText";
import ReviewFields, { EMPTY_DRAFT, ReviewDraft, validateDraft } from "@/components/ReviewFields";
import { TurnstileState, useTurnstile } from "@/components/Turnstile";
import ReleaseCalendar from "@/components/ReleaseCalendar";
import HeroBackdrop from "@/components/HeroBackdrop";
import Logo from "@/components/Logo";
import { OPEN_RELEASE_CALENDAR } from "@/components/Navbar";
import { loadEditTokens, removeEditToken, saveEditToken } from "@/lib/editTokens";
import { usePagedMovies } from "@/lib/usePagedMovies";
import { CloseIcon, ExternalIcon, SearchIcon, StarIcon, Stars, UserIcon } from "@/components/icons";
import { platformColor, platformLink, theaterLinks } from "@/lib/platformLinks";

const PLATFORMS = [
  { name: '전체', value: 'all' },
  { name: 'Netflix', value: 'Netflix' },
  { name: 'Disney+', value: 'Disney+' },
  { name: '왓챠', value: '왓챠' },
  { name: '웨이브', value: '웨이브' },
  { name: 'TVING', value: 'TVING' },
  { name: 'Apple TV+', value: 'Apple TV+' },
];

const GENRES = [
  { name: '전체', value: 'all' },
  { name: '액션', value: 'action' },
  { name: '드라마', value: 'drama' },
  { name: '코미디', value: 'comedy' },
  { name: '스릴러', value: 'thriller' },
  { name: 'SF', value: 'sf' },
  { name: '로맨스', value: 'romance' },
  { name: '판타지', value: 'fantasy' },
  { name: '공포', value: 'horror' },
];

interface MovieDetail {
  id: string;
  title: string;
  titleEn?: string;
  overview: string;
  posterUrl: string;
  backdropUrl?: string;
  score: string;
  voteCount: number;
  year: string;
  mediaType: "movie" | "tv";
  director: string;
  cast: { name: string; character: string; profile: string | null }[];
  genres: string[];
  runtime?: number;
  platform: string; // 구독 플랫폼을 쉼표로 이은 한 줄 (없으면 '정보 없음')
  platforms: string[]; // 구독으로 시청 가능한 플랫폼 전부
  rentPlatforms: string[]; // 대여·구매로만 볼 수 있는 플랫폼
  theater: { status: 'showing' | 'upcoming' | 'no-ott'; date: string } | null; // 한국 극장 상영 상태 (영화만)
}

interface UserReview {
  id: string;
  uuid: string;
  movieId: string;
  movieTitle: string;
  moviePoster: string;
  moviePlatform: string;
  title: string;
  text: string;
  rating: number;
  sentiment: string;
  senClass: string;
  time: string;
  spoiler: boolean;
}

const INITIAL_REVIEWS: UserReview[] = [];

// 리뷰를 등록할 작품 (게시판에서 고른 AppMovie, 상세 모달의 MovieDetail 모두 해당)
type ReviewTarget = Pick<AppMovie, 'id' | 'title' | 'posterUrl' | 'platform'>;

// 작품 목록(인기·플랫폼·장르) 한 번에 보여줄 개수
const PAGE_SIZE = 20;
const popularUrl = (page: number) => `/api/popular?page=${page}`;

// 서버(/api/reviews) 리뷰 → 화면용 리뷰
interface ServerReview extends Omit<UserReview, 'id' | 'time'> {
  id: number;
  createdAt: string;
}

function toUserReview(r: ServerReview): UserReview {
  return { ...r, id: String(r.id), time: '익명 · ' + timeAgo(r.createdAt) };
}

function timeAgo(iso: string) {
  const sec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (sec < 60) return '방금 전';
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  if (sec < 86400 * 30) return `${Math.floor(sec / 86400)}일 전`;
  return new Date(iso).toLocaleDateString('ko-KR');
}

export default function HomePage() {
  // 트렌딩 / 메인 (전체 = 인기작, 플랫폼 선택 시 해당 플랫폼 작품)
  const trending = usePagedMovies(PAGE_SIZE);
  const movies = trending.items;
  const [activePlatform, setActivePlatform] = useState('all');

  // 장르 (전체 = 인기작)
  const genre = usePagedMovies(PAGE_SIZE);
  const [activeGenre, setActiveGenre] = useState('all');

  // 검색 + 자동완성
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<AppMovie[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestTimer = useRef<NodeJS.Timeout | null>(null);

  // 상세 모달
  const [detailMovie, setDetailMovie] = useState<MovieDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // 개봉 예정 달력 (내비게이션의 '개봉 예정' 버튼이 이벤트로 엶)
  const [showCalendar, setShowCalendar] = useState(false);
  useEffect(() => {
    const open = () => setShowCalendar(true);
    window.addEventListener(OPEN_RELEASE_CALENDAR, open);
    return () => window.removeEventListener(OPEN_RELEASE_CALENDAR, open);
  }, []);

  // 리뷰 게시판
  const [reviews, setReviews] = useState<UserReview[]>(INITIAL_REVIEWS);
  const [selectedMovie, setSelectedMovie] = useState<AppMovie | null>(null);
  const [reviewForm, setReviewForm] = useState<ReviewDraft>(EMPTY_DRAFT);
  const [showReviewToast, setShowReviewToast] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const boardCaptcha = useTurnstile();
  const [boardError, setBoardError] = useState<string | null>(null); // 리뷰 게시판 등록 실패 안내

  // 감성 점수 기반 추천 결과
  const [recommendations, setRecommendations] = useState<any[]>([]);

  // 작품 선택 자동완성 (리뷰 게시판용)
  const [movieSearchQuery, setMovieSearchQuery] = useState('');
  const [movieSuggestions, setMovieSuggestions] = useState<AppMovie[]>([]);
  const [showMovieSuggest, setShowMovieSuggest] = useState(false);
  const movieSuggestTimer = useRef<NodeJS.Timeout | null>(null);

  // 2번 — 보고싶다(위시리스트) 상태. key = "mediaType-id"
  const [wishlist, setWishlist] = useState<Record<string, AppMovie>>({});

  const toggleWishlist = (m: AppMovie) => {
    const key = `${m.mediaType}-${m.id}`;
    setWishlist((prev) => {
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = m;
      return next;
    });
  };

  const isWishlisted = (m: AppMovie) => !!wishlist[`${m.mediaType}-${m.id}`];

  // 내가 쓴 리뷰의 수정 토큰 (reviewId → token). 있으면 수정·삭제 가능
  const [editTokens, setEditTokens] = useState<Record<string, string>>({});

  // 저장된 리뷰 + 수정 토큰 불러오기
  useEffect(() => {
    setEditTokens(loadEditTokens());
    fetch('/api/reviews')
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setReviews(data.data.map(toUserReview));
      })
      .catch((e) => console.error('리뷰 불러오기 실패:', e));
  }, []);

  // '분석 중' 리뷰(서버가 막 켜져 모델을 받는 동안 먼저 저장된 리뷰)는 결과가 나올 때까지 3초마다 다시 확인
  const pendingIds = reviews.filter((r) => r.senClass === 'pending').map((r) => r.id).join(',');
  const [pendingPoll, setPendingPoll] = useState(0);
  useEffect(() => {
    if (!pendingIds) return;
    const timer = setTimeout(async () => {
      const fresh = await Promise.all(
        pendingIds.split(',').map((id) =>
          fetch(`/api/reviews/${id}`).then((r) => r.json()).catch(() => null)
        )
      );
      const byId = new Map<string, UserReview>();
      fresh.forEach((d) => { if (d?.success && d.data.senClass !== 'pending') byId.set(String(d.data.id), toUserReview(d.data)); });
      if (byId.size) setReviews((prev) => prev.map((r) => byId.get(r.id) ?? r));
      setPendingPoll((n) => n + 1); // 아직 남은 리뷰가 있으면 다시 예약
    }, 3000);
    return () => clearTimeout(timer);
  }, [pendingIds, pendingPoll]);

  // 초기 로딩
  const { load: loadTrending } = trending;
  const { load: loadGenre } = genre;
  useEffect(() => {
    loadTrending(popularUrl).then((data) => {
      // 상위 인기작 감성 리포트를 뒤에서 미리 분석
      if (data) prefetchReports(data.slice(0, 10));
    });
    loadGenre(popularUrl);
  }, [loadTrending, loadGenre]);

  // 플랫폼 변경
  const handlePlatformChange = async (platform: string) => {
    setActivePlatform(platform);
    await trending.load(
      platform === 'all' ? popularUrl : (p) => `/api/platform?name=${encodeURIComponent(platform)}&page=${p}`,
      `${platform}의 작품을 찾을 수 없어요. (한국 OTT는 TMDB 데이터가 부족할 수 있어요)`
    );
    if (platform !== 'all') {
      setTimeout(() => {
        document.getElementById('trending')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  };

  // 장르 변경
  const handleGenreChange = (key: string) => {
    setActiveGenre(key);
    genre.load(
      key === 'all' ? popularUrl : (p) => `/api/genre?key=${encodeURIComponent(key)}&page=${p}`,
      '해당 장르의 작품을 찾을 수 없어요'
    );
  };

  // 검색 자동완성 (디바운싱 200ms)
  useEffect(() => {
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (!searchQuery.trim()) {
      setSuggestions([]);
      return;
    }
    suggestTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/autocomplete?q=${encodeURIComponent(searchQuery)}`);
        const data = await res.json();
        if (data.success) setSuggestions(data.data);
      } catch (e) {
        console.error(e);
      }
    }, 200);
  }, [searchQuery]);

  // 메인 검색
  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    setShowSuggestions(false);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`);
      const data = await res.json();
      if (data.success) {
        trending.show(data.data);
        setActivePlatform('all'); // 검색은 플랫폼 무관
        setTimeout(() => {
          document.getElementById('trending')?.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSearching(false);
    }
  };

  // 자동완성 항목 클릭
  const handleSuggestionClick = (m: AppMovie) => {
    setSearchQuery(m.title);
    setShowSuggestions(false);
    openDetail(m);
  };

  // 작품 상세 모달
  const openDetail = async (m: AppMovie) => {
    setDetailLoading(true);
    setDetailMovie(null);
    try {
      const res = await fetch(`/api/detail?id=${m.id}&type=${m.mediaType}`);
      const data = await res.json();
      if (data.success) setDetailMovie(data.data);
    } catch (e) {
      console.error(e);
    } finally {
      setDetailLoading(false);
    }
  };

  // 리뷰 게시판 — 작품 선택 자동완성
  useEffect(() => {
    if (movieSuggestTimer.current) clearTimeout(movieSuggestTimer.current);
    if (!movieSearchQuery.trim()) {
      setMovieSuggestions([]);
      return;
    }
    movieSuggestTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/autocomplete?q=${encodeURIComponent(movieSearchQuery)}`);
        const data = await res.json();
        if (data.success) setMovieSuggestions(data.data);
      } catch (e) {
        console.error(e);
      }
    }, 200);
  }, [movieSearchQuery]);

  // 작품 선택 (리뷰용)
  const handleSelectMovieForReview = async (m: AppMovie) => {
    // 실제 플랫폼 정보 가져오기
    try {
      const res = await fetch(`/api/detail?id=${m.id}&type=${m.mediaType}`);
      const data = await res.json();
      if (data.success) {
        setSelectedMovie({
          ...m,
          platform: data.data.platform === '정보 없음' ? 'TMDB' : data.data.platform,
        });
      } else {
        setSelectedMovie(m);
      }
    } catch {
      setSelectedMovie(m);
    }
    setMovieSearchQuery('');
    setMovieSuggestions([]);
    setShowMovieSuggest(false);
  };

  // 리뷰 등록 (리뷰 게시판·작품 상세 모달 공통) → 실패 시 화면에 보여줄 안내 문구, 성공 시 null
  // (alert/confirm 같은 브라우저 기본 창은 일부 환경에서 뜨지 않으므로 안내는 폼 안에 표시)
  // 서버에서 감성 분석 후 DB 저장 (분석이 늦어지면 '분석 중'으로 먼저 저장되고 아래 폴링이 결과로 바꿈)
  // captcha: 해당 폼의 Turnstile — 토큰은 1회용이라 요청을 보낸 뒤에는 성공·실패와 상관없이 새로 발급
  const createReview = async (movie: ReviewTarget, draft: ReviewDraft, captcha: TurnstileState): Promise<string | null> => {
    const invalid = validateDraft(draft);
    if (invalid) return invalid;
    if (!captcha.token) return '보안 확인이 아직 끝나지 않았어요. 확인 표시가 뜬 뒤 다시 눌러주세요.';
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movieId: movie.id,
          movieTitle: movie.title,
          moviePoster: movie.posterUrl,
          moviePlatform: movie.platform,
          ...draft,
          captchaToken: captcha.token,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setReviews((prev) => [toUserReview(data.data), ...prev]);
      setEditTokens(saveEditToken(String(data.data.id), data.editToken));
    } catch (e) {
      // 5분 대기·보안 확인 실패 등 예상된 거절도 많아 경고로만 남김 (사용자에게는 폼 안에 안내)
      console.warn('리뷰 등록 실패:', e);
      // 서버가 알려준 이유 그대로 안내 (예: 같은 작품 5분 대기)
      return e instanceof Error && e.message ? e.message : '리뷰 등록에 실패했어요. 잠시 후 다시 시도해주세요.';
    } finally {
      captcha.reset();
    }
    setShowReviewToast(true);
    setTimeout(() => setShowReviewToast(false), 3000);
    return null;
  };

  // 리뷰 게시판에서 작성
  const handleSubmitReview = async () => {
    if (!selectedMovie) {
      setBoardError('작품을 선택해주세요!');
      return;
    }
    setAnalyzing(true);
    const error = await createReview(selectedMovie, reviewForm, boardCaptcha);
    setBoardError(error);
    if (!error) {
      setSelectedMovie(null);
      setReviewForm(EMPTY_DRAFT);
    }
    setAnalyzing(false);
  };

  const top10 = [...movies].sort((a, b) => parseFloat(b.score) - parseFloat(a.score)).slice(0, 10);

  // 리뷰가 바뀔 때마다 감성 기반 추천 갱신
  useEffect(() => {
    if (reviews.length === 0) {
      setRecommendations([]);
      return;
    }
    fetch('/api/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reviews: reviews.map((r) => ({
          movieId: r.movieId,
          movieTitle: r.movieTitle,
          moviePoster: r.moviePoster,
          moviePlatform: r.moviePlatform,
          sClass: r.senClass,
          rating: r.rating,
        })),
      }),
    })
      .then((res) => res.json())
      .then((data) => { if (data.success) setRecommendations(data.data); })
      .catch((e) => console.warn('추천 갱신 실패:', e));
  }, [reviews]);

  return (
    <div className="animate-fade-in" style={{ paddingTop: '64px' }}>
      {/* HERO — 배경은 인기작 포스터 벽 (배경만 잘라내고 섹션은 열어둬야 검색 자동완성 목록이 가려지지 않음) */}
      <section className="relative">
        <HeroBackdrop posters={movies.slice(0, 24).map((m) => m.posterUrl)} />
      <div className="container-x relative" style={{ paddingTop: 'clamp(64px, 11vw, 120px)', paddingBottom: 'clamp(32px, 5vw, 56px)' }}>
        <div className="eyebrow mb-6 flex items-center gap-3">
          <span className="h-px w-8" style={{ background: 'var(--gold)' }} />
          ANONYMOUS OTT REVIEWS
        </div>
        <h1 className="font-extrabold leading-[1.1] tracking-[-0.04em] mb-6" style={{ fontSize: 'clamp(2.5rem, 6.5vw, 4.5rem)', textShadow: '0 2px 24px rgba(0,0,0,0.5)' }}>
          당신의 솔직한<br />한 줄 <span className="text-gold-gradient">리뷰</span>
        </h1>
        <p className="leading-relaxed mb-10 max-w-lg" style={{ fontSize: '1.02rem', color: 'var(--txt2)' }}>
          넷플릭스, 디즈니+, 왓챠, 웨이브, 티빙, Apple TV+의 작품에 로그인 없이 리뷰를 남기세요.
          쌓인 리뷰는 감성 분석을 거쳐 작품별 평가로 정리됩니다.
        </p>

        {/* SEARCH BAR */}
        <div className="relative max-w-2xl">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setShowSuggestions(true); }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="작품 제목으로 검색"
              className="field"
              style={{ height: 52, paddingLeft: 18, paddingRight: 56, fontSize: '0.95rem', background: 'var(--card)' }}
            />
            {/* 입력창 안 오른쪽 금색 돋보기 — 마우스를 올리면 아래에 '검색' 말풍선 */}
            <div className="group absolute right-1.5 top-1/2 -translate-y-1/2">
              <button
                onClick={handleSearch}
                disabled={searching}
                className="w-10 h-10 rounded-md flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--gold-soft)] disabled:cursor-wait"
                style={{ color: 'var(--gold)' }}
                aria-label="검색"
              >
                {searching ? <span className="spinner" /> : <SearchIcon size={22} />}
              </button>
              <span
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 z-10"
                style={{ background: '#3a3a3c', color: 'var(--txt)' }}
                aria-hidden="true"
              >
                검색
              </span>
            </div>
          </div>

          {/* AUTOCOMPLETE DROPDOWN */}
          {showSuggestions && suggestions.length > 0 && (
            <div className="dropdown absolute left-0 right-0 mt-2 overflow-hidden z-50">
              {suggestions.map((s) => (
                <div key={`sug-${s.mediaType}-${s.id}`} onMouseDown={() => handleSuggestionClick(s)} className="dropdown-item">
                  <div className="relative flex-shrink-0 rounded-sm overflow-hidden" style={{ width: 34, height: 50 }}>
                    <Image src={s.posterUrl} alt={s.title} fill className="object-cover" sizes="34px" unoptimized />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{s.title}</div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--txt3)' }}>
                      {s.mediaType === 'tv' ? '시리즈' : '영화'} · {s.year}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 text-sm font-semibold flex-shrink-0" style={{ color: 'var(--txt2)' }}>
                    <StarIcon size={12} className="text-[var(--gold)]" /> {s.score}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      </section>

      {/* 보고 싶은 작품 */}
      {Object.keys(wishlist).length > 0 && (
        <section id="wishlist" className="container-x section">
          <div className="section-head">
            <h2 className="section-title">보고 싶은 작품</h2>
            <span className="section-meta">{Object.keys(wishlist).length}편</span>
          </div>
          <div className="poster-grid">
            {Object.values(wishlist).map((m) => (
              <MovieCard key={`w-${m.mediaType}-${m.id}`} movie={m} onClick={() => openDetail(m)} isWishlisted={true} onToggleWishlist={() => toggleWishlist(m)} />
            ))}
          </div>
        </section>
      )}

      {/* TRENDING */}
      <section id="trending" className="container-x section">
        <div className="section-head">
          <h2 className="section-title">{activePlatform === 'all' ? '지금 인기 있는 작품' : `${activePlatform} 인기 작품`}</h2>
          <span className="section-meta">{trending.visibleItems.length}편</span>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 mb-7 -mx-1 px-1">
          {PLATFORMS.map((p) => (
            <button
              key={p.value}
              onClick={() => handlePlatformChange(p.value)}
              disabled={trending.loading}
              className="chip"
              data-active={activePlatform === p.value}
            >
              {p.name}
            </button>
          ))}
        </div>

        {trending.error && <Notice>{trending.error}</Notice>}

        {trending.loading && (
          <div className="poster-grid">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="skeleton aspect-[2/3]" />
            ))}
          </div>
        )}

        {!trending.loading && !trending.error && (
          <>
            <div className="poster-grid">
              {trending.visibleItems.map((m) => (
                <MovieCard key={`${m.mediaType}-${m.id}`} movie={m} onClick={() => openDetail(m)} isWishlisted={isWishlisted(m)} onToggleWishlist={() => toggleWishlist(m)} />
              ))}
            </div>
            <ShowMore list={trending} />
          </>
        )}
      </section>

      {/* GENRES */}
      <section id="genres" className="container-x section">
        <div className="section-head">
          <h2 className="section-title">장르별 작품</h2>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 mb-7 -mx-1 px-1">
          {GENRES.map((g) => (
            <button
              key={g.value}
              onClick={() => handleGenreChange(g.value)}
              disabled={genre.loading}
              className="chip"
              data-active={activeGenre === g.value}
            >
              {g.name}
            </button>
          ))}
        </div>

        {genre.error && <Notice>{genre.error}</Notice>}

        {genre.loading && (
          <div className="poster-grid">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="skeleton aspect-[2/3]" />
            ))}
          </div>
        )}

        {!genre.loading && !genre.error && (
          <>
            <div className="poster-grid">
              {genre.visibleItems.map((m) => (
                <MovieCard key={`g-${m.mediaType}-${m.id}`} movie={m} onClick={() => openDetail(m)} isWishlisted={isWishlisted(m)} onToggleWishlist={() => toggleWishlist(m)} />
              ))}
            </div>
            <ShowMore list={genre} />
          </>
        )}
      </section>

      {/* TOP 10 */}
      <section id="toprated" className="container-x section">
        <div className="section-head">
          <h2 className="section-title">평점 TOP 10</h2>
          <span className="section-meta">TMDB 평점 기준</span>
        </div>

        <ol className="grid gap-x-10" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 420px), 1fr))' }}>
          {top10.map((m, i) => (
            <li key={`${m.mediaType}-${m.id}`}>
              <button
                onClick={() => openDetail(m)}
                className="group w-full flex items-center gap-4 py-3.5 text-left cursor-pointer"
                style={{ borderBottom: '1px solid var(--border)' }}
              >
                <span className="w-7 text-lg font-semibold tabular-nums" style={{ color: i < 3 ? 'var(--gold)' : 'var(--txt3)' }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="relative flex-shrink-0 rounded-sm overflow-hidden" style={{ width: 44, height: 66 }}>
                  <Image src={m.posterUrl} alt={m.title} fill className="object-cover" sizes="44px" unoptimized />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[0.95rem] truncate transition-colors group-hover:text-[var(--gold)]">{m.title}</div>
                  <div className="text-xs mt-1" style={{ color: 'var(--txt3)' }}>
                    {m.mediaType === 'tv' ? '시리즈' : '영화'} · {m.year}
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 font-semibold tabular-nums" style={{ color: 'var(--txt)' }}>
                  <StarIcon size={13} className="text-[var(--gold)]" /> {m.score}
                </div>
              </button>
            </li>
          ))}
        </ol>
      </section>

      {/* 감성 기반 추천 */}
      {recommendations.length > 0 && (
        <section id="recommend" className="container-x section">
          <div className="section-head">
            <h2 className="section-title">리뷰 기반 추천</h2>
            <span className="section-meta">긍정 리뷰 비율 70% + 평균 별점 30%</span>
          </div>
          <ol className="grid gap-x-10" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 420px), 1fr))' }}>
            {recommendations.map((rec, i) => (
              <li key={rec.movieId} className="flex items-center gap-4 py-3.5" style={{ borderBottom: '1px solid var(--border)' }}>
                <span className="w-7 text-lg font-semibold tabular-nums" style={{ color: i < 3 ? 'var(--gold)' : 'var(--txt3)' }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="relative flex-shrink-0 rounded-sm overflow-hidden" style={{ width: 44, height: 66 }}>
                  <Image src={rec.moviePoster} alt={rec.movieTitle} fill className="object-cover" sizes="44px" unoptimized />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[0.95rem] truncate">{rec.movieTitle}</div>
                  <div className="text-xs mt-1" style={{ color: 'var(--txt3)' }}>
                    긍정 {rec.posRatio}% · 평균 {rec.avgRating}점 · 리뷰 {rec.reviewCount}개
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-semibold tabular-nums leading-none" style={{ color: 'var(--gold)' }}>{rec.recommendScore}</div>
                  <div className="text-[0.7rem] mt-1" style={{ color: 'var(--txt3)' }}>추천도</div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* 리뷰 */}
      <section id="reviews" className="container-x section" style={{ paddingBottom: '96px' }}>
        <div className="section-head">
          <h2 className="section-title">리뷰</h2>
          <span className="section-meta">전체 {reviews.length}개</span>
        </div>

        <div className="grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)] items-start">
          {/* 리뷰 작성 폼 */}
          <div id="write" className="surface p-6 lg:sticky lg:top-24" style={{ scrollMarginTop: '88px' }}>
            <div className="text-base font-semibold">리뷰 쓰기</div>
            <div className="text-xs mt-1 mb-6" style={{ color: 'var(--txt3)' }}>로그인 없이 익명으로 등록됩니다.</div>

            {/* 작품 선택 */}
            <label className="label">작품</label>
            {!selectedMovie ? (
              <div className="relative">
                <input
                  type="text"
                  value={movieSearchQuery}
                  onChange={(e) => { setMovieSearchQuery(e.target.value); setShowMovieSuggest(true); }}
                  onFocus={() => setShowMovieSuggest(true)}
                  onBlur={() => setTimeout(() => setShowMovieSuggest(false), 200)}
                  placeholder="제목을 검색해서 선택하세요"
                  className="field"
                />
                {showMovieSuggest && movieSuggestions.length > 0 && (
                  <div className="dropdown absolute left-0 right-0 mt-2 overflow-y-auto z-30" style={{ maxHeight: 320 }}>
                    {movieSuggestions.map((s) => (
                      <div key={`msug-${s.mediaType}-${s.id}`} onMouseDown={() => handleSelectMovieForReview(s)} className="dropdown-item">
                        <div className="relative flex-shrink-0 rounded-sm overflow-hidden" style={{ width: 30, height: 44 }}>
                          <Image src={s.posterUrl} alt={s.title} fill className="object-cover" sizes="30px" unoptimized />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm truncate">{s.title}</div>
                          <div className="text-xs mt-0.5" style={{ color: 'var(--txt3)' }}>
                            {s.mediaType === 'tv' ? '시리즈' : '영화'} · {s.year}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-3 p-2.5 rounded-md" style={{ background: 'var(--bg2)', border: '1px solid var(--border2)' }}>
                <div className="relative flex-shrink-0 rounded-sm overflow-hidden" style={{ width: 36, height: 54 }}>
                  <Image src={selectedMovie.posterUrl} alt={selectedMovie.title} fill className="object-cover" sizes="36px" unoptimized />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm truncate">{selectedMovie.title}</div>
                  <div className="text-xs mt-1" style={{ color: 'var(--txt3)' }}>
                    {selectedMovie.mediaType === 'tv' ? '시리즈' : '영화'} · {selectedMovie.year} · {selectedMovie.platform}
                  </div>
                </div>
                <button onClick={() => setSelectedMovie(null)} className="link-muted text-xs px-2">변경</button>
              </div>
            )}

            {selectedMovie && (
              <>
                <div className="mt-5">
                  <ReviewFields value={reviewForm} onChange={setReviewForm} />
                </div>
                <div className="mt-5">{boardCaptcha.widget}</div>

                <FormMessage message={boardError} />
                <button onClick={handleSubmitReview} disabled={analyzing} className="btn btn-primary w-full mt-6" style={{ height: 44 }}>
                  {analyzing ? (<><span className="spinner" /> 등록 중</>) : '등록하기'}
                </button>
              </>
            )}
          </div>

          {/* 통계 + 리뷰 목록 */}
          <div className="min-w-0">
            {reviews.length === 0 ? (
              <div className="py-20 text-center text-sm rounded-lg" style={{ color: 'var(--txt3)', border: '1px dashed var(--border2)' }}>
                아직 작성된 리뷰가 없습니다.<br />첫 리뷰를 남겨보세요.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {reviews.map((rv) => (
                  <ReviewCard
                    key={rv.id}
                    rv={rv}
                    editToken={editTokens[rv.id]}
                    onUpdated={(updated) => setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))}
                    onDeleted={() => {
                      setReviews((prev) => prev.filter((r) => r.id !== rv.id));
                      setEditTokens(removeEditToken(rv.id));
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: '1px solid var(--border)' }}>
        <div className="container-x py-12 grid gap-10 grid-cols-2 md:grid-cols-[2fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <div className="mb-4"><Logo /></div>
            <p className="text-[0.82rem] leading-relaxed max-w-xs" style={{ color: 'var(--txt3)' }}>
              로그인 없이 쓰는 OTT 리뷰.<br />
              리뷰 감성 분석으로 작품의 실제 평가를 보여줍니다.
            </p>
          </div>
          <div>
            <h4 className="text-xs font-semibold mb-4" style={{ color: 'var(--txt2)' }}>플랫폼</h4>
            {PLATFORMS.filter((p) => p.value !== 'all').map((p) => (
              <button key={p.value} onClick={() => handlePlatformChange(p.value)} className="link-muted block text-[0.82rem] mb-2.5">
                {p.name}
              </button>
            ))}
          </div>
          <div>
            <h4 className="text-xs font-semibold mb-4" style={{ color: 'var(--txt2)' }}>장르</h4>
            {GENRES.filter((g) => g.value !== 'all').map((g) => (
              <button
                key={g.value}
                onClick={() => {
                  handleGenreChange(g.value);
                  setTimeout(() => document.getElementById('genres')?.scrollIntoView({ behavior: 'smooth' }), 100);
                }}
                className="link-muted block text-[0.82rem] mb-2.5"
              >
                {g.name}
              </button>
            ))}
          </div>
        </div>
        {/* 데이터 출처 표기 — TMDB API 이용 약관(필수 문구), 스트리밍 정보는 TMDB 가 JustWatch 에서 받아오므로 함께 표기 */}
        <div
          className="container-x py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs leading-relaxed"
          style={{ color: 'var(--txt3)', borderTop: '1px solid var(--border)' }}
        >
          <span suppressHydrationWarning>© {new Date().getFullYear()} CINELOG</span>
          <span>
            작품 정보{' '}
            <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer" className="link-muted underline-offset-2 hover:underline">TMDB</a>
            {' · '}스트리밍 정보{' '}
            <a href="https://www.justwatch.com/kr" target="_blank" rel="noopener noreferrer" className="link-muted underline-offset-2 hover:underline">JustWatch</a>
            {' · '}리뷰 데이터{' '}
            <a href="https://trakt.tv" target="_blank" rel="noopener noreferrer" className="link-muted underline-offset-2 hover:underline">Trakt</a>
            {/* 영어 감성 모델 — CC BY 4.0 저작자 표시 */}
            {' · '}영어 감성 분석{' '}
            <a href="https://huggingface.co/cardiffnlp/twitter-roberta-base-sentiment-latest" target="_blank" rel="noopener noreferrer" className="link-muted underline-offset-2 hover:underline">Cardiff NLP</a>
            {' '}(CC BY 4.0)
            <br className="sm:hidden" />
            <span className="hidden sm:inline"> · </span>
            이 서비스는 TMDB API를 사용하지만 TMDB의 보증이나 인증을 받지 않았습니다.
          </span>
        </div>
      </footer>

      {/* 개봉 예정 달력 — 작품을 누르면 상세 모달이 달력 위에 뜨고, 닫으면 달력으로 돌아옴 */}
      {showCalendar && (
        <ReleaseCalendar
          onClose={() => setShowCalendar(false)}
          onSelect={openDetail}
          paused={detailLoading || detailMovie !== null}
        />
      )}

      {/* 상세 모달 */}
      {(detailLoading || detailMovie) && (
        <DetailModal
          loading={detailLoading}
          movie={detailMovie}
          onClose={() => setDetailMovie(null)}
          onSubmitReview={(m, draft, captcha) =>
            createReview({ ...m, platform: m.platform === '정보 없음' ? 'TMDB' : m.platform }, draft, captcha)
          }
        />
      )}

      {/* TOAST */}
      {showReviewToast && (
        <div
          className="fixed bottom-6 right-6 left-6 sm:left-auto px-5 py-3.5 rounded-md text-sm font-medium z-[999] animate-fade-in"
          style={{ background: 'var(--card)', border: '1px solid var(--border2)', borderLeft: '3px solid var(--gold)', boxShadow: '0 12px 32px rgba(0,0,0,0.5)' }}
          role="status"
        >
          리뷰가 등록되었습니다.
        </div>
      )}
    </div>
  );
}

// 폼 안에 띄우는 안내 문구 (등록·수정·삭제 실패 등). 브라우저 기본 alert 대신 사용
function FormMessage({ message, className = 'mt-5' }: { message: string | null; className?: string }) {
  if (!message) return null;
  return (
    <p
      className={`${className} text-sm leading-relaxed px-3.5 py-2.5 rounded-md`}
      style={{ color: 'var(--neg)', background: 'rgba(217,119,111,0.08)', border: '1px solid rgba(217,119,111,0.25)' }}
      role="alert"
    >
      {message}
    </p>
  );
}

// "Netflix, 왓챠" 처럼 플랫폼 이름만 강조하고 쉼표는 흐리게
// 볼 수 있는 플랫폼 목록 + 플랫폼별 바로가기 (새 탭에서 해당 플랫폼의 작품 검색 결과 / 홈으로 이동)
// 버튼은 차분한 무채색 + 플랫폼 색 점으로 구분하고, 마우스를 올렸을 때만 금색으로 강조
// primary: 구독으로 시청 가능, 아니면 대여·구매(글자를 한 단계 흐리게)
function PlatformLinks({ label, names, title, primary = false }: { label: string; names: string[]; title: string; primary?: boolean }) {
  return (
    <div className={primary ? 'mt-4' : 'mt-3'}>
      <div className="text-[0.7rem] font-semibold tracking-wide mb-2" style={{ color: 'var(--txt3)' }}>{label}</div>
      <div className="flex flex-wrap gap-2">
        {names.map((name) => {
          const link = platformLink(name, title);
          return (
            <LinkChip
              key={name}
              name={name}
              color={platformColor(name)}
              url={link?.url}
              hint={link?.kind === 'search' ? `${name}에서 '${title}' 검색` : `${name} 홈으로 이동`}
              muted={!primary}
            />
          );
        })}
      </div>
    </div>
  );
}

// 극장 상영 상태 (영화만) — 상영 중·개봉 예정이면 극장 3사 바로가기, 개봉 후 OTT 가 아직 없으면 안내 문구
function TheaterInfo({ theater, title }: { theater: NonNullable<MovieDetail['theater']>; title: string }) {
  const [y, m, d] = theater.date.split('-').map(Number);
  const dateLabel = `${m}월 ${d}일`;
  if (theater.status === 'no-ott') {
    return (
      <div className="text-xs mt-4" style={{ color: 'var(--txt3)' }}>
        {y}년 {dateLabel} 극장 개봉 · 아직 OTT에서 볼 수 없어요
      </div>
    );
  }
  const showing = theater.status === 'showing';
  return (
    <div className="mt-4">
      <div className="text-[0.7rem] font-semibold tracking-wide mb-2 flex items-center gap-1.5" style={{ color: 'var(--txt3)' }}>
        <span style={{ color: showing ? 'var(--gold)' : 'var(--txt2)' }}>{showing ? '극장 상영 중' : '극장 개봉 예정'}</span>
        <span>· {dateLabel}{showing ? ' 개봉' : ''}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {theaterLinks(title).map((t) => (
          <LinkChip key={t.name} name={t.name} color={t.color} url={t.url} hint={`${t.name}에서 예매하기`} />
        ))}
      </div>
    </div>
  );
}

// 바로가기 버튼 — 무채색 + 색 점, 마우스를 올리면 금색. url 이 없으면 이름만 표시
function LinkChip({ name, color, url, hint, muted = false }: { name: string; color: string; url?: string; hint: string; muted?: boolean }) {
  const base = `inline-flex items-center gap-2 h-8 px-3 rounded-md text-[0.8rem] font-medium border border-[var(--border2)] bg-[var(--card)] ${
    muted ? 'text-[var(--txt2)]' : 'text-[var(--txt)]'
  }`;
  const body = (
    <>
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: color }} />
      <span>{name}</span>
    </>
  );
  if (!url) return <span className={base}>{body}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`${base} group transition-colors hover:border-[var(--border-gold)] hover:text-[var(--gold)]`}
      title={hint}
      aria-label={`${hint} (새 탭)`}
    >
      {body}
      <ExternalIcon size={12} className="opacity-50 transition-opacity group-hover:opacity-100" />
    </a>
  );
}

// 작품 목록 아래 더보기 버튼 (더 없으면 안내 문구)
function ShowMore({ list }: { list: ReturnType<typeof usePagedMovies> }) {
  if (list.canShowMore) {
    return (
      <div className="mt-10 flex justify-center">
        <button onClick={list.showMore} disabled={list.loadingMore} className="btn btn-ghost" style={{ height: 44, minWidth: 160 }}>
          {list.loadingMore ? (<><span className="spinner" /> 불러오는 중</>) : '더보기'}
        </button>
      </div>
    );
  }
  if (list.items.length <= PAGE_SIZE) return null;
  return <div className="mt-10 text-center py-4 text-sm" style={{ color: 'var(--txt3)' }}>마지막 작품입니다</div>;
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-4 py-3.5 rounded-md text-sm mb-6" style={{ background: 'var(--card)', border: '1px solid var(--border)', borderLeft: '3px solid var(--neg)', color: 'var(--txt2)' }}>
      {children}
    </div>
  );
}

const SENTIMENT_COLOR: Record<string, string> = { pos: 'var(--pos)', neu: 'var(--neu)', neg: 'var(--neg)', pending: 'var(--txt3)' };

function ReviewCard({
  rv,
  editToken,
  onUpdated,
  onDeleted,
}: {
  rv: UserReview;
  editToken?: string; // 있으면 내가 쓴 리뷰 → 수정·삭제 가능
  onUpdated: (r: UserReview) => void;
  onDeleted: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: rv.title, text: rv.text, rating: rv.rating, spoiler: rv.spoiler });
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false); // 삭제 확인 단계 (브라우저 confirm 대신 카드 안에서)
  const hidden = rv.spoiler && !revealed;

  const request = async (method: 'PATCH' | 'DELETE', body?: object) => {
    const res = await fetch(`/api/reviews/${rv.id}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Edit-Token': editToken ?? '' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);
    return data;
  };

  const handleSave = async () => {
    const invalid = validateDraft(form);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await request('PATCH', form);
      onUpdated(toUserReview(data.data));
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : '수정에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await request('DELETE');
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : '삭제에 실패했어요.');
      setConfirmingDelete(false);
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <article className="surface p-5">
        <div className="text-xs truncate mb-3" style={{ color: 'var(--txt3)' }}>{rv.movieTitle} · 리뷰 수정</div>
        <ReviewFields value={form} onChange={setForm} compact />
        <FormMessage message={error} className="mt-4" />
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={() => setEditing(false)} disabled={busy} className="btn btn-ghost" style={{ height: 36 }}>취소</button>
          <button onClick={handleSave} disabled={busy} className="btn btn-primary" style={{ height: 36 }}>
            {busy ? (<><span className="spinner" /> 저장 중</>) : '저장'}
          </button>
        </div>
      </article>
    );
  }

  return (
    <article className="surface p-5">
      <div className="flex items-start gap-3.5">
        <div className="relative flex-shrink-0 rounded-sm overflow-hidden" style={{ width: 40, height: 60 }}>
          <Image src={rv.moviePoster} alt={rv.movieTitle} fill className="object-cover" sizes="40px" unoptimized />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs truncate" style={{ color: 'var(--txt3)' }}>
                {rv.movieTitle}{rv.moviePlatform && rv.moviePlatform !== 'TMDB' ? ` · ${rv.moviePlatform}` : ''}
              </div>
              {/* 제목은 선택 사항 — 없으면 줄 자체를 생략 */}
              {(hidden || rv.title) && (
                <div className="font-semibold text-[0.95rem] mt-1 truncate">{hidden ? '스포일러가 포함된 리뷰' : <ProfanityText text={rv.title} />}</div>
              )}
            </div>
            <Stars value={rv.rating} />
          </div>

          <div className="relative mt-2">
            <p
              className="text-sm leading-relaxed transition-[filter]"
              style={{ color: 'var(--txt2)', filter: hidden ? 'blur(6px)' : 'none', userSelect: hidden ? 'none' : 'auto' }}
              aria-hidden={hidden}
            >
              <ProfanityText text={rv.text} />
            </p>
            {hidden && (
              <div className="absolute inset-0 flex items-center justify-center">
                <button onClick={() => setRevealed(true)} className="btn btn-ghost" style={{ height: 32, background: 'var(--card)' }}>
                  내용 보기
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 mt-3 text-xs" style={{ color: 'var(--txt3)' }}>
            <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: SENTIMENT_COLOR[rv.senClass] }}>
              <span
                className={`w-1.5 h-1.5 rounded-full${rv.senClass === 'pending' ? ' animate-pulse' : ''}`}
                style={{ background: SENTIMENT_COLOR[rv.senClass] }}
              />
              {rv.senClass === 'pending' ? '감성 분석 중…' : rv.sentiment}
            </span>
            <span>·</span>
            <span>{rv.uuid}</span>
            <span>·</span>
            <span>{rv.time.replace('익명 · ', '')}</span>
            {rv.spoiler && (<><span>·</span><span>스포일러</span></>)}
            {editToken && (
              <span className="ml-auto flex gap-3 flex-shrink-0">
                <button
                  onClick={() => {
                    setForm({ title: rv.title, text: rv.text, rating: rv.rating, spoiler: rv.spoiler });
                    setError(null);
                    setConfirmingDelete(false);
                    setEditing(true);
                  }}
                  disabled={busy}
                  className="link-muted"
                >
                  수정
                </button>
                <button onClick={() => setConfirmingDelete(true)} disabled={busy || confirmingDelete} className="link-muted">
                  삭제
                </button>
              </span>
            )}
          </div>

          {/* 삭제 확인 (카드 안에서) */}
          {confirmingDelete && (
            <div
              className="mt-3 flex items-center justify-between gap-3 flex-wrap px-3.5 py-2.5 rounded-md text-sm"
              style={{ background: 'var(--bg2)', border: '1px solid var(--border2)' }}
              role="alertdialog"
              aria-label="리뷰 삭제 확인"
            >
              <span style={{ color: 'var(--txt2)' }}>이 리뷰를 삭제할까요? 삭제하면 되돌릴 수 없어요.</span>
              <span className="flex gap-2">
                <button onClick={() => setConfirmingDelete(false)} disabled={busy} className="btn btn-ghost" style={{ height: 32 }}>
                  취소
                </button>
                <button
                  onClick={handleDelete}
                  disabled={busy}
                  className="btn"
                  style={{ height: 32, background: 'var(--neg)', color: 'var(--bg)' }}
                >
                  {busy ? (<><span className="spinner" /> 삭제 중</>) : '삭제'}
                </button>
              </span>
            </div>
          )}
          <FormMessage message={error} className="mt-3" />
        </div>
      </div>
    </article>
  );
}

function DetailModal({
  loading,
  movie,
  onClose,
  onSubmitReview,
}: {
  loading: boolean;
  movie: MovieDetail | null;
  onClose: () => void;
  onSubmitReview: (m: MovieDetail, draft: ReviewDraft, captcha: TurnstileState) => Promise<string | null>; // 실패 안내 or null
}) {
  const captcha = useTurnstile();
  // 모달 안에서 바로 리뷰 작성
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState<ReviewDraft>(EMPTY_DRAFT);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // 리뷰 등록 후 감성 리포트를 다시 불러오기 위한 번호 (SentimentReport key 에 사용)
  const [reportVersion, setReportVersion] = useState(0);
  const formRef = useRef<HTMLDivElement>(null);

  const openForm = () => {
    setWriting(true);
    setSubmitted(false);
    setFormError(null);
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const handleSubmit = async () => {
    if (!movie) return;
    setSubmitting(true);
    const error = await onSubmitReview(movie, draft, captcha);
    setFormError(error);
    if (!error) {
      setWriting(false);
      setDraft(EMPTY_DRAFT);
      setSubmitted(true);
      setReportVersion((v) => v + 1);
    }
    setSubmitting(false);
  };

  // 작성 중인 리뷰가 있으면 닫기 전에 모달 안에서 확인 (한 번 더 닫으면 그대로 닫힘)
  const hasDraft = writing && (draft.title.trim() !== '' || draft.text.trim() !== '');
  const [confirmClose, setConfirmClose] = useState(false);
  const requestClose = useCallback(() => {
    if (hasDraft && !confirmClose) {
      setConfirmClose(true);
      return;
    }
    onClose();
  }, [hasDraft, confirmClose, onClose]);

  // ESC 로 닫기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && requestClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestClose]);

  const subHead = 'text-xs font-semibold mb-3 tracking-wide';

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-6 animate-fade-in"
      style={{ background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(6px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) requestClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative rounded-lg max-w-4xl w-full max-h-[92vh] overflow-y-auto"
        style={{ background: 'var(--bg2)', border: '1px solid var(--border2)' }}
      >
        <button
          onClick={requestClose}
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-md flex items-center justify-center cursor-pointer"
          style={{ background: 'rgba(11,11,12,0.7)', color: 'var(--txt)' }}
          aria-label="닫기"
        >
          <CloseIcon />
        </button>

        {/* 작성 중 닫기 확인 — 모달 맨 위에 고정 */}
        {confirmClose && (
          <div
            className="sticky top-0 z-30 flex items-center justify-between gap-3 flex-wrap px-5 py-3 sm:px-8 text-sm"
            style={{ background: 'var(--card)', borderBottom: '1px solid var(--border2)' }}
            role="alertdialog"
            aria-label="작성 중 닫기 확인"
          >
            <span style={{ color: 'var(--txt2)' }}>작성 중인 리뷰가 사라집니다. 닫을까요?</span>
            <span className="flex gap-2">
              <button onClick={() => setConfirmClose(false)} className="btn btn-ghost" style={{ height: 32 }}>계속 작성</button>
              <button onClick={onClose} className="btn btn-primary" style={{ height: 32 }}>닫기</button>
            </span>
          </div>
        )}

        {loading && (
          <div className="py-24 flex justify-center">
            <span className="inline-flex items-center gap-2 text-sm" style={{ color: 'var(--txt2)' }}>
              <span className="spinner" /> 작품 정보를 불러오는 중
            </span>
          </div>
        )}

        {movie && (
          <>
            {movie.backdropUrl && (
              <div className="relative h-44 sm:h-60 overflow-hidden">
                <Image src={movie.backdropUrl} alt="" fill className="object-cover opacity-70" unoptimized />
                <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(17,17,18,0.2) 0%, var(--bg2) 100%)' }} />
              </div>
            )}

            <div className="px-5 pb-8 sm:px-8">
              {/* relative: 배경 이미지 위로 올라간 제목 줄이 배경 그라데이션(absolute)에 가려지지 않도록 */}
              <div className="relative flex gap-5 sm:gap-7 mb-8" style={{ marginTop: movie.backdropUrl ? '-72px' : '32px' }}>
                <div className="relative flex-shrink-0 rounded-md overflow-hidden w-[104px] h-[156px] sm:w-[150px] sm:h-[225px]" style={{ boxShadow: '0 12px 32px rgba(0,0,0,0.6), inset 0 0 0 1px var(--border)' }}>
                  <Image src={movie.posterUrl} alt={movie.title} fill className="object-cover" sizes="150px" unoptimized />
                </div>

                <div className="flex-1 min-w-0 self-end pb-1">
                  <h2 className="text-xl sm:text-[1.75rem] font-bold leading-tight tracking-[-0.02em]">{movie.title}</h2>
                  {movie.titleEn && movie.titleEn !== movie.title && (
                    <div className="text-sm mt-1" style={{ color: 'var(--txt3)' }}>{movie.titleEn}</div>
                  )}

                  <div className="flex items-center gap-x-2.5 gap-y-1 mt-4 flex-wrap text-sm" style={{ color: 'var(--txt2)' }}>
                    <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--txt)' }}>
                      <StarIcon size={14} className="text-[var(--gold)]" /> {movie.score}
                      <span className="text-xs font-normal" style={{ color: 'var(--txt3)' }}>({movie.voteCount.toLocaleString()})</span>
                    </span>
                    <span style={{ color: 'var(--txt3)' }}>·</span>
                    <span>{movie.year}</span>
                    <span style={{ color: 'var(--txt3)' }}>·</span>
                    <span>{movie.mediaType === 'tv' ? '시리즈' : '영화'}</span>
                    {movie.runtime ? (<><span style={{ color: 'var(--txt3)' }}>·</span><span>{movie.runtime}분</span></>) : null}
                  </div>

                  {movie.genres.length > 0 && (
                    <div className="text-sm mt-1.5" style={{ color: 'var(--txt3)' }}>{movie.genres.join(' · ')}</div>
                  )}

                  {movie.platforms.length > 0 && (
                    <PlatformLinks label="시청 가능" names={movie.platforms} title={movie.title} primary />
                  )}
                  {movie.rentPlatforms.length > 0 && (
                    <PlatformLinks label="대여·구매" names={movie.rentPlatforms} title={movie.title} />
                  )}
                  {movie.theater && <TheaterInfo theater={movie.theater} title={movie.title} />}
                </div>
              </div>

              {movie.overview && (
                <div className="mb-10">
                  <h3 className={subHead} style={{ color: 'var(--txt3)' }}>줄거리</h3>
                  <p className="text-[0.92rem] leading-[1.75]" style={{ color: 'var(--txt2)' }}>{movie.overview}</p>
                </div>
              )}

              {/* 감성 리포트 */}
              <SentimentReport key={`${movie.mediaType}-${movie.id}-${reportVersion}`} id={movie.id} mediaType={movie.mediaType} />

              <div className="mb-10">
                <h3 className={subHead} style={{ color: 'var(--txt3)' }}>{movie.mediaType === 'tv' ? '제작' : '감독'}</h3>
                <p className="text-sm" style={{ color: 'var(--txt)' }}>{movie.director}</p>
              </div>

              {movie.cast.length > 0 && (
                <div className="mb-10">
                  <h3 className={subHead} style={{ color: 'var(--txt3)' }}>출연</h3>
                  <div className="grid gap-x-3 gap-y-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))' }}>
                    {movie.cast.map((c) => (
                      <div key={c.name} className="text-center min-w-0">
                        <div className="relative mx-auto rounded-full overflow-hidden mb-2 flex items-center justify-center" style={{ width: 64, height: 64, background: 'var(--card)', color: 'var(--txt3)' }}>
                          {c.profile ? (
                            <Image src={c.profile} alt={c.name} fill className="object-cover" sizes="64px" unoptimized />
                          ) : (
                            <UserIcon />
                          )}
                        </div>
                        <div className="font-medium text-[0.82rem] truncate">{c.name}</div>
                        {c.character && <div className="text-xs truncate mt-0.5" style={{ color: 'var(--txt3)' }}>{c.character}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div ref={formRef} className="scroll-mt-4">
                {writing ? (
                  <div className="surface p-5 sm:p-6">
                    <div className="flex items-baseline justify-between mb-5">
                      <h3 className="font-semibold">이 작품 리뷰 쓰기</h3>
                      <span className="text-xs" style={{ color: 'var(--txt3)' }}>로그인 없이 익명으로 등록됩니다</span>
                    </div>
                    <ReviewFields value={draft} onChange={setDraft} />
                    <div className="mt-5">{captcha.widget}</div>
                    <FormMessage message={formError} />
                    <div className="flex gap-2 mt-6">
                      <button onClick={() => { setWriting(false); setFormError(null); }} disabled={submitting} className="btn btn-ghost" style={{ height: 44, minWidth: 96 }}>
                        취소
                      </button>
                      <button onClick={handleSubmit} disabled={submitting} className="btn btn-primary flex-1" style={{ height: 44 }}>
                        {submitting ? (<><span className="spinner" /> 등록 중</>) : '등록하기'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {submitted && (
                      <p className="text-sm text-center mb-3" style={{ color: 'var(--txt2)' }} role="status">
                        리뷰가 등록되었습니다. 감성 리포트에 반영되었어요.
                      </p>
                    )}
                    <button onClick={openForm} className="btn btn-primary w-full" style={{ height: 48 }}>
                      {submitted ? '리뷰 하나 더 쓰기' : '이 작품 리뷰 쓰기'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
