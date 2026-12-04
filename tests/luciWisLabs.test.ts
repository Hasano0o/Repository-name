/**
 * WIS — كل ميزات صفحاته (AUTH ٣ ديسمبر): الحقول والروابط من كود admin/lte/network · admin/network/network · admin/tools · admin/lte/apn.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wisCfgPath, wisLeases, wisRate, wisWdg, wisWdgPath, pingSummary, pageJson, wisLabItems } from '../src/drivers/luci/wisLabs';
import { LuciDriver } from '../src/drivers/luci';

(globalThis as any).__DEV__ = false;
declare const require: any;
declare const process: any;
const fs = require('fs');
const path = require('path');
const STATUS = fs.readFileSync(path.join(process.cwd(), 'tests/fixtures/luci/wis-status.html'), 'utf8').replace(/STOKSTOKSTOKSTOKSTOKSTOKSTOKSTOK/g, 'a1b2c3d4e5f60718');
const LOGIN = '<html><body><form method="post"><input name="luci_username"/><input type="password" name="luci_password"/></form></body></html>';
// راوتر حسن (AUTH ٣ ديسمبر)
const CFG = { '.name': 'lte0', ippt: '1', enable: '1', net_monitor: '0', net_band: ['1'], net_5g_band: ['77'], nat_type: '0', slot: '1', net_mode: 'Auto', switch_card: '0' };

test('network_config_save: كل الحقول الحالية + التغيير بس (ippt يبقى Bridge)', () => {
  const p = wisCfgPath('/R', CFG, { nat_type: '2' });
  assert.equal(p, '/R/admin/lte/network_config_save/0/%7B%22net_mode%22:%22Auto%22,%22enable%22:1,%22net_monitor%22:0,%22slot%22:1,%22nat_type%22:%222%22,%22ippt%22:%221%22,%22switch_card%22:0%7D');
  assert.match(wisCfgPath('/R', CFG, { enable: 0 }), /%22enable%22:0,/);
});

test('الأجهزة من dhcplease_status (st[0]) · السرعة من bandwidth_status', () => {
  const leases = JSON.stringify([[{ hostname: 'iPhone', ipaddr: '192.168.225.60', macaddr: 'aa:bb:cc:dd:ee:ff', expires: 3000 }, { hostname: '*', ipaddr: '192.168.225.61', macaddr: '11:22:33:44:55:66', expires: 10 }, { ipaddr: 'x', macaddr: 'bad' }], []]);
  const d = wisLeases(leases);
  assert.deepEqual(d, [{ mac: 'AA:BB:CC:DD:EE:FF', ip: '192.168.225.60', name: 'iPhone' }, { mac: '11:22:33:44:55:66', ip: '192.168.225.61', name: undefined }]);
  assert.deepEqual(wisLeases('[]'), []);
  const r = wisRate(JSON.stringify([[100, 1000, 1, 500, 1], [102, 5000, 9, 1500, 3]]))!;
  assert.equal(r.down, 2000); assert.equal(r.up, 500);
  assert.equal(wisRate('[[1,2,3,4,5]]'), null);
});

test('حارس النت: القراءة من الصفحة + الحفظ بنفس حقول pingwdg_config_save', () => {
  const page = `<script>var pingwdg_config_list2 = JSON.parse('[{"enabled":"1","ipaddr":"1.1.1.1","delay":"200","period":"30","count":"3","action":"2"}]');</script>`;
  const w = wisWdg(page)!;
  assert.deepEqual(w, { enabled: true, ipaddr: '1.1.1.1', delay: '200', period: '30', count: '3', action: '2' });
  const empty = wisWdg(`var pingwdg_config_list2 = JSON.parse('[]');`)!;
  assert.equal(empty.enabled, false);
  assert.equal(wisWdgPath('', empty, '1'), '/admin/tools/pingwdg_config_save/%7B%22enabled%22:%221%22,%22ipaddr%22:%228.8.8.8%22,%22delay%22:%22300%22,%22period%22:%2260%22,%22count%22:%225%22,%22action%22:%221%22%7D');
  assert.match(wisWdgPath('', w, 'off'), /%22enabled%22:%220%22.*%22action%22:%222%22/);
  assert.equal(wisWdg('<html></html>'), null);
});

test('بنق + APN + القائمة', () => {
  assert.equal(pingSummary('5 packets transmitted, 5 packets received, 0% packet loss\nround-trip min/avg/max = 20.1/25.6/30.2 ms'), 'فقد 0% · متوسط 26 ms');
  const apn = pageJson(`var  _dial_config_list = JSON.parse('[{".name":"AUTO","enable":"1","profile_name":"AUTO"}]');`, '_dial_config_list');
  assert.equal(apn[0].profile_name, 'AUTO');
  const items = wisLabItems({ cfg: CFG, uptime: 347547, wdg: null, lan: { gateway: '192.168.225.1', start_ip: '192.168.225.50', end_ip: '192.168.225.200', dns1: '192.168.225.1', dns2: '8.8.8.8' }, apn });
  const ids = items.map(i => i.id);
  assert.deepEqual(ids, ['wis-data', 'wis-monitor', 'wis-nat', 'wis-mode-info', 'wis-wdg', 'wis-ping', 'wis-lan', 'wis-apn']);
  assert.equal(items.find(i => i.id === 'wis-nat')!.value, '0');
  assert.equal(items.find(i => i.id === 'wis-wdg')!.value, 'off');
  assert.match(items.find(i => i.id === 'wis-mode-info')!.rows![0].value, /Bridge/);
});

test('الدرايفر: WIS بس يعرض الأجهزة/السرعة/المزايا · NAT ينرسل ويتأكد بالقراءة', async () => {
  let cfg: Record<string, unknown> = { ...CFG };
  const sent: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, STATUS, `http://${u.host}/cgi-bin/luci/;stok=a1b2c3d4e5f60718`);
    const p = decodeURIComponent(u.pathname);
    if (p === '/cgi-bin/luci/;stok=a1b2c3d4e5f60718' && u.search === '?status=1') return res(200, JSON.stringify({ uptime: 100, lte_config: cfg, lte_info: { sys_mode: 'NR5G-SA', band: '78', arfcn: '636666', rsrp: '-88' } }));
    if (p.includes('/admin/lte/network_config_save/0/')) {
      sent.push(p);
      cfg = { ...cfg, ...JSON.parse(p.slice(p.indexOf('/0/') + 3)) };
      cfg.nat_type = String(cfg.nat_type);
      return res(200, '{}');
    }
    if (p.endsWith('/admin/network/dhcplease_status')) return res(200, JSON.stringify([[{ hostname: 'pc', ipaddr: '192.168.225.70', macaddr: 'aa:aa:aa:aa:aa:aa' }]]));
    if (p.endsWith('/admin/lte/network')) return res(200, '<html></html>');
    if (p.startsWith('/cgi-bin/luci')) return res(404, 'not found');
    return res(200, LOGIN);
  };
  const realSet = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: any) => realSet(fn, 0);
  try {
    const d = new LuciDriver();
    await d.login('192.168.225.1', 'admin', 'admin');
    assert.ok(d.getDevices && d.getTraffic && d.getLabs && d.runLab);
    assert.equal((await d.getDevices!())[0].name, 'pc');
    assert.equal(await d.runLab!('wis-nat', '2'), 'غيّرنا نوع NAT ✓');
    assert.equal(sent.length, 1);
    assert.match(sent[0], /"ippt":"1"/, 'Bridge يبقى');
  } finally { (globalThis as any).setTimeout = realSet; }
});

test('LuCI غير WIS: ما فيه أجهزة ولا مزايا', async () => {
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, '<html>LuCI</html>', `http://${u.host}/cgi-bin/luci/;stok=a1b2c3d4e5f60718`);
    return res(200, LOGIN);
  };
  const d = new LuciDriver();
  await d.login('192.168.1.1', 'root', 'x');
  assert.equal(d.getDevices, undefined);
  assert.equal(d.getLabs, undefined);
});

test('صفحة كلمة مرور بس (WIS/ماكس سيقنال): الفشل يقول «كلمة صفحته هو» بدون admin/root', async () => {
  const PASS_ONLY = '<html><link href="/luci-static/superos/x.css"><form method="post" action="/cgi-bin/luci"><input type="password" name="luci_password"/></form></html>';
  (globalThis as any).fetch = async (url: string) => ({ ok: false, status: 403, url, headers: { get: () => 'text/html' }, text: async () => PASS_ONLY } as any);
  const d = new LuciDriver();
  await assert.rejects(d.login('192.168.225.1', 'admin', 'Wrong123'), (e: any) => e.code === 'PASS_ONLY' && /http:\/\/192\.168\.225\.1/.test(e.message) && !/root/.test(e.message));
});
