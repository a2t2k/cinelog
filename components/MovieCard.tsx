"use client";

import { useRef } from "react";
import Image from "next/image";
import { AppMovie } from "@/lib/tmdb";
import { prefetchReport } from "@/lib/prefetchReport";
import { BookmarkIcon, StarIcon } from "@/components/icons";

export default function MovieCard({
  movie,
  onClick,
  isWishlisted,
  onToggleWishlist,
}: {
  movie: AppMovie;
  onClick?: () => void;
  isWishlisted?: boolean;
  onToggleWishlist?: () => void;
}) {
  // 마우스를 잠깐(0.3초) 올려두면 감성 리포트 미리 분석 시작
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onHoverStart = () => {
    hoverTimer.current = setTimeout(() => prefetchReport(movie, true), 300);
  };
  const onHoverEnd = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  };

  return (
    <div
      onClick={onClick}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      className="group cursor-pointer min-w-0"
    >
      <div
        className="relative w-full aspect-[2/3] overflow-hidden rounded-md"
        style={{ background: "var(--card)", boxShadow: "inset 0 0 0 1px var(--border)" }}
      >
        <Image
          src={movie.posterUrl}
          alt={movie.title}
          fill
          className="object-cover transition-[opacity,transform] duration-300 group-hover:scale-[1.03] group-hover:opacity-90"
          sizes="(max-width: 640px) 50vw, 200px"
          unoptimized
        />
        {onToggleWishlist && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleWishlist(); }}
            className={`absolute top-2 right-2 z-10 flex items-center justify-center rounded-md transition-opacity cursor-pointer ${
              isWishlisted ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            }`}
            style={{
              width: 30,
              height: 30,
              background: "rgba(11,11,12,0.75)",
              color: isWishlisted ? "var(--gold)" : "#fff",
              backdropFilter: "blur(6px)",
            }}
            aria-label={isWishlisted ? "보고 싶은 작품에서 빼기" : "보고 싶은 작품에 추가"}
            aria-pressed={isWishlisted}
          >
            <BookmarkIcon size={15} filled={isWishlisted} />
          </button>
        )}
      </div>

      <div className="pt-2.5">
        <div className="text-[0.9rem] font-semibold truncate transition-colors group-hover:text-[var(--gold)]">{movie.title}</div>
        <div className="flex items-center gap-1.5 mt-1 text-[0.75rem]" style={{ color: "var(--txt3)" }}>
          <span className="inline-flex items-center gap-1 font-semibold" style={{ color: "var(--txt2)" }}>
            <StarIcon size={11} className="text-[var(--gold)]" />
            {movie.score}
          </span>
          <span>·</span>
          <span>{movie.mediaType === "tv" ? "시리즈" : "영화"}</span>
          {movie.year && (<><span>·</span><span>{movie.year}</span></>)}
        </div>
        {movie.platform && movie.platform !== "TMDB" && (
          <div className="text-[0.72rem] mt-0.5 truncate" style={{ color: "var(--txt3)" }}>{movie.platform}</div>
        )}
      </div>
    </div>
  );
}
