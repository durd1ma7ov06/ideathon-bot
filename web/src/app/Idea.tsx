import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AREAS, areaName, errText, isKey, score, type Key } from '../../../shared/texts.ts';
import { leftText } from '../../../shared/left.ts';
import { ApiError, api, upload } from './net.ts';
import { haptic, useBack, useGuard } from './tg.ts';
import { move, useCount, useFirst } from './motion.ts';
import { Mini, Scene } from './Scene.tsx';
import { List } from './Info.tsx';
import { PARTS, date, isDone, up, type Entry, type P, type Part } from './types.ts';

export function Idea(p: P & { full: (x: boolean) => void }) {
  const { s, t, top } = p, e = s.entry;
  if (e?.status === 'rejected') return <><Scene n={3} label={e.title ?? ''} top={top}><h1>{e.title}</h1></Scene><div className="page"><p className="note bad">{t('stRejected', { why: e.why ?? '' })}</p></div></>;
  if (s.phase === 'open') return <Builder {...p} />;
  if (e?.status !== 'submitted') return <><Scene n={2} label="Ideaton" top={top}><h1>{t(s.phase === 'done' ? 'over' : 'stNoEntry')}</h1></Scene><div className="page"><List {...p} /></div></>;
  const hero = (sub: string) => <Scene n={8} built label={e.title!} top={top}><Title text={e.title!} /><p>{sub}</p></Scene>;
  if (s.phase === 'review') return <>{hero(e.code)}<div className="page"><p className="lead">{t('stReview')}</p>{!!s.announceAt && <p className="soft">{t('s2d', { date: date(s.announceAt + 60_000).slice(0, 10) })}</p>}</div></>;
  if (!e.finalist) return <>{hero(`${score(e.select)} / 85`)}<div className="page"><p className="lead">{t('stNotFinal', { score: score(e.select) })}</p><List {...p} /></div></>;
  if (s.phase === 'done') return <Done {...p} e={e} />;
  return <>{hero(s.finalClosed ? e.code : t('leftShort', { left: leftText(s.finalCloseAt - s.now, s.lang) }))}<Final {...p} e={e} /></>;
}
function Done(p: P & { e: Entry }) {
  const { s, t, top, e } = p, first = useFirst(`won:${s.id}`, !!e.winner), n = useCount(e.final ?? 0, first);
  return <><Scene n={8} built cheer={first} label={e.title!} top={top}><Title text={e.title!} /><p className="num big">{score(n)} / 100</p></Scene><div className="page"><p className="lead" dangerouslySetInnerHTML={{ __html: t(e.winner ? 'winner' : 'notWinner', { title: safe(e.title!), score: score(e.final) }) }} />
    {!!e.winner && <div className={first ? 'cert fresh' : 'cert'} aria-hidden="true"><div><b>{t('certT')}</b><strong>{s.name}</strong><span>«{e.title}»</span></div></div>}
    {!!e.winner && <button className="btn primary" onClick={() => api('/cert', {}).then(() => { haptic.ok(); p.say(t('certSent')); }).catch(p.fail)}>{t('getCert')}</button>}<List {...p} /></div></>;
}
const safe = (x: string) => x.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Uzun nom manzaraga sig'ishi uchun kichrayadi. */
const Title = ({ text }: { text: string }) => <h1 className={text.length > 44 || /\S{15}/.test(text) ? 'xs' : text.length > 20 || /\S{11}/.test(text) ? 'sm' : ''}>{text}</h1>;

function Builder(p: P & { full: (x: boolean) => void }) {
  const { s, t, load, fail, top, full } = p, e = s.entry, [open, setOpen] = useState<Part | null>(null), [busy, setBusy] = useState(false);
  const done = PARTS.map((k) => isDone(e, k)), n = done.filter(Boolean).length, next = PARTS.find((k) => !isDone(e, k)), sent = e?.status === 'submitted', [wasSent, setWasSent] = useState(sent), justSent = sent && !wasSent;
  /** Yangi to'ldirilgan qism: keyingi savolda uning koshini va halqasi joyiga tushadi. */
  const [fresh, setFresh] = useState<Part | null>(null);
  const go = (k: Part | null, saved: Part | null = null) => {
    haptic.tap();
    const dir = !open ? 'up' : !k ? 'down' : PARTS.indexOf(k) > PARTS.indexOf(open) ? 'next' : 'prev';
    move(dir, () => { setFresh(saved); setWasSent(sent); setOpen(k); full(!!k); });
  };
  useEffect(() => () => full(false), []);
  if (open) return <Editor key={open} {...p} part={open} fresh={fresh} go={go} close={async (saved) => {
    if (!saved) return go(null);
    const first = !isDone(e, open);
    haptic.ok(); await load();
    // Yangi to'ldirishda keyingi bo'sh qism ochiladi, tahrirda umumiy ko'rinishga qaytadi.
    go(first ? PARTS.find((k) => k !== open && !isDone(e, k)) ?? null : null, first ? open : null);
  }} />;
  const submit = async () => { setBusy(true); try { await api('/submit', {}); scrollTo({ top: 0, behavior: 'smooth' }); await load(); } catch (x) { fail(x); } finally { setBusy(false); } };
  const show = (k: Part) => { const v = e?.[k]; return v == null ? '' : k === 'field' ? areaName(s.lang, v) : v || t(k === 'team' ? 'solo' : 'noMvp'); };
  const name = (k: Part) => t(`e${up(k)}` as Key), ready = !!e && !e.missing.length;
  return (
    <>
      <Scene n={n} built={sent} label={t('built', { n, all: 8 })} top={top}><Title text={e?.title ?? t('noTitle')} /><p className="num">{sent ? e!.code : t('built', { n, all: 8 })}</p><p className="num soft">{t('leftShort', { left: leftText(s.closeAt - s.now, s.lang) })}</p></Scene>
      <div className="page">
        {sent ? <div className={justSent ? 'done fresh' : 'done'} role="status"><h2>{t('sentT')}</h2><p>{t('sentP', { code: e!.code, date: date(s.closeAt) })}</p></div>
          : <>{ready && <p>{t('readyT')}</p>}{ready ? <button className="btn primary" aria-busy={busy} disabled={busy} onClick={submit}>{t('send')}</button> : next && <button className="btn primary" onClick={() => go(next)}>{t('continueT', { what: name(next) })}</button>}</>}
        <ul className="parts">{PARTS.map((k, i) => <li key={k}><button onClick={() => go(k)}><i className={done[i] ? `tile on k${i % 4}` : 'tile'} aria-hidden="true" /><span className="grow"><b>{name(k)}</b>{done[i] ? <span className="soft clip">{show(k)}</span> : (k === 'team' || k === 'mvp') && <span className="soft">{t('optional')}</span>}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></button></li>)}</ul>
      </div>
    </>
  );
}

const AREA: Record<(typeof AREAS)[number], string> = {
  it: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  edu: 'm2 9 10-5 10 5-10 5ZM6 11.500v5c3 2.5 9 2.5 12 0v-5M22 9v6',
  med: 'M12 20s-8-4.8-8-10.500A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.500C20 15.2 12 20 12 20ZM12 10v5M9.5 12.500h5',
  agro: 'M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6ZM12 15c0-3 3-5 7-5 0 4-3 5-7 5Z',
  biz: 'M3 20h18M5 20V11h3v9M10.5 20V5h3v15M16 20v-6h3v6',
  eng: 'M12 8.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 2.500v3M12 18.500v3M2.5 12h3M18.5 12h3M5.3 5.300l2.1 2.100M16.6 16.600l2.1 2.100M5.3 18.700l2.1-2.100M16.6 7.400l2.1-2.1',
  other: 'M5 12h.01M12 12h.01M19 12h.01',
};
const MAX: Partial<Record<Part, number>> = { title: 80, problem: 1000, solution: 1500, audience: 500 }, MIN: Partial<Record<Part, number>> = { title: 3, problem: 30, solution: 30, audience: 5 };
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* xotira yopiq */ } } };
function Editor({ s, t, load, part, fresh, go, close }: P & { part: Part; fresh: Part | null; go: (k: Part | null) => void; close: (saved: boolean) => Promise<void> | void }) {
  const old = s.entry?.[part] ?? '', key = `d:${s.id}:${part}`, [v, setV] = useState(() => store.get(key) ?? old), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const typed = part !== 'deck' && part !== 'field', dirty = typed && v !== old, min = MIN[part] ?? 0, max = MAX[part] ?? (part === 'mvp' ? 300 : 340), len = v.trim().length;
  // Halqa keyingi savolda tushadi, shuning uchun bu oynadagi minora o'zgarmaydi.
  const [tiers] = useState(() => PARTS.filter((k) => isDone(s.entry, k)).length);
  useBack(() => void close(false)); useGuard(dirty);
  const save = async (x: string) => {
    setBusy(true); setErr('');
    try { await api('/entry', { [part]: x }); store.set(key, null); await close(true); } catch (e) { const c = e instanceof ApiError ? e.code : 'server'; haptic.bad(); setErr(c); if (c === 'submit_closed') void load(); setBusy(false); }
  };
  const change = (x: string) => { setV(x); setErr(''); store.set(key, x === old ? null : x); };
  const ex = `x${up(part)}`, props = { 'aria-labelledby': 'q', 'aria-invalid': !!err, value: v, onChange: (e: { target: { value: string } }) => change(e.target.value) };
  return (
    <form className="page solo editor" onSubmit={(e) => { e.preventDefault(); if (typed) void save(v); }}>
      <div className="row"><button type="button" className="lnk grow start" onClick={() => void close(false)}>{t('back')}</button><Mini n={tiers} /></div>
      <div className="strip">{PARTS.map((k, i) => <button type="button" key={k} aria-label={t(`e${up(k)}` as Key)} aria-current={k === part ? 'step' : undefined} onClick={() => go(k)}><i className={`tile${isDone(s.entry, k) ? ` on k${i % 4}` : ''}${k === fresh ? ' fresh' : ''}`} /></button>)}</div>
      <div className="step"><h1 id="q">{t(`e${up(part)}` as Key)}</h1>
      {part === 'deck' ? <><Upload kind="deck" p={{ s, t }} has={s.entry?.deck ?? null} done={() => close(true)} /><section><h2>{t('slides')}</h2><ol className="slides">{t('slideList').split('|').map((x) => <li key={x}>{x}</li>)}</ol></section></>
        : <><p>{t(`q${up(part)}` as Key)}</p>
          {part === 'field' ? <div className="areas">{AREAS.map((a) => <button type="button" key={a} aria-pressed={old === a} disabled={busy} onClick={() => void save(a)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={AREA[a]} /></svg>{areaName(s.lang, a)}</button>)}</div>
            : part === 'title' || part === 'mvp' ? <input {...props} maxLength={max} type={part === 'mvp' ? 'text' : undefined} inputMode={part === 'mvp' ? 'url' : undefined} autoCapitalize={part === 'mvp' ? 'none' : undefined} placeholder={part === 'mvp' ? 'https://' : undefined} autoFocus />
              : <textarea {...props} maxLength={max} rows={part === 'team' ? 4 : 7} placeholder={part === 'team' ? 'Karimova Lola\nAliyev Vali' : undefined} autoFocus />}
          {min > 0 && <p className="count num"><span className="soft">{dirty && t('autosaved')}</span><span className={len > 0 && len < min ? 'err' : 'soft'}>{len < min ? `${len} / ${min}` : `${len} / ${max}`}</span></p>}
          {err && <p className="err" role="alert">{errText(s.lang, err)}</p>}
          {isKey(ex) && <details><summary>{t('example')}</summary><p>{t(ex)}</p></details>}</>}
      </div>{typed && <div className="dock"><button className="btn primary" aria-busy={busy} disabled={busy || (part === 'mvp' || part === 'team' ? !len : len < min)}>{t('save')}</button>{(part === 'team' || part === 'mvp') && !len && <button type="button" className="btn" disabled={busy} onClick={() => void save('')}>{t(part === 'team' ? 'solo' : 'noMvp')}</button>}</div>}
      {part === 'field' && err && <p className="err" role="alert">{errText(s.lang, err)}</p>}
    </form>
  );
}
/** Videoning uzunligi yuklashdan oldin tekshiriladi, aniqlab bo'lmasa server qabul qiladi. */
const seconds = (f: File) => new Promise<number>((ok) => { const v = document.createElement('video'), u = URL.createObjectURL(f), end = (n: number) => { URL.revokeObjectURL(u); ok(n); }; v.preload = 'metadata'; v.onloadedmetadata = () => end(v.duration); v.onerror = () => end(0); setTimeout(() => end(0), 5000); v.src = u; });
function Upload({ kind, p: { s, t }, has, done }: { kind: 'deck' | 'video'; p: Pick<P, 's' | 't'>; has: string | null; done: () => unknown }) {
  const [pc, setPc] = useState<number | null>(null), [err, setErr] = useState('');
  useGuard(pc !== null);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    try {
      if (f.size > (kind === 'deck' ? 20 : 200) << 20) throw new ApiError('too_big');
      if (kind === 'video') { const n = await seconds(f); if (Number.isFinite(n) && n > 190) throw new ApiError('long_video'); }
      setPc(0); await upload(kind, f, (x) => setPc(Math.min(100, x))); setPc(null); await done();
    } catch (e) { haptic.bad(); setPc(null); setErr(e instanceof ApiError ? e.code : 'server'); }
  };
  return <div className="upload">{has && <b className="clip">{has}</b>}
    {pc === null ? <label className="btn primary">{t(has ? 'replace' : 'upload')}<input type="file" accept={kind === 'deck' ? '.pptx,.pdf' : '.mp4,.mov,.webm,video/mp4,video/quicktime,video/webm'} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
      : <><div className="bar" role="progressbar" aria-valuenow={pc} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pc}%` }} /></div><p className="num">{t('uploading', { p: pc })}</p></>}
    {err ? <p className="err" role="alert">{errText(s.lang, err)}</p> : <p className="soft small">{t(kind === 'deck' ? 'deckHint' : 'videoHint')}</p>}</div>;
}
function Final(p: P & { e: Entry }) {
  const { s, t, e, load, fail, say } = p, busy = useRef(false);
  const act = async (f: () => Promise<unknown>) => { if (busy.current) return; busy.current = true; try { await f(); haptic.ok(); await load(); say(t('saved')); } catch (x) { fail(x); } finally { busy.current = false; } };
  const text = (ev: FormEvent<HTMLFormElement>) => { ev.preventDefault(); return String(new FormData(ev.currentTarget).get('v') ?? ''); };
  return (
    <div className="page"><p className="lead pre" dangerouslySetInnerHTML={{ __html: s.finalClosed ? t('videoClosed') : e.video ? t('videoOk', { date: date(s.finalCloseAt) }) : t('finalist', { score: score(e.select), date: date(s.finalCloseAt) }) }} />
      {!s.finalClosed && <><Upload kind="video" p={p} has={e.video} done={() => act(async () => {})} /><form className="form" onSubmit={(ev) => { const link = text(ev); void act(() => api('/video-link', { link })); }}><label className="field"><span>{t('orLink')}</span><input name="v" inputMode="url" autoCapitalize="none" placeholder="https://" required /></label><button className="btn">{t('save')}</button></form></>}
      {!!s.qa.length && <section><h2>{t('questionsT')}</h2>{s.qa.map((q) => <form key={q.id} className="form ask" onSubmit={(ev) => { const x = text(ev); void act(() => api(`/answer/${q.id}`, { text: x })); }}><p className="pre"><b>{q.text}</b></p><textarea name="v" aria-label={q.text} defaultValue={q.answer ?? ''} rows={3} required maxLength={2000} /><button className="btn">{t(q.answer ? 'save' : 'answerBtn')}</button></form>)}</section>}
      <List {...p} /></div>
  );
}
