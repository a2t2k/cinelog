"use client";

// Cloudflare Turnstile 봇 확인 위젯 — 대부분 사용자는 클릭 없이 자동 통과
// appearance: interaction-only → 자동 통과되면 위젯이 아예 보이지 않고, 사람 확인이 필요할 때만 체크 상자가 나타남
// 대신 폼에는 한 줄짜리 상태 표시(확인 중 / 완료 / 실패)를 직접 그림
// 토큰은 1회용이라 등록을 시도한 뒤에는 key 를 바꿔 위젯을 새로 띄워야 함

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldIcon } from "@/components/icons";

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

// checking: 확인 중 / interactive: 사용자가 체크해야 함 / verified: 통과 / error: 실패·만료
export type TurnstileStatus = "checking" | "interactive" | "verified" | "error";

export default function Turnstile({ onChange }: { onChange: (status: TurnstileStatus, token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  // render 옵션의 콜백이 항상 최신 onChange 를 부르도록
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const render = () => {
    if (!window.turnstile || !container.current || widgetId.current) return;
    widgetId.current = window.turnstile.render(container.current, {
      sitekey: SITE_KEY,
      theme: "dark",
      language: "ko",
      size: "flexible",
      appearance: "interaction-only",
      callback: (token: string) => onChangeRef.current("verified", token),
      "before-interactive-callback": () => onChangeRef.current("interactive", null),
      "expired-callback": () => onChangeRef.current("error", null),
      "error-callback": () => onChangeRef.current("error", null),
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
      {/* 사람 확인이 필요할 때만 Cloudflare 체크 상자가 이 안에 나타남 (평소엔 높이 0) */}
      <div ref={container} aria-label="보안 확인" />
    </>
  );
}

const STATUS_TEXT: Record<TurnstileStatus, string> = {
  checking: "보안 확인 중…",
  interactive: "아래 상자를 눌러 보안 확인을 완료해주세요",
  verified: "보안 확인 완료",
  error: "보안 확인에 실패했어요. 잠시 후 다시 시도해주세요",
};

const STATUS_COLOR: Record<TurnstileStatus, string> = {
  checking: "var(--txt3)",
  interactive: "var(--gold)",
  verified: "var(--pos)",
  error: "var(--neg)",
};

// 폼 안의 한 줄 상태 표시
function TurnstileStatusLine({ status }: { status: TurnstileStatus }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs" role="status">
      <span className="inline-flex items-center gap-1.5" style={{ color: STATUS_COLOR[status] }}>
        <ShieldIcon size={14} checked={status === "verified"} />
        {STATUS_TEXT[status]}
      </span>
      <span style={{ color: "var(--txt3)" }}>Cloudflare 보호</span>
    </div>
  );
}

export interface TurnstileState {
  token: string | null; // 확인을 통과하면 채워짐 (아직 확인 중이면 null)
  reset: () => void; // 토큰을 사용한 뒤 호출 → 위젯을 새로 띄워 새 토큰 발급
}

/** 폼 하나에 붙일 Turnstile: 위젯 요소(상태 줄 포함) + 현재 토큰 + 리셋 */
export function useTurnstile(): TurnstileState & { widget: React.ReactNode } {
  const [state, setState] = useState<{ status: TurnstileStatus; token: string | null }>({ status: "checking", token: null });
  const [round, setRound] = useState(0);
  const reset = useCallback(() => {
    setState({ status: "checking", token: null });
    setRound((r) => r + 1);
  }, []);
  const onChange = useCallback((status: TurnstileStatus, token: string | null) => setState({ status, token }), []);
  return {
    token: state.token,
    reset,
    widget: (
      <div className="flex flex-col gap-2">
        <Turnstile key={round} onChange={onChange} />
        <TurnstileStatusLine status={state.status} />
      </div>
    ),
  };
}
