// Kompyuterda Mini App: cloudflared vaqtincha https manzil ochadi, dastur shu manzil bilan ishga tushadi.
// Manzil har safar yangi bo'ladi, bot menyudagi tugmani o'zi yangilaydi. .env da https manzil bo'lsa, tunnel ochilmaydi.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const port = process.env.PORT || 3200;
const run = (env) => {
  const s = spawn(process.execPath, ['server/index.ts'], { stdio: 'inherit', env: { ...process.env, ...env } });
  s.on('exit', (c) => { tunnel?.kill(); process.exit(c ?? 0); });
  return s;
};
let tunnel, server;
const stop = () => { server?.kill('SIGINT'); tunnel?.kill(); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);

if ((process.env.PUBLIC_URL || '').startsWith('https://')) server = run({});
else {
  const exe = ['C:/Program Files (x86)/cloudflared/cloudflared.exe', 'C:/Program Files/cloudflared/cloudflared.exe'].find(existsSync) ?? 'cloudflared';
  tunnel = spawn(exe, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const local = (why) => { if (!server) { console.log(`${why} Dastur Mini App'siz, faqat shu kompyuterda ishlaydi.`); server = run({}); } };
  tunnel.on('error', () => local('cloudflared topilmadi.'));
  tunnel.on('exit', () => { if (server) { console.error('Https manzil uzildi. Dasturni qayta oching.'); stop(); } else local("Https manzil ochilmadi."); });
  const late = setTimeout(() => local('Https manzil 40 soniyada ochilmadi.'), 40_000);
  let log = '', url = '';
  tunnel.stderr.on('data', (d) => {
    if (server) return;
    log += d;
    url ||= log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? '';
    // Manzil berilishi yetarli emas: ulanish ham o'rnatilgan bo'lsin.
    if (url && /Registered tunnel connection/.test(log)) { clearTimeout(late); console.log(`Mini App manzili: ${url}`); server = run({ PUBLIC_URL: url }); }
  });
}
