// 욕설·비속어 탐지 (규칙 기반)
// 원문은 그대로 저장하고, 화면에 보여줄 때만 탐지된 구간을 블러 처리함
// "시1발", "씨.발" 처럼 글자 사이에 숫자·기호를 끼워 넣는 우회도 잡음

// 글자 사이에 끼워 넣는 숫자·기호 (한글·영문·공백이 아닌 문자 최대 2개)
const GAP = "[^가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z\\s]{0,2}";
// 띄어쓰기 우회까지 허용하는 단어용 (예: "씨 발") — 일반 단어와 겹칠 일이 적은 것만
const GAP_SPACE = "[^가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z]{0,2}";

const WORDS: { word: string; spaced?: boolean }[] = [
  // 씨발 계열
  ...["씨발", "씨빨", "씨팔", "씨바", "씨벌", "씨부럴", "쓰벌", "쓰발", "ㅆ발", "ㅆㅂ"].map((word) => ({ word, spaced: true })),
  ...["시발", "시빨", "시팔", "시벌", "ㅅㅂ", "ㅅ발", "십새", "십할", "씹새", "씹할", "씹창", "씹년", "씹같"].map((word) => ({ word })),
  // 병신 계열
  ...["병신", "븅신", "빙신", "병쉰", "ㅂㅅ", "ㅄ", "등신"].map((word) => ({ word })),
  // 새끼 계열
  ...["개새끼", "개새기", "개색기", "개색히", "개세끼", "개쉐이", "개쌔끼"].map((word) => ({ word, spaced: true })),
  ...["새끼", "새기야", "쉐끼", "섀끼", "개소리", "개같은", "개같이", "개좆"].map((word) => ({ word })),
  // 좆 계열
  ...["좆", "좃같", "좆같", "존나", "존내", "졸라", "조낸", "ㅈㄴ", "ㅈ같"].map((word) => ({ word })),
  // 기타
  ...["지랄", "ㅈㄹ", "염병", "옘병", "썅", "쌍놈", "쌍년", "미친놈", "미친년", "미친새끼", "또라이", "호로새끼", "후레자식",
    "니애미", "니미럴", "느금마", "느금", "엠창", "엄창", "애미뒤", "애비뒤"].map((word) => ({ word })),
];

// 영어는 단어 단위로 통째로 가림 (fucking, bullshit 등)
const ENGLISH = /[a-z]*(f+u+c+k+|f+u+k+|sh+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|bastard|motherf)[a-z]*|\b(wtf|stfu)\b/gi;

// 욕설과 철자가 겹치는 정상 단어 (이 구간 안의 매칭은 무시)
const EXCEPTIONS = /시발점|시발역|새끼손가락|새끼발가락|새끼\s?(고양이|강아지|돼지|오리|새)|새끼줄|등신대|졸라맨|졸라(서|도|대|댔)/g; // "졸라서" = 조르다

function escape(ch: string) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const KOREAN = new RegExp(
  WORDS
    // 긴 단어부터 매칭해야 "개새끼" 가 "새끼" 보다 먼저 잡힘
    .sort((a, b) => b.word.length - a.word.length)
    .map(({ word, spaced }) => [...word].map(escape).join(spaced ? GAP_SPACE : GAP))
    .join("|"),
  "g"
);

type Range = [number, number];

function matchRanges(pattern: RegExp, text: string): Range[] {
  return [...text.matchAll(pattern)].filter((m) => m[0].length > 0).map((m) => [m.index, m.index + m[0].length]);
}

/** 욕설로 판단된 구간 [start, end) 목록 (겹치는 구간은 합침) */
export function findProfanity(text: string): Range[] {
  const allowed = matchRanges(EXCEPTIONS, text);
  const hits = [...matchRanges(KOREAN, text), ...matchRanges(ENGLISH, text)]
    .filter(([s, e]) => !allowed.some(([as, ae]) => s >= as && e <= ae))
    .sort((a, b) => a[0] - b[0]);

  const merged: Range[] = [];
  for (const [s, e] of hits) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

/** 텍스트를 일반 구간 / 욕설 구간으로 나눔 (렌더링용) */
export function splitProfanity(text: string): { text: string; bad: boolean }[] {
  const parts: { text: string; bad: boolean }[] = [];
  let pos = 0;
  for (const [s, e] of findProfanity(text)) {
    if (s > pos) parts.push({ text: text.slice(pos, s), bad: false });
    parts.push({ text: text.slice(s, e), bad: true });
    pos = e;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos), bad: false });
  return parts;
}
