/**
 * سلام OpenWrt — Digitech S1 (١١ ديسمبر ٢٠٢٦): الدخول شغال بس الإشارة كانت فاضية (0/100) لأن الدرايفر يقرأ admin/status/nr (Pro7) وهي 404.
 * الصفحة الصحيحة admin/status/modem?status=1 ← {mode, pwr, name, band, ati, imei, sim, imsi} (من كود صفحتهم).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LuciDriver } from '../src/drivers/luci';
import { salamSignal, salamBands, salamNetwork, salamMask, salamProbeLine } from '../src/drivers/luci/salam';

(globalThis as any).__DEV__ = false;

test('salam: أوضاع الشبكة من act_t', () => {
  assert.equal(salamNetwork('7'), '4G');
  assert.equal(salamNetwork('13'), '5G NSA');
  assert.equal(salamNetwork('11'), '5G SA');
  assert.equal(salamNetwork('4'), '3G');
  assert.equal(salamNetwork(''), undefined);
});

test('salam: صيغ التردد', () => {
  assert.deepEqual(salamBands('LTE BAND 3'), { lte: '3' });
  assert.deepEqual(salamBands('B1 / n78'), { lte: '1', nr: '78' });
  assert.deepEqual(salamBands('NR5G BAND 78', '5G SA'), { nr: '78' });
  assert.deepEqual(salamBands('3', '4G'), { lte: '3' });
  assert.deepEqual(salamBands('-'), {});
});

test('salam: الإشارة', () => {
  assert.deepEqual(salamSignal({ mode: '7', pwr: '-92', band: 'LTE BAND 3' }), { network: '4G', band: 'B3', rsrp: -92 });
  const n = salamSignal({ mode: '13', pwr: '-85 dBm', band: 'B1/n78' });
  assert.equal(n.rsrp, -85); assert.equal(n.nrBand, 'n78'); assert.equal(n.nrActiveFromStatus, true);
  const sa = salamSignal({ mode: '11', pwr: '-101', band: 'n78' });
  assert.equal(sa.nrRsrp, -101); assert.equal(sa.rsrp, undefined);
  // رقم خارج المعقول ما ينعرض
  assert.equal(salamSignal({ mode: '7', pwr: '0' }).rsrp, undefined);
  assert.equal(salamMask({ imei: '861234', imsi: '42001', pwr: '-90' }).imei, '•••');
});

test('salam: الدرايفر يقرأ صفحة Modem Status لما admin/status/nr ترد 404', async () => {
  const stok = 'abcdef0123456789';
  let session = '';
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    const LOGIN = '<html><head><title>Salam - LuCI</title></head><body><input name="luci_username" value="admin"><input type="password" name="luci_password"></body></html>';
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') {
      const b = new URLSearchParams(String(init.body));
      if (b.get('luci_username') === 'admin' && b.get('luci_password') === 'pw') {
        session = stok;
        return res(200, `<html><head><title>Salam - System Status - LuCI</title></head><body><a href="/cgi-bin/luci/;stok=${stok}/admin/status/modem">m</a></body></html>`, `http://${u.host}/cgi-bin/luci/;stok=${stok}/`);
      }
      return res(403, LOGIN);
    }
    if (!session) return res(403, LOGIN);
    if (u.pathname.endsWith('/admin/status/modem') && u.searchParams.get('status') === '1') {
      return res(200, '{"mode":"13","pwr":"-88","name":"SALAM","band":"LTE BAND 3","ati":"x","imei":"86","sim":"READY","imsi":"420"}');
    }
    if (u.pathname.endsWith('/admin/status/lan') && u.searchParams.get('status') === '1') {
      return res(200, '{"portlist":[],"leases":[{"hostname":"iPhone","ipaddr":"192.168.1.20","macaddr":"aa:bb:cc:dd:ee:ff","expires":3000},{"hostname":"","ipaddr":"192.168.1.21","macaddr":"11:22:33:44:55:66","expires":10}]}');
    }
    if (u.pathname.endsWith('/admin/status/wan') && u.searchParams.get('status') === '1') {
      return res(200, '{"ipv4list":[{"ifname":"eth0","ipaddr":"10.0.0.2"},{"ifname":"rmnet_mhi0.1","ipaddr":"100.64.3.9","mask":"255.255.255.252","gw":"100.64.3.10","dns1":"8.8.8.8","dns2":"1.1.1.1"}],"ipv6list":[]}');
    }
    if (u.pathname.endsWith('/admin/status/realtime/bandwidth_status/rmnet_mhi0.1')) return res(200, '[[100,1000,1,500,1],[103,4000,2,800,2]]');
    if (u.pathname.endsWith(`;stok=${stok}`) && u.searchParams.get('status') === '1') return res(200, '{"uptime":3600}');
    if (/admin\/status\/nr|admin\/modem\//.test(u.pathname)) return res(404, 'Not Found');
    return res(200, '<html>ok</html>');
  };
  const d = new LuciDriver();
  await d.login('192.168.1.1', 'admin', 'pw');
  const s = await d.getSignal();
  assert.equal(s.network, '5G NSA');
  assert.equal(s.rsrp, -88);
  assert.equal(s.band, 'B3');
  const n = await d.getNetworkInfo();
  assert.equal(n.operator, 'SALAM');
  assert.equal(n.sim, undefined);
  const dev = await d.getDevices!();
  assert.equal(dev.length, 2);
  assert.equal(dev[0].mac, 'AA:BB:CC:DD:EE:FF');
  assert.equal(dev[0].name, 'iPhone');
  const tr = await d.getTraffic!();
  assert.equal(tr.downBytesPerSec, 1000);
  assert.equal(tr.upBytesPerSec, 100);
  assert.equal(tr.connectedSecs, 3600);
  const det = await d.getDeviceDetails();
  assert.equal(det.wanIp, '100.64.3.9');
  assert.equal(det.dns, '8.8.8.8 · 1.1.1.1');
  assert.equal(det.operator, 'SALAM');
  // ما فيه تثبيت بصفحته ← رسالة واضحة بدون أي طلب لصفحات المودم
  const bc = await d.getBandConfig();
  assert.deepEqual(bc.supported, []);
  await assert.rejects(d.setBand([3]), /ما يسمح بتثبيت/);
  await assert.rejects(d.lockCell({ tech: 'LTE', pci: '1', arfcn: '1' } as any), /ما يسمح بتثبيت/);
  const snap = await d.readLockState();
  await d.restoreLockState(snap);
});

/** صفحة Locator الحقيقية (AUTH ٩ ديسمبر) — نفس الخانات */
const LOCATOR = (stok: string, checked: boolean) => `<html><head><title>Salam - Locator - LuCI</title></head><body>
<form method="post" name="cbi" action="/cgi-bin/luci/;stok=${stok}/admin/network/modem/locator" enctype="multipart/form-data">
<div><input type="hidden" name="cbi.submit" value="1" /><input type="submit" value="Save" class="hidden" /></div>
<div class="cbi-value cbi-value-last" id="cbi-network-modem-celllock"><label class="cbi-value-title" for="cbid.network.modem.celllock">Locator</label>
<div class="cbi-value-field"><input type="hidden" value="1" name="cbi.cbe.network.modem.celllock" />
<input class="cbi-input-checkbox" type="checkbox" id="cbid.network.modem.celllock" name="cbid.network.modem.celllock" value="1"${checked ? ' checked="checked"' : ''} />
</div></div>
<div class="cbi-page-actions"><input class="cbi-button cbi-button-apply" type="submit" name="cbi.apply" value="Save &#38; Apply" /></div></form></body></html>`;

test('salam: تثبيت الخلية من Locator — نفس خانات الصفحة + تأكيد قبل', async () => {
  const stok = '0123456789abcdef';
  let locked = false;
  const posts: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, `<html><head><title>Salam - System Status - LuCI</title></head><body>ok</body></html>`, `http://${u.host}/cgi-bin/luci/;stok=${stok}/`);
    if (u.pathname.endsWith('/admin/network/modem/locator')) {
      if (init?.method === 'POST') { posts.push(String(init.body)); locked = /name="cbid\.network\.modem\.celllock"/.test(String(init.body)); return res(200, LOCATOR(stok, locked)); }
      return res(200, LOCATOR(stok, locked));
    }
    if (/\/admin\/(network\/modem\/band|status\/cellinfo)/.test(u.pathname)) return res(404, 'Not Found');
    return res(200, '<html>ok</html>');
  };
  const d = new LuciDriver();
  await d.login('192.168.1.1', 'admin', 'pw');
  const labs = await d.getLabs!();
  assert.equal(labs[0].id, 'salam-celllock');
  assert.equal(labs[0].value, '0');
  assert.ok(labs[0].confirm);
  const msg = await d.runLab!('salam-celllock', '1');
  assert.match(String(msg), /انرسل/);
  assert.equal(posts.length, 1);
  for (const f of ['cbi.submit', 'cbi.cbe.network.modem.celllock', 'cbid.network.modem.celllock', 'cbi.apply']) assert.ok(posts[0].includes(`name="${f}"`), f);
  // نفس الحالة ← ما نرسل
  assert.match(String(await d.runLab!('salam-celllock', '1')), /أصلاً/);
  assert.equal(posts.length, 1);
  // الفك: المربع ما ينرسل، والباقي ينرسل
  await d.runLab!('salam-celllock', '0');
  assert.equal(posts.length, 2);
  assert.ok(!posts[1].includes('name="cbid.network.modem.celllock"'));
  assert.ok(posts[1].includes('name="cbi.cbe.network.modem.celllock"'));
  // الفحص المخفي: عرض بس (GET)، ويسجّل الموجود والمفقود
  const pr = await d.fetchAuthPage!('/_bandly/salam/probe.txt');
  assert.equal(pr.ok, true);
  assert.match(pr.text, /network\/modem\/band → 404/);
  assert.match(pr.text, /Locator: مربع celllock/);
  assert.equal(posts.length, 2);
});

test('salam: سطر الفحص يطلّع الخانات والخيارات بدون قيم', () => {
  const html = '<title>Salam - Band - LuCI</title><select name="cbid.network.modem.band"><option value="3">B3</option><option value="1">B1</option></select><input type="checkbox" name="cbid.network.modem.lte" value="1"><input type="checkbox" name="cbid.network.modem.lte" value="3"> XHR.poll(5, \'/cgi-bin/luci/;stok=abcdef0123/admin/x\', {})';
  const l = salamProbeLine('network/modem/band', 200, html);
  assert.match(l, /cbid\.network\.modem\.band\(select\)/);
  assert.match(l, /cbid\.network\.modem\.lte\(checkbox×\)/);
  assert.match(l, /3=B3/);
  assert.match(l, /stok=•••/);
  assert.equal(salamProbeLine('x', 404, ''), 'x → 404');
});
