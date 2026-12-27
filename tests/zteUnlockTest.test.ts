/** تجربة أمر الفك 1/1 (حسن ٢٧ ديسمبر) — راوتر محاكى: القفل يتطبّق بعد إعادة التشغيل */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runUnlockTest } from '../src/drivers/zte/cellUnlockTest';
import { lteCell, nrCell } from '../src/drivers/zte/lockState';

/** sentinel: 1/1 يعني فك · fake: خلية ما لها وجود (بدون خدمة) · sticky: يقرا مفكوك وهو لسا مثبّت */
function sim(kind: 'sentinel' | 'fake' | 'sticky' | 'refuse', o: { lostAfter?: number; bands?: number[]; loginLock?: number; dropsLock?: boolean } = {}) {
  const cells = [{ pci: '426', ear: '1300', band: 3 }, { pci: '77', ear: '500', band: 1 }];
  const st = { nv: '', live: '', bands: o.bands ?? [1, 3, 40], reboots: 0, lockedUntil: 0, t: 0, lost: false, sent: [] as string[] };
  const serving = () => {
    const c = cells.filter(x => st.bands.includes(x.band)).sort((a, b) => b.band - a.band);
    return st.live ? c.find(x => `${x.pci}/${x.ear}` === st.live) : c[0];
  };
  const io = {
    get: async () => { if (st.lost) throw new Error('ما رد'); const [p, e] = st.nv ? st.nv.split('/') : ['', '']; return { lte_pci_lock: p, lte_earfcn_lock: e, lte_band_lock: st.bands.join() }; },
    act: async (b: Record<string, string>) => {
      if (st.lost) throw new Error('ما رد');
      if (b.goformId === 'BAND_SELECT') { st.sent.push('B:' + b.lte_band_mask); st.bands = b.lte_band_mask.split(',').map(Number); return '{"result":"success"}'; }
      const v = `${b.lte_pci_lock}/${b.lte_earfcn_lock}`;
      st.sent.push(v);
      if (v === '1/1' && kind === 'refuse') return '{"result":"failure"}';
      st.nv = v;
      return '{"result":"success"}';
    },
    reboot: async () => {
      st.reboots++; st.t += 60_000;
      if (st.nv === '1/1') { if (kind === 'sentinel') st.live = ''; else if (kind === 'fake') st.live = '1/1'; }
      else st.live = st.nv;
      if (o.lostAfter === st.reboots) st.lost = true;
      if (o.dropsLock) { st.live = ''; st.nv = ''; }
      if (o.loginLock === st.reboots) st.lockedUntil = st.t + 300_000;
    },
    now: async () => { if (st.t < st.lockedUntil) throw new Error('الراوتر قفل تسجيل الدخول مؤقتاً بسبب محاولات كثيرة'); if (st.lost) throw new Error('ما رد'); const c = serving(); return { up: !!c, pci: c?.pci ?? '', earfcn: c?.ear ?? '' }; },
    bandsOf: (m: string) => m.split(',').map(Number), maskOf: (b: number[]) => b.join(),
    bandOfEarfcn: (e: string) => cells.find(c => c.ear === e)?.band,
    allBands: () => [1, 3, 40],
    sleep: async (ms: number) => { st.t += ms; }, clock: () => st.t, log: () => {},
  };
  return { st, io };
}

test('1/1 يفك: نثبت بالانتقال لخلية ثانية، والترددات ترجع', async () => {
  const { st, io } = sim('sentinel');
  const r = await runUnlockTest(io, () => {});
  assert.equal(r.verdict, 'proven');
  assert.deepEqual(st.bands, [1, 3, 40]);
  assert.equal(st.reboots, 2);
  assert.ok(!st.sent.includes('0/0'));
});
test('1/1 يطيّح الخدمة: نرجّعه على خليته الحقيقية بدل ما يعلق', async () => {
  const { st, io } = sim('fake');
  const r = await runUnlockTest(io, () => {});
  assert.equal(r.verdict, 'recovered');
  assert.equal(st.live, '426/1300');
  assert.equal(st.reboots, 3);
});
test('يقرا مفكوك وهو لسا مثبّت: ما نقول نجح، والترددات ترجع', async () => {
  const { st, io } = sim('sticky');
  const r = await runUnlockTest(io, () => {});
  assert.equal(r.verdict, 'still-locked');
  assert.deepEqual(st.bands, [1, 3, 40]);
});
test('رفض الأمر: نوقف بدون إعادة تشغيل ثانية', async () => {
  const { st, io } = sim('refuse');
  assert.equal((await runUnlockTest(io, () => {})).verdict, 'refused');
  assert.equal(st.reboots, 1);
});
test('الجوال ضاع من الراوتر: ما نرسل شي بعدها', async () => {
  const { st, io } = sim('sentinel', { lostAfter: 1 });
  assert.equal((await runUnlockTest(io, () => {})).verdict, 'lost');
  assert.deepEqual(st.sent, ['426/1300']);
});
test('1/1 تنقرا «مو مثبّت»، والخلية الحقيقية تبقى مثبّتة', () => {
  assert.equal(lteCell({ lte_pci_lock: '1', lte_earfcn_lock: '1' }), 'off');
  assert.equal(lteCell({ lte_pci_lock: '1', lte_earfcn_lock: '1300' }), '1/1300');
  assert.equal(nrCell({ nr5g_cell_lock: '1,1,1,1' }), 'off');
  assert.equal(nrCell({ nr5g_cell_lock: '1,627264,78,30' }), '1/627264/78');
});

test('مثبّت على تردد واحد (حالة حسن): نجرّب باقي ترددات الراوتر ونرجّع تردده', async () => {
  const { st, io } = sim('sentinel', { bands: [3] });
  assert.equal((await runUnlockTest(io, () => {})).verdict, 'proven');
  assert.deepEqual(st.bands, [3]);
});
test('الراوتر قافل الدخول بعد إعادة التشغيل: ننتظره وما نقول «ما نوصله»', async () => {
  const { io } = sim('sentinel', { loginLock: 2 });
  assert.equal((await runUnlockTest(io, () => {})).verdict, 'proven');
});
test('القفل ما بقى بعد إعادة التشغيل: ما نقول نجح', async () => {
  const { io } = sim('sentinel', { dropsLock: true });
  assert.equal((await runUnlockTest(io, () => {})).verdict, 'likely');
});

test('النافذة تقول وش ننتظر: إعادة التشغيل · قفل الدخول (مع وقت زيادة) · الإنقاذ', async () => {
  const n: [string, number | undefined][] = [];
  const a = sim('sentinel', { loginLock: 2 });
  assert.equal((await runUnlockTest(a.io, () => {}, (m, x) => n.push([m, x]))).verdict, 'proven');
  assert.ok(n.some(([m]) => /يعيد التشغيل/.test(m)));
  assert.deepEqual(n.filter(([m]) => /قفل الدخول/.test(m)).map(x => x[1]), [300]);
  n.length = 0;
  await runUnlockTest(sim('fake').io, () => {}, (m, x) => n.push([m, x]));
  assert.ok(n.some(([m]) => /خليتك الأصلية/.test(m)));
});
