// Hakamlar, ballar, finalchi va g'oliblarni aniqlash.
import { randomBytes } from 'node:crypto';
import { AppError, all, getSetting, insert, one, run, serial, setSetting, tx, type Entry, type Judge, type User } from './db.ts';
import { hub } from './hub.ts';
import { hasVideo } from './entries.ts';
import { finalClosed, finalists, label, phase } from './stage.ts';
import { certFiles } from './certificate.ts';
import { CRITERIA, codeOf, score as show } from '../shared/texts.ts';
import { DAY, clean, esc, validName } from './util.ts';

// --- Hakamlar
const newCode = () => randomBytes(9).toString('base64url');
export const listJudges = () => all<Judge & { n: number }>('SELECT j.*, (SELECT count(*) FROM scores s WHERE s.judge_id = j.id AND s.c1 IS NOT NULL) n FROM judges j ORDER BY j.active DESC, j.id');
export async function addJudge(name: unknown) {
  if (!validName(clean(name))) throw new AppError('bad_name');
  return insert('INSERT INTO judges (name, code, created_at) VALUES (?, ?, ?)', clean(name), newCode(), Date.now());
}
/** Yangi taklif havolasi: eski havola va eski Telegram bog'lanishi bekor bo'ladi. Ballari saqlanadi. */
export async function resetJudge(id: number) {
  if (!await run('UPDATE judges SET code = ?, tg_id = NULL WHERE id = ?', newCode(), id)) throw new AppError('not_found');
  await run("DELETE FROM sessions WHERE ref_id = ? AND kind IN ('judge', 'judgelink')", id);
}
export async function setJudgeActive(id: number, on: boolean) {
  if (!await run('UPDATE judges SET active = ? WHERE id = ?', on ? 1 : 0, id)) throw new AppError('not_found');
  if (!on) await run("DELETE FROM sessions WHERE ref_id = ? AND kind IN ('judge', 'judgelink')", id);
}
/** Havolani birinchi ochgan odam hakam bo'ladi, havola boshqa ishlamaydi. */
export const bindJudge = (code: string, tgId: number) => tx(async () => {
  if (!await one('SELECT id FROM judges WHERE code = ? AND active = 1', code)) return undefined;
  if (await judgeByTg(tgId)) throw new AppError('judge_exists');
  return one<Judge>('UPDATE judges SET tg_id = ?, code = NULL WHERE code = ? AND active = 1 RETURNING *', tgId, code);
});
export const judgeByTg = (tgId: number) => one<Judge>('SELECT * FROM judges WHERE tg_id = ? AND active = 1', tgId);
export const getJudge = (id: number) => one<Judge>('SELECT * FROM judges WHERE id = ? AND active = 1', id);

// --- Ballar
const getEntry = async (id: number) => {
  const e = Number.isSafeInteger(id) ? await one<Entry>('SELECT * FROM entries WHERE id = ?', id) : undefined;
  if (!e) throw new AppError('not_found');
  return e;
};
export const saveScore = (judgeId: number, entryId: number, b: Record<string, unknown>) => serial(() => tx(async () => {
  const e = await getEntry(entryId), p = phase();
  if (e.status !== 'submitted' || (p !== 'review' && p !== 'final')) throw new AppError('wrong_stage');
  const read = (k: string) => {
    const v = Number(b[k]), max = CRITERIA.find((c) => c.key === k)!.max;
    if (b[k] === '' || b[k] == null || !Number.isInteger(v) || v < 0 || v > max) throw new AppError('bad_score');
    return v;
  };
  const comment = String(b.comment ?? '').trim().slice(0, 2000), now = Date.now();
  if (p === 'review') {
    const c = ['c1', 'c2', 'c3', 'c4'].map(read);
    await run(`INSERT INTO scores (entry_id, judge_id, c1, c2, c3, c4, comment, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (entry_id, judge_id) DO UPDATE SET c1 = excluded.c1, c2 = excluded.c2, c3 = excluded.c3, c4 = excluded.c4, comment = excluded.comment, updated_at = excluded.updated_at`, e.id, judgeId, c[0], c[1], c[2], c[3], comment, now);
    return;
  }
  // Finalda faqat himoya bali qo'yiladi, saralash ballari o'zgarmaydi.
  if (!e.finalist || !hasVideo(e)) throw new AppError('no_video');
  await run('INSERT INTO scores (entry_id, judge_id, c5, comment, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (entry_id, judge_id) DO UPDATE SET c5 = excluded.c5, comment = excluded.comment, updated_at = excluded.updated_at', e.id, judgeId, read('c5'), comment, now);
}));

// --- Reyting
export type Ranked = Entry & Pick<User, 'name' | 'faculty' | 'direction' | 'grp' | 'course' | 'phone' | 'username'> & { sel: number | null; mvp_avg: number | null; judged: number; pitch: number | null; pitched: number; total: number };
/** Teng ballda MVP bali yuqorisi, keyin oldinroq yuborgani ustun. */
export const byScore = (a: Ranked, b: Ranked) => b.total - a.total || (b.mvp_avg ?? 0) - (a.mvp_avg ?? 0) || (a.submitted_at ?? 0) - (b.submitted_at ?? 0) || a.id - b.id;
export async function ranking(): Promise<Ranked[]> {
  const l = await all<Ranked>(`SELECT e.*, u.name, u.faculty, u.direction, u.grp, u.course, u.phone, u.username, s.sel, s.mvp_avg, coalesce(s.judged, 0) judged, s.pitch, coalesce(s.pitched, 0) pitched
    FROM entries e JOIN users u ON u.id = e.user_id
    LEFT JOIN (SELECT entry_id, avg(c1 + c2 + c3 + c4)::float8 sel, avg(c3)::float8 mvp_avg, count(c1) judged, avg(c5)::float8 pitch, count(c5) pitched FROM scores GROUP BY entry_id) s ON s.entry_id = e.id
    WHERE e.status <> 'draft'`);
  // Suzuvchi nuqta xatosi teng ballarni ajratib yubormasin.
  const r = (n: number) => Math.round(n * 1e6) / 1e6;
  for (const e of l) e.total = r((e.sel ?? 0) + (e.pitch ?? 0));
  return l.sort(byScore);
}
export function pickFinalists(l: Ranked[], n: number): Ranked[] {
  const used = new Map<string, number>();
  return [...l].sort(byScore).filter((e) => { const k = used.get(e.faculty!) ?? 0; used.set(e.faculty!, k + 1); return k < n; });
}
export const pickByRule = (l: Ranked[], f: { rule: 'faculty' | 'overall'; n: number }) => (f.rule === 'overall' ? [...l].sort(byScore).slice(0, f.n) : pickFinalists(l, f.n));
export const pickWinners = (l: Ranked[], rule: string, total: number) => (rule === 'overall' ? [...l].sort(byScore).slice(0, total) : pickFinalists(l, 1));

/** E'lon qilishdan oldin panelda ko'rsatiladi: kimlar o'tadi va nima xalaqit beryapti. */
export async function preview() {
  const l = (await ranking()).filter((e) => e.status === 'submitted'), p = phase();
  if (p === 'final' || p === 'done') {
    const f = l.filter((e) => e.finalist), ready = f.filter(hasVideo);
    return { list: p === 'done' ? f.filter((e) => e.winner) : pickWinners(ready, getSetting('winner_rule'), Number(getSetting('winners_total')) || 11), waiting: ready.filter((e) => !e.pitched), noVideo: f.filter((e) => !hasVideo(e)) };
  }
  return { list: pickByRule(l.filter((e) => e.judged), finalists()), waiting: l.filter((e) => !e.judged), noVideo: [] };
}
export const announceFinalists = (finalClose: number) => serial(() => tx(async () => {
  if (phase() !== 'review') throw new AppError('wrong_stage');
  if (!Number.isFinite(finalClose) || finalClose < Date.now() + 3600_000 || finalClose > Date.now() + 90 * DAY) throw new AppError('bad_date');
  const p = await preview();
  if (p.waiting.length) throw new AppError('unscored');
  if (!p.list.length) throw new AppError('no_entries');
  const ids = new Set(p.list.map((e) => e.id));
  for (const e of (await ranking()).filter((x) => x.status === 'submitted')) {
    const fin = ids.has(e.id);
    await run('UPDATE entries SET finalist = ?, select_score = ? WHERE id = ?', fin ? 1 : 0, e.sel, e.id);
    hub.notify(e.user_id, (t) => (fin ? { text: t('finalist', { score: show(e.sel), date: label(finalClose) }), app: true, actions: [{ label: t('sendVideo'), data: 'v:send' }] } : { text: t('stNotFinal', { score: show(e.sel) }) }));
  }
  await run("INSERT INTO settings VALUES ('final_close', ?), ('stage', 'final') ON CONFLICT (key) DO UPDATE SET value = excluded.value", String(finalClose));
  return p.list.length;
})).then(async (n) => { await setSetting('final_close', String(finalClose)); await setSetting('stage', 'final'); return n; });
export const announceWinners = () => serial(() => tx(async () => {
  if (phase() !== 'final') throw new AppError('wrong_stage');
  const p = await preview();
  if (!finalClosed() && p.noVideo.length) throw new AppError('final_open');
  if (p.waiting.length) throw new AppError('unpitched');
  if (!p.list.length) throw new AppError('no_entries');
  const ids = new Set(p.list.map((e) => e.id));
  for (const e of (await ranking()).filter((x) => x.finalist && x.status === 'submitted')) {
    const win = ids.has(e.id);
    await run('UPDATE entries SET winner = ?, final_score = ? WHERE id = ?', win ? 1 : 0, e.total, e.id);
    hub.notify(e.user_id, (t) => ({ text: t(win ? 'winner' : 'notWinner', { title: esc(e.title), score: show(e.total) }), app: true }));
    if (win) for (const c of certFiles(e)) hub.sendDoc(e.user_id, c.file, c.make);
  }
  await run("INSERT INTO settings VALUES ('stage', 'done') ON CONFLICT (key) DO UPDATE SET value = excluded.value");
  return p.list.length;
})).then(async (n) => { await setSetting('stage', 'done'); return n; });

/** Chetlatish yoki qaytarish. Natija e'lon qilingach mumkin emas. */
export const setRejected = (id: number, why: string | null) => serial(() => tx(async () => {
  const e = await getEntry(id);
  if (phase() === 'done' || e.status === 'draft') throw new AppError('wrong_stage');
  if (why !== null && (why.trim().length < 3 || why.length > 500)) throw new AppError('bad_reason');
  await run('UPDATE entries SET status = ?, reject_reason = ? WHERE id = ?', why === null ? 'submitted' : 'rejected', why?.trim() ?? null, id);
  if (why !== null) hub.notify(e.user_id, (t) => ({ text: t('stRejected', { why: esc(why.trim()) }) }));
}));

// --- Finaldagi savol-javob
export async function askFinalist(judgeId: number, entryId: number, raw: unknown) {
  const e = await getEntry(entryId), text = String(raw ?? '').trim();
  if (phase() !== 'final' || !e.finalist || e.status !== 'submitted') throw new AppError('wrong_stage');
  if (text.length < 3 || text.length > 1000) throw new AppError('bad_question');
  const id = await insert('INSERT INTO qa (entry_id, judge_id, text, created_at) VALUES (?, ?, ?, ?)', entryId, judgeId, text, Date.now());
  hub.notify(e.user_id, (t) => ({ text: t('judgeAsks', { q: esc(text) }), actions: [{ label: t('answerBtn'), data: `qa:${id}` }] }));
}
export async function answerJudge(uid: number, qaId: number, raw: unknown) {
  const text = String(raw ?? '').trim();
  if (text.length < 1 || text.length > 2000) throw new AppError('bad_question');
  if (phase() !== 'final') throw new AppError('wrong_stage');
  const q = Number.isSafeInteger(qaId) ? await one<{ tg_id: number | null; eid: number; title: string; text: string }>('SELECT j.tg_id, e.id eid, e.title, q.text FROM qa q JOIN entries e ON e.id = q.entry_id JOIN judges j ON j.id = q.judge_id WHERE q.id = ? AND e.user_id = ?', qaId, uid) : undefined;
  if (!q) throw new AppError('not_found');
  await run('UPDATE qa SET answer = ?, answered_at = ? WHERE id = ?', text, Date.now(), qaId);
  if (q.tg_id) hub.notifyTg(q.tg_id, `💬 <b>${codeOf(q.eid)}: ${esc(q.title)}</b>\n\n<i>${esc(q.text)}</i>\n\n${esc(text)}`);
}
