// SQLite 리뷰 저장소 (서버 전용)
// DB 파일: data/reviews.db (없으면 자동 생성)

import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const DB_PATH = process.env.REVIEWS_DB_PATH || path.join(process.cwd(), "data", "reviews.db");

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

// 개발 모드 핫리로드 때 연결이 여러 개 생기지 않도록 전역에 보관
const globalForDb = globalThis as unknown as { reviewsDb?: Database.Database };
// 모듈이 다시 로드되면(핫리로드) 스키마를 다시 확인 → 새로 추가된 테이블도 생성됨
let schemaReady = false;

function getDb() {
  let db = globalForDb.reviewsDb;
  if (!db) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    globalForDb.reviewsDb = db;
  }
  if (schemaReady) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS reviews (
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
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_movie ON reviews (movie_id);

    -- 도배 방지: 작성자(IP 해시)별·작품별 마지막 리뷰 등록 시각 (ms). 대기 시간이 지나면 삭제됨
    -- 리뷰를 삭제하면 DELETE API 가 해당 작성자·작품의 기록을 지워 바로 다시 쓸 수 있음
    CREATE TABLE IF NOT EXISTS review_cooldown (
      author_key TEXT    NOT NULL,
      movie_id   TEXT    NOT NULL,
      posted_at  INTEGER NOT NULL,
      PRIMARY KEY (author_key, movie_id)
    );

    -- TMDB 리뷰 감성 분석 결과 캐시 (같은 리뷰를 매번 다시 분석하지 않도록)
    CREATE TABLE IF NOT EXISTS tmdb_review_sentiment (
      review_id  TEXT PRIMARY KEY,
      sen_class  TEXT NOT NULL CHECK (sen_class IN ('pos', 'neg', 'neu')),
      score      REAL NOT NULL,
      method     TEXT NOT NULL
    );
  `);

  // 작성자 확인용 수정 토큰의 해시 (기존 DB에는 컬럼이 없으므로 추가)
  // 이 컬럼이 없던 시절의 리뷰는 NULL → 아무도 수정·삭제할 수 없음
  const columns = db.prepare(`PRAGMA table_info(reviews)`).all() as { name: string }[];
  if (!columns.some((c) => c.name === "owner_token_hash")) {
    db.exec(`ALTER TABLE reviews ADD COLUMN owner_token_hash TEXT`);
  }

  schemaReady = true;
  return db;
}

const SELECT_COLUMNS = `
  id, uuid, movie_id AS movieId, movie_title AS movieTitle, movie_poster AS moviePoster,
  movie_platform AS moviePlatform, title, text, rating, sentiment, sen_class AS senClass,
  sentiment_score AS sentimentScore, sentiment_method AS sentimentMethod, spoiler, created_at AS createdAt
`;

type RawRow = Omit<ReviewRow, "spoiler"> & { spoiler: number };
const toReview = (r: RawRow): ReviewRow => ({ ...r, spoiler: r.spoiler === 1 });

export function listReviews(limit = 100): ReviewRow[] {
  const rows = getDb()
    .prepare(`SELECT ${SELECT_COLUMNS} FROM reviews ORDER BY id DESC LIMIT ?`)
    .all(limit) as RawRow[];
  return rows.map(toReview);
}

export function insertReview(r: Omit<ReviewRow, "id" | "createdAt">, ownerTokenHash: string): ReviewRow {
  const db = getDb();
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO reviews (uuid, movie_id, movie_title, movie_poster, movie_platform, title, text,
         rating, sentiment, sen_class, sentiment_score, sentiment_method, spoiler, owner_token_hash)
       VALUES (@uuid, @movieId, @movieTitle, @moviePoster, @moviePlatform, @title, @text,
         @rating, @sentiment, @senClass, @sentimentScore, @sentimentMethod, @spoiler, @ownerTokenHash)`
    )
    .run({ ...r, spoiler: r.spoiler ? 1 : 0, ownerTokenHash });
  return getReview(Number(lastInsertRowid))!;
}

export function getReview(id: number): ReviewRow | null {
  const row = getDb().prepare(`SELECT ${SELECT_COLUMNS} FROM reviews WHERE id = ?`).get(id) as RawRow | undefined;
  return row ? toReview(row) : null;
}

/** 리뷰가 없으면 undefined, 수정 토큰이 없는(예전) 리뷰면 null */
export function getReviewOwnerHash(id: number): string | null | undefined {
  const row = getDb().prepare(`SELECT owner_token_hash AS hash FROM reviews WHERE id = ?`).get(id) as
    | { hash: string | null }
    | undefined;
  return row?.hash;
}

export type ReviewUpdate = Pick<ReviewRow, "title" | "text" | "rating" | "spoiler" | "sentiment" | "senClass" | "sentimentScore" | "sentimentMethod">;

export function updateReview(id: number, u: ReviewUpdate): ReviewRow | null {
  getDb()
    .prepare(
      `UPDATE reviews SET title = @title, text = @text, rating = @rating, spoiler = @spoiler,
         sentiment = @sentiment, sen_class = @senClass, sentiment_score = @sentimentScore, sentiment_method = @sentimentMethod
       WHERE id = @id`
    )
    .run({ ...u, spoiler: u.spoiler ? 1 : 0, id });
  return getReview(id);
}

export function deleteReview(id: number) {
  getDb().prepare(`DELETE FROM reviews WHERE id = ?`).run(id);
}

export function listReviewsByMovie(movieId: string): ReviewRow[] {
  const rows = getDb()
    .prepare(`SELECT ${SELECT_COLUMNS} FROM reviews WHERE movie_id = ? ORDER BY id DESC`)
    .all(movieId) as RawRow[];
  return rows.map(toReview);
}

/**
 * 같은 작성자의 같은 작품 리뷰 등록 자리를 예약 (확인 + 기록을 한 트랜잭션으로 → 동시 요청도 하나만 통과)
 * 대기 중이면 남은 시간(ms), 예약 성공이면 0
 */
export function reserveReviewSlot(authorKey: string, movieId: string, cooldownMs: number, now = Date.now()): number {
  const db = getDb();
  return db.transaction(() => {
    // 대기 시간이 지난 기록은 정리 (작성자 해시를 필요 이상 보관하지 않도록)
    db.prepare(`DELETE FROM review_cooldown WHERE posted_at <= ?`).run(now - cooldownMs);
    const row = db
      .prepare(`SELECT posted_at AS postedAt FROM review_cooldown WHERE author_key = ? AND movie_id = ?`)
      .get(authorKey, movieId) as { postedAt: number } | undefined;
    if (row) return row.postedAt + cooldownMs - now;
    db.prepare(`INSERT INTO review_cooldown (author_key, movie_id, posted_at) VALUES (?, ?, ?)`).run(authorKey, movieId, now);
    return 0;
  })();
}

/** 리뷰 저장이 실패했을 때 예약 취소 (바로 다시 시도할 수 있도록) */
export function releaseReviewSlot(authorKey: string, movieId: string) {
  getDb().prepare(`DELETE FROM review_cooldown WHERE author_key = ? AND movie_id = ?`).run(authorKey, movieId);
}

export interface CachedSentiment {
  reviewId: string;
  senClass: "pos" | "neg" | "neu";
  score: number;
  method: string;
}

export function getCachedSentiments(reviewIds: string[]): Map<string, CachedSentiment> {
  if (reviewIds.length === 0) return new Map();
  const rows = getDb()
    .prepare(
      `SELECT review_id AS reviewId, sen_class AS senClass, score, method
       FROM tmdb_review_sentiment WHERE review_id IN (${reviewIds.map(() => "?").join(",")})`
    )
    .all(...reviewIds) as CachedSentiment[];
  return new Map(rows.map((r) => [r.reviewId, r]));
}

export function saveCachedSentiments(items: CachedSentiment[]) {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO tmdb_review_sentiment (review_id, sen_class, score, method)
     VALUES (@reviewId, @senClass, @score, @method)`
  );
  db.transaction((rows: CachedSentiment[]) => rows.forEach((r) => stmt.run(r)))(items);
}
