/** NoobWRT — luci-app-5gmodem (٢٦ ديسمبر). الردود هنا مبنية من الخانات اللي تقراها 5gdetail.js/bandsui.js — مو رد حقيقي بعد */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { m5Band, m5Signal, m5Network, m5Carriers, m5Neighbours, m5Temps, m5Antennas, m5Bands, m5Locked, m5CellState, m5CellWritable, m5SetAll, m5Mask } from '../src/drivers/luci/modem5g';
import { LuciDriver } from '../src/drivers/luci';

(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 && ms < 10000 ? 1 : ms);

const ST: Record<string, any> = {
  mode: '5G NSA/LTE-A | B3 + n78', modem: 'Quectel RG520N', operator_name: 'STC', registration: '1', imei: '861234567890123', imsi: '420010000000001', ipaddr: '10.1.2.3',
  rsrp: '-95', rsrq: '-10', rssi: '-65', sinr: '12', pci: '60', earfcn: '1300', pband: 'B3 @20MHz', cid_dec: '109200396', tac_dec: '4501', enbid: '426564', pmimo: '2',
  s1band: 'n78 @100MHz', s1pci: '201', s1earfcn: '636666', s1rsrp: '-88', s1rsrq: '-11', s1sinr: '20', s1state: 'activated',
  s2band: 'B1 @10MHz', s2pci: '61', s2earfcn: '100', s2state: 'deactivated', s3band: '-', s4band: '',
  neighbors: [{ serving: '1', band: '3', pci: '60', earfcn: '1300' }, { band: '3', pci: '77', earfcn: '1300', rsrp: '-101', rsrq: '-14' }, { pci: '-', earfcn: '100' }],
  antports: '0:-95:-10 1:-97:-12:-66 2::', temps: 'modem=45 pa=41.5 xx=9',
};

test('5gmodem: القراءة', () => {
  assert.deepEqual(m5Band('B3 @20MHz'), { nr: false, band: 3, bw: 20 });
  assert.equal(m5Band('-'), null);
  assert.equal(m5Network(ST), '5G NSA');
  const g = m5Signal(ST);
  assert.equal(g.band, 'B3'); assert.equal(g.rsrp, -95); assert.equal(g.nrBand, 'n78'); assert.equal(g.nrRsrp, -88); assert.equal(g.nrArfcn, '636666');
  assert.equal(g.caCount, 2, 'المطفي ما ينحسب'); assert.equal(g.caBandwidthMhz, 120);
  assert.equal(m5Carriers(ST).length, 2);
  assert.deepEqual(m5Neighbours(ST).map(c => c.pci), ['77']);
  assert.deepEqual(m5Temps(ST).map(t => t.c), [45, 41.5]);
  assert.deepEqual(m5Antennas(ST)[0].ports.map(p => p.rsrp), [-95, -97]);
  assert.ok(!/8612345|42001000|10\.1\.2/.test(JSON.stringify(m5Mask(ST))));
});
test('5gmodem: SA و SINR اللي ما انقاس', () => {
  const g = m5Signal({ mode: '5G SA', pband: 'n78 @100MHz', rsrp: '-90', rsrq: '-11', sinr: '0', pci: '5', earfcn: '636666' });
  assert.equal(g.network, '5G SA'); assert.equal(g.nrRsrp, -90); assert.equal(g.rsrp, undefined); assert.equal(g.nrSinr, undefined);
});
test('5gmodem: الترددات والتثبيت', () => {
  assert.equal(m5Bands({}), null);
  const mm = m5Bands({ source: 'mmcli', sup4g: ['eutran-3', 'eutran-28'], cur4g: ['eutran-3'], sup5g: ['ngran-78'], cur5g: ['ngran-78'] })!;
  assert.ok(mm.mm && mm.readonly); assert.deepEqual(mm.lte, [3, 28]); assert.deepEqual(m5Locked(mm.lte, mm.lteOn), [3]);
  assert.deepEqual(m5CellState('cell 1300 60', 'LTE'), { tech: 'LTE', arfcn: '1300', pci: '60', band: 3 });
  assert.equal(m5CellState('off', 'LTE'), null);
  assert.ok(m5CellWritable('off')); assert.ok(!m5CellWritable('off readonly')); assert.ok(!m5CellWritable('off unlockable')); assert.ok(!m5CellWritable('Unsupported')); assert.ok(!m5CellWritable(''));
  assert.deepEqual(m5SetAll([3, 1], []), ['setall', 'lte=1 3', 'nsa=default']);
  assert.deepEqual(m5SetAll(undefined, [78]), ['setall', 'nsa=78']);
});

function router(opts: { deny?: boolean; readonly?: boolean; ignore?: boolean } = {}) {
  const stok = 'abcdef0123456789', execs: string[][] = [];
  const b: any = { supported: [1, 3, 28].map(band => ({ band })), enabled: [1, 3, 28], supported5gnsa: [{ band: 41 }, { band: 78 }], enabled5gnsa: [41, 78],
    modes: [{ id: 'auto', label: 'Auto' }, { id: '4', label: 'LTE only' }], currentmode: 'auto', celllock: 'off', celllock5g: 'off', mode5g: 'sa+nsa', readonly: opts.readonly };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci') return init?.method === 'POST'
      ? res(200, `<title>NoobWRT - Overview - LuCI</title>{"ubuspath":"/ubus/","sessionid":"0123456789abcdef0123456789abcdef"}`, `http://${u.host}/cgi-bin/luci/;stok=${stok}/`)
      : res(403, '<title>NoobWRT - LuCI</title><input name="luci_username" value="root"><input name="luci_password">');
    if (u.pathname === '/ubus') {
      const [, obj, method, p] = JSON.parse(init.body).params;
      const ok = (d: any) => res(200, JSON.stringify({ result: [0, d] }));
      if (obj === 'luci-rpc') return ok({ dhcp_leases: [{ macaddr: 'aa:bb:cc:dd:ee:ff', ipaddr: '192.168.1.5', hostname: 'iPhone' }] });
      if (obj !== 'file' || method !== 'exec') return res(200, '{"result":[4]}');
      if (opts.deny) return res(200, '{"result":[6]}');
      const a: string[] = p.params; execs.push(a);
      const out = (d: any) => ok({ code: 0, stdout: JSON.stringify(d) });
      if (/5gmodem\.sh$/.test(p.command)) return out(ST);
      if (a[0] === 'mgmtjson') return out({ source: 'at', bands: b });
      if (a[0] === 'applyresult') return out({ id: 7, state: 'done', failed: [] });
      if (opts.ignore) return out({ id: 7, state: 'done' });
      if (a[0] === 'setall') {
        for (const x of a.slice(1)) { const [k, v] = x.split('='); const sup = k === 'lte' ? 'supported' : 'supported5gnsa', en = k === 'lte' ? 'enabled' : 'enabled5gnsa'; b[en] = v === 'default' ? b[sup].map((o: any) => o.band) : v.split(' ').map(Number); }
        return out({ id: 7, state: 'pending' });
      }
      if (a[0] === 'setmode') b.currentmode = a[1];
      if (a[0] === 'setcelllock') b.celllock = a.slice(1).join(' ');
      if (a[0] === 'setcelllock5g') b.celllock5g = a.slice(1).join(' ');
      return ok({ code: 0, stdout: '' });
    }
    return res(404, '');
  };
  return { b, writes: () => execs.filter(a => /^set/.test(a[0])) };
}
async function login() { const d = new LuciDriver(); await d.login('192.168.1.1', 'root', 'pw'); return d; }

test('NoobWRT: قراءة + تثبيت + لقطة وإرجاع', async () => {
  const r = router(); const d = await login();
  assert.equal((await d.getSignal()).nrBand, 'n78');
  assert.equal((await d.getNetworkInfo()).operator, 'STC');
  assert.deepEqual((await d.getCells()).map(c => c.pci), ['60', '201', '77']);
  assert.equal((await d.getDevices!())[0].name, 'iPhone');
  assert.equal((await d.getBandConfig()).locked.length, 0);
  const snap = await d.readLockState();
  await d.setBand([3], [78]);
  assert.deepEqual(r.writes(), [['setall', 'lte=3', 'nsa=78']]);
  await d.setBand([3], [78]);
  assert.equal(r.writes().length, 1, 'نفس الوضع ما ينرسل');
  await d.lockCell({ tech: 'NR', pci: '201', arfcn: '636666' });
  await d.lockCell({ tech: 'LTE', pci: '77', arfcn: '1300' });
  assert.equal((await d.getCellLocks()).length, 2);
  await d.setNetworkMode('4');
  await d.restoreLockState(snap);
  assert.deepEqual([r.b.celllock, r.b.celllock5g, r.b.currentmode], ['off', 'off', 'auto']);
  assert.deepEqual([r.b.enabled, r.b.enabled5gnsa], [[1, 3, 28], [41, 78]]);
});
test('NoobWRT: ولا أمر لو قراءة بس أو تردد/وضع مو في القائمة', async () => {
  let r = router({ readonly: true }); let d = await login();
  await assert.rejects(d.setBand([3]), /قراءة بس/);
  r = router(); d = await login();
  await assert.rejects(d.setBand([7]), /B7/);
  await assert.rejects(d.setNetworkMode('99'));
  await assert.rejects(d.lockCell({ tech: 'LTE', pci: '60' }));
  assert.equal(r.writes().length, 0);
});
test('NoobWRT: الراوتر قال تم وما تغيّر ← خطأ مو نجاح', async () => {
  router({ ignore: true }); const d = await login();
  await assert.rejects(d.setBand([3]), /مختلفة/);
});
test('NoobWRT: file.exec مرفوض ← نرجع للسلوك القديم', async () => {
  router({ deny: true }); const d = await login();
  assert.equal(d.getTemps, undefined);
  await d.getSignal();
});
