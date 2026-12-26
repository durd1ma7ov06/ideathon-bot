import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { LANGS, LANG_NAMES, errText, tr, type Lang } from '../../../shared/texts.ts';
import { ApiError, api, forget, hasToken, login } from './net.ts';
import { haptic, tg } from './tg.ts';
import { move } from './motion.ts';
import { Options, Sheet } from './Picker.tsx';
import { Scene } from './Scene.tsx';
import { Start } from './Register.tsx';
import { Idea } from './Idea.tsx';
import { Contest, Help } from './Info.tsx';
import type { P, State } from './types.ts';

type Tab = 'idea' | 'contest' | 'help';
const ICON: Record<Tab, string> = {
  idea: 'M9 21h6M10 17.5h4M12 3a6 6 0 0 0-3.6 10.8c.9.7 1.4 1.5 1.6 2.7h4c.2-1.2.7-2 1.6-2.7A6 6 0 0 0 12 3Z',
  contest: 'M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4c0 3 1 4.5 3.3 4.800M17 6h3c0 3-1 4.5-3.3 4.800M12 14v4M8 20.500h8',
  help: 'M4 5h16v11H11l-5 4v-4H4V5ZM8 9h8M8 12.500h5',
};
const phoneLang = (): Lang => { const c = String(tg?.initDataUnsafe?.user?.language_code ?? navigator.language).slice(0, 2); return (LANGS as readonly string[]).includes(c) ? (c as Lang) : 'uz'; };

export function App() {
  const [s, setS] = useState<State | null>(null), [dev, setDev] = useState(false), [err, setErr] = useState(''), [toast, setToast] = useState(''), [tab, setTab] = useState<Tab>('idea'), [full, setFull] = useState(false), [langs, setLangs] = useState(false);
  const started = useRef(false);
  const load = useCallback(async () => {
    try { setS(await api<State>('/state')); setErr(''); } catch (e) {
      const c = (e as ApiError).code;
      if (c === 'auth' || c === 'blocked') { forget(); setS(null); }
      setErr(c);
    }
  }, []);
  const begin = useCallback(async () => {
    setErr('');
    const link = /[#&]login=([\w-]+)/.exec(location.hash)?.[1];
    if (link) history.replaceState(null, '', '/');
    try {
      if (tg?.initData) await login({ initData: tg.initData }); else if (link) await login({ link });
      if (hasToken()) return void (await load());
      setDev((await api('/config')).dev); setErr('auth');
    } catch (e) { setErr((e as ApiError).code); await api('/config').then((c) => setDev(c.dev)).catch(() => {}); }
  }, [load]);
  useEffect(() => { if (!started.current) { started.current = true; void begin(); } }, [begin]);
  // Ilovaga qaytganda va har daqiqada yangilanadi: muddat va bosqich o'zgarishi ko'rinib turadi.
  useEffect(() => {
    const f = () => { if (!document.hidden && hasToken()) void load(); }, i = setInterval(f, 60_000);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', f); };
  }, [load]);
  useEffect(() => { if (!toast) return; const x = setTimeout(() => setToast(''), 4000); return () => clearTimeout(x); }, [toast]);
  useEffect(() => { if (s) document.documentElement.lang = s.lang; }, [s?.lang]);

  if (!s) {
    const l = phoneLang(), t = tr(l);
    if (!err) return <main aria-busy="true"><Scene n={0} label={t('loading')}><p className="soft">{t('loading')}</p></Scene></main>;
    return <main><Scene n={8} built label="Ideaton"><h1>Ideaton</h1></Scene>
      <div className="page"><p className="lead">{err === 'auth' ? t('noAuth') : errText(l, err)}</p>{err !== 'auth' && err !== 'blocked' && <button className="btn primary" onClick={() => void begin()}>{t('retry')}</button>}
        {dev && <div className="row wrap">{['1', '2', '3', '4', 'new'].map((k) => <button key={k} className="btn" onClick={() => login({ dev: k }).then(load).catch((e) => setErr(e.code))}>{k === 'new' ? 'Yangi talaba' : `Namuna ${k}`}</button>)}</div>}</div></main>;
  }
  // Ilovada o'z belgilarimiz bor: botdagi matnlar boshidagi emoji olib tashlanadi.
  const raw = tr(s.lang), t: P['t'] = (k, v) => raw(k, v).replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, '');
  const fail = (e: unknown) => { const c = e instanceof ApiError ? e.code : 'server'; haptic.bad(); setToast(errText(s.lang, c)); if (['auth', 'submit_closed', 'wrong_stage', 'final_closed'].includes(c)) void load(); };
  const top = <div className="top"><b>Ideaton</b><button type="button" aria-label={`${t('mLang')}: ${LANG_NAMES[s.lang]}`} onClick={() => { haptic.tap(); setLangs(true); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.5 2.5 3.7 5.5 3.7 9s-1.2 6.5-3.7 9c-2.5-2.5-3.7-5.5-3.7-9S9.5 5.5 12 3Z" /></svg>{LANG_NAMES[s.lang]}</button></div>;
  const p: P = { s, t, load, set: setS, fail, say: setToast, top }, order: Tab[] = ['idea', 'contest', 'help'];
  const go = (k: Tab) => { if (k === tab) return void scrollTo({ top: 0, behavior: 'smooth' }); haptic.tap(); move(order.indexOf(k) > order.indexOf(tab) ? 'next' : 'prev', () => setTab(k)); };
  return (
    <main className={full ? '' : 'tabbed'}>
      {tab === 'contest' ? <Contest {...p} /> : tab === 'help' ? <Help {...p} /> : s.registered ? <Idea {...p} full={setFull} /> : <Start {...p} full={setFull} />}
      {!full && <nav style={{ '--i': order.indexOf(tab) } as CSSProperties}>{order.map((k) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[k]} /></svg>{t(k === 'idea' ? 'tIdea' : k === 'contest' ? 'tContest' : 'tHelp')}</button>)}</nav>}
      {langs && <Sheet title={t('mLang')} close={() => setLangs(false)}><Options value={s.lang} list={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))} pick={(l) => { setLangs(false); if (l !== s.lang) api('/lang', { lang: l }).then(load).catch(fail); }} /></Sheet>}
      {toast && <div key={toast} className="toast" role="alert">{toast}</div>}
    </main>
  );
}
