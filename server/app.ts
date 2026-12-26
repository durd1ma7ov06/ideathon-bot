import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppError, all, faculties, getSetting, getUser, insert, one, run, setSetting, upsertTg, type Entry, type User } from './db.ts';
import { checkAdmin, checkInitData, consume, issue, revoke, userOf, verify } from './auth.ts';
import { config } from './config.ts';
import { webForm, wire } from './hub.ts';
import { FIELDS, draftOf, finish, nextStep, phoneByContact, setFields, type Field } from './registration.ts';
import * as E from './entries.ts';
import * as J from './judging.ts';
import * as A from './admin.ts';
import { MIME, checkName, dropFile, extOf, pathOf, saveStream, type Kind } from './files.ts';
import { certFiles, certificate } from './certificate.ts';
import { answerQuestion, askQuestion, listQuestions } from './questions.ts';
import { closeAt, finalCloseAt, announceAt, finalClosed, finalists, phase, setCloseAt, setFinalCloseAt, videoUntil } from './stage.ts';
import { DAY } from './util.ts';
import { LANGS, codeOf } from '../shared/texts.ts';

/** G'olib sertifikatlarini (jamoa a'zolariniki ham) botga yuboradi. */
export async function sendCerts(uid: number) {
  const e = await E.entryOf(uid), u = await getUser(uid);
  if (!e?.winner || phase() !== 'done') throw new AppError('not_found');
  for (const c of certFiles({ ...e, name: u!.name, faculty: u!.faculty })) wire.sendDoc(uid, c.file, c.make);
}
/** Brauzerga fayl: PDF va video ichida ochiladi, qolgani yuklab olinadi. */
function sendStored(q: Request, s: Response, next: NextFunction, file: string, name: string) {
  const ext = extOf(file);
  s.set({ 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Content-Disposition': `${ext === 'pptx' || q.query.save ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, escape)}`, 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; media-src 'self'", 'Cache-Control': 'private, no-store' });
  s.sendFile(pathOf(file), { dotfiles: 'allow' }, (e) => { if (e && !s.headersSent) next(new AppError('not_found')); });
}

export function createApp() {
  const app = express(), http = createServer(app);
  if (config.https) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_q, s, next) => { s.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); next(); });
  app.use(express.json({ limit: '50kb' }));

  // --- Talaba API
  const meOf = (q: Request) => (q as any).me as User;
  app.post('/api/auth', async (q, s) => {
    const b = q.body ?? {};
    let id: number | null = null;
    if (typeof b.initData === 'string' && b.initData) {
      const tg = checkInitData(b.initData, config.botToken);
      if (!tg) throw new AppError('auth');
      id = (await upsertTg(tg.id, tg.username ?? null)).id;
    } else if (b.link) id = (await consume('link', b.link))?.refId ?? null;
    else if (b.dev && config.devLogin) id = await demoUser(String(b.dev));
    const u = id && await getUser(id);
    if (!u) throw new AppError('auth');
    if (u.blocked) throw new AppError('blocked');
    s.json({ token: await issue('user', u.id, 7 * DAY) });
  });
  app.get('/api/config', (_q, s) => void s.json({ dev: config.devLogin }));
  const api = express.Router();
  api.use(async (q, _s, next) => {
    const u = await userOf(q.get('authorization')?.replace(/^Bearer /, ''));
    if (!u) throw new AppError('auth');
    if (u.blocked) throw new AppError('blocked');
    (q as any).me = u;
    next();
  });
  api.get('/state', async (q, s) => {
    const u = meOf(q), d = draftOf(u), p = phase(), e = u.registered_at ? await E.entryOf(u.id) : undefined, shown = p === 'done' ? 'winner' : 'finalist';
    if (!u.registered_at) webForm.touch(u.id);
    s.json({
      id: u.id, bot: wire.botUsername, lang: u.lang ?? 'uz', registered: !!u.registered_at, name: u.name, phase: p, closeAt: closeAt(), finalCloseAt: finalCloseAt(), finalClosed: finalClosed(), now: Date.now(), finalists: finalists(), announceAt: announceAt(), videoUntil: videoUntil(),
      reg: u.registered_at ? null : { draft: d, next: nextStep(d), faculties: faculties(), contact: phoneByContact(u) },
      entry: e && { code: codeOf(e.id), title: e.title, field: e.field, problem: e.problem, solution: e.solution, audience: e.audience, team: e.team, mvp: e.mvp, deck: e.deck_name, video: E.hasVideo(e) ? e.video_link ?? e.video_name : null,
        status: e.status, why: e.reject_reason, finalist: p === 'final' || p === 'done' ? e.finalist : 0, winner: p === 'done' ? e.winner : 0, select: e.select_score, final: p === 'done' ? e.final_score : null, missing: E.missing(e) },
      qa: e?.finalist ? await all('SELECT id, text, answer FROM qa WHERE entry_id = ? ORDER BY id', e.id) : [],
      list: p === 'final' || p === 'done' ? (await J.ranking()).filter((x) => x[shown] && x.status === 'submitted').map((x) => ({ name: x.name, faculty: x.faculty, title: x.title })) : [],
    });
  });
  api.post('/lang', async (q, s) => {
    if (!LANGS.includes(q.body?.lang)) throw new AppError('bad_request');
    await run('UPDATE users SET lang = ? WHERE id = ?', q.body.lang, meOf(q).id);
    s.json({});
  });
  api.post('/reg', async (q, s) => {
    const u = meOf(q), b = q.body ?? {}, answers: Partial<Record<Field, unknown>> = {};
    if (u.registered_at) throw new AppError('bad_request');
    webForm.touch(u.id);
    if (b.phone !== undefined && phoneByContact(u)) throw new AppError('bad_phone');
    for (const f of FIELDS) if (b[f] !== undefined) answers[f] = b[f];
    if (Object.keys(answers).length) await setFields(u.id, answers);
    if (b.finish) await finish(u.id);
    s.json({});
  });
  api.get('/questions', async (q, s) => void s.json(await all('SELECT id, text, answer FROM questions WHERE user_id = ? ORDER BY id DESC LIMIT 20', meOf(q).id)));
  api.post('/question', async (q, s) => { await askQuestion(meOf(q), String(q.body?.text ?? '')); s.json({}); });
  api.use((q, _s, next) => { if (!meOf(q).registered_at) throw new AppError('not_registered'); next(); });
  api.post('/entry', async (q, s) => {
    const b = q.body ?? {}, answers: Partial<Record<E.EntryField, unknown>> = {};
    for (const f of E.TEXT_FIELDS) if (b[f] !== undefined) answers[f] = b[f];
    await E.setEntry(meOf(q).id, answers);
    s.json({});
  });
  api.post('/submit', async (q, s) => { await E.submit(meOf(q).id); s.json({}); });
  const uploading = new Set<number>();
  api.post('/file/:kind', async (q, s) => {
    const kind = q.params.kind as Kind, id = meOf(q).id, name = String(q.query.name ?? '').replace(/[\x00-\x1f/\\]/g, '').slice(-120);
    if (kind !== 'deck' && kind !== 'video') throw new AppError('bad_request');
    checkName(kind, name);
    await E.canAttach(id, kind);
    if (uploading.has(id)) throw new AppError('bad_request');
    uploading.add(id);
    try {
      const path = await saveStream(kind, name, q);
      try { await E.attach(id, kind, { path, name }); } catch (e) { await dropFile(path); throw e; }
    } finally { uploading.delete(id); }
    s.json({});
  });
  api.post('/video-link', async (q, s) => { await E.attach(meOf(q).id, 'video', { link: E.link(q.body?.link, 'bad_link') }); s.json({}); });
  api.post('/answer/:id', async (q, s) => { await J.answerJudge(meOf(q).id, Number(q.params.id), q.body?.text); s.json({}); });
  api.post('/cert', async (q, s) => { await sendCerts(meOf(q).id); s.json({}); });

  // --- Panel API: admin va hakam bitta sahifadan kiradi, huquqlari har so'rovda tekshiriladi
  const cookie = (q: Request) => /(?:^|;\s*)panel=([\w-]+)/.exec(q.headers.cookie ?? '')?.[1];
  const setCookie = (s: Response, v: string, age: number) => void s.set('Set-Cookie', `panel=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${config.https ? '; Secure' : ''}`);
  const fails = new Map<string, { n: number; at: number }>();
  const panel = express.Router();
  panel.post('/login', async (q, s) => {
    const ip = q.ip ?? '', f = fails.get(ip);
    if (f && Date.now() - f.at > 15 * 60_000) fails.delete(ip); else if (f && f.n >= 8) throw new AppError('too_many');
    const l = q.body?.link, judge = l ? await consume('judgelink', l) : null;
    if (judge && await J.getJudge(judge.refId!)) setCookie(s, await issue('judge', judge.refId, 7 * DAY), 7 * DAY / 1000);
    else if (l ? await consume('adminlink', l) : checkAdmin(q.body?.user, q.body?.password)) setCookie(s, await issue('admin', null, DAY), DAY / 1000);
    else { fails.set(ip, { n: (fails.get(ip)?.n ?? 0) + 1, at: Date.now() }); throw new AppError('bad_login'); }
    fails.delete(ip);
    s.json({});
  });
  const judgeOf = (q: Request) => { const j = (q as any).judge as { id: number; name: string; tg_id: number | null } | null; return j; };
  panel.use(async (q, _s, next) => {
    const c = cookie(q), j = await verify('judge', c), judge = j && await J.getJudge(j.refId!);
    if (!judge && !await verify('admin', c)) throw new AppError('auth');
    (q as any).judge = judge ?? null;
    next();
  });
  panel.post('/logout', async (q, s) => { await revoke(cookie(q)!); setCookie(s, '', 0); s.json({}); });
  panel.get('/me', (q, s) => void s.json({ role: judgeOf(q) ? 'judge' : 'admin', name: judgeOf(q)?.name ?? 'Admin', bot: wire.botUsername, phase: phase(), closeAt: closeAt(), finalCloseAt: finalCloseAt(), announceAt: announceAt(), videoUntil: videoUntil() }));
  panel.get('/entries', async (q, s) => {
    const j = judgeOf(q), my = new Map(j ? (await all<{ entry_id: number; c1: number | null; c5: number | null }>('SELECT entry_id, c1, c5 FROM scores WHERE judge_id = ?', j.id)).map((x) => [x.entry_id, x]) : []);
    s.json((await J.ranking()).filter((e) => !j || e.status === 'submitted').map((e, i) => ({
      id: e.id, code: codeOf(e.id), title: e.title, field: e.field, name: e.name, faculty: e.faculty, course: e.course, status: e.status, finalist: e.finalist, winner: e.winner, video: E.hasVideo(e), submitted_at: e.submitted_at,
      // Hakamga boshqalarning ballari ko'rinmaydi: baho mustaqil bo'lishi kerak.
      ...(j ? { mine: my.get(e.id)?.c1 != null, minePitch: my.get(e.id)?.c5 != null } : { place: i + 1, judged: e.judged, sel: e.sel, pitch: e.pitch, pitched: e.pitched, total: e.total }),
    })));
  });
  const entryById = async (q: Request) => {
    const id = Number(q.params.id), e = Number.isSafeInteger(id) ? await one<Entry>("SELECT * FROM entries WHERE id = ? AND status <> 'draft'", id) : undefined;
    if (!e || (judgeOf(q) && e.status !== 'submitted')) throw new AppError('not_found');
    return e;
  };
  panel.get('/entries/:id', async (q, s) => {
    const e = await entryById(q), u = (await getUser(e.user_id))!, j = judgeOf(q);
    s.json({
      id: e.id, code: codeOf(e.id), title: e.title, field: e.field, problem: e.problem, solution: e.solution, audience: e.audience, team: e.team, mvp: e.mvp, status: e.status, why: e.reject_reason, finalist: e.finalist, winner: e.winner,
      name: u.name, faculty: u.faculty, direction: u.direction, course: u.course, grp: u.grp, ...(j ? {} : { phone: u.phone, username: u.username }),
      deck: { name: e.deck_name, stored: !!e.deck_path, ext: extOf(e.deck_name ?? '') }, video: E.hasVideo(e) ? { name: e.video_name, stored: !!e.video_path, link: e.video_link } : null,
      scores: await all('SELECT s.*, j.name FROM scores s JOIN judges j ON j.id = s.judge_id WHERE s.entry_id = ? AND (? = 0 OR s.judge_id = ?) ORDER BY j.id', e.id, j?.id ?? 0, j?.id ?? 0),
      qa: await all('SELECT q.id, q.text, q.answer, j.name FROM qa q JOIN judges j ON j.id = q.judge_id WHERE q.entry_id = ? ORDER BY q.id', e.id),
    });
  });
  const kindOf = (q: Request): Kind => { const k = q.params.kind; if (k !== 'deck' && k !== 'video') throw new AppError('not_found'); return k; };
  panel.get('/entries/:id/file/:kind', async (q, s, next) => {
    const e = await entryById(q), k = kindOf(q), f = k === 'deck' ? e.deck_path : e.video_path;
    if (!f) throw new AppError('not_found');
    sendStored(q, s, next, f, `${codeOf(e.id)}-${(k === 'deck' ? e.deck_name : e.video_name) ?? f}`);
  });
  // Faqat Telegramda turgan katta faylni so'ragan odamning chatiga yuboradi.
  panel.post('/entries/:id/send/:kind', async (q, s) => {
    const e = await entryById(q), k = kindOf(q), id = k === 'deck' ? e.deck_id : e.video_id, j = judgeOf(q), to = j ? (j.tg_id ? [j.tg_id] : []) : config.adminIds;
    if (!wire.botUsername) throw new AppError('no_bot');
    if (!id || !to.length) throw new AppError('not_found');
    wire.sendFile(to, id, k, `${codeOf(e.id)}: ${e.title}`);
    s.json({});
  });
  panel.post('/entries/:id/score', async (q, s) => { const j = judgeOf(q); if (!j) throw new AppError('judge_only'); await J.saveScore(j.id, Number(q.params.id), q.body ?? {}); s.json({}); });
  panel.post('/entries/:id/ask', async (q, s) => { const j = judgeOf(q); if (!j) throw new AppError('judge_only'); await J.askFinalist(j.id, Number(q.params.id), q.body?.text); s.json({}); });

  // Bundan keyingisi faqat admin uchun
  panel.use((q, _s, next) => { if (judgeOf(q)) throw new AppError('auth'); next(); });
  panel.get('/stats', async (_q, s) => void s.json({ ...await A.stats(), bot: wire.botUsername }));
  panel.post('/entries/:id/reject', async (q, s) => { await J.setRejected(Number(q.params.id), q.body?.why == null ? null : String(q.body.why)); s.json({}); });
  panel.get('/users', async (q, s) => void s.json((await A.listUsers(String(q.query.q ?? ''), 50, Math.max(0, Number(q.query.page) || 0) * 50)).map((u) => ({ id: u.id, name: u.name, faculty: u.faculty, direction: u.direction, grp: u.grp, course: u.course, phone: u.phone, username: u.username, blocked: u.blocked, entry: u.entry, total: u.total }))));
  panel.post('/users/:id/block', async (q, s) => { await A.setBlocked(Number(q.params.id), !!q.body?.on); s.json({}); });
  panel.get('/judges', async (_q, s) => void s.json((await J.listJudges()).map((j) => ({ id: j.id, name: j.name, active: j.active, n: j.n, bound: !!j.tg_id, invite: j.code && wire.botUsername ? `https://t.me/${wire.botUsername}?start=hakam_${j.code}` : null }))));
  panel.post('/judges', async (q, s) => { await J.addJudge(q.body?.name); s.json({}); });
  panel.post('/judges/:id/reset', async (q, s) => { await J.resetJudge(Number(q.params.id)); s.json({}); });
  panel.post('/judges/:id/active', async (q, s) => { await J.setJudgeActive(Number(q.params.id), !!q.body?.on); s.json({}); });
  /** Telegramsiz hakam uchun brauzerga kirish havolasi. */
  panel.post('/judges/:id/link', async (q, s) => { const j = await J.getJudge(Number(q.params.id)); if (!j) throw new AppError('not_found'); s.json({ url: `${config.publicUrl}/panel#login=${await issue('judgelink', j.id, DAY)}` }); });
  panel.get('/preview', async (_q, s) => {
    const p = await J.preview(), f = (e: J.Ranked) => ({ id: e.id, code: codeOf(e.id), title: e.title, name: e.name, faculty: e.faculty, sel: e.sel, total: e.total });
    s.json({ list: p.list.map(f), waiting: p.waiting.map(f), noVideo: p.noVideo.map(f), finalClosed: finalClosed() });
  });
  panel.post('/finalists', async (q, s) => void s.json({ n: await J.announceFinalists(Number(q.body?.at)) }));
  panel.post('/winners', async (_q, s) => void s.json({ n: await J.announceWinners() }));
  panel.get('/questions', async (_q, s) => void s.json(await listQuestions()));
  panel.post('/questions/:id', async (q, s) => { await answerQuestion(Number(q.params.id), String(q.body?.text ?? '')); s.json({}); });
  panel.get('/audience', async (_q, s) => { const o: Record<string, number> = {}; for (const k of ['all', 'unsent', 'sent', 'finalists'] as const) o[k] = await A.audienceSize(k); s.json(o); });
  panel.post('/broadcast', async (q, s) => {
    const text = String(q.body?.text ?? '').trim();
    if (!text || text.length > 3500 || !A.isAudience(q.body?.who)) throw new AppError('bad_request');
    if (!wire.botUsername) throw new AppError('no_bot');
    s.json({ n: await A.broadcast(text, q.body.who) });
  });
  panel.post('/deadline', async (q, s) => {
    const at = Number(q.body?.at);
    if (phase() === 'final') await setFinalCloseAt(at); else { await setCloseAt(at); if (at > Date.now()) await A.tellNewDate(); }
    s.json({});
  });
  const SET = ['faculties', 'finalist_rule', 'finalists_total', 'announce_at', 'video_until', 'per_faculty', 'winner_rule', 'winners_total', 'cert_org', 'cert_sign'] as const;
  panel.get('/settings', (_q, s) => void s.json(Object.fromEntries(SET.map((k) => [k, getSetting(k)]))));
  panel.post('/settings', async (q, s) => {
    const b = q.body ?? {}, int = (v: unknown, max: number) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= max;
    if (typeof b.faculties !== 'string' || !b.faculties.trim() || !int(b.per_faculty, 50) || !int(b.finalists_total, 200) || !['faculty', 'overall'].includes(b.finalist_rule) || !(Number(b.announce_at) > 0) || !(Number(b.video_until) > Number(b.announce_at)) || !int(b.winners_total, 200) || !['faculty', 'overall'].includes(b.winner_rule) || ['cert_org', 'cert_sign'].some((k) => typeof b[k] !== 'string' || b[k].length > 150)) throw new AppError('bad_request');
    for (const k of SET) await setSetting(k, String(b[k]).trim());
    s.json({});
  });
  panel.get('/certificate.pdf', async (_q, s) => void s.type('pdf').send(await certificate({ name: 'Familiya Ism', title: 'Loyiha nomi', faculty: 'Iqtisodiyot fakulteti', code: 'NAMUNA', year: new Date().getFullYear() })));
  panel.get('/ideaton.xlsx', async (_q, s) => void s.attachment('ideaton.xlsx').send(await A.reportXlsx()));

  app.use('/api/panel', panel);
  app.use('/api', api);
  app.use('/api', () => { throw new AppError('not_found'); });
  const dist = resolve(process.env.DIST_DIR || 'dist');
  app.use(express.static(dist, { index: false, setHeaders: (s, p) => { if (p.includes('assets')) s.set('Cache-Control', 'public, max-age=31536000, immutable'); } }));
  const page = (f: string) => (_q: Request, s: Response) => { if (!existsSync(resolve(dist, f))) return void s.status(503).send('Avval "npm run build" ni ishga tushiring.'); s.set('Cache-Control', 'no-cache').sendFile(resolve(dist, f)); };
  app.get('/panel', page('panel.html'));
  app.get('/admin', (_q, s) => s.redirect('/panel'));
  app.get('/', page('index.html'));
  app.use((_q, s) => void s.status(404).send('Topilmadi'));
  const STATUS: Record<string, number> = { auth: 401, bad_login: 401, blocked: 403, judge_only: 403, not_registered: 403, not_found: 404, too_many: 429, too_big: 413 };
  app.use((e: any, q: Request, s: Response, next: NextFunction) => {
    if (s.headersSent) return next(e);
    const code = e instanceof AppError ? e.code : e?.type === 'entity.too.large' || e?.type === 'entity.parse.failed' ? 'bad_request' : 'server';
    if (code === 'server') console.error(e);
    // Yuklash yarmida rad etilsa, qolgan qismi kutilmaydi.
    if (!q.complete) s.set('Connection', 'close');
    s.status(STATUS[code] ?? (code === 'server' ? 500 : 400)).json({ error: code });
  });
  return { app, http };
}

/** Sinov rejimi uchun namunaviy talabalar. */
async function demoUser(key: string) {
  if (key === 'new') return insert("INSERT INTO users (username, lang, created_at) VALUES ('yangi', 'uz', ?)", Date.now());
  const i = Number(key), l = faculties(), names = ['Karimov Aziz', 'Rahimova Dilnoza', 'Toshmatov Jasur', 'Yusupova Malika'];
  if (!(i >= 1 && i <= names.length)) throw new AppError('bad_request');
  const old = await one<{ id: number }>('SELECT id FROM users WHERE tg_id IS NULL AND username = ?', `demo${i}`);
  if (old) return old.id;
  const f = l[(i % 2) * 5] ?? l[0];
  return insert("INSERT INTO users (username, lang, name, faculty, direction, grp, course, phone, registered_at, created_at) VALUES (?, 'uz', ?, ?, ?, ?, ?, ?, ?, ?)", `demo${i}`, names[i - 1], f.name, f.directions[0] ?? f.name, `21${i}-22`, i, `+99890000000${i}`, Date.now(), Date.now());
}
