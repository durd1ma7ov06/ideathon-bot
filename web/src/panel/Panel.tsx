import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AREAS, CRITERIA, areaName, score } from '../../../shared/texts.ts';
import { leftText } from '../../../shared/left.ts';
import { Ava, Login, PHASE, Shell, type Me } from './Shell.tsx';
import { Act, ERR, Fail, Field, Ui, api, date, fromInput, toInput, useLoad, useUi } from './ui.tsx';

const linkToken = /[#&]login=([\w-]+)/.exec(location.hash)?.[1];
if (linkToken) history.replaceState(null, '', '/panel');
const data = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

export function Panel() {
  const [me, setMe] = useState<Me | null | false>(null), [hash, setHash] = useState(location.hash.slice(1)), [toast, setToast] = useState<{ m: string; bad?: boolean } | null>(null), [err, setErr] = useState('');
  const once = useRef(false);
  const say = useCallback((m: string, bad?: boolean) => setToast({ m, bad }), []);
  const fail = useCallback((e: unknown) => { const c = e instanceof Fail ? e.message : 'server'; if (c === 'auth') return setMe(false); say(ERR[c] ?? "Xatolik yuz berdi. Qayta urinib ko'ring.", true); }, [say]);
  const load = useCallback(() => api<Me>('/me').then((m) => { setErr(''); setMe(m); }).catch(() => setMe(false)), []);
  useEffect(() => { if (!toast) return; const x = setTimeout(() => setToast(null), 4500); return () => clearTimeout(x); }, [toast]);
  useEffect(() => {
    const f = () => { setHash(location.hash.slice(1)); scrollTo(0, 0); };
    addEventListener('hashchange', f);
    if (!once.current) { once.current = true; void (async () => { if (linkToken) await api('/login', { link: linkToken }).catch((e) => setErr(ERR[e.message] ?? '')); await load(); })(); }
    return () => removeEventListener('hashchange', f);
  }, [load]);
  if (me === null) return null;
  if (!me) return <Login done={load} note={err} />;
  return <Inside me={me} hash={hash} toast={toast} say={say} fail={fail} load={load} leave={() => setMe(false)} />;
}
type InsideProps = { me: Me; hash: string; toast: { m: string; bad?: boolean } | null; say: (m: string, bad?: boolean) => void; fail: (e: unknown) => void; load: () => Promise<void>; leave: () => void };
function Inside({ me, hash, toast, say, fail, load, leave }: InsideProps) {
  const admin = me.role === 'admin', [tab, id] = (hash || (admin ? 'home' : 'ideas')).split('/');
  const [badge, setBadge] = useState<Record<string, number>>({});
  // Menyudagi sonlar: nima ish kutayotgani har sahifadan ko'rinib turadi.
  useEffect(() => {
    const f = async () => { if (document.hidden) return; try { if (admin) { const d = await api('/stats'); setBadge({ ask: d.questions, ideas: d.phase === 'review' ? d.submitted - d.scored : 0 }); } else { const l = await api<any[]>('/entries'); setBadge({ ideas: me.phase === 'review' ? l.filter((e) => !e.mine).length : me.phase === 'final' ? l.filter((e) => e.finalist && e.video && !e.minePitch).length : 0 }); } } catch { /* sahifaning o'zi xabar beradi */ } };
    void f(); const i = setInterval(f, 20_000); return () => clearInterval(i);
  }, [admin, me.phase, tab, id]);
  const tabs: [string, string][] = admin ? [['home', 'Umumiy'], ['ideas', "G'oyalar"], ['judges', 'Hakamlar'], ['result', 'Natija'], ['users', 'Talabalar'], ['ask', 'Murojaatlar'], ['msg', 'Xabar yuborish'], ['set', 'Sozlamalar']] : [['ideas', "G'oyalar"], ['guide', 'Mezonlar']];
  return (
    <Ui.Provider value={{ say, fail }}>
      <Shell me={me} tab={tab} tabs={tabs} badge={badge} out={() => void api('/logout', {}).finally(() => { location.hash = ''; leave(); })}>{tab === 'ideas' ? (id ? <Idea key={id} id={Number(id)} me={me} /> : <Ideas me={me} />) : tab === 'guide' ? <Guide /> : !admin ? <Ideas me={me} /> : tab === 'judges' ? <Judges me={me} /> : tab === 'result' ? <Result me={me} reload={load} /> : tab === 'users' ? <Users /> : tab === 'ask' ? <Asks /> : tab === 'msg' ? <Msg /> : tab === 'set' ? <Settings /> : <Home reload={load} />}</Shell>
      {toast && <div className={`toast${toast.bad ? ' bad' : ''}`} role="alert">{toast.m}</div>}
    </Ui.Provider>
  );
}

function Home({ reload }: { reload: () => Promise<void> }) {
  const [d, load] = useLoad('/stats', 10000), { say, fail } = useUi();
  if (!d) return <h1>Umumiy</h1>;
  const at = d.phase === 'final' ? d.finalCloseAt : d.closeAt, over = Date.now() >= at, can = d.phase !== 'done', steps = ['open', 'review', 'final', 'done'] as const, max = Math.max(1, ...d.byFaculty.map((f: any) => f.sent));
  const set = async (x: number) => { await api('/deadline', { at: x }); say('Muddat saqlandi'); await load(); await reload(); };
  return <>
    {!d.bot && <p className="note">Telegram bot ulanmagan. <code>.env</code> fayliga BOT_TOKEN yozib, dasturni qayta ishga tushiring.</p>}
    <ol className="steps">{steps.map((s) => <li key={s} aria-current={s === d.phase ? 'step' : undefined} className={steps.indexOf(s) < steps.indexOf(d.phase) ? 'past' : ''}>{PHASE[s]}</li>)}</ol>
    <section className="card lead">
      <div className="grow"><h1>{d.phase === 'open' ? `${d.submitted} ta g'oya yuborildi` : d.phase === 'review' ? `${d.scored} / ${d.submitted} g'oya baholandi` : d.phase === 'final' ? `${d.videos} / ${d.finalists} finalchi video yubordi` : `${d.winners} ta g'olib aniqlandi`}</h1>
        {can && <p>{d.phase === 'final' ? 'Video qabuli' : "G'oyalar qabuli"}: <b className="num">{date(at - 60_000)}</b>{over ? ' (yopilgan)' : `, ${leftText(at - Date.now(), 'uz')} qoldi`}</p>}
        {d.phase === 'review' && <a href="#result">Finalchilarni ko'rish va e'lon qilish</a>}{d.phase === 'final' && <a href="#result">G'oliblarni ko'rish va e'lon qilish</a>}</div>
      {can && <form className="row wrap" onSubmit={(e) => { const f = data(e); set(fromInput(f.at) + 60_000).catch(fail); }}><input className="auto" aria-label="Yangi muddat" type="datetime-local" name="at" required key={at} defaultValue={toInput(at - 60_000)} /><button className="btn">Muddatni o'zgartirish</button>{!over && <Act className="btn danger" ask="Qabul hozir yopilsinmi?" run={() => set(Date.now())}>Hozir yopish</Act>}</form>}
    </section>
    <dl className="stats num">{([["Ro'yxatdan o'tgan", d.students, '#users'], ["Yuborilgan g'oyalar", d.submitted, '#ideas'], ['Tugatilmagan', d.drafts, '#users'], ['Chetlatilgan', d.rejected, '#ideas'], ['Hakamlar', d.judges, '#judges'], ['Javobsiz murojaatlar', d.questions, '#ask']] as const).map(([k, v, to]) => <a key={k} href={to}><dt>{k}</dt><dd className={k === 'Javobsiz murojaatlar' && v ? 'hot' : ''}>{v}</dd></a>)}</dl>
    <div className="cols">
      <section className="card"><h2>Oxirgi g'oyalar</h2>{d.recent.length ? <ul className="plain">{d.recent.map((e: any) => <li key={e.id}><Ava name={e.name} /><span className="grow"><a href={`#ideas/${e.id}`}><b>{e.title}</b></a><br /><span className="soft small">{e.name}, {e.faculty}</span></span><span className="soft small num">{date(e.submitted_at)}</span></li>)}</ul> : <p className="soft">Hali g'oya yuborilmagan. Birinchisi kelganda botda ham xabar olasiz.</p>}</section>
      <section className="card"><h2>Fakultetlar bo'yicha g'oyalar</h2>{d.byFaculty.length ? <ul className="bars">{d.byFaculty.map((f: any) => <li key={f.faculty}><span>{f.faculty}</span><b className="num">{f.sent}</b><i style={{ width: `${(f.sent / max) * 100}%` }} /></li>)}</ul> : <p className="soft">Hali hech kim ro'yxatdan o'tmagan.</p>}</section>
    </div>
  </>;
}

const tag = (e: any) => (e.status === 'rejected' ? <span className="tag bad">Chetlatilgan</span> : e.winner ? <span className="tag gold">G'olib</span> : e.finalist ? <span className="tag">Finalchi</span> : null);
function Ideas({ me }: { me: Me }) {
  const [d] = useLoad<any[]>('/entries', 15000), judge = me.role === 'judge', final = me.phase === 'final' || me.phase === 'done';
  const [q, setQ] = useState(''), [fac, setFac] = useState(''), [area, setArea] = useState(''), [todo, setTodo] = useState(judge);
  const mineDone = (e: any) => (final ? e.minePitch || !e.finalist || !e.video : e.mine), left = d?.filter((e) => !mineDone(e)).length ?? 0;
  const l = d?.filter((e) => (!q || `${e.title} ${e.name} ${e.code}`.toLowerCase().includes(q.toLowerCase())) && (!fac || e.faculty === fac) && (!area || e.field === area) && (!judge || !todo || !mineDone(e)));
  return <>
    <div className="row wrap"><h1 className="grow">{judge ? (me.phase === 'open' ? "Baholash qabul yopilgach boshlanadi" : left ? `${left} ta g'oya bahoingizni kutyapti` : "Hammasini baholadingiz") : "G'oyalar"}</h1>{!judge && <a className="btn" href="/api/panel/ideaton.xlsx">Excel yuklab olish</a>}</div>
    {judge && me.phase === 'open' && <p className="soft">Muddat: {date(me.closeAt - 60_000)}. Hozircha g'oyalarni o'qib turishingiz mumkin, talabalar ularni hali o'zgartirishi mumkin.</p>}
    <div className="row wrap filters"><input type="search" aria-label="Qidirish" placeholder="Loyiha, ism yoki raqam" value={q} onChange={(e) => setQ(e.target.value)} />
      <select aria-label="Fakultet" value={fac} onChange={(e) => setFac(e.target.value)}><option value="">Barcha fakultetlar</option>{[...new Set(d?.map((e) => e.faculty))].sort().map((x) => <option key={x}>{x}</option>)}</select>
      <select aria-label="Soha" value={area} onChange={(e) => setArea(e.target.value)}><option value="">Barcha sohalar</option>{AREAS.map((a) => <option key={a} value={a}>{areaName('uz', a)}</option>)}</select>
      {judge && <label className="chk"><input type="checkbox" checked={todo} onChange={(e) => setTodo(e.target.checked)} />Faqat baholanmaganlar</label>}</div>
    <div className="table"><table><thead><tr>{!judge && <th>O'rin</th>}<th>Loyiha</th><th>Sardor</th><th>Fakultet</th>{judge ? <th>Bahoingiz</th> : <><th>Hakamlar</th><th>Saralash</th><th>Himoya</th><th>Jami</th></>}</tr></thead>
      <tbody>{l?.map((e) => <tr key={e.id}>{!judge && <td className="num">{e.judged && e.status === 'submitted' ? e.place : '—'}</td>}<td><a href={`#ideas/${e.id}`}><b>{e.title}</b></a> {tag(e)}<br /><span className="soft small">{e.code}, {areaName('uz', e.field)}</span></td><td><span className="person"><Ava name={e.name} />{e.name}</span></td><td>{e.faculty}, {e.course}-kurs</td>
        {judge ? <td>{mineDone(e) ? (final && !e.finalist ? '—' : final && !e.video ? "Video yo'q" : "Qo'yilgan") : <b>Kutyapti</b>}</td> : <><td className="num">{e.judged}</td><td className="num">{score(e.sel)}</td><td className="num">{e.finalist && !e.video ? "video yo'q" : score(e.pitch)}</td><td className="num"><b>{e.judged ? score(e.total) : '—'}</b></td></>}</tr>)}</tbody></table>
      {l && !l.length && <p className="pad soft">{d!.length ? "Filtrga mos g'oya yo'q." : "Hali g'oya yuborilmagan."}</p>}</div>
  </>;
}

function Idea({ id, me }: { id: number; me: Me }) {
  const [d, load] = useLoad(`/entries/${id}`), { say, fail } = useUi(), judge = me.role === 'judge';
  if (!d) return <a href="#ideas">Barcha g'oyalar</a>;
  const file = (k: 'deck' | 'video') => `/api/panel/entries/${id}/file/${k}`;
  const tele = (k: 'deck' | 'video') => <Act run={async () => { await api(`/entries/${id}/send/${k}`, {}); say('Telegramingizga yuborildi'); }}>Telegramda olish</Act>;
  const mine = d.scores.find(() => judge), pitch = me.phase === 'final', crit = CRITERIA.filter((c) => (c.key === 'c5') === pitch), canScore = judge && (me.phase === 'review' || (pitch && d.finalist && d.video));
  return <>
    <a className="backto" href="#ideas">Barcha g'oyalar</a>
    <div><h1>{d.title} {tag(d)}</h1><p className="soft">{d.code}, {areaName('uz', d.field)}</p></div>
    {d.status === 'rejected' && <p className="note bad">Chetlatish sababi: {d.why}</p>}
    <div className="idea"><div className="body">
      <section className="card story">{[['Muammo', d.problem], ['Yechim', d.solution], ['Kimlar uchun', d.audience]].map(([k, v]) => <div key={k}><h2>{k}</h2><p className="pre">{v}</p></div>)}</section>
      <section className="card"><h2>Taqdimot</h2>{d.deck.ext === 'pdf' && d.deck.stored && <iframe title="Taqdimot" src={file('deck')} />}<p className="row wrap"><span className="grow">{d.deck.name}</span>{d.deck.stored ? <a className="btn" href={`${file('deck')}?save=1`}>Yuklab olish</a> : tele('deck')}</p></section>
      {d.video && <section className="card"><h2>Video himoya</h2>{d.video.link ? <a href={d.video.link} target="_blank" rel="noreferrer">{d.video.link}</a> : d.video.stored ? <video controls preload="metadata" src={file('video')} /> : tele('video')}</section>}
      {(!!d.qa.length || (judge && pitch && !!d.finalist)) && <section className="card"><h2>Savol-javob</h2>{d.qa.map((q: any) => <div key={q.id} className="qa"><b>{q.text}</b><p className="pre">{q.answer ?? <span className="soft">Javob kutilmoqda</span>}</p></div>)}
        {judge && pitch && !!d.finalist && <form className="form" onSubmit={async (e) => { const f = data(e), el = e.currentTarget; try { await api(`/entries/${id}/ask`, f); el.reset(); say('Savol yuborildi'); await load(); } catch (x) { fail(x); } }}><Field label="Finalchiga savol"><textarea name="text" rows={3} required maxLength={1000} /></Field><button className="btn">Savolni yuborish</button></form>}</section>}
    </div>
    <aside>
      <section className="card"><div className="person"><Ava name={d.name} big /><span><b>{d.name}</b><br /><span className="soft small">Muallif</span></span></div><p>{d.faculty}<br />{d.direction}<br />{d.course}-kurs, {d.grp}</p>{d.phone && <p className="num">{d.phone}{d.username && <><br />@{d.username}</>}</p>}{d.team && <p><b>Jamoa</b><br />{d.team.split('\n').map((x: string) => <span key={x}>{x}<br /></span>)}</p>}{d.mvp && <p><b>MVP</b><br /><a href={d.mvp} target="_blank" rel="noreferrer">{d.mvp}</a></p>}</section>
      {canScore && <ScoreForm key={`${me.phase}${mine?.updated_at}`} id={id} mine={mine} crit={crit} done={load} />}
      {judge && pitch && !!d.finalist && !d.video && <p className="soft">Video kelgach, himoya balini qo'yasiz.</p>}
      {!judge && <section className="card"><h2>Hakamlar ballari</h2>{d.scores.length ? <ul className="marks">{d.scores.map((s: any) => <li key={s.judge_id}><b>{s.name}</b><span className="num">{CRITERIA.map((c) => s[c.key] ?? '—').join(' + ')}</span>{s.comment && <p className="pre small">{s.comment}</p>}</li>)}</ul> : <p className="soft">Hali baholanmagan.</p>}</section>}
      {!judge && me.phase !== 'done' && (d.status === 'rejected' ? <Act run={async () => { await api(`/entries/${id}/reject`, { why: null }); await load(); say('Tanlovga qaytarildi'); }}>Tanlovga qaytarish</Act>
        : <form className="form card" onSubmit={async (e) => { const f = data(e); try { await api(`/entries/${id}/reject`, f); await load(); say('Chetlatildi, talabaga xabar boradi'); } catch (x) { fail(x); } }}><Field label="Chetlatish sababi" hint="Talabaga shu matn yuboriladi."><input name="why" required maxLength={500} placeholder="Masalan: plagiat" /></Field><button className="btn danger">Tanlovdan chetlatish</button></form>)}
    </aside></div>
  </>;
}
function ScoreForm({ id, mine, crit, done }: { id: number; mine: any; crit: readonly (typeof CRITERIA)[number][]; done: () => Promise<void> }) {
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(crit.map((c) => [c.key, mine?.[c.key] == null ? '' : String(mine[c.key])]))), { say, fail } = useUi();
  const sum = crit.reduce((n, c) => n + (Number(v[c.key]) || 0), 0), max = crit.reduce((n, c) => n + c.max, 0);
  return <form className="form score" onSubmit={async (e) => { const f = data(e); try { await api(`/entries/${id}/score`, f); say('Baho saqlandi'); await done(); } catch (x) { fail(x); } }}>
    <div className="row"><h2 className="grow">Bahoingiz</h2><b className="num sum">{sum} / {max}</b></div>
    {crit.map((c) => <Field key={c.key} label={`${c.name} (0–${c.max})`} hint={c.levels.join('; ')}><input name={c.key} type="number" inputMode="numeric" min="0" max={c.max} step="1" required value={v[c.key]} onChange={(e) => setV({ ...v, [c.key]: e.target.value })} /></Field>)}
    <Field label="Izoh" hint="Faqat tashkilotchilar ko'radi."><textarea name="comment" rows={3} maxLength={2000} defaultValue={mine?.comment ?? ''} /></Field>
    <button className="btn primary">Bahoni saqlash</button></form>;
}
const Guide = () => <><h1>Baholash mezonlari</h1><p className="soft">Saralashda birinchi to'rt mezon (85 ball), finalda beshinchisi (15 ball) qo'yiladi. Boshqa hakamlarning ballari sizga ko'rinmaydi.</p>{CRITERIA.map((c) => <section className="card" key={c.key}><h2>{c.name}, {c.max} ball</h2><ul className="dots">{c.levels.map((x) => <li key={x}>{x}</li>)}</ul></section>)}</>;

function Judges({ me }: { me: Me }) {
  const [d, load] = useLoad<any[]>('/judges'), { say, fail } = useUi(), [link, setLink] = useState<{ id: number; url: string } | null>(null);
  const copy = (s: string) => navigator.clipboard.writeText(s).then(() => say('Nusxa olindi')).catch(() => say("Nusxa olib bo'lmadi, havolani belgilab oling", true));
  return <><h1>Hakamlar</h1><p className="soft">Taklif havolasini hakamga yuboring: u botni ochadi va panelga kiradi. Havolani birinchi ochgan odam hakam bo'ladi.</p>
    <form className="row wrap card" onSubmit={async (e) => { const f = data(e), el = e.currentTarget; try { await api('/judges', f); el.reset(); await load(); } catch (x) { fail(x); } }}><input className="auto grow" name="name" aria-label="Hakamning familiya va ismi" placeholder="Familiya Ism" required /><button className="btn primary">Hakam qo'shish</button></form>
    {!!d?.length && <ul className="list card">{d.map((j) => <li key={j.id} className={j.active ? '' : 'off'}><div className="row wrap"><Ava name={j.name} /><span className="grow"><b>{j.name}</b><br /><span className="soft small">{!j.active ? "O'chirilgan" : j.bound ? 'Botga ulangan' : 'Hali ulanmagan'}, {j.n} ta g'oyani baholagan</span></span>
      {!!j.active && !j.bound && j.invite && <button className="btn" onClick={() => void copy(j.invite)}>Taklif havolasini nusxalash</button>}
      {!!j.active && <Act run={async () => setLink({ id: j.id, url: (await api(`/judges/${j.id}/link`, {})).url })}>Brauzer havolasi</Act>}
      {!!j.active && j.bound && <Act className="lnk" ask={`${j.name} qayta taklif qilinsinmi? Eski ulanishi bekor bo'ladi, ballari saqlanadi.`} run={async () => { await api(`/judges/${j.id}/reset`, {}); await load(); }}>Qayta taklif</Act>}
      <Act className="lnk" ask={j.active ? `${j.name} o'chirilsinmi? Panelga kira olmaydi, qo'ygan ballari hisobda qoladi.` : undefined} run={async () => { await api(`/judges/${j.id}/active`, { on: !j.active }); await load(); }}>{j.active ? "O'chirish" : 'Qayta yoqish'}</Act></div>
      {link?.id === j.id && <p className="row wrap"><input readOnly aria-label="Bir martalik havola" className="auto grow" value={link!.url} onFocus={(e) => e.target.select()} /><button className="btn" onClick={() => void copy(link!.url)}>Nusxalash</button><span className="soft small">24 soat, bir marta ishlaydi.</span></p>}</li>)}</ul>}
    {d && !d.length && <p className="note">Hali hakam qo'shilmagan. Baholash uchun kamida bitta hakam kerak.</p>}{!me.bot && <p className="note">Bot ulanmagan: taklif havolasi chiqmaydi, "Brauzer havolasi" ishlaydi.</p>}</>;
}

function Result({ me, reload }: { me: Me; reload: () => Promise<void> }) {
  const [d, load] = useLoad('/preview', 15000), { say } = useUi(), [at, setAt] = useState(toInput(me.videoUntil > Date.now() + 3600_000 ? me.videoUntil - 60_000 : Math.ceil(Date.now() / 86400_000) * 86400_000 + 5 * 86400_000 - 5 * 3600_000 - 60_000));
  if (!d) return <h1>Natija</h1>;
  if (me.phase === 'open') return <><h1>Natija</h1><p>Qabul {date(me.closeAt - 60_000)} da yopiladi. Shundan keyin hakamlar baholaydi va bu yerda finalchilar chiqadi.</p><p>Rejada: finalchilar <b>{date(me.announceAt).slice(0, 10)}</b> da e'lon qilinadi, video <b>{date(me.videoUntil - 60_000)}</b> gacha.</p></>;
  const review = me.phase === 'review', wait = (t: string, l: any[]) => !!l.length && <section className="note"><b>{t}: {l.length}</b><p>{l.map((e, i) => <span key={e.id}>{!!i && ', '}<a href={`#ideas/${e.id}`}>{e.title}</a></span>)}</p></section>;
  const go = async () => { const r = await api(review ? '/finalists' : '/winners', review ? { at: fromInput(at) + 60_000 } : {}); say(`E'lon qilindi: ${r.n}`); await reload(); await load(); };
  return <><h1>{review ? 'Finalga o\'tadiganlar' : me.phase === 'final' ? "G'olib bo'ladiganlar" : "G'oliblar"}</h1>
    {me.phase !== 'done' && <p className="soft">Hozirgi ballar bo'yicha. E'lon qilmaguningizcha talabalar ko'rmaydi.</p>}
    {wait('Baholanmagan', d.waiting)}{me.phase === 'final' && wait('Video yubormagan', d.noVideo)}
    <div className="table"><table><thead><tr><th>Loyiha</th><th>Sardor</th><th>Fakultet</th><th>Ball</th></tr></thead><tbody>{d.list.map((e: any) => <tr key={e.id}><td><a href={`#ideas/${e.id}`}><b>{e.title}</b></a></td><td>{e.name}</td><td>{e.faculty}</td><td className="num"><b>{score(review ? e.sel : e.total)}</b> / {review ? 85 : 100}</td></tr>)}</tbody></table>{!d.list.length && <p className="pad soft">Hali baholangan loyiha yo'q.</p>}</div>
    {me.phase !== 'done' && <div className="row wrap">{review && <Field label="Video himoya muddati (Toshkent)"><input className="auto" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field>}
      <Act className="btn primary end" disabled={!d.list.length || !!d.waiting.length || (!review && !d.finalClosed && !!d.noVideo.length)} ask={`${d.list.length} ta ${review ? 'finalchi' : "g'olib"} e'lon qilinsinmi? Hamma ishtirokchiga xabar boradi, buni qaytarib bo'lmaydi.`} run={go}>{review ? "Finalchilarni e'lon qilish" : "G'oliblarni e'lon qilish"}</Act></div>}</>;
}

function Users() {
  const [q, setQ] = useState(''), [page, setPage] = useState(0), [d, load] = useLoad<any[]>(`/users?q=${encodeURIComponent(q)}&page=${page}`), total = d?.[0]?.total ?? 0;
  const ST: Record<string, string> = { draft: 'Tugatmagan', submitted: 'Yuborgan', rejected: 'Chetlatilgan' };
  return <><h1>Talabalar <span className="soft num">{total}</span></h1><input type="search" aria-label="Qidirish" placeholder="Ism, telefon, guruh yoki fakultet" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
    <div className="table"><table><thead><tr><th>Ism familiya</th><th>Fakultet</th><th>Guruh</th><th>Telefon</th><th>G'oyasi</th><th /></tr></thead><tbody>{d?.map((u) => <tr key={u.id}><td><span className="person"><Ava name={u.name} /><span><b>{u.name}</b>{u.username && <><br /><a className="small" href={`https://t.me/${u.username}`} target="_blank" rel="noreferrer">@{u.username}</a></>}</span></span></td><td>{u.faculty}<br /><span className="soft small">{u.direction}</span></td><td>{u.grp}, {u.course}-kurs</td><td className="num">{u.phone}</td><td>{ST[u.entry] ?? 'Boshlamagan'}</td><td><Act className="lnk" ask={u.blocked ? undefined : `${u.name} bloklansinmi? Bot va ilovadan foydalana olmaydi.`} run={async () => { await api(`/users/${u.id}/block`, { on: !u.blocked }); await load(); }}>{u.blocked ? 'Blokdan chiqarish' : 'Bloklash'}</Act></td></tr>)}</tbody></table>{d && !d.length && <p className="pad soft">Hech kim topilmadi.</p>}</div>
    {(page > 0 || total > 50) && <div className="row"><button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>Oldingi</button><button className="btn" disabled={(page + 1) * 50 >= total} onClick={() => setPage(page + 1)}>Keyingi</button></div>}</>;
}
function Asks() {
  const [d, load] = useLoad<any[]>('/questions'), { say, fail } = useUi();
  return <><h1>Murojaatlar</h1>{!!d?.length && <ul className="list card">{d.map((q) => <li key={q.id}><p><b>{q.name ?? "Ro'yxatdan o'tmagan"}</b> <span className="soft small num">{date(q.created_at)}</span></p><p className="pre">{q.text}</p>
    {q.answer ? <p className="pre soft">Javob: {q.answer}</p> : <form className="form" onSubmit={async (e) => { const f = data(e); try { await api(`/questions/${q.id}`, f); say('Javob yuborildi'); await load(); } catch (x) { fail(x); } }}><textarea name="text" aria-label="Javob" rows={2} required maxLength={2000} /><button className="btn start">Javob yuborish</button></form>}</li>)}</ul>}{d && !d.length && <p className="soft">Hali murojaat kelmagan.</p>}</>;
}
function Msg() {
  const [n] = useLoad<Record<string, number>>('/audience'), { say, fail } = useUi(), WHO: [string, string][] = [['all', 'Hammaga'], ['unsent', "G'oya yubormaganlarga"], ['sent', "G'oya yuborganlarga"], ['finalists', 'Finalchilarga']];
  return <><h1>Xabar yuborish</h1><form className="form narrow card" onSubmit={async (e) => { const f = data(e), el = e.currentTarget; if (!confirm(`Xabar ${n?.[f.who] ?? 0} kishiga yuborilsinmi?`)) return; try { say(`${(await api('/broadcast', f)).n} kishiga yuborilmoqda`); el.reset(); } catch (x) { fail(x); } }}><Field label="Kimlarga"><select name="who">{WHO.map(([k, s]) => <option key={k} value={k}>{s} ({n?.[k] ?? 0})</option>)}</select></Field><Field label="Matn"><textarea name="text" rows={7} required maxLength={3500} /></Field><button className="btn primary start">Xabarni yuborish</button></form></>;
}
function Settings() {
  const [d] = useLoad<Record<string, string>>('/settings'), { say, fail } = useUi();
  if (!d) return <h1>Sozlamalar</h1>;
  return <><h1>Sozlamalar</h1><form className="form narrow card" onSubmit={async (e) => { const f = data(e); try { await api('/settings', { ...f, announce_at: fromInput(`${f.announce_at}T00:00`), video_until: fromInput(f.video_until) + 60_000 }); say('Saqlandi'); } catch (x) { fail(x); } }}>
    <div className="two"><Field label="Finalchilar e'lon qilinadigan kun" hint="E'lonni o'zingiz bosasiz, shu kuni 9:00 da bot eslatadi."><input name="announce_at" type="date" required defaultValue={toInput(Number(d.announce_at)).slice(0, 10)} /></Field><Field label="Video himoya muddati (Toshkent)"><input name="video_until" type="datetime-local" required defaultValue={toInput(Number(d.video_until) - 60_000)} /></Field></div>
    <Field label="Finalchilarni aniqlash"><select name="finalist_rule" defaultValue={d.finalist_rule}><option value="overall">Umumiy reyting bo'yicha eng yuqori ball olganlar</option><option value="faculty">Har fakultetdan teng miqdorda</option></select></Field>
    <Field label="Finalchilar soni" hint="Umumiy reyting tanlanganda ishlatiladi."><input name="finalists_total" type="number" min="1" max="200" required defaultValue={d.finalists_total} /></Field>
    <Field label="Har fakultetdan finalchilar soni" hint="Har fakultetdan teng miqdor tanlanganda ishlatiladi."><input name="per_faculty" type="number" min="1" max="50" required defaultValue={d.per_faculty} /></Field>
    <Field label="G'oliblarni aniqlash"><select name="winner_rule" defaultValue={d.winner_rule}><option value="faculty">Har fakultetdan 1 ta g'olib</option><option value="overall">Umumiy reyting bo'yicha eng yuqori ball olganlar</option></select></Field>
    <Field label="G'oliblar soni" hint="Faqat umumiy reyting tanlanganda ishlatiladi."><input name="winners_total" type="number" min="1" max="200" required defaultValue={d.winners_total} /></Field>
    <Field label="Sertifikatdagi tashkilot nomi"><input name="cert_org" maxLength={150} defaultValue={d.cert_org} /></Field>
    <Field label="Sertifikatni imzolovchi" hint="Bo'sh qolsa, imzo uchun chiziq chiqadi."><input name="cert_sign" maxLength={150} defaultValue={d.cert_sign} placeholder="Lavozimi, F.I.Sh." /></Field><a href="/api/panel/certificate.pdf" target="_blank" rel="noreferrer">Sertifikat namunasini ko'rish</a>
    <Field label="Fakultet va yo'nalishlar" hint="Har qatorda bitta fakultet. Yo'nalishlar ikki nuqtadan keyin, nuqtali vergul bilan."><textarea name="faculties" rows={14} required defaultValue={d.faculties} /></Field><button className="btn primary start">Saqlash</button></form></>;
}
