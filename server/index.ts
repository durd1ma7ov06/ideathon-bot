import { config } from './config.ts';
import { closeDb } from './db.ts';
import { cleanSessions } from './auth.ts';
import { tick } from './admin.ts';
import { createApp } from './app.ts';
import { startBot } from './bot.ts';

const { http } = createApp();
await cleanSessions();
/** Takrorlanadigan ish: oldingisi tugamasdan yangisi boshlanmaydi. */
const every = (ms: number, f: () => Promise<unknown>) => {
  let busy = false;
  setInterval(() => { if (busy) return; busy = true; f().catch((e) => console.error(e)).finally(() => { busy = false; }); }, ms);
};
every(3600_000, cleanSessions);
http.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `${config.port}-port band. Dastur allaqachon ishlab turgan bo'lishi mumkin.` : e);
  process.exit(1);
});
// Katta video sekin internetda ham yuklanib ulgursin.
http.requestTimeout = 30 * 60_000;
http.listen(config.port, config.host, () => {
  console.log(`Ilova: ${config.publicUrl}`);
  console.log(`Panel: ${config.publicUrl}/panel`);
  if (!config.adminPassword) console.log("Diqqat: .env faylida ADMIN_PASSWORD yo'q, panelga parol bilan kirib bo'lmaydi.");
});
let bot: Awaited<ReturnType<typeof startBot>> | undefined;
if (config.botToken) {
  // Eslatmalar bot ulangandan keyin boshlanadi, aks holda "yuborildi" deb belgilanib, hech kimga bormay qolardi.
  startBot().then((b) => { bot = b; every(20_000, () => tick()); console.log(`Bot ishga tushdi: @${b.info.username}${config.adminIds.length ? '' : " (ADMIN_IDS bo'sh: botga /id yozib, raqamingizni .env ga qo'ying)"}`); })
    .catch((e) => console.error('Bot ishga tushmadi (sayt ishlayapti):', e.message));
} else console.log("BOT_TOKEN kiritilmagan: sayt ishlaydi, Telegram bot o'chirilgan.");

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 8000).unref();
  try { await bot?.stop(); http.closeAllConnections(); http.close(); await closeDb(); } catch (e) { console.error(e); }
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
