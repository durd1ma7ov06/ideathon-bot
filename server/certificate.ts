// G'oliblar sertifikati (A4, yotiq). Har jamoa a'zosiga alohida PDF.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import PDFDocument from 'pdfkit';
import { getSetting } from './db.ts';
import { codeOf } from '../shared/texts.ts';

const fonts = join(dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');
export interface Cert { name: string; title: string; faculty: string; code: string; year: number }
export function certificate(c: Cert): Promise<Buffer> {
  const d = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, info: { Title: `Sertifikat ${c.code}`, Author: getSetting('cert_org') } });
  const out: Buffer[] = [];
  d.on('data', (b: Buffer) => out.push(b));
  const done = new Promise<Buffer>((ok, no) => { d.on('end', () => ok(Buffer.concat(out))); d.on('error', no); });
  d.registerFont('b', join(fonts, 'DejaVuSerif-Bold.ttf')); d.registerFont('r', join(fonts, 'DejaVuSerif.ttf'));
  const W = d.page.width, H = d.page.height, COBALT = '#1d3f8f', TURQ = '#0f8f93', INK = '#14264a';
  d.rect(0, 0, W, H).fill('#f5fafb');
  // Xiva koshinlariga o'xshash hoshiya: to'rtburchak ichida romb.
  const s = 24, nx = Math.floor(W / s), ny = Math.floor(H / s), sx = W / nx, sy = H / ny;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (i > 0 && i < nx - 1 && j > 0 && j < ny - 1) continue;
    const x = i * sx, y = j * sy, odd = (i + j) % 2;
    d.rect(x, y, sx, sy).fill(odd ? COBALT : TURQ);
    d.polygon([x + sx / 2, y + 4], [x + sx - 4, y + sy / 2], [x + sx / 2, y + sy - 4], [x + 4, y + sy / 2]).fill(odd ? '#ffffff' : '#f2b632');
  }
  const mid = (font: string, size: number, text: string, y: number, color = INK, box = W - 160) => {
    // Uzun ism yoki nom bir qatorga sig'guncha kichrayadi.
    d.font(font); while (size > 11 && d.fontSize(size).widthOfString(text) > box) size--;
    d.fontSize(size).fillColor(color).text(text, (W - box) / 2, y, { width: box, align: 'center', lineBreak: true });
  };
  mid('r', 13, getSetting('cert_org'), 62);
  mid('b', 44, 'Sertifikat', 104, COBALT);
  mid('r', 14, "«Ideaton: startap loyihalar» tanlovi g'olibi", 168);
  mid('b', 32, c.name, 218, INK);
  d.moveTo(W / 2 - 170, 266).lineTo(W / 2 + 170, 266).lineWidth(1.5).stroke(TURQ);
  mid('r', 13, c.faculty, 278);
  mid('r', 14, 'Loyiha', 326); mid('b', 20, `«${c.title}»`, 348, TURQ);
  d.font('r').fontSize(11).fillColor(INK).text(`Raqami: ${c.code}`, 70, H - 92).text(`${c.year}-yil`, 70, H - 74);
  d.moveTo(W - 300, H - 80).lineTo(W - 70, H - 80).lineWidth(1).stroke(INK);
  d.text(getSetting('cert_sign') || 'Imzo', W - 300, H - 74, { width: 230, align: 'center' });
  d.end();
  return done;
}
export const certFiles = (e: { id: number; name: string | null; team: string | null; title: string | null; faculty: string | null }) =>
  [e.name!, ...(e.team ? e.team.split('\n') : [])].map((name, i) => ({
    file: `sertifikat-${codeOf(e.id)}-${i + 1}.pdf`,
    make: () => certificate({ name, title: e.title!, faculty: `${e.faculty} fakulteti`, code: `${codeOf(e.id)}/${i + 1}`, year: new Date(Date.now() + 5 * 3600_000).getUTCFullYear() }),
  }));
