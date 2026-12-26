// Bot testlari uchun umumiy qism: soxta Telegram va yordamchilar.
import { after, before } from 'node:test';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

// Soxta Telegram serveri: bot yuborgan hamma narsani yozib boradi.
export const sent: any[] = [], updates: any[] = [], docs: any[] = []; let mid = 1, uid = 1;
const srv = createServer(async (q, s) => {
  const parts: Buffer[] = []; for await (const c of q) parts.push(c as Buffer);
  if (q.url!.startsWith('/file/')) return void s.end(q.url!.includes('bad') ? 'yolg\'on' : q.url!.includes('video') ? Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypmp42')]) : '%PDF-1.7 sinov');
  const m = q.url!.split('/').pop()!, b = Buffer.concat(parts), type = q.headers['content-type'] ?? '';
  const d: any = !b.length ? {} : type.includes('multipart') ? Object.fromEntries((await new Response(b, { headers: { 'content-type': type } }).formData()).entries()) : JSON.parse(b.toString());
  if (d.chat_id) d.chat_id = Number(d.chat_id);
  let result: any = true;
  if (m === 'getMe') result = { id: 1, is_bot: true, first_name: 'B', username: 'sinov_bot' };
  else if (m === 'getWebhookInfo') result = { url: '', pending_update_count: 0 };
  else if (m === 'getUpdates') { if (!updates.length) await new Promise((r) => setTimeout(r, 5)); result = updates.filter((u) => u.update_id >= (d.offset ?? 0)); updates.length = 0; }
  else if (m === 'getFile') result = { file_id: d.file_id, file_unique_id: 'x', file_path: d.file_id };
  else if (m === 'sendMessage' || m === 'editMessageText') { sent.push(d); result = { message_id: mid++, date: 1, chat: { id: d.chat_id, type: 'private' }, text: d.text }; }
  else if (m === 'sendDocument' || m === 'sendVideo') { docs.push(d); result = { message_id: mid++, date: 1, chat: { id: d.chat_id, type: 'private' } }; }
  s.setHeader('Content-Type', 'application/json'); s.end(JSON.stringify({ ok: true, result }));
});
export const dir = mkdtempSync(join(tmpdir(), 'ideaton-'));
export let bot: any, db: any, J: any, A: any, stage: any;
before(async () => {
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { DATA_DIR: ':memory:', FILES_DIR: dir, DATABASE_URL: '', PUBLIC_URL: '', BOT_TOKEN: '1:T', ADMIN_IDS: '500', BOT_API_ROOT: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` });
  db = await import('../server/db.ts'); J = await import('../server/judging.ts'); A = await import('../server/admin.ts'); stage = await import('../server/stage.ts');
  await db.setSetting('submit_close', String(Date.now() + 5 * 86400_000));
  await db.setSetting('faculties', 'Iqtisodiyot: Moliya; Bank\nTarix');
  bot = await (await import('../server/bot.ts')).startBot();
});
after(async () => { await bot?.stop(); srv.closeAllConnections(); srv.close(); await db?.closeDb(); rmSync(dir, { recursive: true, force: true }); });

export const settle = async () => { let n = -1, t = 0; while (t < 8) { await new Promise((r) => setTimeout(r, 15)); const k = sent.length + docs.length; if (n === k && !updates.length) t++; else { n = k; t = 0; } } };
const from = (id: number) => ({ from: { id, is_bot: false, first_name: 'X' }, chat: { id, type: 'private', first_name: 'X' } });
const push = async (id: number, body: any) => { sent.length = 0; docs.length = 0; updates.push({ update_id: uid++, ...body(from(id)) }); await settle(); return sent.filter((x) => x.chat_id === id); };
export const msg = (id: number, extra: any) => push(id, (f: any) => ({ message: { message_id: mid++, date: 1, ...f, ...extra } }));
export const say = (id: number, text: string) => msg(id, { text, ...(text.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}) });
export const tap = (id: number, data: string) => push(id, (f: any) => ({ callback_query: { id: '1', chat_instance: '1', from: f.from, data, message: { message_id: 1, date: 1, chat: f.chat, text: 'x' } } }));
export const doc = (id: number, file_id: string, file_name: string, file_size = 100) => msg(id, { document: { file_id, file_unique_id: file_id, file_name, file_size } });
export const contact = (id: number, owner = id) => msg(id, { contact: { phone_number: '998901234567', first_name: 'X', user_id: owner } });
export const last = (l: any[]) => l.at(-1)?.text ?? '';
export const entry = (id: number) => db.one('SELECT e.* FROM entries e JOIN users u ON u.id = e.user_id WHERE u.tg_id = ?', id);
export const LONG = 'Talabalar yotoqxonada kiyim yuvish navbatini bilmay vaqt yo\'qotadi.';
export async function register(id: number, name: string, fac = 0) {
  await say(id, '/start'); await tap(id, 'lang:uz'); await tap(id, 'reg:chat'); await say(id, name); await tap(id, `pick:faculty:${fac}`);
  if (fac === 0) await tap(id, 'pick:direction:0'); else await say(id, 'Tarix fani');
  await say(id, '211-22'); await tap(id, 'course:2'); await contact(id); return tap(id, 'reg:ok');
}
export async function idea(id: number, title: string) {
  await say(id, title); await tap(id, 'ef:it'); await say(id, LONG); await say(id, LONG); await say(id, 'Talabalar'); await tap(id, 'es:team'); await doc(id, 'deck1', 'a.pdf'); await tap(id, 'es:mvp'); return tap(id, 'e:submit');
}

