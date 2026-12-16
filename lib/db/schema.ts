/**
 * Yankı — şema ve migrasyonlar
 *
 * Migrasyon yaklaşımı: `PRAGMA user_version`
 *
 * v1 = mevcut tablolar (chats, reminders, memories, summaries, telegram_queue,
 *      watchlist, routines, observation_logs, usage)
 * v2 = kayıt (records) + sürüm geçmişi (record_versions) + iş (jobs, job_items) + kv
 * v4 = watchlist sayısal eşik ve baseline alanları
 * v5 = rutin son çalışma durumu/hata alanları
 * v6 = hatırlatıcı zaman dilimi/teslim tercihi ve rutin teslim tercihi
 * v7 = gözlemci kaynak/zaman ve gerçek sesli teslim baseline'ı
 * v8 = görevlerin sürümlü açık/tamamlandı durumu
 *
 * `CREATE TABLE IF NOT EXISTS` YALNIZCA aynı sürümü tekrar uygularken
 * kullanılır (idempotent). Sürüm yükseltmesi ayrı adımdır — böylece yeni bir
 * kolon eklemek ileride yalnızca yeni bir migrasyon yazmayı gerektirir.
 *
 * BU DOSYA SAF METİNDİR — hiçbir SQLite sürücüsü import etmez.
 * Hem mobil uygulama hem `scripts/` testleri aynı DDL'i kullanır.
 */

/** Şema sürümü — yeni migrasyon eklerken artır. */
export const SCHEMA_VERSION = 8;

/**
 * v1 — mevcut tablolar. Mevcut kurulumlarda `IF NOT EXISTS` sayesinde zararsız.
 * (Kolon listeleri `lib/storage.ts`'ten birebir alındı; oradaki tanımlar
 *  kaldırılmadı ki eski yollar bozulmasın.)
 */
const V1 = `
CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, model TEXT, createdAt INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_chats_createdAt ON chats(createdAt);
CREATE TABLE IF NOT EXISTS reminders (id TEXT PRIMARY KEY NOT NULL, text TEXT NOT NULL, dueAt INTEGER NOT NULL, done INTEGER DEFAULT 0, createdAt INTEGER NOT NULL, notificationId TEXT);
CREATE INDEX IF NOT EXISTS idx_reminders_dueAt ON reminders(dueAt);
CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY NOT NULL, text TEXT NOT NULL, sourceChatIds TEXT, createdAt INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_memories_createdAt ON memories(createdAt);
CREATE TABLE IF NOT EXISTS summaries (id TEXT PRIMARY KEY NOT NULL, periodStart INTEGER NOT NULL, periodEnd INTEGER NOT NULL, summary TEXT NOT NULL, messageCount INTEGER, createdAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_queue (id TEXT PRIMARY KEY NOT NULL, chatId TEXT NOT NULL, text TEXT NOT NULL, direction TEXT NOT NULL, status TEXT NOT NULL, createdAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS watchlist (
  id TEXT PRIMARY KEY NOT NULL,
  query TEXT NOT NULL,
  source TEXT NOT NULL,
  intervalMinutes INTEGER NOT NULL,
  lastCheck INTEGER,
  lastValue TEXT,
  lastChange INTEGER,
  enabled INTEGER DEFAULT 1,
  alertThreshold TEXT,
  createdAt INTEGER NOT NULL,
  checkCount INTEGER DEFAULT 0,
  changeCount INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_watch_enabled ON watchlist(enabled);
CREATE TABLE IF NOT EXISTS routines (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  triggerType TEXT NOT NULL,
  triggerTime TEXT,
  triggerInterval INTEGER,
  triggerEvent TEXT,
  triggerWatchId TEXT,
  actions TEXT NOT NULL,
  enabled INTEGER DEFAULT 1,
  lastRun INTEGER,
  nextRun INTEGER,
  runCount INTEGER DEFAULT 0,
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routines_enabled ON routines(enabled);
CREATE TABLE IF NOT EXISTS observation_logs (
  id TEXT PRIMARY KEY NOT NULL,
  watchId TEXT NOT NULL,
  watchQuery TEXT NOT NULL,
  oldValue TEXT,
  newValue TEXT NOT NULL,
  changed INTEGER NOT NULL,
  summary TEXT NOT NULL,
  timestamp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_watchId ON observation_logs(watchId);
CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON observation_logs(timestamp);
CREATE TABLE IF NOT EXISTS usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model TEXT NOT NULL,
  tag TEXT,
  ms INTEGER,
  tokensIn INTEGER,
  tokensOut INTEGER,
  ok INTEGER,
  streamed INTEGER,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_at ON usage(at);
`;

/**
 * v2 — sürümlü kayıtlar ve kalıcı işler.
 *
 * records:
 *   Bir kaydın GÜNCEL hâli. `version` monotonic; her yazmada +1.
 *   `deletedAt` yumuşak silme: geri alma için gövde kaybolmasın.
 *
 * record_versions:
 *   Her başarılı yazmadan ÖNCEki tam gövde buraya yazılır.
 *   Geri alma = eski gövdeyi yeni bir sürüm olarak yazmak (geçmiş bozulmaz).
 *
 * jobs:
 *   Kalıcı iş durumu. `state` makinesi `lib/jobs.ts`'te doğrulanır.
 *   `uncertain` = açılışta yarım kalmış, sonucu doğrulanamayan iş. Gizlenmez.
 *
 * job_items:
 *   Çok kayıtlı işlemlerde her hedef ayrı satır. Kısmi geri alma buradan görünür.
 *
 * kv:
 *   Küçük yapılandırma/anahtar değerleri için. GÜVENLİK: adı `secure:` ile
 *   başlayan anahtarlar BURAYA YAZILMAZ (bkz. lib/storage.ts saveSecure).
 */
const V2 = `
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  meta TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  deletedAt INTEGER
);
CREATE INDEX IF NOT EXISTS idx_records_type ON records(type);
CREATE INDEX IF NOT EXISTS idx_records_updated ON records(updatedAt);
CREATE INDEX IF NOT EXISTS idx_records_archived ON records(archived);

CREATE TABLE IF NOT EXISTS record_versions (
  recordId TEXT NOT NULL,
  version INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  at INTEGER NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (recordId, version)
);
CREATE INDEX IF NOT EXISTS idx_versions_at ON record_versions(at);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  source TEXT NOT NULL,
  state TEXT NOT NULL,
  approval TEXT NOT NULL,
  params TEXT,
  preview TEXT,
  result TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_state ON jobs(state);
CREATE INDEX IF NOT EXISTS idx_jobs_created ON jobs(createdAt);

CREATE TABLE IF NOT EXISTS job_items (
  jobId TEXT NOT NULL,
  idx INTEGER NOT NULL,
  recordId TEXT,
  expectedVersion INTEGER,
  state TEXT NOT NULL,
  snapshotRef TEXT,
  error TEXT,
  PRIMARY KEY (jobId, idx)
);
CREATE INDEX IF NOT EXISTS idx_job_items_job ON job_items(jobId);

CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updatedAt INTEGER NOT NULL
);
`;

/** Sürüm numarası → uygulanacak DDL. Sıra önemlidir. */
/**
 * v3 — öneri (suggestion) katmanı + backlog olay geçmişi.
 *
 * Öneriler KAYNAK KAYITLARA BAĞLIDIR: bir öneri silinen kaydı göstermez.
 * `dedupeKey` aynı gerçek için ikinci kart açılmasını engeller; reddedilen
 * öneri bu anahtar üzerinden BİR DAHA dayatılmaz.
 *
 * `status`: new → shown → accepted | rejected | snoozed
 *   • rejected: bir daha gösterilmez (kullanıcı kararı kalıcı)
 *   • snoozed: `snoozedUntil` sonrasına kadar gösterilmez
 *
 * `sourceHash`: incelenen içeriğin özeti. Aynı içerik ikinci kez
 * incelenmez → model çağrısı tekrarlanmaz (döngü koruması).
 */
const V3 = `
CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  dedupeKey TEXT NOT NULL,
  recordId TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  snoozedUntil INTEGER,
  sourceHash TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_suggestions_dedupe ON suggestions(dedupeKey);
CREATE INDEX IF NOT EXISTS idx_suggestions_status ON suggestions(status, createdAt);
CREATE INDEX IF NOT EXISTS idx_suggestions_record ON suggestions(recordId);

CREATE TABLE IF NOT EXISTS suggestion_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  suggestionId TEXT NOT NULL,
  kind TEXT NOT NULL,
  note TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_suggestion_events ON suggestion_events(suggestionId, at);
`;

const V4 = `
ALTER TABLE watchlist ADD COLUMN thresholdValue REAL;
ALTER TABLE watchlist ADD COLUMN thresholdUnit TEXT;
ALTER TABLE watchlist ADD COLUMN thresholdDirection TEXT NOT NULL DEFAULT 'both';
ALTER TABLE watchlist ADD COLUMN baselineValue REAL;
ALTER TABLE watchlist ADD COLUMN baselineUnit TEXT;
ALTER TABLE watchlist ADD COLUMN lastNotifiedValue REAL;
`;

const V5 = `
ALTER TABLE routines ADD COLUMN lastStatus TEXT NOT NULL DEFAULT 'never';
ALTER TABLE routines ADD COLUMN lastError TEXT;
`;

const V6 = `
ALTER TABLE reminders ADD COLUMN timezone TEXT;
ALTER TABLE reminders ADD COLUMN deliveryMode TEXT;
ALTER TABLE routines ADD COLUMN delivery TEXT;
`;

const V7 = `
ALTER TABLE watchlist ADD COLUMN lastSpokenValue REAL;
ALTER TABLE watchlist ADD COLUMN lastSpokenAt INTEGER;
ALTER TABLE observation_logs ADD COLUMN sourceUrl TEXT;
ALTER TABLE observation_logs ADD COLUMN measurementAt INTEGER;
ALTER TABLE observation_logs ADD COLUMN numericValue REAL;
ALTER TABLE observation_logs ADD COLUMN measurementUnit TEXT;
`;

/** v8 — görevler için durum kaydı; mevcut görevler güvenli biçimde açık başlar. */
const V8 = `
ALTER TABLE records ADD COLUMN taskStatus TEXT;
UPDATE records SET taskStatus = 'open' WHERE type = 'task' AND taskStatus IS NULL;
CREATE INDEX IF NOT EXISTS idx_records_task_status ON records(type, taskStatus, updatedAt);
`;

export const MIGRATIONS: ReadonlyArray<{ version: number; sql: string }> = [
  { version: 1, sql: V1 },
  { version: 2, sql: V2 },
  { version: 3, sql: V3 },
  { version: 4, sql: V4 },
  { version: 5, sql: V5 },
  { version: 6, sql: V6 },
  { version: 7, sql: V7 },
  { version: 8, sql: V8 },
];

/**
 * Hangi migrasyonların çalıştırılacağını hesaplar (saf fonksiyon, test edilebilir).
 * @param current DB'deki mevcut user_version
 */
export function pendingMigrations(current: number): Array<{ version: number; sql: string }> {
  if (!Number.isFinite(current) || current < 0) return [...MIGRATIONS];
  return MIGRATIONS.filter((m) => m.version > current);
}
