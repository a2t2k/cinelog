// 로컬 SQLite(data/reviews.db)의 리뷰를 Turso 로 옮기는 1회용 스크립트
// 사용법: .env.turso 파일에 TURSO_DATABASE_URL / TURSO_AUTH_TOKEN 을 적고
//   node --env-file=.env.turso scripts/migrate-to-turso.mjs
// - 테이블 구조는 로컬 DB 에서 그대로 가져와 만들고, reviews 표의 행만 복사 (id·작성자 토큰 해시 유지 → 수정·삭제 권한도 그대로)
// - 5분 대기 기록·TMDB 분석 캐시는 옮기지 않음 (다시 만들어짐)
// - Turso 에 이미 리뷰가 있으면 중복을 막기 위해 중단

import { createClient } from "@libsql/client";
import path from "path";

const localPath = process.env.REVIEWS_DB_PATH || path.join(process.cwd(), "data", "reviews.db");
const remoteUrl = process.env.TURSO_DATABASE_URL;

if (!remoteUrl) {
  console.error("TURSO_DATABASE_URL 이 없습니다. .env.turso 에 적고 --env-file=.env.turso 로 실행하세요.");
  process.exit(1);
}

const local = createClient({ url: `file:${localPath}` });
const remote = createClient({ url: remoteUrl, authToken: process.env.TURSO_AUTH_TOKEN });

// 1) 테이블·인덱스 구조 복사 (이미 있으면 건너뜀)
const schema = await local.execute(
  `SELECT type, sql FROM sqlite_master WHERE type IN ('table', 'index') AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC`
);
for (const { sql } of schema.rows) {
  await remote.execute(String(sql).replace(/^CREATE (TABLE|INDEX) /i, "CREATE $1 IF NOT EXISTS "));
}

// 2) 리뷰 복사
const existing = await remote.execute(`SELECT COUNT(*) AS n FROM reviews`);
if (Number(existing.rows[0].n) > 0) {
  console.error(`Turso 에 이미 리뷰 ${existing.rows[0].n}개가 있어 중단합니다 (중복 방지).`);
  process.exit(1);
}

const rows = await local.execute(`SELECT * FROM reviews ORDER BY id`);
if (rows.rows.length === 0) {
  console.log("옮길 리뷰가 없습니다. (구조만 만들었습니다)");
  process.exit(0);
}
const columns = rows.columns;
await remote.batch(
  rows.rows.map((r) => ({
    sql: `INSERT INTO reviews (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
    args: columns.map((c) => r[c] ?? null),
  })),
  "write"
);

const after = await remote.execute(`SELECT COUNT(*) AS n FROM reviews`);
console.log(`리뷰 ${rows.rows.length}개를 옮겼습니다. (Turso 리뷰 수: ${after.rows[0].n})`);
