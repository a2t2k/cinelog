export interface Movie {
  id: string;
  emoji: string;
  title: string;
  titleEn?: string;
  platform: string;
  score: string;
  sentiment: "긍정" | "부정" | "보통";
  sClass: "pos" | "neg" | "neu";
  rank?: number;
  year?: number;
  genres?: string[];
  director?: string;
  episodes?: string;
  overview?: string;
}

export interface Review {
  id: string;
  movieTitle: string;
  uuid: string;
  text: string;
  score: string;
  sentiment: "긍정" | "부정" | "보통";
  sClass: "pos" | "neg" | "neu";
  time: string;
  emoji?: string;
}

export interface Keyword {
  text: string;
  count: number;
  type: "pos" | "neg" | "neu";
}
