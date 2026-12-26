// Veb panel va botdagi admin bo'limi uchun umumiy so'rovlar, hisobot va eslatmalar.
import ExcelJS from 'exceljs';
import { AppError, all, getSetting, one, run, setSetting, type User } from './db.ts';
import { config } from './config.ts';
import { hub, wire } from './hub.ts';
import { ranking } from './judging.ts';
import { announceAt, closeAt, finalCloseAt, label, phase } from './stage.ts';
import { HOUR, esc, fmtDate } from './util.ts';
import { areaName, codeOf } from '../shared/texts.ts';
import { leftText } from '../shared/left.ts';

export async function stats() {
  const [a, byFaculty, recent] = await Promise.all([
    one<Record<'students' | 'drafts' | 'submitted' | 'rejected' | 'finalists' | 'videos' | 'winners' | 'scored' | 'questions' | 'judges', number>>(`SELECT
      (SELECT count(*) FROM users WHERE registered_at IS NOT NULL) students, (SELECT count(*) FROM questions WHERE answered_at IS NULL) questions, (SELECT count(*) FROM judges WHERE active = 1) judges,
      count(*) FILTER (WHERE status = 'draft') drafts, count(*) FILTER (WHERE status = 'submitted') submitted, count(*) FILTER (WHERE status = 'rejected') rejected,
      count(*) FILTER (WHERE finalist = 1) finalists, count(*) FILTER (WHERE finalist = 1 AND video_at IS NOT NULL) videos, count(*) FILTER (WHERE winner = 1) winners,
      count(*) FILTER (WHERE status = 'submitted' AND EXISTS (SELECT 1 FROM scores s WHERE s.entry_id = entries.id AND s.c1 IS NOT NULL)) scored FROM entries`),
    all<{ faculty: string; n: number; sent: number }>("SELECT u.faculty, count(*) n, count(*) FILTER (WHERE e.status = 'submitted') sent FROM users u LEFT JOIN entries e ON e.user_id = u.id WHERE u.registered_at IS NOT NULL GROUP BY u.faculty ORDER BY sent DESC, n DESC, u.faculty"),
    all<{ id: number; title: string; name: string; faculty: string; submitted_at: number }>("SELECT e.id, e.title, u.name, u.faculty, e.submitted_at FROM entries e JOIN users u ON u.id = e.user_id WHERE e.status = 'submitted' ORDER BY e.submitted_at DESC LIMIT 6"),
  ]);
  return { ...a!, byFaculty, recent, phase: phase(), closeAt: closeAt(), finalCloseAt: finalCloseAt() };
}
export const listUsers = (q = '', limit = 100, offset = 0) => all<User & { total: number; entry: string | null }>(`SELECT u.*, e.status entry, count(*) OVER () total FROM users u LEFT JOIN entries e ON e.user_id = u.id
  WHERE u.registered_at IS NOT NULL AND (? = '' OR strpos(lower(concat_ws(' ', u.name, u.phone, u.grp, u.faculty, u.username)), lower(?)) > 0) ORDER BY u.id DESC LIMIT ? OFFSET ?`, q.trim(), q.trim(), limit, offset);
export async function setBlocked(id: number, on: boolean) {
  if (!await run('UPDATE users SET blocked = ? WHERE id = ?', on ? 1 : 0, id)) throw new AppError('not_found');
  if (on) await run("DELETE FROM sessions WHERE ref_id = ? AND kind IN ('user', 'link')", id);
}

const AUDIENCE = {
  all: 'registered_at IS NOT NULL',
  unsent: "registered_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.user_id = users.id AND e.status <> 'draft')",
  sent: "EXISTS (SELECT 1 FROM entries e WHERE e.user_id = users.id AND e.status = 'submitted')",
  finalists: "EXISTS (SELECT 1 FROM entries e WHERE e.user_id = users.id AND e.finalist = 1 AND e.status = 'submitted')",
} as const;
export type Audience = keyof typeof AUDIENCE;
export const isAudience = (x: unknown): x is Audience => typeof x === 'string' && Object.hasOwn(AUDIENCE, x);
const people = (who: Audience) => all<{ id: number }>(`SELECT id FROM users WHERE ${AUDIENCE[who]} AND blocked = 0 AND tg_id IS NOT NULL ORDER BY id`);
export async function broadcast(text: string, who: Audience = 'all') {
  const l = await people(who);
  for (const u of l) hub.notify(u.id, () => ({ text: esc(text) }));
  return l.length;
}
export const audienceSize = async (who: Audience) => (await people(who)).length;
/** Muddat o'zgarganda hali yubormaganlarga xabar. */
export async function tellNewDate() { for (const u of await people('unsent')) hub.notify(u.id, (t) => ({ text: t('newDate', { date: label(closeAt()) }), app: true })); }

// --- Excel
type Col = [string, string, number];
function addSheet(wb: ExcelJS.Workbook, name: string, cols: Col[], rows: object[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = cols.map(([header, key, width]) => ({ header, key, width }));
  ws.addRows(rows);
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
}
export async function reportXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(), num = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);
  const ST = { submitted: 'Qabul qilingan', rejected: 'Chetlatilgan', draft: 'Yuborilmagan' };
  const base: Col[] = [['Raqami', 'code', 12], ['Loyiha', 'title', 32], ['Sohasi', 'area', 26], ['Sardor', 'name', 28], ['Fakultet', 'faculty', 28]];
  const l = await ranking();
  const map = l.map((e, i) => ({ ...e, place: i + 1, code: codeOf(e.id), area: areaName('uz', e.field), state: e.winner ? "G'olib" : e.finalist ? 'Finalchi' : ST[e.status], sel: num(e.sel), pitch: num(e.pitch), total: e.judged ? num(e.total) : null, sentAt: e.submitted_at ? fmtDate(e.submitted_at) : '', team: (e.team ?? '').replace(/\n/g, ', ') }));
  addSheet(wb, 'Reyting', [["O'rin", 'place', 8], ...base, ['Hakamlar', 'judged', 10], ['Saralash (85)', 'sel', 14], ['Himoya (15)', 'pitch', 12], ['Jami (100)', 'total', 12], ['Holati', 'state', 16]], map);
  addSheet(wb, 'Arizalar', [...base, ["Yo'nalish", 'direction', 26], ['Guruh', 'grp', 10], ['Kurs', 'course', 7], ['Telefon', 'phone', 17], ['Telegram', 'username', 18], ['Jamoa', 'team', 36], ['Muammo', 'problem', 50], ['Yechim', 'solution', 50], ['Kimlar uchun', 'audience', 36], ['MVP', 'mvp', 30], ['Yuborilgan', 'sentAt', 17], ['Holati', 'state', 16], ['Chetlatish sababi', 'reject_reason', 30]], map);
  const sc = await all<any>('SELECT s.*, e.title, j.name judge FROM scores s JOIN entries e ON e.id = s.entry_id JOIN judges j ON j.id = s.judge_id ORDER BY s.entry_id, j.id');
  addSheet(wb, 'Qaydnoma', [['Raqami', 'code', 12], ['Loyiha', 'title', 32], ['Hakam', 'judge', 26], ["G'oya (25)", 'c1', 11], ['Amaliy (25)', 'c2', 11], ['MVP (20)', 'c3', 10], ['Taqdimot (15)', 'c4', 13], ['Himoya (15)', 'c5', 12], ['Izoh', 'comment', 50]], sc.map((s) => ({ ...s, code: codeOf(s.entry_id) })));
  addSheet(wb, 'Talabalar', [['Ism familiya', 'name', 28], ['Fakultet', 'faculty', 28], ["Yo'nalish", 'direction', 28], ['Guruh', 'grp', 10], ['Kurs', 'course', 7], ['Telefon', 'phone', 17], ['Telegram', 'username', 18], ["G'oyasi", 'state', 16]], (await listUsers('', 1e6)).map((u) => ({ ...u, state: u.entry ? ST[u.entry as 'draft'] : "Boshlamagan" })));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// --- Eslatmalar: 24 va 3 soat qolganda, keyin yopilganda. Har biri bir marta.
async function due(key: string, at: number, now: number) {
  const stage = now >= at ? 3 : now >= at - 3 * HOUR ? 2 : now >= at - 24 * HOUR ? 1 : 0;
  const [k, done] = getSetting(key).split(':');
  if (!stage || (Number(k) === at && Number(done) >= stage)) return 0;
  await setSetting(key, `${at}:${stage}`);
  return stage;
}
export async function tick(now = Date.now()) {
  if (getSetting('stage', 'select') === 'select') {
    const at = closeAt(), n = at ? await due('submit_stage', at, now) : 0;
    if (n === 1 || n === 2) for (const u of await all<{ id: number }>(`SELECT id FROM users WHERE blocked = 0 AND tg_id IS NOT NULL AND NOT (tg_id = ANY(?::bigint[])) AND NOT EXISTS (SELECT 1 FROM judges j WHERE j.tg_id = users.tg_id)
      AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.user_id = users.id AND e.status <> 'draft') ORDER BY id`, config.adminIds)) hub.notify(u.id, (t, l) => ({ text: t('remind', { left: leftText(at - now, l) }), app: true }));
    if (n === 3) { const s = await stats(); wire.adminFile('ideaton.xlsx', await reportXlsx(), `🔒 <b>Qabul yopildi</b>\n\nYuborilgan g'oyalar: <b>${s.submitted}</b>\nTugatilmagan: ${s.drafts}\n\nEndi hakamlar panelda baholashi mumkin.`); }
    // E'lon kuni ertalab 9:00 da adminlarga eslatma.
    const day = announceAt();
    if (day && phase() === 'review' && now >= day + 9 * HOUR && getSetting('announce_told') !== String(day)) {
      await setSetting('announce_told', String(day));
      const s = await stats();
      hub.notifyAdmins(`📣 <b>Bugun finalchilar e'lon qilinadi</b>\n\nBaholangan g'oyalar: <b>${s.scored} / ${s.submitted}</b>\nHammasi baholangach, panelda "Natija" bo'limidan e'lon qiling.`);
    }
  } else if (phase() === 'final') {
    const at = finalCloseAt(), n = await due('final_stage', at, now);
    if (n === 1 || n === 2) for (const u of await all<{ id: number }>("SELECT user_id id FROM entries WHERE finalist = 1 AND status = 'submitted' AND video_at IS NULL")) hub.notify(u.id, (t, l) => ({ text: t('remindVideo', { left: leftText(at - now, l) }), app: true, actions: [{ label: t('sendVideo'), data: 'v:send' }] }));
    if (n === 3) { const s = await stats(); hub.notifyAdmins(`🔒 <b>Video qabuli yopildi</b>\n\nVideo yuborgan finalchilar: <b>${s.videos} / ${s.finalists}</b>\nHimoya ballari qo'yilgach, panelda g'oliblarni e'lon qiling.`); }
  }
}
