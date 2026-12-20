import Database from 'better-sqlite3'
import { DB_PATH } from './config.js'

const db = new Database(DB_PATH)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

function columnsOf(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name)
}

// ── 예전 records 테이블 정리 ─────────────────────────────────────
// 처음 만든 records 테이블(result, grade 컬럼 등)은 지금 화면과 모양이 달라서 새 구조로 바꾼다.
// 데이터가 한 줄이라도 있으면 지우지 않고 멈춘다 (실수로 기록을 날리지 않도록).
if (columnsOf('records').includes('result')) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM records').get()
  if (n > 0) {
    throw new Error(`예전 형식의 records 테이블에 데이터 ${n}건이 있어 자동 변환을 멈췄습니다. 직접 옮겨주세요.`)
  }
  db.exec('DROP TABLE records')
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    email       TEXT    UNIQUE NOT NULL,
    password    TEXT    NOT NULL,
    nickname    TEXT    NOT NULL,
    profile_img TEXT,
    created_at  TEXT    NOT NULL
  );

  -- 클라이밍 기록 1건 = 한 번 암장에 간 것
  CREATE TABLE IF NOT EXISTS records (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gym_name      TEXT    NOT NULL,
    climbed_on    TEXT    NOT NULL,             -- 'YYYY-MM-DD'
    grades        TEXT    NOT NULL DEFAULT '{}', -- 색깔별 완등 수 JSON. 예: {"blue":3,"red":2}
    route_count   INTEGER NOT NULL DEFAULT 0,
    memo          TEXT,
    condition     TEXT,
    duration_min  INTEGER,
    favorite      INTEGER NOT NULL DEFAULT 0,
    favorited_at  TEXT,
    chalk_reward  INTEGER NOT NULL DEFAULT 0,   -- 이 기록으로 받은 쵸크
    nabi_grew     INTEGER NOT NULL DEFAULT 0,   -- 이 기록으로 나비가 성장했는지
    created_at    TEXT    NOT NULL,
    updated_at    TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_records_user_date ON records(user_id, climbed_on);

  -- 기록에 붙은 사진/영상. position 0 이 대표 사진
  CREATE TABLE IF NOT EXISTS record_media (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id   INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    type        TEXT    NOT NULL CHECK (type IN ('image', 'video')),
    file_name   TEXT    NOT NULL,
    created_at  TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_record_media_record ON record_media(record_id, position);

  -- 한 번만 받을 수 있는 보상 (예: total_record_5)
  CREATE TABLE IF NOT EXISTS reward_history (
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reward_key  TEXT    NOT NULL,
    created_at  TEXT    NOT NULL,
    PRIMARY KEY (user_id, reward_key)
  );
`)

// ── users 에 나비/쵸크 상태 컬럼 추가 (이미 있으면 건너뜀) ─────────
const userCols = columnsOf('users')
if (!userCols.includes('chalk_count')) db.exec('ALTER TABLE users ADD COLUMN chalk_count INTEGER NOT NULL DEFAULT 0')
if (!userCols.includes('nabi_stage')) db.exec('ALTER TABLE users ADD COLUMN nabi_stage INTEGER NOT NULL DEFAULT 1')

export default db
