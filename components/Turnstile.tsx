"use client";

// Cloudflare Turnstile 봇 확인 위젯 — 대부분 사용자는 클릭 없이 자동 통과
// 토큰은 1회용이라 등록을 시도한 뒤에는 key 를 바꿔 위젯을 새로 띄워야 함

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

// Cloudflare 공식 테스트 사이트 키 (항상 통과) — 키를 설정하지 않은 개발 환경용
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "1x00000000000000000000AA";

interface TurnstileApi {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export default function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  // render 옵션의 콜백이 항상 최신 onToken 을 부르도록
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  });

  const render = () => {
    if (!window.turnstile || !container.current || widgetId.current) return;
    widgetId.current = window.turnstile.render(container.current, {
      sitekey: SITE_KEY,
      theme: "dark",
      language: "ko",
      size: "flexible",
      callback: (token: string) => onTokenRef.current(token),
      "expired-callback": () => onTokenRef.current(null),
      "error-callback": () => onTokenRef.current(null),
    });
  };

  // 마운트 시 스크립트가 이미 로드돼 있으면 바로 그림 (처음 로드될 때는 Script onReady 가 그림)
  // 리셋(key 변경)으로 다시 마운트될 때 onReady 가 호출되지 않는 경우가 있어 직접 처리
  // 언마운트 시 위젯 제거
  useEffect(() => {
    render();
    return () => {
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, []);

  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={render} />
      <div ref={container} className="min-h-[65px]" aria-label="보안 확인" />
    </>
  );
}

export interface TurnstileState {
  token: string | null; // 확인을 통과하면 채워짐 (아직 확인 중이면 null)
  reset: () => void; // 토큰을 사용한 뒤 호출 → 위젯을 새로 띄워 새 토큰 발급
}

/** 폼 하나에 붙일 Turnstile: 위젯 요소 + 현재 토큰 + 리셋 */
export function useTurnstile(): TurnstileState & { widget: React.ReactNode } {
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reset = useCallback(() => {
    setToken(null);
    setRound((r) => r + 1);
  }, []);
  return { token, reset, widget: <Turnstile key={round} onToken={setToken} /> };
}
