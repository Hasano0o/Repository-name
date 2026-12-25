/** ZLT S200 (الواجهة الجديدة Vue) — راوتر محاكى بنفس أوامر وحقول كود الصفحة */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = globalThis.setTimeout;
// الانتظار بين الأمر والقراءة — نسرّعه
(globalThis as any).setTimeout = (f: any, ms: number, ...a: any[]) => realSet(f, ms >= 500 && ms <= 6000 ? 1 : ms, ...a);
const { createHash } = require('crypto');
const P = require('../src/drivers/zlt/vueParse');
const { ZltVueDriver } = require('../src/drivers/zlt/vue');
const { isNoChange } = require('../src/drivers/noChange');
const { ZltDriver } = require('../src/drivers/zlt/index');
const { VC, DEV } = P;

const HTML = '<title>Loading...</title><script src="/assets/index.889bb20e.js"></script><link href="/assets/element-plus.c072ca2d.js"><script>alert("WebUI resource loading failed. x")</script>';
const mask = (l: number[]) => P.bandsMask(l);
const bitsHex = (l: number[]) => P.bandsMask(l.map(x => x + 1));

function s200(over: { support?: number[]; pw?: string; rest?: string; prohibit?: boolean; ignoreWrites?: boolean } = {}) {
  const st: any = {
    bands: { all_band_4g: mask([1, 3, 7, 8, 20]), band_4g_mask: mask([1, 3, 7, 8, 20]), band_4g_switch: '0', all_band_5g: mask([1, 28, 78]), band_5g_mask: mask([1, 28, 78]), band_5g_switch: '0' },
    cell: { lte_lock_sw: '0', nr_lock_sw: '0', lockPhy_num: '6', lockPhy_isRest: over.rest ?? '0', PCI_5G: '381', current_scs_5g: '1' },
    mode: { networkMode: '1C', redCap: '0', nw_5g_prio_sw: '0', dial_reset_time: '8' },
    net: { dialMode: '1', flightMode: '0', roamingEnable: '0', lteCA: '1', nrCA: '1' },
    mac: [] as any[], speed: [] as any[], url: [] as any[],
    apn: [{ name: 'inwi', apnName: 'www.inwi.ma', selectAuthtication: '0', apnUserName: '', apnUserPassword: '', default_flag: '1', edit_flag: '0' }, { name: 'x', apnName: 'x.ma', selectAuthtication: '0', apnUserName: '', apnUserPassword: '', default_flag: '0', edit_flag: '1' }],
  };
  const log: any[] = [];
  const support = bitsHex(over.support ?? [DEV.netMode, DEV.apn, DEV.bands, DEV.cell, DEV.cell4, DEV.cell5, DEV.speed, DEV.url, DEV.upnp, DEV.dmz, DEV.lteCA, DEV.scan]);
  let sid = '', tok = 't0', n = 0, times = 3;
  const LT = 'logintoken1234';
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), res = (x: any) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => (typeof x === 'string' ? x : JSON.stringify(x)) } as any);
    if (u.pathname === '/') return res(HTML);
    if (u.pathname !== '/cgi-bin/http.cgi') return res('import("./status.11ecff3f.js"),import("./sk.690b089f.js"),import("./smsCenter.66b6d462.js"),import("./restoreFactory.57402b34.js")');
    const b = JSON.parse(init.body);
    if (b.method === 'POST') log.push(b);
    const init0 = { success: true, cmd: b.cmd, board_type: 'ZLT S200', aeraId: 'MA0416', support_hex_string: support, fake_version: '2.10' };
    if (b.cmd === VC.INIT) return res(init0);
    if (b.cmd === VC.LOGIN_TOKEN) return res({ success: true, cmd: b.cmd, token: LT });
    if (b.cmd === VC.LOGIN) {
      assert.equal(b.sessionId, ''); assert.equal(b.token, LT);
      if (b.username === 'admin' && b.passwd === createHash('sha256').update(LT + (over.pw ?? 'pw')).digest('hex')) { sid = 'S' + ++n; return res({ success: true, cmd: b.cmd, sessionId: sid }); }
      return res({ success: true, cmd: b.cmd, login_fail: 'fail', login_times: String(--times), login_time: '180' });
    }
    if (!sid || b.sessionId !== sid) return res({ success: false, cmd: -1, message: 'NO_AUTH' });
    if (b.cmd === VC.TOKEN) return res({ success: true, cmd: b.cmd, token: (tok = 't' + ++n) });
    const wr = b.method === 'POST';
    if (wr) {
      assert.equal(b.token, tok, 'رمز الكتابة'); tok = '';
      if (over.prohibit) return res({ success: false, cmd: b.cmd, message: 'prohibit_edit' });
      if (over.ignoreWrites) return res({ success: true, cmd: b.cmd });
    }
    const ok = (x: any = {}) => res({ success: true, cmd: b.cmd, ...x });
    switch (b.cmd) {
      case VC.CONFIG: return ok({ real_device: 'ZLT S200', networkMode_opt: bitsHex([3, 8, 9, 10]), account_level: '3' });
      case VC.LOOP: return ok({ network_type_str: '5G(NSA)', network_operator: 'inwi', sim_status: '1' });
      case VC.SIGNAL: return ok({ network_type_str: '5G(NSA)', RSRP: '-88', RSRQ: '-10', SINR: '14', PCI: '101+101', FREQ: '1300+3050', currentband: 'B3', RSRP_5g: '-91', SINR_5g: '11', PCI_5G: '381', FREQ_5G: '636666', currentband_5G: 'n78', imei: '869777080435608' });
      case VC.CLIENTS: return ok({ dhcp_list_info: [{ hostname: 'ps5', ip: '192.168.1.20', mac: 'aa:bb:cc:dd:ee:01', interface: 'eth' }] });
      case VC.BANDS: if (wr) Object.assign(st.bands, { band_4g_switch: b.band4gRadio, band_4g_mask: b.lock4gBand, band_5g_switch: b.band5gRadio, band_5g_mask: b.lock5gBand }); return ok(st.bands);
      case VC.CELL_LOCK: if (wr) { const { cmd, method, sessionId, token, subcmd, ...x } = b; Object.assign(st.cell, x); } return ok(st.cell);
      case VC.NET_MODE: if (wr) st.mode.networkMode = b.networkMode; return ok(st.mode);
      case VC.NET_CFG: return ok(st.net);
      case VC.DIAL: st.net.dialMode = b.dialMode; return ok();
      case VC.RADIO: for (const k of ['flightMode', 'lteCA', 'nrCA']) if (b[k] !== undefined) st.net[k] = b[k]; return ok();
      case VC.FILTER_DEFAULT: case VC.URL_DEFAULT: return ok({ datas: [{ acceptAll: true, ippro: 'IPV4' }] });
      case VC.MAC_FILTER: if (wr) st.mac = b.datas; return ok({ datas: st.mac });
      case VC.SPEED: if (wr) st.speed = b.datas; return ok({ datas: st.speed });
      case VC.URL_FILTER: if (wr) st.url = b.datas; return ok({ datas: st.url });
      case VC.APN: if (wr) st.apn = b.apn_list; return ok({ apn_list: st.apn });
      case VC.CELL_SCAN: return ok({ pcid_4g: '12,x', rsrp_4g: '-95,', earfcn_4g: '1300,', band_4g: '3,', pcid_5g: '381', rsrp_5g: '-90', earfcn_5g: '636666', band_5g: '78' });
      default: return ok();
    }
  };
  return { st, log, writes: (c: any) => log.filter(x => x.cmd === c), expire: () => { sid = ''; } };
}
const enter = async (o?: any) => { const r = s200(o); const d = new ZltVueDriver(); assert.ok(await d.detect('192.168.1.1')); await d.login('192.168.1.1', '', o?.pw ?? 'pw', { fresh: true }); return { r, d }; };

test('S200: قناع الترددات مثل الصفحة (hex، الخانة N-1 = التردد N)', () => {
  assert.equal(mask([1, 3, 7]), '45'); assert.equal(mask([78]), '2' + '0'.repeat(19)); assert.equal(mask([]), '0');
  for (const l of [[1, 3, 7, 8, 20, 28, 38, 40, 41], [1, 28, 77, 78, 79], [66, 71]]) assert.deepEqual(P.maskBands(mask(l)), l);
});

test('S200: التعرّف — والدرايفر القديم ما يمسكه · صفحة ثانية لا', async () => {
  s200();
  assert.equal(await new ZltDriver().detect('192.168.1.1'), false);
  assert.ok(await new ZltVueDriver().detect('192.168.1.1'));
  assert.equal(P.isZltVuePage('<script src="/assets/element-plus.c072ca2d.js">'), false);
});

test('S200: دخول ← الموديل والإشارة 4G+5G والدمج · الجلسة راحت ← دخول جديد', async () => {
  const { r, d } = await enter();
  const p = await d.identify(); assert.equal(p.id, 'zlt-s200'); assert.equal(p.label, 'ZLT S200');
  const s = await d.getSignal();
  assert.deepEqual([s.rsrp, s.band, s.pci, s.nrRsrp, s.nrBand, s.nrPci, s.nrSinr], [-88, '3', '101', -91, '78', '381', 11]);
  assert.deepEqual((await d.getCarriers()).map((c: any) => `${c.tech}${c.band}${c.role}`), ['LTE3PCC', 'LTE7SCC', 'NR78PCC']);
  assert.equal((await d.getNetworkInfo()).operator, 'inwi');
  r.expire();
  assert.equal((await d.getSignal()).rsrp, -88);
  assert.equal(r.writes(VC.LOGIN).length, 2);
});

test('S200: 5G SA بالخانات الأساسية ← بطاقة 5G مو 4G', () => {
  const o = P.normSignal({ network_type_str: '5G SA', RSRP: '-80', SINR: '20', PCI: '5', FREQ: '636666', currentband: 'n78' });
  assert.equal(o.RSRP_5G, '-80'); assert.equal(o.RSRP, ''); assert.equal(o.currentband_5g, 'n78');
});

test('S200: كلمة غلط ← باقي المحاولات · ما تنعاد لحالها', async () => {
  const r = s200(); const d = new ZltVueDriver();
  await assert.rejects(d.login('192.168.1.1', 'admin', 'bad', { fresh: true }), /باقي 2/);
  await assert.rejects(d.login('192.168.1.1', 'admin', 'bad'), /رفضها الراوتر قبل/);
  assert.equal(r.writes(VC.LOGIN).length, 1);
  assert.match(P.vueLoginMsg({ login_fail2: 'fail', login_time: '180' }), /3 دقيقة/);
  assert.match(P.vueLoginMsg({ success: false, message: 'alreadyLogin' }), /أحد داخل/);
});

test('S200: تثبيت الترددات بحقول الصفحة · الفك · ونفس الإعداد ما يرسل شي', async () => {
  const { r, d } = await enter();
  await d.setBand([3, 7], [78]);
  const w = r.writes(VC.BANDS)[0];
  assert.deepEqual([w.band4gRadio, w.lock4gBand, w.band5gRadio, w.lock5gBand], ['1', '44', '1', mask([78])]);
  const c = await d.getBandConfig();
  assert.deepEqual([c.locked, c.nrLocked, c.lockKinds.lte], [[3, 7], [78], 'band']);
  await d.setBand([3, 7], [78]); assert.equal(r.writes(VC.BANDS).length, 1);
  await d.setBand('keep', []); assert.deepEqual((await d.getActiveLock()).bands, [3, 7]);
  await d.setBand([], []); assert.equal(await d.getActiveLock(), null);
  await assert.rejects(d.setBand([5]), (e: any) => isNoChange(e));
});

test('S200: تثبيت الخلية 4G و5G · اللقطة ترجّع كل شي · الفك', async () => {
  const { r, d } = await enter();
  const snap = await d.readLockState();
  await d.lockCell({ tech: 'LTE', arfcn: '1300', pci: '101', band: 3 });
  await d.lockCell({ tech: 'NR', arfcn: '636666', pci: '381', band: 78 });
  const [a, b] = r.writes(VC.CELL_LOCK);
  assert.deepEqual([a.subcmd, a.lte_lock_sw, a.lte_lock_freq, a.lte_lock_pci], [0, '1', '1300', '101']);
  assert.deepEqual([b.subcmd, b.nr_lock_sw, b.nr_lock_cell_band, b.nr_lock_freq, b.nr_lock_pci, b.nr_lock_scs], [1, '1', '78', '636666', '381', '1']);
  assert.equal((await d.getCellLocks()).length, 2);
  const locked = await d.readLockState();
  await d.setBand([3]); await d.setNetworkMode('03');
  await d.restoreLockState(snap);
  assert.deepEqual([await d.getActiveLock(), r.st.mode.networkMode], [null, '1C']);
  await d.restoreLockState(locked); assert.equal((await d.getCellLocks()).length, 2);
  await d.unlockCell(); assert.equal((await d.getCellLocks()).length, 0);
});

test('S200: يوقف قبل الإرسال — يحتاج إعادة تشغيل · غير مدعوم · الشركة قافلته', async () => {
  const a = await enter({ rest: '1' });
  await assert.rejects(a.d.lockCell({ tech: 'LTE', arfcn: '1300', pci: '1' }), (e: any) => isNoChange(e) && /إعادة تشغيل/.test(e.message));
  const b = await enter({ support: [DEV.netMode] });
  await assert.rejects(b.d.setBand([3]), (e: any) => isNoChange(e));
  await assert.rejects(b.d.lockCell({ tech: 'LTE', arfcn: '1300', pci: '1' }), (e: any) => isNoChange(e));
  assert.equal(a.r.writes(VC.CELL_LOCK).length + b.r.writes(VC.CELL_LOCK).length + b.r.writes(VC.BANDS).length, 0);
  const c = await enter({ prohibit: true });
  await assert.rejects(c.d.setBand([3]), (e: any) => isNoChange(e) && /صلاحية/.test(e.message));
});

test('S200: الراوتر قال تم وما تغيّر ← خطأ مو نجاح', async () => {
  const { d } = await enter({ ignoreWrites: true });
  await assert.rejects(d.setBand([3]), /مختلفة/);
  await assert.rejects(d.setNetworkMode('03'), /ما تغيّر/);
  await assert.rejects(d.lockCell({ tech: 'LTE', arfcn: '1300', pci: '101' }), /مختلفة/);
});

test('S200: وضع الشبكة من networkMode_opt', async () => {
  const { r, d } = await enter();
  const c = await d.getBandConfig();
  assert.deepEqual(c.modes.map((m: any) => m.value), ['03', 'nsa', '08', '00']); assert.equal(c.mode, '00');
  await d.setNetworkMode('08');
  assert.deepEqual([r.writes(VC.NET_MODE)[0].networkMode, r.writes(VC.NET_MODE)[0].mode5g], ['10', '0']);
  assert.equal((await d.getBandConfig()).mode, '08');
  assert.deepEqual(P.vueModes('', '1C').length, 1);
});

test('S200: آي بي جديد يطفي البيانات ويرجّعها', async () => {
  const { r, d } = await enter();
  await d.reconnectData({ holdSecs: 1 });
  assert.deepEqual(r.writes(VC.DIAL).map((x: any) => x.dialMode), ['0', '1']);
  await d.reattach(1);
  assert.deepEqual([r.st.net.flightMode, r.st.net.dialMode], ['0', '1']);
});

test('S200: الحظر والسرعة والمواقع — القواعد الموجودة تبقى، وبعدها APPLY', async () => {
  const { r, d } = await enter();
  r.st.mac = [{ enableRule: true, enableLink: false, mac: '11:22:33:44:55:66', ippro: 'IPV4', remark: 'old' }];
  await d.blockDevice('AA:BB:CC:DD:EE:01', true, 'ps5');
  assert.equal(r.st.mac.length, 3); assert.equal(r.st.mac[1].mac, 'aa:bb:cc:dd:ee:01'); assert.equal(r.writes(VC.APPLY).length, 1);
  assert.equal((await d.getBlockedDevices()).length, 2);
  await d.blockDevice('AA:BB:CC:DD:EE:01', false);
  assert.deepEqual(r.st.mac.map((x: any) => x.remark), ['old']);
  await d.setSpeedLimit('AA:BB:CC:DD:EE:01', { downKbps: 8000, upKbps: 0 });
  assert.deepEqual([r.st.speed[0].ip, r.st.speed[0].maxSpeed], ['192.168.1.20', '1000']);
  assert.equal((await d.getSpeedLimit('AA:BB:CC:DD:EE:01')).downKbps, 8000);
  await d.setSpeedLimit('AA:BB:CC:DD:EE:01', { downKbps: 0, upKbps: 0 }); assert.equal(r.st.speed.length, 0);
  await d.setUrlBlocks([{ url: 'a.com', macs: [] }]);
  assert.deepEqual((await d.getExtras()).urlBlocks, [{ url: 'a.com', macs: [] }]);
});

test('S200: APN اختيار وتعديل · نقطة الشركة ما تتعدّل', async () => {
  const { r, d } = await enter();
  await d.selectApn('1'); assert.deepEqual(r.st.apn.map((a: any) => a.default_flag), ['0', '1']);
  await assert.rejects(d.setApn({ index: '0', name: 'a', apn: 'b' }), (e: any) => isNoChange(e));
  await d.setApn({ index: '1', name: 'y', apn: 'y.ma' }); assert.equal(r.st.apn[1].apnName, 'y.ma');
});

test('S200: المزايا التجريبية حسب دعم الجهاز · مسح الخلايا يطلع في الأبراج', async () => {
  const { d } = await enter();
  assert.deepEqual((await d.getLabs()).map((x: any) => x.id), ['lteCA', 'scan', 'roam']);
  await d.runLab('lteCA', '0');
  await assert.rejects(d.runLab('fan', '11'), (e: any) => isNoChange(e));
  assert.match(await d.runLab('scan'), /B3 · خلية 12/);
  assert.ok((await d.getCells()).some((c: any) => c.kind === 'neighbor' && c.pci === '12'));
});

test('S200: FULL يجمع الصفحات الناقصة وردود القراءة بدون IMEI — وما يفتح شي خطر', async () => {
  const { d } = await enter();
  await d.prepareAfterLogin();
  const pages: string[] = d.afterLoginPages();
  assert.ok(pages.includes('/assets/status.11ecff3f.js') && pages.includes('/assets/smsCenter.66b6d462.js'));
  assert.ok(!pages.some(p => /restoreFactory|sk\./.test(p)));
  const t = await d.fetchAuthPage('/_bandly/zltv/SIGNAL.txt');
  assert.ok(t.ok && /-88/.test(t.text) && !t.text.includes('869777080435608'));
  assert.equal((await d.fetchAuthPage('/cgi-bin/http.cgi')).ok, false);
});

test('S200 inwi: أرقام حقيقية من فيديو العضو — 4G ‏B3+B3+B1 و 5G ‏n78+n28', () => {
  const { signalFrom } = require('../src/drivers/zlt/parse');
  const o = P.normSignal({ network_type_str: '5G(NSA)', PCI: '234+234+234', PCI_5G: '136+103', FREQ: '1650+1506+200', FREQ_5G: '649920+156510', CELL_ID: '226DF7B', CQI: '10', CQI_5G: '4',
    bandwidth: '20+10+20', bandwidth_5g: '100+10', currentband: '3+3+1', currentband_5g: '78+28', RSRP: '-75 dBm', RSRP_5G: '-60 dBm', RSRQ: '-8 dB', RSRQ_5G: '-10 dB', SINR: '8 dB', SINR_5G: '29 dB', RSSI: '-61 dBm', RSSI_5G: '-42 dBm' });
  const s = signalFrom(o);
  assert.deepEqual([s.rsrp, s.rsrq, s.sinr, s.rssi, s.band, s.pci, s.earfcn, s.enodebId], [-75, -8, 8, -61, '3', '234', '1650', String(0x226df)]);
  assert.deepEqual([s.nrRsrp, s.nrRsrq, s.nrSinr, s.nrBand, s.nrPci, s.nrArfcn, s.caCount], [-60, -10, 29, '78', '136', '649920', 5]);
  assert.deepEqual(P.vueCarriers(o, s).map((c: any) => `${c.tech}${c.band}${c.role} ${c.arfcn}/${c.pci} ${c.bandwidth}`),
    ['LTE3PCC 1650/234 20', 'LTE3SCC 1506/234 10', 'LTE1SCC 200/234 20', 'NR78PCC 649920/136 100', 'NR28SCC 156510/103 10']);
  assert.equal(P.vueCarriers(o, s)[0].rsrp, -75);
});
