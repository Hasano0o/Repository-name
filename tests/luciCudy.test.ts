/**
 * Cudy WR1200 / LT700 (OpenWrt، ثيم light) — دخول مملّح من sysauth.js:
 * luci_password = sha256(sha256(كلمة+salt)+token) + _csrf والحقول المخفية. (ملفات add-error أعضاء ٢٣ و٢٧ نوفمبر)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ncrypto from 'node:crypto';
import { LuciDriver } from '../src/drivers/luci';
import { luciFormInputs, isSaltedLuci, saltedPassword, saltedLoginBody, luciFormAction } from '../src/drivers/luci/cudy';

(globalThis as any).__DEV__ = false;
const sha = (s: string) => (ncrypto as any).createHash('sha256').update(s).digest('hex') as string;

let n = 0;
const page = (salt: string, token: string, err = '') => `<html><head><title>WR1200</title></head><body>
<form class="form-horizontal" role="form" method="post" action="/cgi-bin/luci/">
<div><input type="hidden" name="_csrf" class="form-control" value="csrf${n}"></div>
<div><input type="hidden" name="token" class="form-control" value="${token}"></div>
<div><input type="hidden" name="salt" class="form-control" value="${salt}"></div>
<div><input type="hidden" name="zonename" class="form-control" value=""></div>
<div><input type="hidden" name="timeclock" class="form-control" value=""></div>
<select class="form-control" id="luci_language" name="luci_language"><option value="auto" selected="selected">Auto</option><option value="en">English</option></select>
<input type="hidden" name="luci_username" class="form-control" value="admin">
<input type="hidden" name="luci_password" class="form-control" value="">
<input type="password" id="luci_password2" class="form-control" placeholder="Password" required>
${err}</form><span>Shenzhen Cudy Technology Co., Ltd.</span></body></html>`;

test('cudy: يقرأ حقول الفورم ويعرف إنه مملّح', () => {
  const h = page('S1', 'T1');
  const f = luciFormInputs(h);
  assert.equal(f.salt, 'S1');
  assert.equal(f.token, 'T1');
  assert.equal(f.luci_username, 'admin');
  assert.equal(isSaltedLuci(h), true);
  assert.equal(isSaltedLuci('<form method="post"><input name="luci_username"><input name="luci_password"></form>'), false);
  assert.equal(luciFormAction(h), '/cgi-bin/luci/');
});

test('cudy: الكلمة نفس sysauth.js', () => {
  assert.equal(saltedPassword('pw', 'S', 'T'), sha(sha('pwS') + 'T'));
  assert.equal(saltedPassword('pw', 'S', ''), sha('pwS'));
  assert.equal(saltedPassword('pw', '', 'T'), 'pw');
});

test('cudy: الجسم فيه _csrf والوقت واللغة والكلمة المملّحة', () => {
  const b = new URLSearchParams(saltedLoginBody(page('S', 'T'), 'admin', '12345678', 1_700_000_000_000, 'Asia/Riyadh'));
  assert.equal(b.get('_csrf'), `csrf${n}`);
  assert.equal(b.get('timeclock'), '1700000000');
  assert.equal(b.get('zonename'), 'Asia/Riyadh');
  assert.equal(b.get('luci_language'), 'auto');
  assert.equal(b.get('luci_username'), 'admin');
  assert.equal(b.get('luci_password'), sha(sha('12345678S') + 'T'));
});

test('LuCI + Cudy: الدخول ينجح بالكلمة الصحيحة (صفحة جديدة لكل محاولة)', async () => {
  let salt = '', token = '', session = false;
  const fresh = () => { n++; salt = 'salt' + n; token = 'tok' + n; return page(salt, token); };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string) => ({ ok: status < 400, status, url, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname.startsWith('/cgi-bin/luci') && init?.method === 'POST') {
      const b = new URLSearchParams(String(init.body));
      const ok = b.get('_csrf') === `csrf${n}` && b.get('luci_username') === 'admin'
        && b.get('luci_password') === sha(sha('99999999' + salt) + token);
      if (ok) { session = true; return res(200, '<html><body><a href="/cgi-bin/luci/admin/logout">Logout</a></body></html>'); }
      return res(403, fresh());
    }
    if (u.pathname.startsWith('/cgi-bin/luci')) return session ? res(200, '<html>ok</html>') : res(403, fresh());
    return res(404, '');
  };
  const d = new LuciDriver();
  assert.equal(await d.detect('10.1.1.1'), true);
  assert.equal(d.name, 'WR1200 (OpenWrt)');
  await d.login('10.1.1.1', 'admin', '99999999');
  assert.equal(session, true);
});

test('LuCI + Cudy: كلمة غلط ← رسالة الخطأ', async () => {
  (globalThis as any).fetch = async (url: string) => ({ ok: false, status: 403, url, headers: { get: () => 'text/html' }, text: async () => page('s', 't') } as any);
  await assert.rejects(new LuciDriver().login('10.1.1.1', 'admin', 'wrongpass'), /غلط/);
});

import { luciModernRefs } from '../src/services/routerDump';

test('LuCI الحديث: القائمة JSON ← ملفات الصفحات · require ← ملفات الأدوات (بدون الأساسية)', () => {
  const menu = JSON.stringify({ children: { admin: { children: {
    status: { action: { type: 'firstchild' }, children: { overview: { action: { type: 'template', path: 'admin_status/index' } } } },
    modem: { children: { info: { action: { type: 'view', path: 'qmodem/modem_info' } }, bad: { action: { type: 'view', path: '../../etc/x' } } } },
  } } } });
  assert.deepEqual(luciModernRefs('/cgi-bin/luci/admin/menu', menu), ['/luci-static/resources/view/qmodem/modem_info.js']);
  const js = "'use strict';\n'require view';\n'require rpc';\n'require qmodem.qmodem as qm';\nreturn view.extend({});";
  assert.deepEqual(luciModernRefs('/luci-static/resources/view/qmodem/modem_info.js', js), ['/luci-static/resources/qmodem/qmodem.js']);
  assert.deepEqual(luciModernRefs('/cgi-bin/luci/admin/status', menu), []);
});

test('LuCI: /_bandly/ubus-list.json = JSON-RPC list بـ sessionid الصفحة (قراءة أسماء بس)', async () => {
  const sent: any[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string) => ({ ok: status < 400, status, url, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/ubus' && init?.method === 'POST') { sent.push(JSON.parse(init.body)); return res(200, '{"jsonrpc":"2.0","id":1,"result":{"qmodem":{"info":{}}}}'); }
    if (u.pathname.endsWith('/admin/status/overview')) return res(200, 'L = new LuCI({ "ubuspath": "/ubus/", "sessionid": "0123456789abcdef0123456789abcdef" });');
    return res(404, '');
  };
  const d = new LuciDriver();
  (d as any).host = '192.168.50.1';
  const r = await d.fetchAuthPage('/_bandly/ubus-list.json');
  assert.equal(r.ok, true);
  assert.match(r.text, /qmodem/);
  assert.equal(sent[0].method, 'list');
  assert.equal(sent[0].params[0], '0123456789abcdef0123456789abcdef');
});

import { qmSection, qmEntries, qmSignal, qmNetwork } from '../src/drivers/luci/qmodem';

test('QModem: القسم من uci + قراءة الإشارة NSA (مجموعات LTE / NR5G)', () => {
  assert.equal(qmSection({ cfg01: { '.name': 'cfg01', state: 'disabled' }, rm520: { '.name': 'rm520', at_port: '/dev/ttyUSB2' } }), 'rm520');
  assert.equal(qmSection({}), null);
  const list = qmEntries({ modem_info: [
    { key: 'Network Mode', value: 'NR5G-NSA Mode', type: 'plain_text', class: 'Cell Information' },
    { key: 'Freq band indicator', value: '3', type: 'plain_text', class: 'Cell Information', extra_info: 'LTE' },
    { key: 'Physical Cell ID', value: '283', type: 'plain_text', class: 'Cell Information', extra_info: 'LTE' },
    { key: 'RSRP', value: '-91', type: 'progress_bar', class: 'Cell Information', extra_info: 'LTE' },
    { key: 'SINR', value: '12', type: 'progress_bar', class: 'Cell Information', extra_info: 'LTE' },
    { key: 'Band', value: 'n78', type: 'plain_text', class: 'Cell Information', extra_info: 'NR5G-NSA' },
    { key: 'RSRP', value: '-85', type: 'progress_bar', class: 'Cell Information', extra_info: 'NR5G-NSA' },
    { key: 'IMEI', value: 'x', type: 'warning_message' },
  ] });
  assert.equal(qmNetwork(list), '5G NSA');
  const s = qmSignal(list);
  assert.equal(s.band, 'B3');
  assert.equal(s.pci, '283');
  assert.equal(s.rsrp, -91);
  assert.equal(s.sinr, 12);
  assert.equal(s.nrBand, 'n78');
  assert.equal(s.nrRsrp, -85);
});

test('QModem: 4G بدون تصنيف + قيم غلط تنشال', () => {
  const s = qmSignal(qmEntries({ modem_info: [
    { key: 'Network Mode', value: 'LTE Mode' }, { key: 'RSRP', value: '-95 dBm' }, { key: 'RSRQ', value: '-11' },
    { key: 'SINR', value: '255' }, { key: 'Physical Cell ID', value: '-1' }, { key: 'EARFCN', value: '1300' },
  ] }));
  assert.equal(s.network, '4G');
  assert.equal(s.rsrp, -95);
  assert.equal(s.rsrq, -11);
  assert.equal(s.sinr, undefined);
  assert.equal(s.pci, undefined);
  assert.equal(s.earfcn, '1300');
  assert.equal(s.nrRsrp, undefined);
});

test('LuCI الحديث + QModem: الدخول يكتشف ubus والإشارة تجي من qmodem.cell_info', async () => {
  const calls: string[] = [];
  const SID = '0123456789abcdef0123456789abcdef';
  const page = `<html>L = new LuCI({ "ubuspath": "/ubus/", "sessionid": "${SID}" })</html>`;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string) => ({ ok: status < 400, status, url, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/ubus') {
      const b = JSON.parse(init.body);
      calls.push(`${b.params[1]}.${b.params[2]}`);
      if (b.params[0] !== SID) return res(200, '{"jsonrpc":"2.0","id":1,"result":[6]}');
      if (b.params[1] === 'uci') return res(200, JSON.stringify({ jsonrpc: '2.0', id: 1, result: [0, { values: { m1: { '.name': 'm1', at_port: '/dev/mhi_DUN' } } }] }));
      if (b.params[1] === 'qmodem' && b.params[3].config_section === 'm1') return res(200, JSON.stringify({ jsonrpc: '2.0', id: 1, result: [0, { modem_info: [{ key: 'Network Mode', value: 'LTE Mode' }, { key: 'RSRP', value: '-88' }] }] }));
      return res(200, '{"jsonrpc":"2.0","id":1,"result":[2]}');
    }
    if (u.pathname.startsWith('/cgi-bin/luci') && init?.method === 'POST') return res(200, page);
    if (u.pathname.startsWith('/cgi-bin/luci')) return res(403, '<form><input name="luci_username" value="root"><input name="luci_password"></form>');
    return res(404, '');
  };
  const d = new LuciDriver();
  await d.login('192.168.50.1', 'root', 'pw');
  const s = await d.getSignal();
  assert.equal(s.rsrp, -88);
  assert.equal(s.network, '4G');
  assert.deepEqual(calls.slice(0, 2), ['uci.get', 'qmodem.cell_info']);
});

import { qmNeighbours, bandOfArfcn } from '../src/drivers/luci/qmodem';

test('QModem: الرد الحقيقي (عدي ٢٩ نوفمبر) — بالأسماء الكاملة، الباند من EARFCN، Cell ID/TAC hex', () => {
  const e = (full_name: string, value: string, extra_info?: string) => ({ key: 'x', full_name, value, type: 'plain_text', class: 'Cell Information', extra_info });
  const s = qmSignal(qmEntries({ modem_info: [
    e('Network Mode', 'LTE Mode'), e('Tracking Area Code', 'B01E', 'LTE'), e('Cell ID', '682440C', 'LTE'),
    e('Physical Cell ID', '60', 'LTE'), e('E-UTRA Absolute Radio Frequency Channel Number', '1300', 'LTE'),
    e('DL Bandwidth', '20', 'LTE'), e('Reference Signal Received Power', '-54', 'LTE'),
    e('Reference Signal Received Quality', '-11', 'LTE'), e('Signal to Interference plus Noise Ratio', '17', 'LTE'),
    e('Received Signal Strength Indicator', '-23'), e('Channel Quality Indicator', '11'), e('TX Power', '-140'),
  ] }));
  assert.equal(s.network, '4G');
  assert.equal(s.band, 'B3');
  assert.equal(s.earfcn, '1300');
  assert.equal(s.pci, '60');
  assert.equal(s.cellId, String(0x682440C));
  assert.equal(s.tac, String(0xB01E));
  assert.equal(s.rsrp, -54);
  assert.equal(s.rsrq, -11);
  assert.equal(s.sinr, 17);
  assert.equal(s.rssi, -23);
  assert.equal(s.cqi, 11);
  assert.equal(s.dlBandwidth, '20');
});

test('QModem: المجاورة + الباند من القناة', () => {
  const n = qmNeighbours({ neighborcell: { LTE: [
    { neighbourcell: 'neighbourcell intra', arfcn: '1300', pci: '60', rsrp: '-54', rsrq: '-11' },
    { neighbourcell: 'neighbourcell inter', arfcn: '500', pci: '60', rsrp: '-73', rsrq: '-12' },
  ], NR: [] } });
  assert.equal(n.length, 2);
  assert.equal(n[1].band, 1);
  assert.equal(n[0].intra, true);
  assert.equal(bandOfArfcn('633984', true), 78);
});

import { qmOperator } from '../src/drivers/luci/qmodem';
test('QModem: الشركة من MCC/MNC', () => {
  const l = qmEntries({ modem_info: [{ full_name: 'Mobile Country Code', value: '418' }, { full_name: 'Mobile Network Code', value: '20' }] });
  assert.equal(qmOperator(l), 'Zain IQ');
});

import { qmBands, qmLocked, qmLockArg, qmModes, qmScs } from '../src/drivers/luci/qmodem';
test('QModem الكتابة: قراءة الترددات/الأوضاع (صيغة get_lockband الحقيقية)', () => {
  const b = qmBands({ lockband: {
    LTE: { available_band: [{ band_id: '1' }, { band_id: '3' }, { band_id: '7' }], lock_band: ['1', '3', '7'] },
    NR: { available_band: [{ band_id: '78' }, { band_id: '41' }], lock_band: ['78'] },
  } });
  assert.deepEqual(qmLocked(b.LTE), []);
  assert.deepEqual(qmLocked(b.NR), [78]);
  assert.equal(qmLockArg(b.LTE, [3, 1]), '1,3');
  assert.equal(qmLockArg(b.LTE, []), '1,3,7');
  assert.deepEqual(qmModes(['3G', '4G', '5G']).map(m => m.value), ['3G,4G,5G', '4G,5G', '4G', '5G']);
  assert.equal(qmScs(78), '1');
  assert.equal(qmScs(28), '0');
  assert.equal(qmScs(99), undefined);
});

function qmRouter() {
  const SID = '0123456789abcdef0123456789abcdef';
  const st: any = { LTE: ['1', '3', '7'], NR: ['78', '41'], NR_NSA: ['78', '41'], prefer: { '3G': '1', '4G': '1', '5G': '1' }, cell: null as any };
  const sent: any[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string) => ({ ok: status < 400, status, url, headers: { get: () => 'text/html' }, text: async () => body } as any);
    const ok = (data: unknown) => res(200, JSON.stringify({ jsonrpc: '2.0', id: 1, result: [0, data] }));
    if (u.pathname === '/ubus') {
      const [, obj, m, p] = JSON.parse(init.body).params;
      if (obj === 'uci') return ok({ values: { m1: { '.name': 'm1', at_port: '/dev/mhi_DUN' } } });
      if (obj !== 'qmodem') return res(200, '{"result":[2]}');
      if (m === 'get_lockband') return ok({ lockband: {
        LTE: { available_band: ['1', '3', '7'].map(b => ({ band_id: b })), lock_band: st.LTE },
        NR: { available_band: ['78', '41'].map(b => ({ band_id: b })), lock_band: st.NR },
        NR_NSA: { available_band: ['78', '41'].map(b => ({ band_id: b })), lock_band: st.NR_NSA },
      } });
      if (m === 'get_network_prefer') return ok({ network_prefer: st.prefer });
      if (m === 'get_neighborcell') return ok({ neighborcell: { LTE: [], NR: [], lockcell_status: { LTE: st.cell ? 'locked pci 60' : 'unlock', NR: 'unlock' } } });
      sent.push({ m, p: p.params });
      if (m === 'set_lockband') { st[p.params.band_class] = String(p.params.lock_band).split(','); return ok({}); }
      if (m === 'set_network_prefer') { st.prefer = { '3G': '0', '4G': '0', '5G': '0' }; for (const k of p.params) st.prefer[k] = '1'; return ok({}); }
      if (m === 'set_neighborcell') { st.cell = p.params.pci ? p.params : null; return ok({}); }
      return ok({ modem_info: [] });
    }
    if (u.pathname.startsWith('/cgi-bin/luci') && init?.method === 'POST') return res(200, `L = new LuCI({ "ubuspath": "/ubus/", "sessionid": "${SID}" })`);
    if (u.pathname.startsWith('/cgi-bin/luci')) return res(403, '<form><input name="luci_username" value="root"><input name="luci_password"></form>');
    return res(404, '');
  };
  return { st, sent };
}

test('LuCI + QModem: تثبيت 4G + وضع الشبكة + لقطة وإرجاع', async () => {
  const r = qmRouter();
  const d = new LuciDriver();
  await d.login('192.168.50.1', 'root', 'pw');
  const before = await d.readLockState();
  let c = await d.getBandConfig();
  assert.deepEqual(c.supported, [1, 3, 7]);
  assert.deepEqual(c.locked, []);
  assert.equal(c.mode, '3G,4G,5G');
  await d.setBand([3], undefined);
  assert.deepEqual(r.sent[0], { m: 'set_lockband', p: { band_class: 'LTE', lock_band: '3' } });
  await d.setNetworkMode('4G');
  assert.deepEqual(r.sent[1], { m: 'set_network_prefer', p: ['4G'] });
  c = await d.getBandConfig();
  assert.deepEqual(c.locked, [3]);
  assert.equal(c.mode, '4G');
  await d.restoreLockState(before);
  assert.deepEqual(r.st.LTE, ['1', '3', '7']);
  assert.equal(r.st.prefer['5G'], '1');
});

test('LuCI + QModem: تثبيت خلية 4G وفكها (صيغة زر Unlock)', async () => {
  const r = qmRouter();
  const d = new LuciDriver();
  await d.login('192.168.50.1', 'root', 'pw');
  await d.lockCell({ tech: 'LTE', pci: '60', arfcn: '1300' });
  assert.deepEqual(r.sent[0].p, { rat: '0', pci: '60', arfcn: '1300', band: '', scs: '', en_boot_hook: '0' });
  assert.equal((await d.getCellLocks()).length, 1);
  await d.unlockCell();
  assert.deepEqual(r.sent[1].p, { rat: '0', pci: '', arfcn: '', band: '', scs: '', en_boot_hook: '0' });
  await assert.rejects(d.lockCell({ tech: 'NR', pci: '5', arfcn: '633984', band: 99 }), /SCS/);
});

import { bandixRanking } from '../src/drivers/luci/qmodem';
test('bandix: ترتيب استهلاك الأجهزة (صيغة صفحتهم)', () => {
  const l = bandixRanking({ r: [
    { r: 2, host: 'iPhone', ip4: '192.168.50.20', mac: 'aa:bb:cc:dd:ee:01', tx_b: 10, rx_b: 90, t_b: 100, pct: 10 },
    { r: 1, host: '', ip4: '192.168.50.21', mac: 'aa:bb:cc:dd:ee:02', tx_b: 100, rx_b: 800, t_b: 900, pct: 90 },
    { mac: 'bad' },
  ] });
  assert.equal(l.length, 2);
  assert.equal(l[0].mac, 'AA:BB:CC:DD:EE:02');
  assert.equal(l[0].down, 800);
  assert.equal(l[1].name, 'iPhone');
});
