import { useEffect, useState, type FormEvent } from 'react';
import { errText, type Key } from '../../../shared/texts.ts';
import { leftText } from '../../../shared/left.ts';
import { ApiError, api } from './net.ts';
import { canShareContact, haptic, tg, useBack } from './tg.ts';
import { move } from './motion.ts';
import { Picker } from './Picker.tsx';
import { Band, Scene } from './Scene.tsx';
import { List } from './Info.tsx';
import { date, type P } from './types.ts';

export function Start(p: P & { full: (x: boolean) => void }) {
  const { s, t, top } = p, [form, setForm] = useState(!!s.reg && Object.keys(s.reg.draft).length > 0), open = s.phase === 'open';
  useEffect(() => { p.full(form && open); return () => p.full(false); }, [form, open]);
  if (form && open) return <Form {...p} back={() => move('down', () => { setForm(false); p.full(false); })} />;
  return <><Scene n={5} tall={open} label="Kalta Minor" top={top}><h1>{open ? t('introT') : t('closed', { date: date(s.closeAt) })}</h1></Scene>
    <div className="page">{open ? <><p className="lead">{t('introP')}</p><button className="btn primary" onClick={() => { haptic.tap(); move('up', () => { setForm(true); p.full(true); }); }}>{t('begin')}</button><p className="soft num">{t('until', { date: date(s.closeAt), left: leftText(s.closeAt - s.now, s.lang) })}</p></> : <List {...p} />}</div></>;
}
const STEP: Record<string, number> = { name: 0, faculty: 1, direction: 1, grp: 1, course: 1, phone: 2, confirm: 2 };
/** Telegramdagi ism-familiya to'liq bo'lsa, taklif qilib qo'yiladi: talaba faqat tekshiradi. */
const suggested = () => { const u = tg?.initDataUnsafe?.user, n = `${u?.last_name ?? ''} ${u?.first_name ?? ''}`.trim(); return u?.last_name && u?.first_name && /^[\p{L}'ʻʼ’‘`-]{2,}(\s[\p{L}'ʻʼ’‘`-]{2,}){1,4}$/u.test(n) ? n : ''; };
/** Uch qisqa qadam: tanishuv, o'qish joyi, aloqa. Har qadam serverda saqlanadi, yopib qaytsa shu joydan davom etadi. */
function Form({ s, t, load, set, top, back }: P & { back: () => void }) {
  const reg = s.reg!, d = reg.draft, [step, setStep] = useState(() => STEP[reg.next] ?? 0), [faculty, setFaculty] = useState(String(d.faculty ?? '')), [dir, setDir] = useState(String(d.direction ?? '')), [busy, setBusy] = useState(false), [wait, setWait] = useState(false), [err, setErr] = useState('');
  const dirs = reg.faculties.find((f) => f.name === faculty)?.directions ?? [], other = dir === '*' || (!!dir && !dirs.includes(dir));
  const prev = () => { setErr(''); if (step) move('prev', () => setStep(step - 1)); else back(); };
  useBack(prev);
  // Raqam botga kontakt bo'lib boradi, ilova uni holatdan biladi.
  useEffect(() => {
    if (!wait) return;
    if (d.phone) { haptic.ok(); return setWait(false); }
    const i = setInterval(() => void load(), 1200), end = setTimeout(() => { setWait(false); setErr('no_contact'); }, 20_000);
    return () => { clearInterval(i); clearTimeout(end); };
  }, [wait, d.phone]);
  const phone = () => { setErr(''); haptic.tap(); tg.requestContact((ok: boolean) => { if (ok) setWait(true); else setErr('no_contact'); }); };
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget, f = Object.fromEntries(new FormData(el)) as Record<string, string>;
    if (f.direction === '*') f.direction = f.other ?? '';
    delete f.other;
    const miss = step === 1 ? (['faculty', 'direction', 'course', 'grp'] as const).find((k) => !f[k]?.trim()) : undefined;
    if (miss) { haptic.bad(); return setErr(`bad_${miss}`); }
    setBusy(true); setErr('');
    try {
      await api('/reg', step === 2 ? { ...f, finish: true } : f);
      if (step === 2) haptic.ok(); else haptic.tap();
      const fresh = await api('/state');
      move(step === 2 ? 'up' : 'next', () => { set(fresh); setBusy(false); setStep(Math.min(2, step + 1)); });
    } catch (x) {
      const c = x instanceof ApiError ? x.code : 'server';
      haptic.bad(); setErr(c); setBusy(false);
      el.querySelector<HTMLElement>(`input[name="${c.replace('bad_', '')}"]:not([type=hidden])`)?.focus();
    }
  };
  const lab = (k: Key) => <span>{t(k)}</span>, msg = (n: string) => <small className="err" role="alert">{n === 'no_contact' ? t('noContact') : errText(s.lang, n)}</small>, bad = (n: string) => (err === `bad_${n}` ? msg(err) : null);
  const shown = [['bad_name'], ['bad_faculty', 'bad_direction', 'bad_course', 'bad_grp'], ['bad_phone']][step].includes(err);
  return (
    <><Band title={t((['r1', 'r2', 'r3'] as const)[step])} top={top} />
      <form key={step} className="page form reg" onSubmit={send}>
        <div className="laid" role="progressbar" aria-label={t('register')} aria-valuemin={1} aria-valuemax={3} aria-valuenow={step + 1}>{[0, 1, 2].map((i) => <i key={i} className={i < step ? `on k${i}` : i === step ? 'now' : ''} />)}</div>
        {step === 0 && <><p className="lead">{t('r1p')}</p><label className="field">{lab('fName')}<input name="name" defaultValue={d.name ?? suggested()} autoComplete="name" enterKeyHint="next" required placeholder="Karimov Aziz" aria-invalid={err === 'bad_name'} />{bad('name')}</label></>}
        {step === 1 && <>
          <div className="field">{lab('fFaculty')}<Picker name="faculty" title={t('fFaculty')} hint={t('choose')} find={t('search')} value={faculty} list={reg.faculties.map((f) => ({ value: f.name, label: f.name }))} pick={(v) => { if (v !== faculty) setDir(''); setFaculty(v); setErr(''); }} />{bad('faculty')}</div>
          <div className="field">{lab('fDirection')}<Picker name="direction" title={t('fDirection')} hint={t(faculty ? 'choose' : 'facultyFirst')} find={t('search')} disabled={!faculty} value={other ? '*' : dir} list={[...dirs.map((x) => ({ value: x, label: x })), { value: '*', label: t('otherDir') }]} pick={(v) => { setDir(v); setErr(''); }} />{bad('direction')}</div>
          {other && <input name="other" aria-label={t('otherDir')} placeholder={t('askOther')} defaultValue={dir === '*' ? '' : dir} required />}
          <fieldset className="field"><legend>{t('fCourse')}</legend><div className="seg">{[1, 2, 3, 4, 5, 6].map((n) => <label key={n}><input type="radio" name="course" value={n} defaultChecked={d.course === n} onChange={haptic.tap} /><span>{n}</span></label>)}</div>{bad('course')}</fieldset>
          <label className="field">{lab('fGroup')}<input name="grp" defaultValue={d.grp} maxLength={20} placeholder="211-22" autoCapitalize="characters" enterKeyHint="next" />{bad('grp')}</label></>}
        {step === 2 && <><p className="lead">{t('r3p')}</p>
          {reg.contact ? d.phone ? <p className="got num"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>{d.phone}</p> : !canShareContact && <p>{t('askPhone')}</p>
            : <label className="field">{lab('fPhone')}<input name="phone" type="tel" defaultValue={d.phone} autoComplete="tel" required placeholder="+998 90 123 45 67" />{bad('phone')}</label>}</>}
        {err && !shown && msg(err)}
        <div className="dock">{step === 2 && reg.contact && !d.phone ? <button type="button" className="btn primary" aria-busy={wait} disabled={wait || !canShareContact} onClick={phone}>{t('sharePhone')}</button>
          : <button className="btn primary" aria-busy={busy} disabled={busy}>{t(step === 2 ? 'register' : 'next')}</button>}
          <button type="button" className="btn quiet" onClick={prev}>{t('back')}</button></div>
      </form></>
  );
}
