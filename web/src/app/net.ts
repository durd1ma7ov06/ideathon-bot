export class ApiError extends Error { code: string; constructor(c: string) { super(c); this.code = c; } }
// sessionStorage: har bir brauzer oynasi alohida talaba bo'la oladi (sinashga qulay).
let token = sessionStorage.getItem('token') ?? '';
const auth = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api' + path, body === undefined ? { headers: auth() } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify(body) });
  } catch { throw new ApiError('network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error ?? 'server');
  return d;
}
/** fetch yuklash foizini bermaydi, shuning uchun XHR. */
export const upload = (kind: 'deck' | 'video', f: File, on: (p: number) => void) => new Promise<void>((ok, no) => {
  const x = new XMLHttpRequest();
  x.open('POST', `/api/file/${kind}?name=${encodeURIComponent(f.name)}`);
  for (const [k, v] of Object.entries(auth())) x.setRequestHeader(k, v);
  x.setRequestHeader('Content-Type', 'application/octet-stream');
  x.upload.onprogress = (e) => on(Math.round((e.loaded / f.size) * 100));
  x.onload = () => { if (x.status < 300) return ok(); let c = 'server'; try { c = JSON.parse(x.responseText).error; } catch { /* bo'sh javob */ } no(new ApiError(c)); };
  x.onerror = () => no(new ApiError('network'));
  x.send(f);
});
export async function login(body: object) { token = ''; token = (await api<{ token: string }>('/auth', body)).token; sessionStorage.setItem('token', token); }
export const hasToken = () => !!token;
export const forget = () => { token = ''; sessionStorage.removeItem('token'); };
