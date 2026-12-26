// Modullar orasidagi bog'lovchi: bot o'z jo'natuvchilarini "wire" ga ulaydi, qolganlar "hub" orqali yuboradi.
// Tranzaksiya ichida yuborilgan xabar faqat u saqlangandan keyin ketadi.
import { after } from './db.ts';
import type { Tr } from '../shared/texts.ts';

export type Action = { label: string; data: string };
export type Message = (t: Tr, lang: 'uz' | 'ru' | 'en') => { text: string; app?: boolean; actions?: Action[] };
export const wire = {
  notify: (_userId: number, _msg: Message) => {},
  notifyTg: (_tgId: number, _text: string) => {},
  notifyAdmins: (_text: string, _action?: Action) => {},
  adminFile: (_name: string, _data: Buffer, _caption: string) => {},
  sendDoc: (_userId: number, _name: string, _make: () => Promise<Buffer>) => {},
  /** Telegramdagi faylni (file_id) odamga yuboradi. */
  sendFile: (_tgIds: number[], _fileId: string, _kind: 'deck' | 'video', _caption: string) => {},
  botUsername: '',
};
export const hub = {
  notify: (userId: number, msg: Message) => after(() => wire.notify(userId, msg)),
  notifyTg: (tgId: number, text: string) => after(() => wire.notifyTg(tgId, text)),
  notifyAdmins: (text: string, a?: Action) => after(() => wire.notifyAdmins(text, a)),
  sendDoc: (userId: number, name: string, make: () => Promise<Buffer>) => after(() => wire.sendDoc(userId, name, make)),
};
/** Ilovadagi formani hozir to'ldirayotganlar: ular yuborgan raqamga bot chatda savol bilan javob bermaydi. */
const seen = new Map<number, number>();
export const webForm = {
  touch: (uid: number) => { seen.set(uid, Date.now()); if (seen.size > 5000) for (const [k, at] of seen) if (Date.now() - at > 120_000) seen.delete(k); },
  active: (uid: number) => Date.now() - (seen.get(uid) ?? 0) < 120_000,
};
