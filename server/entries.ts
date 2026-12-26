// Talabaning arizasi (g'oyasi). Bot va ilova bir xil funksiyalarni ishlatadi.
import { AppError, after, getUser, one, run, tx, type Entry } from './db.ts';
import { hub } from './hub.ts';
import { dropFile, type Kind } from './files.ts';
import { finalClosed, phase, submitClosed } from './stage.ts';
import { AREAS, areaName, codeOf } from '../shared/texts.ts';
import { clean, esc, validName } from './util.ts';

export const TEXT_FIELDS = ['title', 'field', 'problem', 'solution', 'audience', 'team', 'mvp'] as const;
export type EntryField = (typeof TEXT_FIELDS)[number];
/** Chatdagi savollar tartibi. */
export const STEPS = ['title', 'field', 'problem', 'solution', 'audience', 'team', 'deck', 'mvp'] as const;
export type EntryStep = (typeof STEPS)[number];

export const entryOf = (uid: number) => one<Entry>('SELECT * FROM entries WHERE user_id = ?', uid);
export const hasDeck = (e: Entry) => !!(e.deck_id || e.deck_path);
export const hasVideo = (e: Entry) => !!(e.video_id || e.video_path || e.video_link);
export const nextEntryStep = (e: Entry | undefined): EntryStep | null => STEPS.find((k) => (k === 'deck' ? !e || !hasDeck(e) : e?.[k] == null)) ?? null;
const REQUIRED = ['title', 'field', 'problem', 'solution', 'audience', 'deck'] as const;
export const missing = (e: Entry) => REQUIRED.filter((k) => (k === 'deck' ? !hasDeck(e) : !e[k]));

/** Matn ichidagi qatorlar saqlanadi, ortiqcha bo'shliqlar olinadi. */
const long = (raw: unknown) => String(raw ?? '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export function link(raw: unknown, code: string): string {
  let s = clean(raw);
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) s = 'https://' + s;
  if (s.length > 300 || !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(s) || !URL.canParse(s)) throw new AppError(code);
  return s;
}
function check(f: EntryField, raw: unknown): string {
  const size = (s: string, min: number, max: number) => { if (s.length < min || s.length > max || s.startsWith('/')) throw new AppError(`bad_${f}`); return s; };
  if (f === 'title') return size(clean(raw), 3, 80);
  if (f === 'field') { if (!(AREAS as readonly unknown[]).includes(raw)) throw new AppError('bad_field'); return raw as string; }
  if (f === 'problem') return size(long(raw), 30, 1000);
  if (f === 'solution') return size(long(raw), 30, 1500);
  if (f === 'audience') return size(long(raw), 5, 500);
  if (f === 'mvp') return clean(raw) ? link(raw, 'bad_mvp') : '';
  const names = String(raw ?? '').split('\n').map((x) => clean(x).replace(/^\d+[.)]\s*/, '')).filter(Boolean);
  if (names.length > 4 || !names.every(validName)) throw new AppError('bad_team');
  return names.join('\n');
}
const mustBeOpen = () => { if (submitClosed()) throw new AppError('submit_closed'); };
/** Talaba qatorini yaratadi (kerak bo'lsa) va qulflaydi: ikki oynadan yozilsa ham bir-birini buzmaydi. */
async function locked(uid: number): Promise<Entry> {
  const u = await getUser(uid);
  if (!u?.registered_at || u.blocked) throw new AppError('not_registered');
  const now = Date.now();
  // Avval tekshiriladi: ortiqcha INSERT har safar bitta ariza raqamini yoqib yuborardi.
  if (!await one('SELECT id FROM entries WHERE user_id = ?', uid)) await run('INSERT INTO entries (user_id, created_at, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO NOTHING', uid, now, now);
  const e = (await one<Entry>('SELECT * FROM entries WHERE user_id = ? FOR UPDATE', uid))!;
  if (e.status === 'rejected') throw new AppError('submit_closed');
  return e;
}
export const setEntry = (uid: number, answers: Partial<Record<EntryField, unknown>>) => tx(async () => {
  mustBeOpen();
  const ok = TEXT_FIELDS.filter((f) => answers[f] !== undefined).map((f) => [f, check(f, answers[f])] as const);
  const e = await locked(uid);
  for (const [f, v] of ok) await run(`UPDATE entries SET ${f} = ?, updated_at = ? WHERE id = ?`, v, Date.now(), e.id);
  return (await entryOf(uid))!;
});
export const canAttach = async (uid: number, kind: Kind) => {
  if (kind === 'deck') return mustBeOpen();
  const e = await entryOf(uid);
  if (phase() !== 'final' || !e?.finalist || e.status !== 'submitted') throw new AppError('wrong_stage');
  if (finalClosed()) throw new AppError('final_closed');
};
/** Fayl Telegramdan (id) yoki ilovadan (path) keladi. Eski nusxasi diskdan o'chiriladi. */
export const attach = (uid: number, kind: Kind, f: { id?: string | null; path?: string | null; name?: string; link?: string }) => tx(async () => {
  await canAttach(uid, kind);
  const e = await locked(uid), now = Date.now();
  if (kind === 'deck') await run('UPDATE entries SET deck_id = ?, deck_path = ?, deck_name = ?, updated_at = ? WHERE id = ?', f.id ?? null, f.path ?? null, f.name ?? null, now, e.id);
  else await run('UPDATE entries SET video_id = ?, video_path = ?, video_name = ?, video_link = ?, video_at = ?, updated_at = ? WHERE id = ?', f.id ?? null, f.path ?? null, f.name ?? null, f.link ?? null, now, now, e.id);
  const old = kind === 'deck' ? e.deck_path : e.video_path;
  if (old && old !== f.path) after(() => void dropFile(old));
  return (await entryOf(uid))!;
});
export const submit = (uid: number) => tx(async () => {
  mustBeOpen();
  const e = await locked(uid), miss = missing(e);
  if (miss.length) throw new AppError(`bad_${miss[0]}`);
  if (e.status === 'submitted') return e;
  await run("UPDATE entries SET status = 'submitted', submitted_at = ?, updated_at = ?, team = coalesce(team, ''), mvp = coalesce(mvp, '') WHERE id = ?", Date.now(), Date.now(), e.id);
  const u = (await getUser(uid))!;
  hub.notifyAdmins(`🆕 <b>${codeOf(e.id)}: ${esc(e.title)}</b>\n${esc(areaName('uz', e.field))}\n${esc(u.name)}, ${esc(u.faculty)}, ${u.course}-kurs`, { label: "Ko'rish", data: `a:e:${e.id}` });
  return (await entryOf(uid))!;
});
