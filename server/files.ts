// Taqdimot va videolar diskda (filesDir) tasodifiy nom bilan turadi, asl nomi bazada.
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync } from 'node:fs';
import { open, rm, statfs } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AppError } from './db.ts';
import { config } from './config.ts';

export type Kind = 'deck' | 'video';
export const LIMIT: Record<Kind, number> = { deck: 20 << 20, video: 200 << 20 };
const EXT: Record<Kind, string[]> = { deck: ['pptx', 'pdf'], video: ['mp4', 'mov', 'webm'] };
export const MIME: Record<string, string> = { pdf: 'application/pdf', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
export const extOf = (name: string) => name.toLowerCase().match(/\.(\w+)$/)?.[1] ?? '';
export const checkName = (kind: Kind, name: string) => { if (!EXT[kind].includes(extOf(name))) throw new AppError(`bad_${kind}`); };
export const pathOf = (file: string) => resolve(config.filesDir, file);
export const dropFile = (file: string | null) => (file ? rm(pathOf(file), { force: true }).catch(() => {}) : Promise.resolve());

/** Kengaytmasi to'g'ri bo'lib, ichi boshqa narsa bo'lgan faylni qaytaradi. */
function looksRight(ext: string, b: Buffer) {
  if (ext === 'pdf') return b.subarray(0, 1024).includes('%PDF-');
  if (ext === 'pptx') return b.subarray(0, 4).equals(Buffer.from('PK\x03\x04', 'latin1'));
  if (ext === 'webm') return b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  return ['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(b.subarray(4, 8).toString('latin1'));
}
export async function saveStream(kind: Kind, name: string, src: Readable): Promise<string> {
  checkName(kind, name);
  mkdirSync(config.filesDir, { recursive: true });
  // Disk to'lsa baza ham to'xtaydi: 600 MB har doim zaxirada qoladi.
  const disk = await statfs(config.filesDir);
  if (disk.bavail * disk.bsize < (600 << 20) + LIMIT[kind]) throw new AppError('no_space');
  const ext = extOf(name), file = `${randomBytes(12).toString('hex')}.${ext}`;
  let size = 0;
  try {
    await pipeline(src, new Transform({ transform(c, _e, cb) { size += c.length; cb(size > LIMIT[kind] ? new AppError('too_big') : null, c); } }), createWriteStream(pathOf(file), { flags: 'wx' }));
    const h = await open(pathOf(file)), b = Buffer.alloc(1024);
    try { await h.read(b, 0, 1024, 0); } finally { await h.close(); }
    if (!looksRight(ext, b)) throw new AppError(`bad_${kind}`);
    return file;
  } catch (e) { await dropFile(file); throw e; }
}
