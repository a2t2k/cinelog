// 리뷰 핵심 키워드 추출 (규칙 기반)
// 영어(TMDB)·한국어(자체) 리뷰에서 작품 평가 요소(연기, 스토리 등)가 언급된 리뷰 수를 셈
// 각 키워드를 언급한 리뷰들의 감성도 같이 집계해 "어떤 요소가 호평/혹평인지" 보여줌

const ASPECTS: { label: string; pattern: RegExp }[] = [
  { label: "연기", pattern: /\b(act(ing|or|ors|ress)?|performances?|cast)\b|연기|배우/i },
  { label: "스토리", pattern: /\b(story|plot|narrative|script|writing|screenplay)\b|스토리|줄거리|서사|각본/i },
  { label: "캐릭터", pattern: /\b(characters?|villain|hero(es)?|protagonist)\b|캐릭터|인물|악역|주인공/i },
  { label: "전개", pattern: /\b(pac(e|ing)|slow|rushed|drag(s|ged)?|boring|tension)\b|전개|템포|지루|늘어/i },
  { label: "몰입감", pattern: /\b(immers\w*|gripping|engag\w*|thrill\w*|edge of my seat|intense)\b|몰입|긴장감|흡입력/i },
  { label: "영상미", pattern: /\b(visual(s|ly)?|cgi|effects|cinematography|beautiful(ly)? shot)\b|영상미|cg|연출|화면/i },
  { label: "액션", pattern: /\b(action|fight(s|ing)?|battle|stunts?)\b|액션|전투/i },
  { label: "음악", pattern: /\b(music|score|soundtrack)\b|음악|ost|브금/i },
  { label: "감동", pattern: /\b(emotion(al|ally)?|tears?|cr(y|ied)|moving|heart(felt|breaking)?)\b|감동|눈물|울었/i },
  { label: "유머", pattern: /\b(funny|humou?r|jokes?|hilarious|laugh(ed|s)?)\b|웃기|유머|개그|코믹/i },
  { label: "결말", pattern: /\b(ending|finale|conclusion|climax)\b|결말|엔딩|마무리/i },
];

export interface KeywordStat {
  label: string;
  count: number; // 언급한 리뷰 수
  posRatio: number; // 언급한 리뷰 중 긍정 비율 (0~100)
}

export function extractKeywords(items: { text: string; sClass: string }[], limit = 5): KeywordStat[] {
  return ASPECTS.map(({ label, pattern }) => {
    const hits = items.filter((it) => pattern.test(it.text));
    const pos = hits.filter((it) => it.sClass === "pos").length;
    return { label, count: hits.length, posRatio: hits.length ? Math.round((pos / hits.length) * 100) : 0 };
  })
    .filter((k) => k.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}
