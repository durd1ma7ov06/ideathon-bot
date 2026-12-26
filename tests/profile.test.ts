import test from 'node:test';
import assert from 'node:assert/strict';
import { profileText } from '../server/profile.ts';
test('bot profili matnlari Telegram chegarasiga sig\'adi', () => {
  for (const l of ['uz', 'ru', 'en'] as const) for (const p of ['open', 'review', 'final', 'done'] as const) {
    const x = profileText(l, p, '10.01.2027 23:59');
    assert.ok(x.name.length <= 64 && x.short.length <= 120 && x.about.length <= 512, `${l} ${p}: ${x.short.length} ${x.about.length}`);
  }
});
