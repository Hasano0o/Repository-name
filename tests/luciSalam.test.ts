/**
 * سلام OpenWrt — Digitech S1 (١١ ديسمبر ٢٠٢٦): الدخول شغال بس الإشارة كانت فاضية (0/100) لأن الدرايفر يقرأ admin/status/nr (Pro7) وهي 404.
 * الصفحة الصحيحة admin/status/modem?status=1 ← {mode, pwr, name, band, ati, imei, sim, imsi} (من كود صفحتهم).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LuciDriver } from '../src/drivers/luci';
import { salamSignal, salamBands, salamNetwork, salamMask } from '../src/drivers/luci/salam';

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
