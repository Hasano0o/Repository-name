/**
 * LuCI ثيم «superos» (WIS) — صحن 5G خارجي «5G Feedhorn» (192.168.225.1، ملف FULL عضو ٧ نوفمبر):
 * Pro7 كان يطلب admin/status/nr و admin/modem/* ← 404 كلها. صفحتهم الرئيسية: XHR.poll(<root>, {status:1}) ← lte_info.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LuciDriver } from '../src/drivers/luci';
import { isWisPage, wisSignal, wisNeighbours, wisIs5g, wisPageBands, wisModePath, wisCellCfg, qengLte, wisAtReply, wisAtPath, qcaCarriers, wisCarriersFromSignal } from '../src/drivers/luci/wis';

declare const require: any;
declare const process: any;
(globalThis as any).__DEV__ = false;
const fs = require('fs');
const path = require('path');
const STATUS = fs.readFileSync(path.join(process.cwd(), 'tests/fixtures/luci/wis-status.html'), 'utf8').replace(/STOKSTOKSTOKSTOKSTOKSTOKSTOKSTOK/g, 'a1b2c3d4e5f60718');
const LOGIN = '<html><body><form method="post"><input name="luci_username"/><input type="password" name="luci_password"/></form></body></html>';

test('صفحة superos الحقيقية تنعرف (مو Pro7)', () => {
  assert.equal(isWisPage(STATUS), true);
  assert.equal(isWisPage('<html>luci-static/bigtmt/ nr_icons</html>'), false);
});

test('wisSignal: 5G SA و 4G و «255» = ما فيه SINR و «-1» = ما فيه برج', () => {
  const s5 = wisSignal({ sys_mode: 'NR5G-SA', band: '78', arfcn: '636666', rsrp: '-88', rsrq: '-11', sinr: '17', cellid: 'A1B2C3', phys_cellid: '301' });
  assert.equal(s5.network, '5G SA'); assert.equal(s5.nrBand, 'n78'); assert.equal(s5.nrRsrp, -88); assert.equal(s5.nrSinr, 17); assert.equal(s5.nrPci, '301');
  const s4 = wisSignal({ sys_mode: 'LTE', band: 'B3', arfcn: '1300', rsrp: '-97 dBm', rsrq: '-12', sinr: '255', cellid: '-1', phys_cellid: '12' });
  assert.equal(s4.network, '4G'); assert.equal(s4.band, 'B3'); assert.equal(s4.rsrp, -97); assert.equal(s4.sinr, undefined); assert.equal(s4.cellId, undefined);
  assert.equal(wisIs5g({ band: '78', arfcn: '636666' }), true, 'بدون sys_mode: القناة فوق ١٠٠ ألف = 5G');
  assert.deepEqual(wisNeighbours({ neighb_num: '2', neighbour1: '636666,301,-90', neighbour2: '-1,-1' }), [{ arfcn: '636666', pci: '301', rsrp: -90, rsrq: undefined, nr: true }]);
});

test('الدرايفر: بعد الدخول على superos ← الإشارة من <root>?status=1 (مو admin/status/nr)', async () => {
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    asked.push(`${init?.method ?? 'GET'} ${u.pathname}${u.search}`);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, STATUS, `http://${u.host}/cgi-bin/luci/;stok=a1b2c3d4e5f60718`);
    if (u.pathname === '/cgi-bin/luci/;stok=a1b2c3d4e5f60718' && u.search === '?status=1') {
      return res(200, JSON.stringify({ uptime: 100, lte_info: { sys_mode: 'NR5G-SA', band: '78', arfcn: '636666', rsrp: '-88', rsrq: '-11', sinr: '17', cellid: 'A1B2C3', phys_cellid: '301', dial_ip: '10.1.2.3', neighb_num: '1', neighbour1: '636666,302' } }));
    }
    if (u.pathname.startsWith('/cgi-bin/luci')) return res(404, 'not found');
    return res(200, LOGIN);
  };
  const d = new LuciDriver();
  await d.login('192.168.225.1', 'admin', 'admin');
  assert.equal(d.name, 'WIS 5G CPE (OpenWrt)');
  const sig = await d.getSignal();
  assert.equal(sig.nrRsrp, -88);
  assert.ok(!asked.some(a => a.includes('/admin/status/nr')), asked.join(' | '));
  const cells = await d.getCells();
  assert.equal(cells.filter(c => c.kind === 'neighbor').length, 1);
  assert.ok(d.afterLoginPages().some(p => p.endsWith('/admin/lte/network')));
  assert.equal((await d.getNetworkInfo()).connected, true);
});

// ═══ FULL ٧ نوفمبر ٦:١٤ م (RG520N-EB، stc) — القراءة الحقيقية والكتابة من كود admin/lte/network ═══
const REAL = { rsrp: '-59', neighbour3: '500,7,-70,-18,-,-43', rssi: '31', cellid: '56', arfcn: '643296', neighb_num: '3', band: 'LTE BAND 1/NR5G BAND 78', sys_mode: '4G/5G', sinr: '25', phys_cellid: '56', operator: 'stc ksa', neighbour2: '500,212,-72,-18,-,-43', neighbour1: '500,283,-61,-10,-,-29', dial_ip: '10.245.89.29', modem: 'RG520N-EB', rsrq: '-10' };

test('القراءة الحقيقية: «4G/5G» = NSA · القراءة على 5G (القناة NR) · المجاورة 4G بأرقامها', () => {
  const s = wisSignal(REAL);
  assert.equal(s.network, '5G NSA');
  assert.equal(s.nrBand, 'n78'); assert.equal(s.nrRsrp, -59); assert.equal(s.nrSinr, 25); assert.equal(s.nrArfcn, '643296');
  assert.equal(s.rsrp, undefined, 'ما نلصق أرقام 5G على مرساة 4G');
  assert.equal(s.band, 'B1', 'مرساة 4G تطلع بترددها');
  // راوتر حسن (AUTH ٣ ديسمبر، موبايلي): «LTE BAND 1/NR5G BAND 77» · قناة NR
  const h = wisSignal({ rsrp: '-58', cellid: '571', arfcn: '660768', band: 'LTE BAND 1/NR5G BAND 77', sys_mode: '4G/5G', sinr: '27', phys_cellid: '571', rsrq: '-10' });
  assert.equal(h.band, 'B1'); assert.equal(h.nrBand, 'n77'); assert.equal(h.nrRsrp, -58); assert.equal(h.rsrp, undefined);
  // SA: ما فيه 4G
  assert.equal(wisSignal({ sys_mode: 'NR5G-SA', band: '78', arfcn: '636666', rsrp: '-88' }).band, undefined);
  const nb = wisNeighbours(REAL);
  assert.equal(nb.length, 3);
  assert.deepEqual(nb[0], { arfcn: '500', pci: '283', rsrp: -61, rsrq: -10, nr: false });
});

function wisRouter(cfg: Record<string, unknown>) {
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const p = decodeURIComponent(u.pathname);
    asked.push(`${init?.method ?? 'GET'} ${p}${u.search}`);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, STATUS, `http://${u.host}/cgi-bin/luci/;stok=a1b2c3d4e5f60718`);
    const root = '/cgi-bin/luci/;stok=a1b2c3d4e5f60718';
    if (p === root && u.search === '?status=1') return res(200, JSON.stringify({ lte_info: REAL, lte_config: cfg }));
    let m = p.match(/\/admin\/lte\/band_lock_action\/0\/(\[[^\]]*\])\/(\[[^\]]*\])$/);
    if (m) { cfg.net_band = JSON.parse(m[1]); cfg.net_5g_band = JSON.parse(m[2]); return res(200, ''); }
    m = p.match(/\/admin\/lte\/network_config_save\/0\/(\{.*\})$/);
    if (m) { const j = JSON.parse(m[1]); if (typeof j.enable !== 'number' || typeof j.slot !== 'number') return res(400, ''); cfg.net_mode = j.net_mode; return res(200, ''); }
    return res(404, 'not found');
  };
  return asked;
}

const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 1000 ? 1 : ms);

test('WIS الترددات: الإعداد الحالي (B1 · n41/77/78) ← تثبيت B3 مع نفس 5G ← band_lock_action ونتأكد بالقراءة', async () => {
  const cfg: Record<string, unknown> = { slot: 1, enable: '1', net_monitor: '1', nat_type: '0', net_5g_band: ['41', '77', '78'], net_mode: 'Auto', net_band: ['1'] };
  const asked = wisRouter(cfg);
  const d = new LuciDriver();
  await d.login('192.168.225.1', 'admin', 'admin');
  const bc = await d.getBandConfig();
  assert.deepEqual(bc.locked, [1]); assert.deepEqual(bc.nrLocked, [41, 77, 78]); assert.equal(bc.mode, 'Auto');
  const snap = await d.readLockState();
  await d.setBand([3], undefined);
  assert.deepEqual(cfg.net_band, ['3']); assert.deepEqual(cfg.net_5g_band, ['41', '77', '78'], '5G ما تغيّر');
  assert.ok(asked.some(a => a.includes('/admin/lte/band_lock_action/0/["3"]/["41","77","78"]')), asked.join(' | '));
  // «تلقائي» = كل المربعات
  await d.setBand([], []);
  assert.equal((cfg.net_band as string[]).length, 14);
  assert.deepEqual((await d.getBandConfig()).locked, []);
  // الإرجاع للقطة
  await d.restoreLockState(snap);
  assert.deepEqual(cfg.net_band, ['1']); assert.deepEqual(cfg.net_5g_band, ['41', '77', '78']);
});

test('WIS وضع الشبكة: network_config_save بالأرقام كـ int · تردد مو بالقائمة ← noChange بدون إرسال', async () => {
  const cfg: Record<string, unknown> = { slot: 1, enable: '1', net_monitor: '1', nat_type: '0', net_5g_band: ['78'], net_mode: 'Auto', net_band: ['1'] };
  const asked = wisRouter(cfg);
  const d = new LuciDriver();
  await d.login('192.168.225.1', 'admin', 'admin');
  await d.setNetworkMode('4G');
  assert.equal(cfg.net_mode, '4G');
  const n = asked.length;
  await assert.rejects(d.setBand([66], undefined), (e: any) => /B66/.test(e.message));
  assert.ok(!asked.slice(n).some(a => a.includes('band_lock_action')));
  await assert.rejects(d.lockCell({ tech: 'NR', pci: '56', arfcn: '643296', band: 78 } as any), (e: any) => /Lock Community/.test(e.message), 'بدون صفحة admin/lte/network ← ما نثبّت');
});

// ═══ فيرموير ديسمبر (AUTH حسن ٣ ديسمبر ٢٠٢٦، موبايلي، Bridge) — الصفحة admin/lte/network نفسها ═══
const NETPAGE = fs.readFileSync(path.join(process.cwd(), 'tests/fixtures/luci/wis-network-1203.html'), 'utf8');
const netPage = (cell: Record<string, unknown>) => NETPAGE.replace('CELLLOCK', JSON.stringify(cell));

test('صفحة ديسمبر: مربعات الترددات من الصفحة (SLM828 ما ينحسب) · celllock · وضع الشبكة يرسل ippt و switch_card', () => {
  const b = wisPageBands(NETPAGE)!;
  assert.deepEqual(b.lte, [1, 3, 5, 7, 8, 20, 28, 32, 38, 40, 41, 42, 43, 71]);
  assert.deepEqual(b.nr, [1, 3, 5, 7, 8, 20, 28, 38, 40, 41, 71, 75, 76, 77, 78]);
  assert.equal(wisPageBands('<html></html>'), null);
  assert.equal(wisCellCfg(netPage({ enable: '0' }))?.enable, '0');
  const p = decodeURIComponent(wisModePath('/r', { ippt: '1', enable: '1', net_monitor: '0', slot: '1', nat_type: '0', switch_card: '0' }, '4G'));
  const j = JSON.parse(p.slice(p.indexOf('{')));
  assert.deepEqual(j, { net_mode: '4G', enable: 1, net_monitor: 0, slot: 1, nat_type: '0', ippt: '1', switch_card: 0 });
  // الفيرموير القديم بدون ippt ← ما نرسلها
  const old = JSON.parse(decodeURIComponent(wisModePath('/r', { enable: '1', slot: 1 }, 'Auto')).split('/0/')[1]);
  assert.equal('ippt' in old, false); assert.equal('switch_card' in old, false);
});

function wisDec(cfg: Record<string, unknown>, cell: Record<string, unknown>) {
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const p = decodeURIComponent(u.pathname);
    asked.push(`${init?.method ?? 'GET'} ${p}${u.search}`);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, STATUS, `http://${u.host}/cgi-bin/luci/;stok=a1b2c3d4e5f60718`);
    const root = '/cgi-bin/luci/;stok=a1b2c3d4e5f60718';
    const info = { rsrp: '-58', cellid: '571', arfcn: '660768', band: 'LTE BAND 1/NR5G BAND 77', sys_mode: '4G/5G', sinr: '27', phys_cellid: '571', operator: 'mobily', rsrq: '-10', neighb_num: '0' };
    if (p === root && u.search === '?status=1') return res(200, JSON.stringify({ lte_info: info, lte_config: cfg }));
    if (p === root + '/admin/lte/network') return res(200, netPage(cell));
    let m = p.match(/\/admin\/lte\/band_lock_action\/0\/(\[[^\]]*\])\/(\[[^\]]*\])$/);
    if (m) { cfg.net_band = JSON.parse(m[1]); cfg.net_5g_band = JSON.parse(m[2]); return res(200, ''); }
    m = p.match(/\/admin\/lte\/network_config_save\/0\/(\{.*\})$/);
    if (m) { const j = JSON.parse(m[1]); cfg.net_mode = j.net_mode; if (j.ippt === undefined) cfg.ippt = '0'; else cfg.ippt = j.ippt; return res(200, ''); }
    m = p.match(/\/admin\/lte\/lte_dev_celllock\/0\/(\{.*\})$/);
    if (m) { const j = JSON.parse(m[1]); Object.assign(cell, { ...j, enable: String(j.enable) }); return res(200, ''); }
    if (p === root + '/admin/system/reboot' && u.search === '?reboot=1') return res(200, 'rebooting');
    return res(404, 'not found');
  };
  return asked;
}

test('WIS ديسمبر: وضع الشبكة ما يقلب Bridge لـ Router · الترددات من الصفحة · تثبيت خلية 5G وفكّها · الإرجاع · إعادة التشغيل', async () => {
  const cfg: Record<string, unknown> = { ippt: '1', enable: '1', net_monitor: '0', net_band: ['1'], net_5g_band: ['77'], nat_type: '0', slot: '1', net_mode: 'Auto', switch_card: '0' };
  const cell: Record<string, unknown> = { '.name': 'celllock', '.type': 'lte-celllock', enable: '0', '.anonymous': false, '.index': 2 };
  const asked = wisDec(cfg, cell);
  const d = new LuciDriver();
  await d.login('192.168.225.1', 'admin', 'admin');
  assert.equal(typeof d.reboot, 'function');
  const sig = await d.getSignal();
  assert.equal(sig.band, 'B1'); assert.equal(sig.nrBand, 'n77');
  const bc = await d.getBandConfig();
  assert.ok(bc.nrSupported.includes(75) && !bc.nrSupported.includes(79), 'قائمة 5G من صفحة راوترك');
  const snap = await d.readLockState();
  await d.setNetworkMode('4G');
  assert.equal(cfg.net_mode, '4G'); assert.equal(cfg.ippt, '1', 'Bridge باقي');
  // B1+B3+n77 (نفس صورة حسن)
  await d.setBand([1, 3], [77]);
  assert.deepEqual(cfg.net_band, ['1', '3']); assert.deepEqual(cfg.net_5g_band, ['77']);
  // n79 مو في صفحته ← ما نرسل
  await assert.rejects(d.setBand('keep', [79]), (e: any) => /n79/.test(e.message));
  // تثبيت خلية 5G (n77 · SCS 30)
  await d.lockCell({ tech: 'NR', pci: '571', arfcn: '660768', band: 77 });
  assert.deepEqual((await d.getCellLocks()), [{ tech: 'NR', pci: '571', arfcn: '660768', band: 77 }]);
  assert.ok(asked.some(a => a.includes('/admin/lte/lte_dev_celllock/0/{"enable":1,"rat":"5g","lock_type":"1","arfcn":"660768","pci":"571","scs":"30","band":"77"}')), asked.join(' | '));
  // PCI صفر ← noChange بدون إرسال
  const n = asked.length;
  await assert.rejects(d.lockCell({ tech: 'LTE', pci: '0', arfcn: '300' }));
  assert.ok(!asked.slice(n).some(a => a.includes('lte_dev_celllock')));
  // الإرجاع: يفك الخلية ويرجّع الترددات والوضع
  await d.restoreLockState(snap);
  assert.equal(cell.enable, '0'); assert.deepEqual(cfg.net_band, ['1']); assert.deepEqual(cfg.net_5g_band, ['77']); assert.equal(cfg.net_mode, 'Auto'); assert.equal(cfg.ippt, '1');
  await d.reboot!();
  assert.ok(asked.some(a => a.endsWith('/admin/system/reboot?reboot=1')));
});

test('LuCI مو WIS ← ما فيه reboot', async () => {
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, '<html>luci-static/bigtmt/</html>', `http://${u.host}/cgi-bin/luci/;stok=a1b2c3d4e5f60718`);
    return res(200, LOGIN);
  };
  const d = new LuciDriver();
  await d.login('192.168.1.1', 'admin', 'admin');
  assert.equal(d.reboot, undefined);
});

// ═══ ٤ ديسمبر (حسن): بطاقة B1 «ما فيه قراءة» — lte_info فيه 5G بس ← AT+QENG="servingcell" من صفحة AT Command ═══
const QENG_NSA = '+QENG: "servingcell","NOCONN"\r\n+QENG: "LTE","FDD",420,03,1A2B30,300,300,1,5,5,6A1C,-71,-9,-44,18,15,0,-\r\n+QENG: "NR5G-NSA",420,03,571,-58,27,-10,660768,77,12,1\r\n\r\nOK';

test('QENG: سطر LTE (NSA و LTE بس) + SINR بالوحدتين + رد القراءة', () => {
  const q = qengLte(QENG_NSA)!;
  assert.equal(q.rsrp, -71); assert.equal(q.rsrq, -9); assert.equal(q.sinr, 18);
  assert.equal(q.pci, '300'); assert.equal(q.earfcn, '300'); assert.equal(q.band, 'B1'); assert.equal(q.cellId, String(0x1A2B30));
  const only = qengLte('+QENG: "servingcell","NOCONN","LTE","FDD",420,03,1A2B30,77,300,1,5,5,6A1C,-95,-12,-60,140,10,0,-\r\nOK')!;
  assert.equal(only.pci, '77'); assert.equal(only.rsrp, -95); assert.equal(only.sinr, 8, '140 بوحدة ١/٥ ← 8 dB');
  assert.equal(qengLte('+QENG: "servingcell","NOCONN"\r\n+QENG: "NR5G-SA",420,03\r\nOK'), null);
  assert.equal(wisAtReply(JSON.stringify(QENG_NSA)), QENG_NSA);
  assert.equal(wisAtReply('""'), '');
  assert.equal(wisAtPath('/cgi-bin/luci/;stok=x', 'AT+QENG="servingcell"'), '/cgi-bin/luci/;stok=x/admin/lte/lte_dev_at_command?command=AT%2BQENG%3D%22servingcell%22');
});

test('الدرايفر: NSA ← أرقام B1 من QENG، ومرة وحدة لين ٣٠ث', async () => {
  let atSent = 0;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, finalUrl = url) => ({ ok: status < 400, status, url: finalUrl, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, STATUS, `http://${u.host}/cgi-bin/luci/;stok=a1b2c3d4e5f60718`);
    if (u.pathname === '/cgi-bin/luci/;stok=a1b2c3d4e5f60718' && u.search === '?status=1') {
      return res(200, JSON.stringify({ lte_info: { rsrp: '-58', cellid: '571', arfcn: '660768', band: 'LTE BAND 1/NR5G BAND 77', sys_mode: '4G/5G', sinr: '27', phys_cellid: '571', rsrq: '-10', dial_ip: '10.1.1.1' } }));
    }
    if (u.pathname.endsWith('/admin/lte/lte_dev_at_command')) { atSent++; assert.equal(u.searchParams.get('command'), 'AT+QENG="servingcell"'); return res(200, '"OK"'); }
    if (u.pathname.endsWith('/admin/lte/lte_dev_read_at_command')) return res(200, JSON.stringify(QENG_NSA));
    if (u.pathname.startsWith('/cgi-bin/luci')) return res(404, 'not found');
    return res(200, LOGIN);
  };
  const realSet = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: any) => realSet(fn, 0);
  try {
    const d = new LuciDriver();
    await d.login('192.168.225.1', 'admin', 'admin');
    const sig = await d.getSignal();
    assert.equal(sig.band, 'B1'); assert.equal(sig.rsrp, -71); assert.equal(sig.sinr, 18); assert.equal(sig.pci, '300');
    assert.equal(sig.nrRsrp, -58); assert.equal(sig.nrBand, 'n77');
    await d.getSignal();
    assert.equal(atSent, 1, 'الكاش ٣٠ث');
  } finally { (globalThis as any).setTimeout = realSet; }
});

const QCA = '+QCAINFO: "PCC",300,100,"LTE BAND 1",1,300,-71,-9,-45,18\r\n+QCAINFO: "SCC",1300,75,"LTE BAND 3",1,77,-80,-11,-50,140,0,-,-\r\n+QCAINFO: "SCC",660768,12,"NR5G BAND 77",1,571,-58,-10,-30,27\r\n\r\nOK';

test('qcaCarriers: أساسي B1 + ثانوي B3 + n77 (SINR بوحدة ١/٥ تتحوّل)', () => {
  const l = qcaCarriers(QCA);
  assert.equal(l.length, 3);
  assert.deepEqual([l[0].tech, l[0].band, l[0].role, l[0].pci, l[0].rsrp, l[0].sinr], ['LTE', 1, 'PCC', '300', -71, 18]);
  assert.deepEqual([l[1].band, l[1].role, l[1].sinr], [3, 'SCC', 8]);
  assert.deepEqual([l[2].tech, l[2].band, l[2].role, l[2].pci, l[2].rsrp], ['NR', 77, 'SCC', '571', -58]);
  assert.deepEqual(qcaCarriers('+QCAINFO: "SCC",660768,12,"NR5G BAND 78",571\r\nOK').map(c => [c.band, c.pci, c.rsrp]), [[78, undefined, undefined]]);
  assert.deepEqual(qcaCarriers('ERROR'), []);
});

test('wisCarriersFromSignal: NSA = أساسي 4G + 5G ثانوي · SA = 5G أساسي', () => {
  assert.deepEqual(wisCarriersFromSignal({ band: 'B1', nrBand: 'n77' }).map(c => [c.tech, c.band, c.role]), [['LTE', 1, 'PCC'], ['NR', 77, 'SCC']]);
  assert.deepEqual(wisCarriersFromSignal({ nrBand: 'n78' }).map(c => [c.tech, c.band, c.role]), [['NR', 78, 'PCC']]);
});

test('WIS getCarriers: AT+QCAINFO بعد QENG (واحد ورا الثاني) · ما يرد ← من الإشارة', async () => {
  const sent: string[] = [];
  let last = '';
  let qcaOk = true;
  const res = (status: number, body: string) => ({ ok: status < 400, status, url: '', headers: { get: () => null }, text: async () => body } as any);
  (globalThis as any).fetch = async (url: string) => {
    const u = new URL(url);
    if (u.pathname === '/' || u.pathname === '/cgi-bin/luci' || u.pathname === '/cgi-bin/luci/') return res(200, STATUS);
    if (u.pathname === '/cgi-bin/luci/;stok=a1b2c3d4e5f60718' && u.search === '?status=1') {
      return res(200, JSON.stringify({ lte_info: { rsrp: '-58', cellid: '571', arfcn: '660768', band: 'LTE BAND 1/NR5G BAND 77', sys_mode: '4G/5G', sinr: '27', phys_cellid: '571', rsrq: '-10', dial_ip: '10.1.1.1' } }));
    }
    if (u.pathname.endsWith('/admin/lte/lte_dev_at_command')) { last = u.searchParams.get('command')!; sent.push(last); return res(200, '"OK"'); }
    if (u.pathname.endsWith('/admin/lte/lte_dev_read_at_command')) {
      if (last === 'AT+QCAINFO') return res(200, JSON.stringify(qcaOk ? QCA : 'ERROR'));
      return res(200, JSON.stringify(QENG_NSA));
    }
    if (u.pathname.startsWith('/cgi-bin/luci')) return res(404, 'not found');
    return res(200, LOGIN);
  };
  const realSet = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: any) => realSet(fn, 0);
  try {
    const d = new LuciDriver();
    await d.login('192.168.225.1', 'admin', 'admin');
    assert.ok(d.getCarriers, 'WIS فيه getCarriers');
    assert.equal(d.settingsKnown, true, 'WIS مدعوم كامل — بدون كرت «ساعدنا نفتح الإعدادات»');
    assert.match(d.noWifi ?? '', /ما فيها واي فاي/, 'WIS أنتينا بدون واي فاي — شاشة القناة تقول وين يروح');
    const [sig, ca] = await Promise.all([d.getSignal(), d.getCarriers!()]);
    assert.equal(sig.rsrp, -71, 'رد QENG ما اختلط');
    assert.deepEqual(ca.map(c => c.band), [1, 3, 77]);
    qcaOk = false;
    const fb = await d.getCarriers!();
    assert.deepEqual(fb.map(c => [c.tech, c.band, c.role]), [['LTE', 1, 'PCC'], ['NR', 77, 'SCC']]);
    assert.equal(sent.filter(x => x === 'AT+QCAINFO').length, 2);
    await d.getCarriers!();
    assert.equal(sent.filter(x => x === 'AT+QCAINFO').length, 2, 'ما يرد ← نوقف نسأله ١٠ دقايق');
  } finally { (globalThis as any).setTimeout = realSet; }
});
