import { FACULTIES } from './faculties.ts';
/** Baza tuzilishi. Yangi o'zgarish faqat oxiriga qo'shiladi, eskisi tahrirlanmaydi. Vaqtlar millisekundda. */
export const MIGRATIONS = [`
CREATE TABLE users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tg_id BIGINT UNIQUE, username TEXT, lang TEXT CHECK (lang IN ('uz', 'ru', 'en')),
  name TEXT, faculty TEXT, direction TEXT, grp TEXT, course INTEGER CHECK (course BETWEEN 1 AND 6), phone TEXT,
  registered_at BIGINT, blocked INTEGER NOT NULL DEFAULT 0, step TEXT, draft TEXT, created_at BIGINT NOT NULL
);
CREATE TABLE entries (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users,
  title TEXT, field TEXT, problem TEXT, solution TEXT, audience TEXT, team TEXT, mvp TEXT,
  deck_id TEXT, deck_path TEXT, deck_name TEXT,
  video_id TEXT, video_path TEXT, video_name TEXT, video_link TEXT, video_at BIGINT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'rejected')), reject_reason TEXT, submitted_at BIGINT,
  finalist INTEGER NOT NULL DEFAULT 0, winner INTEGER NOT NULL DEFAULT 0,
  select_score DOUBLE PRECISION, final_score DOUBLE PRECISION, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
  CHECK (winner = 0 OR finalist = 1)
);
CREATE INDEX entries_submitted ON entries (submitted_at DESC) WHERE status = 'submitted';
CREATE TABLE judges (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL, tg_id BIGINT UNIQUE, code TEXT UNIQUE, active INTEGER NOT NULL DEFAULT 1, created_at BIGINT NOT NULL
);
-- c1 g'oya (25), c2 amaliy ahamiyat (25), c3 MVP (20), c4 taqdimot (15); c5 himoya (15) finalda qo'yiladi.
CREATE TABLE scores (
  entry_id INTEGER NOT NULL REFERENCES entries, judge_id INTEGER NOT NULL REFERENCES judges,
  c1 INTEGER CHECK (c1 BETWEEN 0 AND 25), c2 INTEGER CHECK (c2 BETWEEN 0 AND 25), c3 INTEGER CHECK (c3 BETWEEN 0 AND 20),
  c4 INTEGER CHECK (c4 BETWEEN 0 AND 15), c5 INTEGER CHECK (c5 BETWEEN 0 AND 15),
  comment TEXT NOT NULL DEFAULT '', updated_at BIGINT NOT NULL,
  PRIMARY KEY (entry_id, judge_id)
);
-- Finalda hakamning finalchiga savoli.
CREATE TABLE qa (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, entry_id INTEGER NOT NULL REFERENCES entries, judge_id INTEGER NOT NULL REFERENCES judges,
  text TEXT NOT NULL, answer TEXT, created_at BIGINT NOT NULL, answered_at BIGINT
);
CREATE INDEX qa_entry ON qa (entry_id);
-- Talabalarning tashkilotchilarga murojaatlari.
CREATE TABLE questions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users,
  text TEXT NOT NULL, answer TEXT, created_at BIGINT NOT NULL, answered_at BIGINT
);
CREATE INDEX questions_open ON questions (user_id) WHERE answered_at IS NULL;
-- ref_id: talaba yoki hakam raqami (kind ga qarab).
CREATE TABLE sessions (token TEXT PRIMARY KEY, kind TEXT NOT NULL, ref_id INTEGER, expires_at BIGINT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO settings VALUES
  ('faculties', '${FACULTIES.replace(/'/g, "''")}'),
  -- 2027-yil 10-yanvar 23:59 gacha (Toshkent), ya'ni 11-yanvar 00:00 da yopiladi.
  ('submit_close', '${Date.UTC(2027, 0, 10, 19)}'),
  ('stage', 'select'), ('per_faculty', '3'), ('winner_rule', 'faculty'), ('winners_total', '11'),
  ('cert_org', 'Abu Rayhon Beruniy nomidagi Urganch davlat universiteti'), ('cert_sign', '');
`, `
-- Tanlov jadvali (Toshkent): qabul 2-yanvar 23:59 gacha, finalchilar 4-yanvarda, video 5-yanvar 23:59 gacha.
UPDATE settings SET value = '${Date.UTC(2027, 0, 2, 19)}' WHERE key = 'submit_close';
INSERT INTO settings VALUES ('announce_at', '${Date.UTC(2027, 0, 3, 19)}'), ('video_until', '${Date.UTC(2027, 0, 5, 19)}'),
  ('finalist_rule', 'overall'), ('finalists_total', '10') ON CONFLICT (key) DO NOTHING;
`];
