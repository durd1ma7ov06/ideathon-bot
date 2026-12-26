import { Readable } from 'node:stream';
import { Bot, GrammyError, InlineKeyboard, InputFile, Keyboard, type Context } from 'grammy';
import { run as runBot, sequentialize } from '@grammyjs/runner';
import { AppError, all, faculties, getSetting, getUser, one, run, setSetting, upsertTg, userByTg, type Entry, type User } from './db.ts';
import { config, isAdminId } from './config.ts';
import { issue } from './auth.ts';
import { webForm, wire } from './hub.ts';
import { AREAS, LANGS, LANG_NAMES, areaName, codeOf, errText, score, tr, type Key, type Lang } from '../shared/texts.ts';
import { firstName, leftText } from '../shared/left.ts';
import { DAY, esc, fmtDate, parseDate } from './util.ts';
import { closeAt, finalCloseAt, finalClosed, finalists, label, phase, setCloseAt, submitClosed } from './stage.ts';
import { FIELDS, directionsOf, draftOf, finish, nextStep, setFields, type Draft, type Field } from './registration.ts';
import { STEPS, attach, canAttach, entryOf, hasVideo, link, nextEntryStep, setEntry, submit, type EntryField, type EntryStep } from './entries.ts';
import { LIMIT, checkName, dropFile, extOf, saveStream, type Kind } from './files.ts';
import { answerJudge, bindJudge, judgeByTg, ranking } from './judging.ts';
import { answerQuestion, askQuestion, getQuestion, listQuestions } from './questions.ts';
import { profileText } from './profile.ts';
import { audienceSize, broadcast, isAudience, reportXlsx, stats, tellNewDate, type Audience } from './admin.ts';

const HTML = { parse_mode: 'HTML' as const, link_preview_options: { is_disabled: true } };
const setStep = (id: number, step: string | null) => run('UPDATE users SET step = ? WHERE id = ?', step, id);
const up = (s: string) => s[0].toUpperCase() + s.slice(1);
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);

/** HTTPS bo'lsa Mini App tugmasi, lokalda esa bir martalik brauzer havolasi. */
async function appLink(u: User, name: string, kb: InlineKeyboard): Promise<string> {
  if (config.https) { kb.row().webApp(name, config.publicUrl); return ''; }
  return `\n\n${tr(u.lang)('localLink')}\n${config.publicUrl}/#login=${await issue('link', u.id, 3600_000)}`;
}

export async function startBot() {
  const bot = new Bot(config.botToken, { client: { apiRoot: config.botApi } });
  // Klaviaturadagi bo'sh qatorlarni olib tashlaydi.
  bot.api.config.use((prev, method, payload, signal) => {
    const k = (payload as any)?.reply_markup;
    for (const f of ['keyboard', 'inline_keyboard']) if (k?.[f]) k[f] = k[f].filter((r: unknown[]) => r.length);
    return prev(method, payload, signal);
  });

  // Telegram cheklovidan (soniyasiga ~30 xabar) oshmaslik uchun xabarlar navbat bilan ketadi.
  const outbox: (() => Promise<unknown>)[] = [];
  let pumping = false;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function pump() {
    if (pumping) return;
    pumping = true;
    for (let job; (job = outbox.shift());) {
      for (let tries = 0; ; tries++) {
        try { await job(); break; } catch (e) {
          if (e instanceof GrammyError && e.error_code === 429) { await wait(((e.parameters.retry_after ?? 5) + 1) * 1000); continue; }
          if (!(e instanceof GrammyError && e.error_code < 500) && tries < 3) { await wait(1000 * 2 ** tries); continue; }
          if (!(e instanceof GrammyError && [400, 403].includes(e.error_code))) console.error('Xabar yuborilmadi:', (e as Error).message);
          break;
        }
      }
      await wait(36);
    }
    pumping = false;
  }
  const enqueue = (job: () => Promise<unknown>) => { outbox.push(job); void pump(); };
  const send = (chat: number, text: string, kb?: InlineKeyboard) => enqueue(() => bot.api.sendMessage(chat, text, { ...HTML, reply_markup: kb }));
  wire.notify = (uid, msg) => enqueue(async () => {
    const u = await getUser(uid);
    if (!u?.tg_id || u.blocked) return;
    const t = tr(u.lang), m = msg(t, u.lang ?? 'uz'), kb = new InlineKeyboard();
    for (const a of m.actions ?? []) kb.text(a.label, a.data).row();
    // Lokal havola har xabarga qo'shilmaydi: u bir martalik.
    if (m.app && config.https) kb.webApp(t('open'), config.publicUrl);
    await bot.api.sendMessage(u.tg_id, m.text, { ...HTML, reply_markup: kb.inline_keyboard.some((r) => r.length) ? kb : undefined });
  });
  wire.notifyTg = (id, text) => send(id, text);
  wire.notifyAdmins = (text, a) => { for (const id of config.adminIds) send(id, text, a && new InlineKeyboard().text(a.label, a.data)); };
  wire.adminFile = (name, data, caption) => { for (const id of config.adminIds) enqueue(() => bot.api.sendDocument(id, new InputFile(data, name), { caption, parse_mode: 'HTML' })); };
  wire.sendDoc = (uid, name, make) => enqueue(async () => { const u = await getUser(uid); if (u?.tg_id) await bot.api.sendDocument(u.tg_id, new InputFile(await make(), name)); });
  // file_id turi (video yoki hujjat) noma'lum bo'lishi mumkin: avval video, bo'lmasa hujjat qilib yuboradi.
  const sendMedia = async (chat: number, id: string, kind: Kind, caption: string) => {
    if (kind === 'video') try { return await bot.api.sendVideo(chat, id, { caption }); } catch (e) { if (!(e instanceof GrammyError && e.error_code === 400)) throw e; }
    return bot.api.sendDocument(chat, id, { caption });
  };
  wire.sendFile = (ids, id, kind, caption) => { for (const c of ids) enqueue(() => sendMedia(c, id, kind, caption)); };

  const me = async (ctx: Context) => (await userByTg(ctx.from!.id))!;
  const reply = (ctx: Context, text: string, kb?: any) => ctx.reply(text, { ...HTML, reply_markup: kb });
  const HIDE = { remove_keyboard: true as const };
  const mainMenu = (u: User) => {
    const t = tr(u.lang), kb = new Keyboard().text(t('mMine')).row().text(t('mRules')).text(t('mAsk')).row().text(t('mLang'));
    if (isAdminId(u.tg_id)) kb.text('🛠 Admin');
    return kb.resized().persistent();
  };

  // --- Ro'yxatdan o'tish
  const pickKb = (u: User, f: 'faculty' | 'direction') => {
    const kb = new InlineKeyboard();
    (f === 'faculty' ? faculties().map((x) => x.name) : directionsOf(draftOf(u))).forEach((x, i) => { kb.text(x, `pick:${f}:${i}`).row(); });
    return f === 'direction' ? kb.text(tr(u.lang)('otherDir'), 'pick:direction:other') : kb;
  };
  const courseKb = () => { const kb = new InlineKeyboard(); for (let i = 1; i <= 6; i++) { kb.text(String(i), `course:${i}`); if (i === 3) kb.row(); } return kb; };
  const contactKb = (u: User) => new Keyboard().requestContact(tr(u.lang)('sharePhone')).resized().oneTime();
  const card = (u: User, d: Record<string, any>) => { const t = tr(u.lang); return ([['fName', d.name], ['fFaculty', d.faculty], ['fDirection', d.direction], ['fGroup', d.grp], ['fCourse', d.course], ['fPhone', d.phone]] as [Key, unknown][]).map(([k, v]) => `${t(k)}: <b>${esc(v)}</b>`).join('\n'); };
  async function askReg(ctx: Context, u: User): Promise<unknown> {
    const t = tr(u.lang), d = draftOf(u), step = nextStep(d);
    await setStep(u.id, step);
    if (step === 'name') return reply(ctx, t('askName'), HIDE);
    if (step === 'faculty') return reply(ctx, t('askFaculty'), pickKb(u, 'faculty'));
    if (step === 'direction') {
      if (directionsOf(d).length) return reply(ctx, t('askDirection'), pickKb(u, 'direction'));
      await setStep(u.id, 'direction_other');
      return reply(ctx, t('askOther'), HIDE);
    }
    if (step === 'grp') return reply(ctx, t('askGroup'), HIDE);
    if (step === 'course') return reply(ctx, t('askCourse'), courseKb());
    if (step === 'phone') return reply(ctx, t('askPhone'), contactKb(u));
    await reply(ctx, card(u, d), HIDE);
    return reply(ctx, t('confirm'), new InlineKeyboard().text(t('ok'), 'reg:ok').text(t('redo'), 'reg:redo'));
  }
  async function regMessage(ctx: Context, u: User) {
    const t = tr(u.lang), c = ctx.message?.contact, own = c && c.user_id === ctx.from!.id;
    if (own && webForm.active(u.id)) return void (await setFields(u.id, { phone: c.phone_number }));
    const step = u.step === 'direction_other' ? 'direction' : (u.step as Field);
    if (!FIELDS.includes(step)) return askReg(ctx, u);
    if (step === 'faculty' || (step === 'direction' && u.step !== 'direction_other')) return reply(ctx, t('useButtons'), pickKb(u, step));
    if (step === 'course') return reply(ctx, t('useButtons'), courseKb());
    if (step === 'phone' && !own) return reply(ctx, t('bad_phone'), contactKb(u));
    await setFields(u.id, { [step]: own && step === 'phone' ? c.phone_number : ctx.message?.text ?? '' });
    return askReg(ctx, await me(ctx));
  }

  // --- G'oya
  const askEntry = async (ctx: Context, u: User, step: EntryStep) => {
    const t = tr(u.lang), kb = new InlineKeyboard();
    await setStep(u.id, `e:${step}`);
    if (step === 'field') AREAS.forEach((a) => { kb.text(areaName(u.lang, a), `ef:${a}`).row(); });
    if (step === 'team') kb.text(t('solo'), 'es:team');
    if (step === 'mvp') kb.text(t('noMvp'), 'es:mvp');
    return reply(ctx, t(`q${up(step)}` as Key), kb.inline_keyboard.some((r) => r.length) ? kb : undefined);
  };
  const entryText = (lang: Lang | null, e: Entry, max: number) => {
    const t = tr(lang), val: Record<EntryStep, string> = { title: esc(e.title), field: esc(areaName(lang, e.field)), problem: esc(cut(e.problem ?? '—', max)), solution: esc(cut(e.solution ?? '—', max)), audience: esc(cut(e.audience ?? '—', max)),
      team: e.team ? esc(e.team.replace(/\n/g, ', ')) : t('solo'), deck: esc(e.deck_name ?? '—'), mvp: e.mvp ? esc(e.mvp) : t('none') };
    return STEPS.map((k) => `<b>${t(`e${up(k)}` as Key)}:</b> ${val[k]}`).join('\n');
  };
  const entryCard = async (ctx: Context, u: User, e: Entry) => {
    const t = tr(u.lang), kb = new InlineKeyboard();
    await setStep(u.id, null);
    if (e.status === 'draft') kb.text(t('send'), 'e:submit').row();
    STEPS.forEach((k, i) => { kb.text(`✏️ ${t(`e${up(k)}` as Key)}`, `ed:${k}`); if (i % 2) kb.row(); });
    await reply(ctx, `${entryText(u.lang, e, 350)}\n\n${e.status === 'draft' ? t('draftNote') : t('sentNote', { code: codeOf(e.id) })}`, kb);
  };
  /** Tanlov bosqichiga qarab talabaga hozir kerakli narsani ko'rsatadi. */
  async function mine(ctx: Context, u: User, chat = !config.https): Promise<unknown> {
    const t = tr(u.lang), e = await entryOf(u.id), p = phase();
    if (e?.status === 'rejected') return reply(ctx, t('stRejected', { why: esc(e.reject_reason) }));
    if (p === 'open' && !chat) {
      // Mini App bor joyda g'oya ilovada to'ldiriladi, chat zaxira yo'l bo'lib qoladi.
      const n = STEPS.filter((k) => (k === 'deck' ? e && (e.deck_id || e.deck_path) : e?.[k] != null)).length, sent = e?.status === 'submitted';
      return reply(ctx, `${e?.title ? `<b>${esc(e.title)}</b>\n` : ''}${sent ? t('sentNote', { code: codeOf(e!.id) }) : t('built', { n, all: STEPS.length })}\n${t('until', { date: label(closeAt()), left: leftText(closeAt() - Date.now(), u.lang ?? 'uz') })}`,
        new InlineKeyboard().webApp(`💡 ${t('open')}`, config.publicUrl).row().text(t('inChat'), 'reg:chat'));
    }
    if (p === 'open') { const n = nextEntryStep(e); return n ? askEntry(ctx, u, n) : entryCard(ctx, u, e!); }
    if (e?.status !== 'submitted') return reply(ctx, p === 'done' ? t('over') + await names(t, 'winner') : t('stNoEntry'));
    if (p === 'review') return reply(ctx, `<b>${codeOf(e.id)}: ${esc(e.title)}</b>\n\n${t('stReview')}`);
    if (!e.finalist) return reply(ctx, t('stNotFinal', { score: score(e.select_score) }) + await names(t, p === 'done' ? 'winner' : 'finalist'));
    if (p === 'final') {
      const text = finalClosed() ? t('videoClosed') : hasVideo(e) ? t('videoOk', { date: label(finalCloseAt()) }) : t('finalist', { score: score(e.select_score), date: label(finalCloseAt()) });
      return reply(ctx, text, finalClosed() ? undefined : new InlineKeyboard().text(hasVideo(e) ? t('replace') : t('sendVideo'), 'v:send'));
    }
    return reply(ctx, t(e.winner ? 'winner' : 'notWinner', { title: esc(e.title), score: score(e.final_score) }) + await names(t, 'winner'), e.winner ? new InlineKeyboard().text(t('getCert'), 'cert') : undefined);
  }
  const names = async (t: ReturnType<typeof tr>, kind: 'finalist' | 'winner') => {
    const l = (await ranking()).filter((e) => e[kind] && e.status === 'submitted');
    return `\n\n<b>${t(kind === 'winner' ? 'winners' : 'finalists')}</b>\n${l.map((e) => `${esc(e.name)}, «${esc(cut(e.title!, 40))}»`).join('\n')}`.slice(0, 3000);
  };
  /** Telegramdagi fayl 20 MB gacha bo'lsa diskka ham olinadi: hakam uni panelda ochadi. */
  async function fetchFile(kind: Kind, id: string, name: string, size: number): Promise<string | null> {
    if (size > 20 << 20) return null;
    try {
      const f = await bot.api.getFile(id);
      const r = await fetch(`${config.botApi}/file/bot${config.botToken}/${f.file_path}`);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      return await saveStream(kind, name, Readable.fromWeb(r.body as any));
    } catch (e) { if (e instanceof AppError && e.code !== 'no_space') throw e; console.error('Fayl yuklab olinmadi:', (e as Error).message.replaceAll(config.botToken, '***')); return null; }
  }
  async function takeFile(ctx: Context, u: User, kind: Kind) {
    const m = ctx.message!, v = m.video, d = m.document, f = kind === 'video' ? v ?? d : d;
    if (!f) throw new AppError(`bad_${kind}`);
    await canAttach(u.id, kind);
    // Telegram ilovasi videoni nomsiz yuborishi mumkin.
    const name = (f.file_name && extOf(f.file_name) ? f.file_name : v ? 'video.mp4' : f.file_name ?? '').slice(-120), size = f.file_size ?? 0;
    checkName(kind, name);
    if (size > (kind === 'deck' ? LIMIT.deck : Infinity)) throw new AppError('too_big');
    if (v && v.duration > 190) throw new AppError('long_video');
    await ctx.replyWithChatAction('upload_document').catch(() => {});
    const path = await fetchFile(kind, f.file_id, name, size);
    try { return await attach(u.id, kind, { id: f.file_id, path, name }); } catch (e) { await dropFile(path); throw e; }
  }

  // --- Kirish
  const langKb = () => { const k = new InlineKeyboard(); for (const l of LANGS) k.text(LANG_NAMES[l], `lang:${l}`).row(); return k; };
  const askLang = (ctx: Context) => reply(ctx, 'Tilni tanlang / Выберите язык / Choose a language', langKb());
  async function welcome(ctx: Context, u: User) {
    const t = tr(u.lang), kb = new InlineKeyboard();
    if (submitClosed()) return reply(ctx, t('closed', { date: label(closeAt()) }) + (phase() === 'done' ? await names(t, 'winner') : ''), kb.text(t('mAsk'), 'q:ask'));
    const l = await appLink(u, t('inApp'), kb);
    kb.row().text(t('inChat'), 'reg:chat').row().text(t('mAsk'), 'q:ask');
    return reply(ctx, `${t('welcome')}\n\n${t('until', { date: label(closeAt()), left: leftText(closeAt() - Date.now(), u.lang ?? 'uz') })}${l}`, kb);
  }
  /** Panelga bir martalik kirish: https bo'lsa Telegram ichida ochiladigan tugma, lokalda havola. */
  const panelLink = async (ctx: Context, text: string, kind: 'judgelink' | 'adminlink', id: number | null) => {
    const url = `${config.publicUrl}/panel#login=${await issue(kind, id, 10 * 60_000)}`;
    return config.https ? reply(ctx, `${text}\n\nTugma 10 daqiqa va bir marta ishlaydi.`, new InlineKeyboard().webApp('🖥 Panelni ochish', url)) : reply(ctx, `${text}\n\nHavola 10 daqiqa va bir marta ishlaydi, hech kimga yubormang:\n${url}`);
  };
  const judgePanel = (ctx: Context, judgeId: number, name: string) => panelLink(ctx, `⚖️ <b>${esc(name)}</b>, siz hakamsiz. Panelga qayta kirish: /hakam`, 'judgelink', judgeId);

  // Har xil odamlar bir vaqtda, bitta odamning xabarlari esa tartib bilan ishlanadi.
  bot.use(sequentialize((ctx) => String(ctx.from?.id ?? ctx.chat?.id ?? '')));
  bot.use(async (ctx, next) => {
    if (!ctx.from || ctx.chat?.type !== 'private') return;
    const u = await upsertTg(ctx.from.id, ctx.from.username ?? null);
    if (ctx.callbackQuery) await ctx.answerCallbackQuery().catch(() => {});
    if (u.blocked && !isAdminId(u.tg_id)) return void (await reply(ctx, tr(u.lang)('blocked')));
    try { await next(); } catch (e) {
      if (!(e instanceof AppError)) throw e;
      await reply(ctx, (isAdminId(u.tg_id) || e.code === 'judge_exists' ? ADMIN_ERR[e.code] : undefined) ?? errText((await me(ctx)).lang, e.code === 'wrong_stage' ? 'submit_closed' : e.code));
    }
  });
  bot.command('id', (ctx) => reply(ctx, `Telegram ID: <code>${ctx.from!.id}</code>`));
  bot.command('start', async (ctx) => {
    const u = await me(ctx), code = /^hakam_([\w-]+)$/.exec(ctx.match.trim())?.[1];
    if (code) {
      const j = await bindJudge(code, ctx.from!.id);
      return void (await (j ? judgePanel(ctx, j.id, j.name) : reply(ctx, 'Bu taklif havolasi ishlatilgan yoki bekor qilingan. Tashkilotchidan yangisini so\'rang.')));
    }
    if (!u.lang) return void (await askLang(ctx));
    if (u.registered_at) { await setStep(u.id, null); await reply(ctx, tr(u.lang)('hi', { name: esc(firstName(u.name)) }), mainMenu(u)); return void (await mine(ctx, u)); }
    await welcome(ctx, u);
  });
  bot.command('hakam', async (ctx) => { const j = await judgeByTg(ctx.from!.id); if (j) await judgePanel(ctx, j.id, j.name); });
  bot.command('admin', (ctx) => (isAdminId(ctx.from!.id) ? adminHome(ctx) : undefined));
  bot.callbackQuery(/^lang:(uz|ru|en)$/, async (ctx) => {
    await ctx.deleteMessage().catch(() => {});
    await run('UPDATE users SET lang = ? WHERE id = ?', ctx.match[1], (await me(ctx)).id);
    const u = await me(ctx);
    await (u.registered_at ? reply(ctx, tr(u.lang)('menu'), mainMenu(u)) : welcome(ctx, u));
  });
  bot.callbackQuery('reg:chat', async (ctx) => { const u = await me(ctx); await (u.registered_at ? mine(ctx, u, true) : submitClosed() ? welcome(ctx, u) : askReg(ctx, u)); });
  bot.callbackQuery(/^(pick:faculty|pick:direction|course):(\d+|other)$/, async (ctx) => {
    const u = await me(ctx), f = ctx.match[1].replace('pick:', '') as 'faculty' | 'direction' | 'course';
    // Eski xabardagi tugma: javob allaqachon berilgan.
    if (u.registered_at || (u.step !== f && !(f === 'direction' && u.step === 'direction_other'))) return;
    if (ctx.match[2] === 'other') { await setStep(u.id, 'direction_other'); return void (await reply(ctx, tr(u.lang)('askOther'))); }
    const n = Number(ctx.match[2]), v = f === 'course' ? n : (f === 'faculty' ? faculties().map((x) => x.name) : directionsOf(draftOf(u) as Draft))[n];
    if (v === undefined) return void (await askReg(ctx, u));
    await setFields(u.id, { [f]: v });
    await ctx.editMessageText(`${tr(u.lang)(f === 'course' ? 'fCourse' : f === 'faculty' ? 'fFaculty' : 'fDirection')}: <b>${esc(v)}</b>`, HTML).catch(() => {});
    await askReg(ctx, await me(ctx));
  });
  bot.callbackQuery(/^reg:(ok|redo)$/, async (ctx) => {
    const u = await me(ctx);
    if (u.registered_at || u.step !== 'confirm') return;
    await ctx.editMessageReplyMarkup().catch(() => {});
    if (ctx.match[1] === 'redo') { await run('UPDATE users SET draft = NULL WHERE id = ?', u.id); return void (await askReg(ctx, await me(ctx))); }
    const f = await finish(u.id);
    await reply(ctx, tr(f.lang)('regDone'), mainMenu(f));
    await mine(ctx, f, true);
  });
  // G'oya tugmalari
  const goNext = async (ctx: Context, u: User, e: Entry) => { const n = nextEntryStep(e); await (n ? askEntry(ctx, u, n) : entryCard(ctx, u, e)); };
  bot.callbackQuery(/^ef:(\w+)$/, async (ctx) => {
    const u = await me(ctx); if (u.step !== 'e:field') return;
    const e = await setEntry(u.id, { field: ctx.match[1] });
    await ctx.editMessageText(`${tr(u.lang)('eField')}: <b>${esc(areaName(u.lang, e.field))}</b>`, HTML).catch(() => {});
    await goNext(ctx, u, e);
  });
  bot.callbackQuery(/^es:(team|mvp)$/, async (ctx) => { const u = await me(ctx); if (u.step === `e:${ctx.match[1]}`) await goNext(ctx, u, await setEntry(u.id, { [ctx.match[1]]: '' })); });
  bot.callbackQuery(/^ed:(\w+)$/, async (ctx) => {
    const u = await me(ctx), k = ctx.match[1] as EntryStep;
    if (!u.registered_at || !STEPS.includes(k)) return;
    if (submitClosed()) throw new AppError('submit_closed');
    await askEntry(ctx, u, k);
  });
  bot.callbackQuery('e:submit', async (ctx) => {
    const u = await me(ctx), e = await submit(u.id);
    await setStep(u.id, null);
    await ctx.editMessageReplyMarkup().catch(() => {});
    await reply(ctx, tr(u.lang)('sent', { code: codeOf(e.id) }), mainMenu(u));
  });
  bot.callbackQuery('v:send', async (ctx) => { const u = await me(ctx); await canAttach(u.id, 'video'); await setStep(u.id, 'video'); await reply(ctx, tr(u.lang)('qVideo')); });
  bot.callbackQuery(/^qa:(\d+)$/, async (ctx) => { const u = await me(ctx); await setStep(u.id, `qa:${ctx.match[1]}`); await reply(ctx, tr(u.lang)('writeAnswer')); });
  bot.callbackQuery('cert', async (ctx) => { const { sendCerts } = await import('./app.ts'); await sendCerts((await me(ctx)).id); });
  const startAsk = async (ctx: Context, u: User) => { await setStep(u.id, 'ask'); await reply(ctx, tr(u.lang)('askQuestion')); };
  bot.callbackQuery('q:ask', async (ctx) => startAsk(ctx, await me(ctx)));

  // --- Admin bo'limi
  const adm = bot.filter((ctx) => isAdminId(ctx.from?.id));
  const show = async (ctx: Context, text: string, kb: InlineKeyboard) => {
    if (!ctx.callbackQuery) return void (await reply(ctx, text, kb));
    await ctx.editMessageText(text, { ...HTML, reply_markup: kb }).catch((e) => { if (!(e instanceof GrammyError) || !e.description.includes('not modified')) throw e; });
  };
  const back = (kb = new InlineKeyboard(), to = 'a:home') => kb.row().text('⬅️ Orqaga', to);
  async function adminHome(ctx: Context) {
    const s = await stats(), left = (at: number) => leftText(at - Date.now(), 'uz');
    const st = { open: `⏳ Qabul ${label(s.closeAt)} gacha, ${left(s.closeAt)} qoldi`, review: `⚖️ Saralash: ${s.scored} / ${s.submitted} g'oya baholandi`, final: `🎥 Final: ${s.videos} / ${s.finalists} video keldi, ${finalClosed() ? 'qabul yopilgan' : `${label(s.finalCloseAt)} gacha`}`, done: '🏁 Natija e\'lon qilingan' }[s.phase];
    await show(ctx, `<b>Admin bo'limi</b>\n\n${st}\n\nRo'yxatdan o'tgan: <b>${s.students}</b>\nYuborilgan g'oyalar: <b>${s.submitted}</b>\nTugatilmagan: ${s.drafts}\nHakamlar: ${s.judges}`,
      new InlineKeyboard().text("💡 G'oyalar", 'a:es:0').text('📄 Excel', 'a:xls').row().text('⏳ Muddat', 'a:dl').text(`✉️ Murojaatlar${s.questions ? ` (${s.questions})` : ''}`, 'a:qs').row()
        .text('📣 Xabar yuborish', 'a:bc').row().text('🖥 Veb panel: hakamlar, natija', 'a:web'));
  }
  adm.callbackQuery('a:home', async (ctx) => { await setStep((await me(ctx)).id, null); await adminHome(ctx); });
  adm.callbackQuery('a:web', async (ctx) => { await panelLink(ctx, 'Admin paneli', 'adminlink', null); });
  adm.callbackQuery('a:xls', async (ctx) => { await ctx.replyWithDocument(new InputFile(await reportXlsx(), 'ideaton.xlsx')); });
  adm.callbackQuery(/^a:es:(\d+)$/, async (ctx) => {
    const p = Number(ctx.match[1]), l = await all<Entry & { name: string; faculty: string; total: number }>("SELECT e.*, u.name, u.faculty, count(*) OVER () total FROM entries e JOIN users u ON u.id = e.user_id WHERE e.status <> 'draft' ORDER BY e.submitted_at DESC LIMIT 10 OFFSET ?", p * 10), kb = new InlineKeyboard();
    l.forEach((e, i) => { kb.text(String(p * 10 + i + 1), `a:e:${e.id}`); if (i % 5 === 4) kb.row(); });
    kb.row(); if (p) kb.text('◀️', `a:es:${p - 1}`); if ((p + 1) * 10 < (l[0]?.total ?? 0)) kb.text('▶️', `a:es:${p + 1}`);
    await show(ctx, `<b>G'oyalar: ${l[0]?.total ?? 0}</b>\n\n${l.map((e, i) => `${p * 10 + i + 1}. ${e.status === 'rejected' ? '🚫 ' : ''}<b>${esc(e.title)}</b>\n${esc(e.name)}, ${esc(e.faculty)}`).join('\n') || "Hali g'oya yuborilmagan."}`, back(kb));
  });
  adm.callbackQuery(/^a:e:(\d+)$/, async (ctx) => {
    const e = await one<Entry>('SELECT * FROM entries WHERE id = ?', Number(ctx.match[1])), u = e && await getUser(e.user_id);
    if (!e || !u) return;
    await reply(ctx, `<b>${codeOf(e.id)}</b>\n${entryText('uz', e, 600)}\n\n${card({ ...u, lang: 'uz' }, u)}${u.username ? `\n@${esc(u.username)}` : ''}`);
    if (e.deck_id) wire.sendFile([ctx.from!.id], e.deck_id, 'deck', `${codeOf(e.id)}: ${e.title}`);
  });
  const deadline = async (ctx: Context) => {
    const p = phase(), kb = new InlineKeyboard();
    if (p === 'final' || p === 'done') return show(ctx, "G'oyalar qabuli tugagan. Final muddatini veb paneldan o'zgartirasiz.", back(kb));
    kb.text(p === 'open' ? '➕ 1 kun uzaytirish' : '🔓 Yana 1 kun ochish', 'a:dl:day').row();
    if (p === 'open') kb.text('🔒 Hozir yopish', 'a:dl:ask').row();
    await setStep((await me(ctx)).id, 'adm:dl');
    await show(ctx, `<b>G'oyalar qabuli</b>\n${label(closeAt())}${p === 'open' ? `, ${leftText(closeAt() - Date.now(), 'uz')} qoldi` : ' (yopilgan)'}\n\nBoshqa vaqt kerak bo'lsa, sanani yozing. Masalan: <code>${fmtDate(Math.max(closeAt(), Date.now()) + DAY - 60_000)}</code>`, back(kb));
  };
  adm.callbackQuery('a:dl', deadline);
  adm.callbackQuery('a:dl:ask', (ctx) => show(ctx, "Qabul hozir yopilsinmi? Talabalar g'oya yubora olmaydi va o'zgartira olmaydi.", new InlineKeyboard().text('Ha, yopish', 'a:dl:now').text("Yo'q", 'a:dl')));
  adm.callbackQuery(/^a:dl:(day|now)$/, async (ctx) => {
    await setCloseAt(ctx.match[1] === 'now' ? Date.now() : Math.max(Date.now(), closeAt()) + DAY);
    if (ctx.match[1] === 'day') await tellNewDate();
    await deadline(ctx);
  });
  adm.callbackQuery('a:qs', async (ctx) => {
    const l = await listQuestions(true, 10), kb = new InlineKeyboard();
    l.forEach((q, i) => { kb.text(`↩️ ${i + 1}`, `a:qr:${q.id}`); if (i % 5 === 4) kb.row(); });
    await show(ctx, l.length ? `<b>Javob kutayotganlar</b>\n\n${l.map((q, i) => `${i + 1}. <b>${esc(q.name ?? "Ro'yxatdan o'tmagan")}</b>\n${esc(cut(q.text, 300))}`).join('\n\n')}` : "Javob kutayotgan murojaat yo'q.", back(kb));
  });
  adm.callbackQuery(/^a:qr:(\d+)$/, async (ctx) => {
    const q = await getQuestion(Number(ctx.match[1])); if (!q) return;
    await setStep((await me(ctx)).id, `adm:ans:${q.id}`);
    await reply(ctx, `<b>${esc(q.name ?? "Ro'yxatdan o'tmagan")}</b>: ${esc(q.text)}\n${q.answer ? `\nAvvalgi javob: ${esc(q.answer)}\n` : ''}\nJavobingizni yozing.`, back(undefined, 'a:qs'));
  });
  const WHO: Record<Audience, string> = { all: 'Hammaga', unsent: "G'oya yubormaganlarga", sent: "G'oya yuborganlarga", finalists: 'Finalchilarga' };
  adm.callbackQuery('a:bc', async (ctx) => {
    const kb = new InlineKeyboard();
    for (const k of Object.keys(WHO) as Audience[]) kb.text(`${WHO[k]} (${await audienceSize(k)})`, `a:bc:${k}`).row();
    await show(ctx, 'Xabar kimlarga yuborilsin?', back(kb));
  });
  adm.callbackQuery(/^a:bc:(\w+)$/, async (ctx) => { if (!isAudience(ctx.match[1])) return; await setStep((await me(ctx)).id, `adm:bc:${ctx.match[1]}`); await show(ctx, `<b>${WHO[ctx.match[1]]}</b>\nXabar matnini yozing.`, back()); });
  adm.callbackQuery('a:bcok', async (ctx) => {
    const u = await me(ctx), who = u.step?.split(':')[2];
    if (!u.step?.startsWith('adm:bcok:') || !isAudience(who)) return;
    const text = drafts.get(u.id);
    await setStep(u.id, null); drafts.delete(u.id);
    if (text) await show(ctx, `📣 Xabar ${await broadcast(text, who)} kishiga yuborilmoqda.`, back());
  });
  const drafts = new Map<number, string>();
  async function adminMessage(ctx: Context, u: User) {
    const text = (ctx.message?.text ?? '').trim(), [, act, arg] = u.step!.split(':');
    if (act === 'dl') {
      const at = parseDate(text);
      if (!at) return reply(ctx, `Sana noto'g'ri yoki o'tib ketgan. Masalan: <code>${fmtDate(Date.now() + DAY)}</code>`);
      await setCloseAt(at + 60_000); await tellNewDate();
      return deadline(ctx);
    }
    if (act === 'ans') { await answerQuestion(Number(arg), text); await setStep(u.id, null); return reply(ctx, '✅ Javob yuborildi.', back(new InlineKeyboard().text('✉️ Murojaatlar', 'a:qs'))); }
    if (act === 'bc' && isAudience(arg)) {
      if (!text || text.length > 3500) return reply(ctx, 'Matn yozing (3500 belgigacha).');
      drafts.set(u.id, text); await setStep(u.id, `adm:bcok:${arg}`);
      return reply(ctx, `${esc(text)}\n\n<b>Shu xabar ${await audienceSize(arg)} kishiga yuborilsinmi?</b>`, new InlineKeyboard().text('✅ Yuborish', 'a:bcok').text('Bekor', 'a:home'));
    }
    return reply(ctx, 'Yuqoridagi tugmalardan birini tanlang.');
  }

  // --- Xabarlar
  const menuKey = (s: string) => { for (const l of LANGS) for (const k of ['mMine', 'mRules', 'mAsk', 'mLang'] as const) if (tr(l)(k) === s) return k; return s === '🛠 Admin' ? 'admin' : null; };
  bot.on('message', async (ctx) => {
    const u = await me(ctx), t = tr(u.lang), text = ctx.message.text ?? '', key = menuKey(text), step = u.step ?? '';
    if (key === 'admin' && isAdminId(u.tg_id)) { await setStep(u.id, null); return void (await adminHome(ctx)); }
    if (step.startsWith('adm:') && isAdminId(u.tg_id) && !key) return void (await adminMessage(ctx, u));
    if (key === 'mRules') return void (await reply(ctx, t('rules', { final: t(finalists().rule === 'overall' ? 'ruleO' : 'ruleF', { n: finalists().n }) })));
    if (key === 'mAsk') return void (await startAsk(ctx, u));
    if (step === 'ask' && !key) { await askQuestion(u, text); await setStep(u.id, null); return void (await reply(ctx, t('questionSent'))); }
    if (!u.lang) return void (await askLang(ctx));
    if (key === 'mLang') return void (await askLang(ctx));
    if (!u.registered_at) { await (submitClosed() ? welcome(ctx, u) : u.step ? regMessage(ctx, u) : welcome(ctx, u)); return; }
    if (key === 'mMine') return void (await mine(ctx, u));
    if (step.startsWith('qa:')) { await answerJudge(u.id, Number(step.slice(3)), text); await setStep(u.id, null); return void (await reply(ctx, t('answerOk'))); }
    if (step === 'video') {
      if (text) { await attach(u.id, 'video', { link: link(text, 'bad_link') }); } else await takeFile(ctx, u, 'video');
      await setStep(u.id, null);
      return void (await reply(ctx, t('videoOk', { date: label(finalCloseAt()) })));
    }
    if (step.startsWith('e:')) {
      const k = step.slice(2) as EntryStep;
      if (k === 'field') return void (await askEntry(ctx, u, 'field'));
      if (k === 'deck') return void (await goNext(ctx, u, await takeFile(ctx, u, 'deck')));
      return void (await goNext(ctx, u, await setEntry(u.id, { [k as EntryField]: text })));
    }
    await reply(ctx, t('menu'), mainMenu(u));
  });
  bot.catch((e) => console.error('Bot xatosi:', e.error));

  await bot.init();
  const hook = (await bot.api.getWebhookInfo()).url;
  if (hook && !config.takeOver) throw new Error(`@${bot.botInfo.username} boshqa serverga ulangan (${new URL(hook).host}). Uni uzib shu dasturga o'tkazish uchun .env ga BOT_TAKE_OVER=1 yozing.`);
  wire.botUsername = bot.botInfo.username ?? '';
  if (config.https) await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Ideaton', web_app: { url: config.publicUrl } } }).catch(() => {});
  if (hook) await bot.api.deleteWebhook();
  /** Bot profili: nomi, qisqa tavsifi va muddat yozilgan matni. Muddat yoki bosqich o'zgarsa, o'zi yangilanadi. */
  const syncProfile = async () => {
    for (const l of LANGS) {
      const x = profileText(l, phase(), label(closeAt())), sig = JSON.stringify(x), key = `profile:${l}`;
      if (getSetting(key) === sig) continue;
      // O'zbekcha matn tili boshqa hamma foydalanuvchiga ham ko'rinadi.
      const o = l === 'uz' ? undefined : { language_code: l } as const;
      await bot.api.setMyName(x.name, o); await bot.api.setMyShortDescription(x.short, o); await bot.api.setMyDescription(x.about, o);
      await bot.api.setMyCommands([{ command: 'start', description: x.start }, { command: 'id', description: 'Telegram ID' }], o);
      await setSetting(key, sig);
    }
  };
  const profile = () => void syncProfile().catch((e) => console.error('Profil yangilanmadi:', e.message));
  profile();
  const timer = setInterval(profile, 5 * 60_000);
  const runner = runBot(bot);
  return { info: bot.botInfo, stop: () => (clearInterval(timer), runner.isRunning() ? runner.stop() : Promise.resolve()) };
}
const ADMIN_ERR: Record<string, string> = {
  has_scores: "Hakamlar baholashni boshlagan, qabulni qayta ochib bo'lmaydi.", bad_date: "Vaqt kelajakda bo'lsin.", not_found: 'Topilmadi.',
  judge_exists: 'Siz allaqachon hakam sifatida bog\'langansiz. Panelga kirish: /hakam',
};
