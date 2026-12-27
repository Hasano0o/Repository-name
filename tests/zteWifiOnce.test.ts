/** تغيير الواي فاي في ZTE: «failure» مع إنه منطبّق ← ما نعيد الأمر (تقرير control-1226-231550) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: any;
const { zteSetGuest, zteSetWifiNames } = require('../src/drivers/zte/extras');

const real = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: any, _ms?: number, ...a: any[]) => real(f, 0, ...a);

function router(o: { reply: string; applyOnce: boolean; drop?: boolean }) {
  const aps: any[] = [0, 1].flatMap(c => [0, 1].map(i => ({ ChipIndex: String(c), AccessPointIndex: String(i), AccessPointSwitchStatus: i ? '0' : '1', SSID: `n${c}${i}`, AuthMode: 'WPA2PSK', Password: btoa('oldpass12') })));
  const sent: string[] = []; let gone = false;
  const io = {
    get: async () => ({}),
    getRaw: async () => { if (gone) throw new Error('تعذر الاتصال بالراوتر (GET x)'); return { ResponseList: aps.map(a => ({ ...a })) }; },
    act: async (b: any, opt?: any) => {
      if (gone) throw new Error('تعذر الاتصال بالراوتر (POST x)');
      sent.push(opt?.once ? 'once' : 'full');
      if (o.applyOnce || !opt?.once) {
        const a = aps.find(x => x.ChipIndex === b.ChipIndex && x.AccessPointIndex === b.AccessPointIndex);
        a.AccessPointSwitchStatus = b.AccessPointSwitchStatus; if (b.SSID) a.SSID = b.SSID; if (b.Password) a.Password = b.Password;
      }
      if (o.drop) { gone = true; throw new Error('تعذر الاتصال بالراوتر (POST x)'); }
      return JSON.stringify({ result: opt?.once ? o.reply : 'success' });
    },
  };
  return { io, sent, aps };
}

test('الضيوف: الرد failure والتغيير منطبّق ← أمر واحد بدون خطأ', async () => {
  const r = router({ reply: 'failure', applyOnce: true });
  await zteSetGuest(r.io, true, 4);
  assert.deepEqual(r.sent, ['once']);
  assert.equal(r.aps[1].AccessPointSwitchStatus, '1');
});
test('الضيوف: الجوال انفصل وسط الأمر ← ما يطلع خطأ وما ينعاد', async () => {
  const r = router({ reply: 'failure', applyOnce: true, drop: true });
  await zteSetGuest(r.io, true, 4);
  assert.deepEqual(r.sent, ['once']);
});
test('الضيوف: رفض حقيقي (توقيع غلط) ← يكمل الطريق الكامل', async () => {
  const r = router({ reply: 'failure', applyOnce: false });
  await zteSetGuest(r.io, true, 4);
  assert.deepEqual(r.sent, ['once', 'full']);
});
test('اسم الواي فاي: failure ومنطبّق ← مرة لكل شريحة', async () => {
  const r = router({ reply: 'failure', applyOnce: true });
  await zteSetWifiNames(r.io, [{ index: '0', name: 'A' }, { index: '1', name: 'B' }], 'newpass12');
  assert.deepEqual(r.sent, ['once', 'once']);
});
test('كلمة المرور بس: ما انطبقت ← نعيد بالطريق الكامل', async () => {
  const r = router({ reply: 'failure', applyOnce: false });
  await zteSetWifiNames(r.io, [{ index: '0', name: 'n00' }], 'newpass12');
  assert.deepEqual(r.sent, ['once', 'full']);
  assert.equal(r.aps[0].Password, btoa('newpass12'));
});
