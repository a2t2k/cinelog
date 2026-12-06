// 리뷰 저장소 (서버 전용) — libSQL(SQLite 호환)
// - 배포(Vercel): Turso 원격 DB  → TURSO_DATABASE_URL(libsql://...) + TURSO_AUTH_TOKEN
// - 로컬 개발: SQLite 파일 → REVIEWS_DB_PATH 또는 data/reviews.db (없으면 자동 생성)
// Vercel 같은 서버리스 환경은 서버 디스크에 쓴 파일이 배포·재시작 때 사라지므로 반드시 Turso 를 사용

import { createClient, type Client, type InValue, type Row } from "@libsql/client";
import fs from "fs";
import path from "path";

export interface ReviewRow {
  id: number;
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
  sentimentScore: number;
  sentimentMethod: string;
  spoiler: boolean;
  createdAt: string;
}

function createDbClient(): Client {
  const remoteUrl = process.env.TURSO_DATABASE_URL;
  if (remoteUrl) {
    return createClient({ url: remoteUrl, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  const file = process.env.REVIEWS_DB_PATH || path.join(process.cwd(), "data", "reviews.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return createClient({ url: `file:${file}` });
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS reviews (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid             TEXT    NOT NULL,
    movie_id         TEXT    NOT NULL,
    movie_title      TEXT    NOT NULL,
    movie_poster     TEXT    NOT NULL DEFAULT '',
    movie_platform   TEXT    NOT NULL DEFAULT '',
    title            TEXT    NOT NULL,
    text             TEXT    NOT NULL,
    rating           INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    sentiment        TEXT    NOT NULL,
    sen_class        TEXT    NOT NULL CHECK (sen_class IN ('pos', 'neg', 'neu')),
    sentiment_score  REAL    NOT NULL DEFAULT 0,
    sentiment_method TEXT    NOT NULL DEFAULT '',
    spoiler          INTEGER NOT NULL DEFAULT 0,
    created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_movie ON reviews (movie_id)`,
  // 도배 방지: 작성자(IP 해시)별·작품별 마지막 리뷰 등록 시각 (ms). 대기 시간이 지나면 삭제됨
  // 리뷰를 삭제하면 DELETE API 가 해당 작성자·작품의 기록을 지워 바로 다시 쓸 수 있음
  `CREATE TABLE IF NOT EXISTS review_cooldown (
    author_key TEXT    NOT NULL,
    movie_id   TEXT    NOT NULL,
    posted_at  INTEGER NOT NULL,
    PRIMARY KEY (author_key, movie_id)
  )`,
  // TMDB 리뷰 감성 분석 결과 캐시 (같은 리뷰를 매번 다시 분석하지 않도록)
  `CREATE TABLE IF NOT EXISTS tmdb_review_sentiment (
    review_id  TEXT PRIMARY KEY,
    sen_class  TEXT NOT NULL CHECK (sen_class IN ('pos', 'neg', 'neu')),
    score      REAL NOT NULL,
    method     TEXT NOT NULL
  )`,
];

async function ensureSchema(db: Client) {
  await db.batch(SCHEMA, "write");
  // 작성자 확인용 수정 토큰의 해시 (예전 DB에는 컬럼이 없으므로 추가)
  // 이 컬럼이 없던 시절의 리뷰는 NULL → 아무도 수정·삭제할 수 없음
  const columns = await db.execute(`PRAGMA table_info(reviews)`);
  if (!columns.rows.some((c) => c.name === "owner_token_hash")) {
    await db.execute(`ALTER TABLE reviews ADD COLUMN owner_token_hash TEXT`);
  }
}

// 개발 모드 핫리로드·서버리스 재사용 시 연결과 스키마 확인을 한 번만 하도록 전역에 보관
const globalForDb = globalThis as unknown as { reviewsDbClient?: Promise<Client> };

function getDb(): Promise<Client> {
  if (!globalForDb.reviewsDbClient) {
    const db = createDbClient();
    globalForDb.reviewsDbClient = ensureSchema(db)
      .then(() => db)
      .catch((e) => {
        globalForDb.reviewsDbClient = undefined; // 실패하면 다음 요청에서 다시 시도
        throw e;
      });
  }
  return globalForDb.reviewsDbClient;
}

async function query(sql: string, args: InValue[] = []) {
  return (await getDb()).execute({ sql, args });
}

const SELECT_COLUMNS = `
  id, uuid, movie_id, movie_title, movie_poster, movie_platform, title, text, rating,
  sentiment, sen_class, sentiment_score, sentiment_method, spoiler, created_at
`;

// libSQL 의 행(Row)은 배열 겸 객체라 펼치지 않고 필요한 열만 꺼냄
const toReview = (r: Row): ReviewRow => ({
  id: Number(r.id),
  uuid: String(r.uuid),
  movieId: String(r.movie_id),
  movieTitle: String(r.movie_title),
  moviePoster: String(r.movie_poster),
  moviePlatform: String(r.movie_platform),
  title: String(r.title),
  text: String(r.text),
  rating: Number(r.rating),
  sentiment: String(r.sentiment),
  // '분석 중'은 표 제약(pos·neg·neu) 때문에 neu 로 저장하고 sentiment_method(pending:시각)로 구분
  senClass: String(r.sentiment_method).startsWith("pending") ? "pending" : String(r.sen_class),
  sentimentScore: Number(r.sentiment_score),
  sentimentMethod: String(r.sentiment_method),
  spoiler: Number(r.spoiler) === 1,
  createdAt: String(r.created_at),
});

// 표에 넣을 수 있는 값으로 ('분석 중' → neu, 위 toReview 참고)
const dbSenClass = (c: string) => (c === "pending" ? "neu" : c);

export async function listReviews(limit = 100): Promise<ReviewRow[]> {
  const rs = await query(`SELECT ${SELECT_COLUMNS} FROM reviews ORDER BY id DESC LIMIT ?`, [limit]);
  return rs.rows.map(toReview);
}

export async function insertReview(r: Omit<ReviewRow, "id" | "createdAt">, ownerTokenHash: string): Promise<ReviewRow> {
  const rs = await query(
    `INSERT INTO reviews (uuid, movie_id, movie_title, movie_poster, movie_platform, title, text,
       rating, sentiment, sen_class, sentiment_score, sentiment_method, spoiler, owner_token_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      r.uuid, r.movieId, r.movieTitle, r.moviePoster, r.moviePlatform, r.title, r.text,
      r.rating, r.sentiment, dbSenClass(r.senClass), r.sentimentScore, r.sentimentMethod, r.spoiler ? 1 : 0, ownerTokenHash,
    ]
  );
  return (await getReview(Number(rs.lastInsertRowid)))!;
}

export async function getReview(id: number): Promise<ReviewRow | null> {
  const rs = await query(`SELECT ${SELECT_COLUMNS} FROM reviews WHERE id = ?`, [id]);
  return rs.rows[0] ? toReview(rs.rows[0]) : null;
}

/** 리뷰가 없으면 undefined, 수정 토큰이 없는(예전) 리뷰면 null */
export async function getReviewOwnerHash(id: number): Promise<string | null | undefined> {
  const rs = await query(`SELECT owner_token_hash FROM reviews WHERE id = ?`, [id]);
  const row = rs.rows[0];
  if (!row) return undefined;
  return row.owner_token_hash == null ? null : String(row.owner_token_hash);
}

export type ReviewUpdate = Pick<ReviewRow, "title" | "text" | "rating" | "spoiler" | "sentiment" | "senClass" | "sentimentScore" | "sentimentMethod">;

export async function updateReview(id: number, u: ReviewUpdate): Promise<ReviewRow | null> {
  await query(
    `UPDATE reviews SET title = ?, text = ?, rating = ?, spoiler = ?,
       sentiment = ?, sen_class = ?, sentiment_score = ?, sentiment_method = ?
     WHERE id = ?`,
    [u.title, u.text, u.rating, u.spoiler ? 1 : 0, u.sentiment, dbSenClass(u.senClass), u.sentimentScore, u.sentimentMethod, id]
  );
  return getReview(id);
}

// 감성 분석 결과만 저장 (응답 뒤에 이어서 분석한 결과)
// 분석하는 사이 작성자가 내용·별점을 고쳤다면 그 결과는 버림 (수정 요청이 새로 분석하므로)
export type SentimentFields = Pick<ReviewRow, "sentiment" | "senClass" | "sentimentScore" | "sentimentMethod">;

export async function updateReviewSentiment(id: number, s: SentimentFields, analyzed: { text: string; rating: number }) {
  await query(
    `UPDATE reviews SET sentiment = ?, sen_class = ?, sentiment_score = ?, sentiment_method = ?
     WHERE id = ? AND text = ? AND rating = ?`,
    [s.sentiment, dbSenClass(s.senClass), s.sentimentScore, s.sentimentMethod, id, analyzed.text, analyzed.rating]
  );
}

export async function deleteReview(id: number) {
  await query(`DELETE FROM reviews WHERE id = ?`, [id]);
}

export async function listReviewsByMovie(movieId: string): Promise<ReviewRow[]> {
  const rs = await query(`SELECT ${SELECT_COLUMNS} FROM reviews WHERE movie_id = ? ORDER BY id DESC`, [movieId]);
  return rs.rows.map(toReview);
}

/**
 * 같은 작성자의 같은 작품 리뷰 등록 자리를 예약 → 대기 중이면 남은 시간(ms), 예약 성공이면 0
 * (author_key, movie_id) 기본키에 INSERT OR IGNORE → 동시에 여러 번 보내도 한 요청만 자리를 잡음
 */
export async function reserveReviewSlot(authorKey: string, movieId: string, cooldownMs: number, now = Date.now()): Promise<number> {
  const db = await getDb();
  const [, inserted] = await db.batch(
    [
      // 대기 시간이 지난 기록은 정리 (작성자 해시를 필요 이상 보관하지 않도록)
      { sql: `DELETE FROM review_cooldown WHERE posted_at <= ?`, args: [now - cooldownMs] },
      { sql: `INSERT OR IGNORE INTO review_cooldown (author_key, movie_id, posted_at) VALUES (?, ?, ?)`, args: [authorKey, movieId, now] },
    ],
    "write"
  );
  if (inserted.rowsAffected === 1) return 0;

  const rs = await db.execute({
    sql: `SELECT posted_at FROM review_cooldown WHERE author_key = ? AND movie_id = ?`,
    args: [authorKey, movieId],
  });
  const postedAt = Number(rs.rows[0]?.posted_at ?? now);
  return Math.max(1, postedAt + cooldownMs - now);
}

/** 리뷰 저장이 실패했거나 리뷰를 삭제했을 때 예약 취소 (바로 다시 쓸 수 있도록) */
export async function releaseReviewSlot(authorKey: string, movieId: string) {
  await query(`DELETE FROM review_cooldown WHERE author_key = ? AND movie_id = ?`, [authorKey, movieId]);
}

export interface CachedSentiment {
  reviewId: string;
  senClass: "pos" | "neg" | "neu";
  score: number;
  method: string;
}

export async function getCachedSentiments(reviewIds: string[]): Promise<Map<string, CachedSentiment>> {
  if (reviewIds.length === 0) return new Map();
  const rs = await query(
    `SELECT review_id, sen_class, score, method FROM tmdb_review_sentiment
     WHERE review_id IN (${reviewIds.map(() => "?").join(",")})`,
    reviewIds
  );
  return new Map(
    rs.rows.map((r) => [
      String(r.review_id),
      { reviewId: String(r.review_id), senClass: String(r.sen_class) as CachedSentiment["senClass"], score: Number(r.score), method: String(r.method) },
    ])
  );
}

export async function saveCachedSentiments(items: CachedSentiment[]) {
  if (items.length === 0) return;
  const db = await getDb();
  await db.batch(
    items.map((r) => ({
      sql: `INSERT OR REPLACE INTO tmdb_review_sentiment (review_id, sen_class, score, method) VALUES (?, ?, ?, ?)`,
      args: [r.reviewId, r.senClass, r.score, r.method],
    })),
    "write"
  );
}
