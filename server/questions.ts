// Talabalarning tashkilotchilarga murojaatlari: botdan keladi, admin botda yoki panelda javob beradi.
import { AppError, all, insert, one, run, type User } from './db.ts';
import { hub } from './hub.ts';
import { esc } from './util.ts';

export interface Question { id: number; user_id: number; text: string; answer: string | null; created_at: number; answered_at: number | null; name: string | null; grp: string | null; username: string | null }
const FULL = 'SELECT q.*, u.name, u.grp, u.username FROM questions q JOIN users u ON u.id = q.user_id';
export async function askQuestion(u: User, raw: string) {
  const text = raw.trim();
  if (text.length < 3 || text.length > 1000) throw new AppError('bad_question');
  if ((await one<{ n: number }>('SELECT count(*) n FROM questions WHERE user_id = ? AND answered_at IS NULL', u.id))!.n >= 5) throw new AppError('many_questions');
  const id = await insert('INSERT INTO questions (user_id, text, created_at) VALUES (?, ?, ?)', u.id, text, Date.now());
  hub.notifyAdmins(`✉️ <b>${esc(u.name ?? "Ro'yxatdan o'tmagan")}</b>${u.username ? `, @${esc(u.username)}` : ''}\n\n${esc(text)}`, { label: '↩️ Javob berish', data: `a:qr:${id}` });
}
export async function answerQuestion(id: number, raw: string) {
  const text = raw.trim();
  if (!text || text.length > 2000) throw new AppError('bad_question');
  const q = await getQuestion(id);
  if (!q) throw new AppError('not_found');
  await run('UPDATE questions SET answer = ?, answered_at = ? WHERE id = ?', text, Date.now(), id);
  hub.notify(q.user_id, (t) => ({ text: t('answer', { q: esc(q.text.length > 200 ? q.text.slice(0, 200) + '…' : q.text), a: esc(text) }) }));
}
export const getQuestion = async (id: number) => (Number.isSafeInteger(id) ? one<Question>(`${FULL} WHERE q.id = ?`, id) : undefined);
export const listQuestions = (onlyOpen = false, limit = 200) => all<Question>(`${FULL} ${onlyOpen ? 'WHERE q.answered_at IS NULL' : ''} ORDER BY q.answered_at IS NOT NULL, q.id DESC LIMIT ?`, limit);
