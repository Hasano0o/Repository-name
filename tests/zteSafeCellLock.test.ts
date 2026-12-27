/**
 * التثبيت الآمن على ZTE (٤ ديسمبر) — مفتوح لـ MU5001 بس:
 *  ١. قبل التثبيت (اللقطة) نحفظ الخلية الأصلية.
 *  ٢. الإرجاع: الفك بالفاضي انرفض ← نرجّعه مثبّت على خليته الأصلية (مو 0/0).
 *  ٣. باقي موديلات ZTE: التثبيت موقوف وما ينرسل أي أمر. و5G موقوف حتى على MU5001.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    const m: Map<string, string> = ((globalThis as any).__zteStore ??= new Map<string, string>());
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

const VER: Record<string, string> = {
  mu5001: 'BD_STCMU5001V1.0.2B04',
  mc801a: 'BD_SASTCMC801AV1.0.0B15',
  mc888: 'BD_STCMC888V1.0.0B05',
  mc889: 'BD_XXMC889V1.0.0B01',
  g5c: 'BD_ORDTNG5CV1.0.0B07',
};

/** راوتر محاكى بحالة: القفل يتغيّر بالأوامر، والفك بالفاضي مرفوض (مثل MU5001 الحقيقي) */
type Unlock11 = 'clears' | 'refuse' | 'sticky' | 'hidden';
/** unlock11: وش يسوي الراوتر مع أمر الفك الرسمي 1/1 (hidden = ما يعرض القفل في خاناتنا أصلاً) */
function router(model: 'mu5001' | 'mc801a' | 'mc888' | 'mc889' | 'g5c', unlock11: Unlock11 = 'refuse') {
  const st = { pci: '', ear: '', nr: '' };
  const sets: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    let body = '{}';
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const p = new URLSearchParams(String(init?.body ?? ''));
      const id = p.get('goformId') ?? '?';
      if (id === 'LOGIN') body = '{"result":"0"}';
      else if (id === 'LTE_LOCK_CELL_SET') {
        const pci = p.get('lte_pci_lock') ?? '', ear = p.get('lte_earfcn_lock') ?? '';
        sets.push(`LTE:${pci}/${ear}`);
        if (!pci && !ear) body = '{"result":"failure"}';
        else if (unlock11 === 'hidden') body = '{"result":"success"}';
        else if (pci === '1' && ear === '1') {
          body = unlock11 === 'refuse' ? '{"result":"failure"}' : '{"result":"success"}';
          if (unlock11 === 'clears') { st.pci = ''; st.ear = ''; }
        }
        else { st.pci = pci; st.ear = ear; body = '{"result":"success"}'; }
      } else if (id === 'NR5G_LOCK_CELL_SET') {
        sets.push('NR:' + (p.get('nr5g_cell_lock') ?? ''));
        body = '{"result":"failure"}';
      } else { sets.push(id); body = '{"result":"success"}'; }
    } else {
      const keys = (u.searchParams.get('cmd') ?? '').split(',');
      const v: Record<string, string> = {
        wa_inner_version: VER[model], RD: 'abc', LD: 'LD1', loginfo: 'ok', ppp_status: 'ipv4_connected',
        lte_band_lock: '0xA0080000C5', net_select: 'WL_AND_5G', nr5g_nsa_band_lock: '78', nr5g_band_lock: '78',
        lte_pci_lock: st.pci, lte_earfcn_lock: st.ear, nr5g_cell_lock: st.nr,
        // الخلية اللي متصل عليها الحين: PCI بالهكس (الراوتر يعطيه كذا) = 120
        network_type: 'LTE', lte_pci: '78', wan_active_channel: '1850', lte_rsrp: '-95', modem_main_state: 'modem_init_complete',
      };
      const o: Record<string, string> = {};
      for (const k of keys) o[k] = v[k] ?? '';
      body = JSON.stringify(o);
    }
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => body } as any;
  };
  return { st, sets };
}

function drv() {
  const { ZteDriver, _resetZteHomeCells } = require('../src/drivers/zte/index');
  _resetZteHomeCells();
  const d = new ZteDriver();
  (d as any).host = '192.168.0.1';
  (d as any).password = 'x';
  (d as any).loggedIn = true;
  (d as any).boots = 0;
  (d as any).rebootAndWait = async () => { (d as any).boots++; };
  return d;
}

test('MU5001: التثبيت الآمن مفتوح بعد ما يتعرّف الموديل، و MC889 باقي موقوف', async () => {
  router('mu5001');
  const a = drv();
  await a.rawFields(['loginfo']);
  assert.equal(a.cellLockRisk, undefined);
  router('mc889');
  const b = drv();
  await b.rawFields(['loginfo']);
  assert.ok(b.cellLockRisk && /موقوف/.test(b.cellLockRisk));
});

test('MU5001: اللقطة تحفظ الخلية الأصلية، والإرجاع لما ينرفض الفك يرجّعه عليها', async () => {
  const r = router('mu5001');
  const d = drv();
  const snap = await d.readLockState();
  assert.equal(snap.data._home_pci, '120');
  assert.equal(snap.data._home_earfcn, '1850');
  // ثبّتناه على خلية ما تمسك
  r.st.pci = '300'; r.st.ear = '3000';
  r.sets.length = 0;
  await d.restoreLockState(snap);
  const lte = r.sets.filter(s => s.startsWith('LTE'));
  // الفك الرسمي أول (act يعيده بعد الدخول)، وآخر شي الخلية الأصلية — بدون أي صفر
  assert.ok(lte.length >= 2 && lte.slice(0, -1).every(s => s === 'LTE:1/1'), lte.join(' '));
  assert.equal(lte[lte.length - 1], 'LTE:120/1850');
  assert.ok(!r.sets.some(s => /:0\/0$|0,0,0,0/.test(s)));
  assert.equal(r.st.pci, '120');
});

test('MU5001: زر الفك المرفوض يرجّعه على خليته الأصلية', async () => {
  const r = router('mu5001');
  const d = drv();
  await d.readLockState();
  r.st.pci = '300'; r.st.ear = '3000';
  r.sets.length = 0;
  await d.unlockCell('LTE');
  const lte = r.sets.filter(s => s.startsWith('LTE'));
  // الفك الرسمي أول (act يعيده بعد الدخول)، وآخر شي الخلية الأصلية — بدون أي صفر
  assert.ok(lte.length >= 2 && lte.slice(0, -1).every(s => s === 'LTE:1/1'), lte.join(' '));
  assert.equal(lte[lte.length - 1], 'LTE:120/1850');
});

test('MU5001: تثبيت 5G موقوف بدون أي أمر', async () => {
  const r = router('mu5001');
  const d = drv();
  await assert.rejects(d.lockCell({ tech: 'NR', pci: '5', arfcn: '627264', band: 78 }), (e: any) => e.noChange === true);
  assert.ok(!r.sets.some(s => s.startsWith('NR')));
});

test('MC889: التثبيت موقوف وما ينرسل أي أمر', async () => {
  const r = router('mc889');
  const d = drv();
  await assert.rejects(d.lockCell({ tech: 'LTE', pci: '120', arfcn: '1850' }), (e: any) => e.noChange === true);
  assert.ok(!r.sets.some(s => s.startsWith('LTE')));
});

// ═══ G5C Ooredoo: نفس الطريقة، بس مقفولة لين العضو يشغّل التجربة (١٩ ديسمبر) ═══
const cells = (r: { sets: string[] }) => r.sets.filter(s => s.startsWith('LTE'));
const target = { tech: 'LTE' as const, band: 3, arfcn: '1850', pci: '120' };

test('G5C Ooredoo: مقفول افتراضياً بدون أي أمر، والمفتاح يطلع في المزايا التجريبية له بس', async () => {
  const r = router('g5c');
  const d = drv();
  await assert.rejects(d.lockCell(target), /لسا تجربة/);
  assert.equal(cells(r).length, 0);
  const it = (await d.getLabs()).find((x: any) => x.id === 'cell-trial');
  assert.equal(it.value, '0');
  assert.match(it.confirm, /ضبط مصنع/);
  router('mc889');
  assert.ok(!(await drv().getLabs()).some((x: any) => x.id === 'cell-trial'));
});

test('G5C Ooredoo: بعد التشغيل ← بدون خلية محفوظة ما يثبّت، وبعد اللقطة يثبّت', async () => {
  const r = router('g5c');
  const d = drv();
  await d.runLab('cell-trial', '1');
  assert.equal(d.cellLockRisk, undefined);
  await assert.rejects(d.lockCell(target), /ما ثبّتنا شي/);
  assert.equal(cells(r).length, 0);
  await d.readLockState();
  await d.lockCell(target);
  assert.deepEqual(cells(r), ['LTE:120/1850']);
  // الراوتر مو ماسك 5G ← ما فيه خلية نرجع لها
  await assert.rejects(d.lockCell({ ...target, tech: 'NR', band: 78 }), /خلية 5G/);
  assert.ok(!r.sets.some(s => s.startsWith('NR')));
});

test('G5C Ooredoo: التطبيق انقفل والراوتر مثبّت ← الفك المرفوض يرجّعه على الخلية المحفوظة، وما تنقفل التجربة وهو مثبّت', async () => {
  const r = router('g5c');
  const a = drv();
  await a.runLab('cell-trial', '1');
  await a.readLockState();
  r.st.pci = '300'; r.st.ear = '3000'; r.sets.length = 0;
  const d = drv(); // تشغيل جديد: الذاكرة فاضية
  await assert.rejects(d.runLab('cell-trial', '0'), /فك التثبيت أول/);
  await d.unlockCell('LTE');
  const l = cells(r);
  assert.equal(l[l.length - 1], 'LTE:120/1850');
  assert.ok(!l.some(s => s === 'LTE:0/0'));
});

test('G5C Ooredoo: خلية 5G — PCI فوق ٥٠٣ ينكتب صح، والفك المرفوض يرجّعه على خليته، و MU5001 باقي موقوف', async () => {
  const r = router('g5c');
  const base = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const v = new URLSearchParams(String(init?.body ?? ''));
      if (v.get('goformId') === 'NR5G_LOCK_CELL_SET') {
        const x = v.get('nr5g_cell_lock') ?? '';
        r.sets.push('NR:' + x);
        if (x) r.st.nr = x;
        return { ok: true, status: 200, headers: { get: () => null }, text: async () => `{"result":"${x ? 'success' : 'failure'}"}` } as any;
      }
      return base(url, init);
    }
    const o = JSON.parse(await (await base(url, init)).text());
    const nr: Record<string, string> = { Z5g_rsrp: '-80', nr5g_action_band: 'n78', nr5g_pci: '372', nr5g_action_channel: '640000' };
    for (const k of Object.keys(nr)) if (k in o) o[k] = nr[k];
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(o) } as any;
  };
  const d = drv();
  await d.runLab('cell-trial', '1');
  await d.readLockState();
  // PCI هكس 372 = 882
  await d.lockCell({ tech: 'NR', band: 78, arfcn: '640000', pci: '882' });
  assert.equal(r.sets.filter(s => s.startsWith('NR')).pop(), 'NR:882,640000,78,30');
  r.st.nr = '10,650000,78,30'; r.sets.length = 0;
  await d.unlockCell('NR');
  assert.equal(r.sets.filter(s => s.startsWith('NR')).pop(), 'NR:882,640000,78,30');
  assert.ok(!r.sets.some(s => /0,0,0,0/.test(s)));
});

test('تجربة أمر الفك: مخفية بدون مفتاح المطوّر، وما تشتغل لغير MU5001، وما ترسل شي', async () => {
  const { devLab, UNLOCK_TEST_ID } = require('../src/utils/devLab');
  const has = async (d: any) => (await d.getLabs()).some((x: any) => x.id === UNLOCK_TEST_ID);
  try {
    let r = router('mu5001');
    let d = drv();
    assert.equal(await has(d), false);
    await assert.rejects(d.runLab(UNLOCK_TEST_ID), (e: any) => e.noChange === true);
    devLab.zteDns = true;
    assert.equal(await has(d), true);
    assert.ok(!r.sets.some(s => s.startsWith('LTE')));
    r = router('mc801a');
    d = drv();
    assert.equal(await has(d), false);
    await assert.rejects(d.runLab(UNLOCK_TEST_ID), (e: any) => e.noChange === true);
    assert.ok(!r.sets.some(s => s.startsWith('LTE')));
  } finally { devLab.zteDns = false; }
});

// ═══ الفك الرسمي 1/1 (٢٧ ديسمبر) ═══
const events = () => {
  const { setCellReporter } = require('../src/drivers/zte/cellLog');
  const ev: any[] = [];
  setCellReporter((e: any) => ev.push(e));
  return ev;
};

test('MU5001: الفك الرسمي يفضّي القفل ويعيد التشغيل مرة، وينكتب في السجل', async () => {
  const ev = events();
  const r = router('mu5001', 'clears');
  const d = drv();
  r.st.pci = '426'; r.st.ear = '1300';
  await d.unlockCell('LTE');
  assert.deepEqual(cells(r), ['LTE:1/1']);
  assert.equal(r.st.pci, '');
  assert.equal(d.boots, 1);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].op, 'unlock'); assert.equal(ev[0].ok, true); assert.equal(ev[0].model, 'mu5001');
  assert.match(ev[0].fw, /MU5001V1.0.2B04/); assert.match(ev[0].trace, /426\/1300/);
});

test('MU5001: إرجاع اللقطة يفك بالأمر الرسمي بدل ما يثبّته على خليته', async () => {
  const r = router('mu5001', 'clears');
  const d = drv();
  const snap = await d.readLockState();
  r.st.pci = '300'; r.st.ear = '3000';
  await d.restoreLockState(snap);
  assert.deepEqual(cells(r), ['LTE:1/1']);
  assert.equal(d.boots, 1);
});

for (const m of ['mc801a', 'mc888'] as const) {
  test(`${m}: مقفول لين العضو يفتحه، وبعدها يثبّت ويفك بالأمر الرسمي`, async () => {
    const ev = events();
    const r = router(m, 'clears');
    const d = drv();
    await assert.rejects(d.lockCell(target), /لسا تجربة/);
    assert.equal(cells(r).length, 0);
    assert.equal(ev.length, 0);
    await d.runLab('cell-trial', '1');
    await d.readLockState();
    await d.lockCell(target);
    await d.unlockCell('LTE');
    assert.deepEqual(cells(r), ['LTE:120/1850', 'LTE:1/1']);
    assert.deepEqual(ev.map(e => `${e.op}:${e.stage}`), ['lock:ok', 'unlock:ok']);
    await d.runLab('cell-trial', '0');
  });
}

test('MC801A: قبل 1/1 وما انفك ← ما نقول تم، نرجّعه على خليته، والتقرير يقول وين وقف', async () => {
  const ev = events();
  const r = router('mc801a', 'sticky');
  const d = drv();
  await d.runLab('cell-trial', '1');
  await d.readLockState();
  r.st.pci = '300'; r.st.ear = '3000'; r.sets.length = 0;
  await d.unlockCell('LTE');
  assert.equal(cells(r).pop(), 'LTE:120/1850');
  assert.equal(ev[0].ok, false); assert.equal(ev[0].stage, 'home');
  assert.match(ev[0].trace, /يقرا 300\/3000/);
});

test('MC888 بنسخة ما تعرض القفل: نلغيه ونقول للعضو، وما نتركه مثبّت بالعمى', async () => {
  const ev = events();
  const r = router('mc888', 'hidden');
  const d = drv();
  await d.runLab('cell-trial', '1');
  await d.readLockState();
  await assert.rejects(d.lockCell(target), /فلغيناه/);
  assert.deepEqual(cells(r), ['LTE:120/1850', 'LTE:1/1']);
  assert.equal(ev[0].stage, 'readback');
});

test('«فك الكل»: 4G رفض الفك و5G نظيف ← خطأ صريح وتقرير، مو «تم»', async () => {
  const ev = events();
  const r = router('mu5001', 'refuse');
  const d = drv();
  r.st.pci = '426'; r.st.ear = '1300';   // بدون خلية أصلية محفوظة
  await assert.rejects(d.unlockCell());
  assert.equal(r.st.pci, '426');
  assert.equal(ev[0].stage, 'refused'); assert.equal(ev[0].ok, false);
});
