import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const dir = mkdtempSync(join(tmpdir(), 'ideaton-'));
let first = '', base = '', http: any, db: any, J: any, auth: any, stage: any;
before(async () => {
  Object.assign(process.env, { DATA_DIR: ':memory:', FILES_DIR: dir, DATABASE_URL: '', PUBLIC_URL: '', BOT_TOKEN: '', DEV_LOGIN: '1', NODE_ENV: '', ADMIN_PASSWORD: 'sinov' });
  db = await import('../server/db.ts'); J = await import('../server/judging.ts'); auth = await import('../server/auth.ts'); stage = await import('../server/stage.ts');
  first = stage.label(stage.closeAt());
  await db.setSetting('submit_close', String(Date.now() + 5 * 86400_000));
  http = (await import('../server/app.ts')).createApp().http;
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}/api`;
});
after(async () => { http.closeAllConnections(); http.close(); await db.closeDb(); rmSync(dir, { recursive: true, force: true }); });

const call = async (path: string, body?: unknown, h: Record<string, string> = {}) => { const r = await fetch(base + path, body === undefined ? { headers: h } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) }); return { s: r.status, d: await r.json().catch(() => null) as any, r }; };
const student = async (dev: string) => ({ Authorization: `Bearer ${(await call('/auth', { dev })).d.token}` });
const put = async (h: any, kind: string, name: string, body: Buffer) => { const r = await fetch(`${base}/file/${kind}?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(body) }); return { s: r.status, d: await r.json() as any }; };
const TXT = 'Bu yerda kamida o\'ttiz belgilik ma\'noli matn turibdi.', PDF = Buffer.from('%PDF-1.7 sinov');
const cookie = (r: Response) => ({ Cookie: r.headers.get('set-cookie')!.split(';')[0] });
test('Telegram Mini App imzosi: haqiqiysi o\'tadi, soxta va eskisi o\'tmaydi', async () => {
  const { createHmac } = await import('node:crypto');
  const make = (token: string, at: number, id = 77) => { const p = new URLSearchParams({ auth_date: String(at), query_id: 'A', user: JSON.stringify({ id, first_name: 'X' }) }); const s = [...p].map(([k, v]) => `${k}=${v}`).sort().join('\n'); p.set('hash', createHmac('sha256', createHmac('sha256', 'WebAppData').update(token).digest()).update(s).digest('hex')); return p; };
  const now = Math.floor(Date.now() / 1000), good = make('1:T', now);
  assert.equal(auth.checkInitData(good.toString(), '1:T').id, 77);
  assert.equal(auth.checkInitData(make('2:X', now).toString(), '1:T'), null);
  assert.equal(auth.checkInitData(make('1:T', now - 90000).toString(), '1:T'), null);
  good.set('user', '{"id":1}'); assert.equal(auth.checkInitData(good.toString(), '1:T'), null);
});
test('talaba faqat o\'z savollarini ko\'radi', async () => {
  const x = await student('3'), y = await student('4');
  assert.equal((await call('/question', { text: 'Final qachon?' }, x)).s, 200);
  assert.equal((await call('/questions', undefined, x)).d.length, 1); assert.equal((await call('/questions', undefined, y)).d.length, 0);
});
let judge: any, admin: any, a: any;

test("ariza: tekshiruvlar, fayl va yuborish", async () => {
  assert.equal((await call('/state')).s, 401);
  a = await student('1');
  assert.equal((await call('/entry', { title: 'x' }, a)).s, 400);
  assert.equal((await call('/entry', { title: 'x' }, a)).d.error, 'bad_title');
  assert.equal((await call('/entry', { mvp: 'javascript:alert(1)' }, a)).d.error, 'bad_mvp');
  assert.equal((await call('/entry', { title: 'Loyiha A', field: 'it', problem: TXT, solution: TXT, audience: 'Talabalar', team: '' }, a)).s, 200);
  assert.equal((await put(a, 'deck', 'x.pptx', PDF)).d.error, 'bad_deck');
  assert.equal((await put(a, 'deck', 'x.html', PDF)).d.error, 'bad_deck');
  assert.equal((await put(a, 'video', 'x.mp4', PDF)).d.error, 'wrong_stage');
  assert.equal(readdirSync(dir).length, 0, 'rad etilgan fayl qolmaydi');
  assert.equal((await put(a, 'deck', 'x.pdf', PDF)).s, 200);
  assert.equal((await put(a, 'deck', '../../yangi.pdf', PDF)).s, 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(readdirSync(dir).length, 1, 'eski nusxa o\'chiriladi');
  assert.equal((await call('/submit', {}, a)).s, 200);
  assert.equal((await call('/state', undefined, a)).d.entry.status, 'submitted');
});
test('20 MB dan katta taqdimot rad etiladi', async () => {
  const r = await put(a, 'deck', 'katta.pdf', Buffer.concat([PDF, Buffer.alloc(21 << 20)])).catch(() => ({ s: 413, d: { error: 'too_big' } }));
  assert.equal(r.d.error, 'too_big'); assert.equal(readdirSync(dir).length, 1);
});
test("ro'yxatdan o'tish formasi", async () => {
  const h = await student('new'), f = (await call('/state', undefined, h)).d.reg.faculties[0];
  assert.equal((await call('/entry', { title: 'abc' }, h)).d.error, 'not_registered');
  const b = { name: 'Aliyev Vali', faculty: f.name, direction: f.directions[0], grp: '211', course: '2', phone: '+998901112233', finish: true };
  assert.equal((await call('/reg', { ...b, faculty: 'Yo\'q' }, h)).d.error, 'bad_faculty');
  assert.equal((await call('/reg', b, h)).s, 200);
  assert.equal((await call('/state', undefined, h)).d.registered, true);
});
test('panel huquqlari: hakam faqat baholaydi, telefon va boshqa ballar yashirin', async () => {
  assert.equal((await call('/panel/stats')).s, 401);
  assert.equal((await call('/panel/login', { user: 'admin', password: 'xato' })).s, 401);
  admin = cookie((await call('/panel/login', { user: 'admin', password: 'sinov' })).r);
  await call('/panel/judges', { name: 'Hakamov Hakim' }, admin); await call('/panel/judges', { name: 'Adolatov Odil' }, admin);
  const [j1, j2] = (await call('/panel/judges', undefined, admin)).d, url = (await call(`/panel/judges/${j1.id}/link`, {}, admin)).d.url, link = url.split('login=')[1];
  judge = cookie((await call('/panel/login', { link })).r);
  assert.equal((await call('/panel/login', { link })).s, 401, 'havola bir martalik');
  for (const p of ['stats', 'users', 'judges', 'settings', 'preview', 'ideaton.xlsx']) assert.equal((await call(`/panel/${p}`, undefined, judge)).s, 401, p);
  for (const p of ['finalists', 'winners', 'deadline', 'broadcast', 'judges', 'entries/1/reject']) assert.equal((await call(`/panel/${p}`, {}, judge)).s, 401, p);
  assert.equal((await call('/panel/entries/1/score', { c1: 1, c2: 1, c3: 1, c4: 1 }, admin)).d.error, 'judge_only');
  await call('/panel/deadline', { at: Date.now() }, admin);
  assert.equal((await call('/entry', { title: 'Kech qolgan' }, a)).d.error, 'submit_closed');
  assert.equal((await call('/panel/entries/1/score', { c1: 20, c2: 20, c3: 20, c4: 15 }, judge)).s, 200);
  await J.saveScore(j2.id, 1, { c1: 10, c2: 10, c3: 10, c4: 10 });
  const d = (await call('/panel/entries/1', undefined, judge)).d;
  assert.equal(d.phone, undefined); assert.equal(d.scores.length, 1);
  const l = (await call('/panel/entries', undefined, judge)).d; assert.equal(l[0].sel, undefined); assert.equal(l[0].mine, true);
  assert.equal((await call('/panel/entries', undefined, admin)).d[0].sel, 57.5);
  assert.equal((await fetch(`${base}/panel/entries/1/file/deck`)).status, 401);
  const f = await fetch(`${base}/panel/entries/1/file/deck`, { headers: judge }); assert.equal(f.headers.get('content-type'), 'application/pdf'); assert.equal(await f.text(), PDF.toString());
  await J.setJudgeActive(j1.id, false); assert.equal((await call('/panel/me', undefined, judge)).s, 401);
  for (const p of ['ideaton.xlsx', 'certificate.pdf']) assert.ok((await (await fetch(`${base}/panel/${p}`, { headers: admin })).arrayBuffer()).byteLength > 5000, p);
});
test("reyting: kvota, teng ballda MVP ustun, umumiy qoida", () => {
  const e = (id: number, faculty: string, total: number, mvp_avg: number) => ({ id, faculty, total, mvp_avg, submitted_at: id });
  const l: any = [e(1, 'A', 50, 5), e(2, 'A', 50, 9), e(3, 'A', 40, 1), e(4, 'A', 60, 1), e(5, 'B', 10, 1)];
  assert.deepEqual(J.pickFinalists(l, 3).map((x: any) => x.id), [4, 2, 1, 5]);
  assert.deepEqual(J.pickByRule(l, { rule: 'overall', n: 3 }).map((x: any) => x.id), [4, 2, 1]);
  assert.deepEqual(J.pickByRule(l, { rule: 'faculty', n: 1 }).map((x: any) => x.id), [4, 5]);
  assert.deepEqual(J.pickWinners(l, 'faculty', 11).map((x: any) => x.id), [4, 5]);
  assert.deepEqual(J.pickWinners(l, 'overall', 2).map((x: any) => x.id), [4, 2]);
});
test('tanlov jadvali: 2, 4 va 5-yanvar, 10 finalchi', async () => {
  const { fmtDate } = await import('../server/util.ts');
  assert.equal(stage.label(stage.videoUntil()), '05.01.2027 23:59'); assert.equal(fmtDate(stage.announceAt()), '04.01.2027 00:00');
  assert.deepEqual(stage.finalists(), { rule: 'overall', n: 10 }); assert.equal(first, '02.01.2027 23:59');
  const s = (await call('/panel/settings', undefined, admin)).d;
  assert.equal((await call('/panel/settings', s, admin)).s, 200); assert.equal((await call('/panel/settings', { ...s, finalists_total: '0' }, admin)).s, 400);
});
test('Toshkent vaqti va matnlar', async () => {
  const u = await import('../server/util.ts'), t = await import('../shared/texts.ts');
  assert.equal(u.fmtDate(Date.UTC(2027, 0, 10, 18, 59)), '10.01.2027 23:59');
  assert.equal(u.parseDate('31.02.2099 10:00'), null); assert.equal(u.fmtDate(u.parseDate('01.03.2099 10:05')!), '01.03.2099 10:05');
  assert.equal(t.tr('ru')('hi', { name: 'A' }), 'Здравствуйте, A!'); assert.equal(auth.checkInitData('hash=00', 'x'), null);
  assert.equal(stage.phase(), 'review');
});
