/** Green Packet — كل إعدادات الصفحة (settings.ts) و APN والمنافذ على راوتر محاكى بنفس حقول صفحة D5H. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GpSettings, routerUrl, ADMIN_PASS } from '../src/drivers/greenpacket/settings';
import { apnsFrom, cellsFrom, carriersFrom } from '../src/drivers/greenpacket/parse';

declare const require: any;
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 && ms < 5000 ? 1 : ms);

const KEY = 'secret-wifi-1';
function state(): Record<string, any> {
  return {
    '/status/statistics': { ApnList: [{ ApnName: 'internet', IpAddress: '10.1.1.1', Dns: '1.1.1.1' }], CpuUsage: { Current: '20%' }, Throughput: [{ Port: 'LAN1', Received: { TotalTraffic: '1 GB' }, Sent: { TotalTraffic: '2 GB' } }] },
    '/setting/firewall/firewallsetting': { SpiFirewallEnable: true, BlockAnonymousInternetRequests: false, FilterIDENT: true },
    '/setting/firewall/alg': { IPSecPassthrough: true, L2TPPassthrough: true, PPTPPassthrough: true, FTPPassthrough: true, H323Passthrough: false, SIPPassthrough: true, RTSPPassthrough: true },
    '/setting/firewall/ipfilterconfig': { ServiceEnable: true }, '/setting/firewall/ipfilterforward': { Forwardings: [{ IndexId: '1', IpAddress: '192.168.0.50', OperateType: 'none' }] },
    '/setting/firewall/portfilterconfig': { ServiceEnable: false }, '/setting/firewall/portfilterforward': { Forwardings: [] },
    '/setting/firewall/upnpforwarding': { UPnPForwardings: [{ Description: 'PS5', FromWAN: '9308', ToLAN: '9308', IpAddress: '192.168.0.20', Protocol: 'UDP', OperateType: 'none' }] },
    '/setting/firewall/portforwarding': { PortForwardings: [{ Application: 'cam', PortFrom: 8080, Protocol: 'TCP', IpAddress: '192.168.0.9', PortTo: 80, Enable: true, IndexId: '1', OperateType: 'none' }] },
    '/setting/network/lansetting': { LocalIpAddress: '192.168.0.1', SubnetMask: '255.255.255.0', DhcpServerStatus: 'Enable', LanStartIpAddress: '192.168.0.100', LanEndIpAddress: '192.168.0.200', LanLeasetime: 86400 },
    '/setting/network/lanstaticroute': { StaticRoutes: [] },
    '/setting/network/apnmanagement': { Items: [
      { IndexId: '1', ApnName: 'tr', ClassId: '', IpType: 'IP', Auth: 'None', UserName: '', Password: '', OperateType: 'none' },
      { IndexId: '2', ApnName: 'internet', ClassId: '', IpType: 'IPV4V6', Auth: 'PAP/CHAP', UserName: 'u', Password: 'apn-pass', OperateType: 'none' },
    ] },
    '/setting/wifi/wlanapsetting': { Settings: [
      { WlanStatus: 'Enable', Ssid: 'H', CountryCode: 'SA', Mode: '11ax', ChannelBandwidth: '20MHz', ChannelMode: 'Auto', Channel: '6', TxPower: 20, MaxUsers: 12, Band: '2.4G', IndexId: '1' },
      { WlanStatus: 'Enable', Ssid: 'H5', CountryCode: 'SA', Mode: '11ax', ChannelBandwidth: '80MHz', ChannelMode: 'Auto', Channel: '36', TxPower: 20, MaxUsers: 100, Band: '5G', IndexId: '2' },
    ] },
    '/setting/wifi/wlanapsettingpara': { Items: [{ Band: '2.4G', ChannelBandwidths: ['20MHz', '40MHz'], Modes: ['11n', '11ax'], Channels: ['1'] }, { Band: '5G', ChannelBandwidths: ['80MHz', '160MHz'], Modes: ['11ac', '11ax'], Channels: ['36'] }] },
    '/setting/wifi/wlancountrycodelist': { Items: ['SA', 'AE'] },
    '/setting/wifi/wlanciphersuite': { Items: [{ SecurityMode: 'Disable', CipherMethods: [] }, { SecurityMode: 'WPA2-PSK', CipherMethods: ['AES'] }, { SecurityMode: 'WPA3-SAE', CipherMethods: ['GCMP', 'AES'] }, { SecurityMode: 'WPA2-Enterprise', CipherMethods: ['AES'] }] },
    '/setting/wifi/wlanapsecurity': { IsSingleSsid: 0, Items: [{ Band: '2.4G', Ssid: 'H', SecurityMode: 'WPA2-PSK', WPACipher: 'AES', PSKKey: KEY }, { Band: '5G', Ssid: 'H5', SecurityMode: 'WPA2-PSK', WPACipher: 'AES', PSKKey: KEY + 'x' }] },
    '/setting/wifi/wps': { WpsEnable: 'Enable', WpsMode: 'PBC', ApPIN: '' },
    '/setting/system/general/config': { NtpEnable: true, TimeZone: 'UTC+3', EnableSummerTime: false, NtpServer: 'pool.ntp.org', RefreshInternal: 5, AutoRefreshEnable: false },
    '/setting/system/general/timezonelist': { Items: ['UTC+3', 'UTC+4'] },
    '/setting/system/ddnsservicelist': { Items: ['Disable', 'NoIp'] }, '/setting/system/ddns': { Service: 'NoIp', UserName: 'a', Password: 'ddns-pass', HostName: 'h.ddns.net', Status: 'ok', InternetIpAddress: '' },
    '/setting/system/iperf/config': { Status: 'Disable', ServerAddress: '', ServerPort: 5201, ManagementPort: 5202, MeasurementTime: 10, ProtocolType: 'TCP', WindowSize: 64, TcpClientNumber: 1, DataLength: '', UdpBandwidth: '' },
    '/sms/smssetting': { SmsCenterNumber: '+966590000000' },
    '/setting/host/hostsinfo': { OnlineItems: [], OfflineItems: [{ MacAddress: 'AA:BB:CC:00:00:02', IndexId: '3', HostName: 'old' }] },
    '/setting/system/tr069/config': { ACSURL: 'http://user:pw@acs.example/', ACSPassword: 'acs-pass', PeriodicInformEnable: true },
    '/setting/network/wansetting': { ConnectionMode: 'Router / NAT', NAT: 'Enable', BridgeMode: 'GRE', MGMTAndDataInterface: 'Combine', DeviceName: 'd', HostName: 'h', DomainName: '', MTU: '1400', IPType: 'Ipv4v6' },
    '/update/otaupgrade/config': { AutoUpdateStatus: 'HTTP' },
    '/update/otaupgrade/checkforupdate?OperateType=1': { NewVersionStatus: 2, NewVersionString: 'V9' },
    '/setting/deviceinfo': { ProductModel: 'D5H', RunningTime: '01:02:03', IMSI: '420040000000000' },
    '/dashboard/radio/deviceradioinfo': { WANExternalIPAddress: '10.9.9.9' },
    '/dashboard/radio/nsacellinfo': { PLMN: '42001' },
  };
}
const LISTS = ['Forwardings', 'PortForwardings', 'UPnPForwardings', 'StaticRoutes'];
function io(st = state(), o: { ignore?: boolean; hang?: string[] } = {}) {
  const log: { m: string; p: string; b: any }[] = [], reads: string[] = [];
  let next = 50;
  const copy = (x: any) => JSON.parse(JSON.stringify(x));
  return {
    st, log, reads,
    get: async (p: string) => {
      reads.push(p);
      if (o.hang?.includes(p) || o.hang?.includes('*')) throw new Error('الراوتر ما رد');
      if (!(p in st)) throw new Error(`${p}: الراوتر رفض (501 Not Implemented)`);
      return copy(st[p]);
    },
    post: async (p: string, b?: any) => {
      log.push({ m: 'POST', p, b });
      if (p === '/setting/system/ping') return { ...b, PingResult: 'PING\n64 bytes time=30ms\nrtt 30/30/30' };
      if (p.endsWith('backupconfig')) return { ConfigUrl: 'http://192.168.0.1/download/cfg.bin' };
      if (!(p in st)) return {};
      if (p.includes('iperf')) return { DownlinkSpeed: '100M', DownlinkLatency: '9', UplinkSpeed: '20M', UplinkLatency: '8' };
      if (o.ignore) return {};
      const v = copy(b), k = LISTS.find(x => v[x]);
      if (k) v[k] = v[k].map((x: any) => ({ ...x, IndexId: x.OperateType === 'insert' ? String(next++) : x.IndexId, OperateType: 'none' }));
      if (v.Settings) v.Settings = st[p].Settings.map((x: any) => v.Settings.find((y: any) => y.IndexId === x.IndexId) ?? x);
      st[p] = v;
      return {};
    },
    del: async (p: string, b: any) => {
      log.push({ m: 'DELETE', p, b });
      if (o.ignore) return {};
      const k = LISTS.find(x => b[x]);
      if (k) st[p][k] = st[p][k].filter((x: any) => !b[k].some((y: any) => y.IndexId === x.IndexId));
      else st[p].OfflineItems = [];
      return {};
    },
  };
}
const make = (x = io()) => ({ x, s: new GpSettings(x, () => 'http://192.168.0.1') });
const item = (l: any[], id: string) => l.find(x => x.id === id);

test('إعدادات Green Packet: كل الأقسام تطلع، وولا كلمة مرور توصل للشاشة', async () => {
  const { s } = make();
  const l = await s.items();
  for (const id of ['gp-mtu', 'gp-smsc', 'gp-wmode:2.4G', 'gp-wbw:5G', 'gp-wpow:5G', 'gp-country', 'gp-single', 'gp-sec:2.4G', 'gp-wps', 'gp-lan', 'gp-rtadd', 'gp-offdel', 'gp-fw:SpiFirewallEnable', 'gp-alg:SIPPassthrough',
    'gp-mapdel', 'gp-ipf', 'gp-ipfdel:1', 'gp-ipfadd', 'gp-ptf', 'gp-time', 'gp-clock', 'gp-pass', 'gp-ddns', 'gp-ping', 'gp-iperf', 'gp-ota', 'gp-backup', 'gp-log', 'gp-traffic', 'gp-apns', 'gp-tr069']) assert.ok(item(l, id), id);
  assert.equal(new Set(l.map(x => x.id)).size, l.length);
  assert.ok(!item(l, 'gp-upgrade') && !item(l, 'gp-ptfadd') && !item(l, 'gp-sim'));
  assert.ok(!/secret-wifi|ddns-pass|acs-pass|apn-pass|user:pw/.test(JSON.stringify(l)));
  assert.deepEqual(item(l, 'gp-sec:2.4G').options.map((o: any) => o.value), ['WPA2-PSK', 'WPA3-SAE']);
});

test('إعدادات Green Packet: القراءة محفوظة، وبعد التغيير ينقرأ المتغيّر بس، واللي علّق ما ينطلب ثاني', async () => {
  const { x, s } = make(io(state(), { hang: ['/setting/wifi/wps'] }));
  assert.ok(!item(await s.items(), 'gp-wps'));
  await s.run('gp-fw:FilterIDENT', '0');
  assert.equal(x.st['/setting/firewall/firewallsetting'].FilterIDENT, false);
  assert.equal(x.st['/setting/firewall/firewallsetting'].SpiFirewallEnable, true);
  x.reads.length = 0;
  assert.equal(item(await s.items(), 'gp-fw:FilterIDENT').value, '0');
  assert.deepEqual(x.reads, ['/setting/firewall/firewallsetting']);
});

test('إعدادات Green Packet: الراوتر كله ما يرد ← خطأ بعد كم طلب، والجلسة المنتهية توصل', async () => {
  const { x, s } = make(io(state(), { hang: ['*'] }));
  await assert.rejects(s.items(), /ما رد/);
  assert.ok(x.reads.length <= 4, String(x.reads.length));
  const y = io(); y.get = async () => { throw new Error('انتهت الجلسة'); };
  await assert.rejects(new GpSettings(y, () => '').items(), /انتهت الجلسة/);
});

test('إعدادات Green Packet: القوائم — إضافة insert مع القائمة كاملة، وحذف الصف بس', async () => {
  const { x, s } = make();
  await s.run('gp-ipfadd', JSON.stringify({ ip: '192.168.0.60' }));
  assert.deepEqual(x.log[0].b.Forwardings.map((r: any) => [r.IpAddress, r.OperateType]), [['192.168.0.50', 'none'], ['192.168.0.60', 'insert']]);
  await s.run('gp-ipfdel:1');
  assert.deepEqual(x.log[1], { m: 'DELETE', p: '/setting/firewall/ipfilterforward', b: { Forwardings: [{ IndexId: '1', IpAddress: '192.168.0.50', OperateType: 'delete' }] } });
  await s.run('gp-rtadd', JSON.stringify({ ip: '192.168.5.0', mask: '255.255.255.0', gw: '192.168.0.2' }));
  assert.equal(x.st['/setting/network/lanstaticroute'].StaticRoutes.length, 1);
  await s.run('gp-mapdel'); await s.run('gp-offdel');
  assert.equal(x.st['/setting/firewall/upnpforwarding'].UPnPForwardings.length, 0);
  assert.equal(x.st['/setting/host/hostsinfo'].OfflineItems.length, 0);
});

test('إعدادات Green Packet: الواي فاي — شبكة وحدة بس تنرسل، والأنواع محفوظة، والدمج ينسخ إعدادات الأولى', async () => {
  const { x, s } = make();
  await s.run('gp-wpow:5G', JSON.stringify({ p: '15' }));
  assert.equal(x.log[0].b.Settings.length, 1);
  assert.deepEqual([x.log[0].b.Settings[0].Band, x.log[0].b.Settings[0].TxPower, x.log[0].b.Settings[0].Ssid], ['5G', 15, 'H5']);
  await s.run('gp-sec:2.4G', 'WPA3-SAE');
  assert.deepEqual(x.st['/setting/wifi/wlanapsecurity'].Items.map((i: any) => [i.SecurityMode, i.PSKKey]), [['WPA3-SAE', KEY], ['WPA2-PSK', KEY + 'x']]);
  await s.run('gp-single', '1');
  const sec = x.st['/setting/wifi/wlanapsecurity'];
  assert.equal(sec.IsSingleSsid, 1);
  assert.deepEqual([sec.Items[1].Ssid, sec.Items[1].PSKKey, sec.Items[1].Band], ['H', KEY, '5G']);
  await s.run('gp-country', JSON.stringify({ c: 'AE' }));
  assert.ok(x.st['/setting/wifi/wlanapsetting'].Settings.every((i: any) => i.CountryCode === 'AE'));
  const n = x.log.length;
  await assert.rejects(s.run('gp-wbw:2.4G', '160MHz'), (e: any) => e.noChange === true);
  await assert.rejects(s.run('gp-wpow:5G', JSON.stringify({ p: '99' })), (e: any) => e.noChange === true);
  assert.equal(x.log.length, n);
});

test('إعدادات Green Packet: الواي فاي انقطع بعد الإرسال ← رسالة مو خطأ', async () => {
  const x = io(); const real = x.get; let cut = false;
  x.get = async p => { if (cut) throw new Error('تعذر الاتصال بالراوتر'); return real(p); };
  const post = x.post; x.post = async (p, b) => { const r = await post(p, b); cut = true; return r; };
  assert.match((await new GpSettings(x, () => '').run('gp-wbw:5G', '160MHz')).msg!, /الاتصال انقطع/);
});

test('إعدادات Green Packet: شبكة البيت — فحوص قبل الإرسال', async () => {
  const { x, s } = make();
  const ok = { ip: '192.168.0.1', dhcp: '1', from: '192.168.0.50', to: '192.168.0.200', lease: '3600' };
  for (const bad of [{ ip: '10.0.0.1' }, { ip: '192.168.0.60' }, { to: '192.168.0.40' }, { from: '192.168.1.50' }, { lease: '5' }, { to: '192.168.0.255' }])
    await assert.rejects(s.run('gp-lan', JSON.stringify({ ...ok, ...bad })), (e: any) => e.noChange === true, JSON.stringify(bad));
  assert.equal(x.log.length, 0);
  await s.run('gp-lan', JSON.stringify(ok));
  assert.deepEqual(x.log[0].b, { LocalIpAddress: '192.168.0.1', SubnetMask: '255.255.255.0', DhcpServerStatus: 'Enable', LanStartIpAddress: '192.168.0.50', LanEndIpAddress: '192.168.0.200', LanLeasetime: 3600 });
  await s.run('gp-mtu', JSON.stringify({ mtu: '1428' }));
  assert.deepEqual([x.log[1].b.ConnectionMode, x.log[1].b.BridgeMode, x.log[1].b.MTU, x.log[1].b.IPType], ['Router/NAT', '', '1428', 'Ipv4v6']);
});

test('إعدادات Green Packet: كلمة الدخول، DDNS، Ping، iperf، التحديث، والملفات', async () => {
  const { x, s } = make();
  await assert.rejects(s.run('gp-pass', JSON.stringify({ old: 'a', nw: 'weak', again: 'weak' })), (e: any) => e.noChange === true);
  await assert.rejects(s.run('gp-pass', JSON.stringify({ old: 'a', nw: 'Strong@123', again: 'x' })), (e: any) => e.noChange === true);
  assert.equal(x.log.length, 0);
  assert.equal((await s.run('gp-pass', JSON.stringify({ old: 'a', nw: 'Strong@123', again: 'Strong@123' }))).savePassword, 'Strong@123');
  assert.ok(ADMIN_PASS.test('Strong@123'));
  await s.run('gp-ddns', JSON.stringify({ svc: 'NoIp', host: 'n.ddns.net', user: 'a', pass: '' }));
  assert.deepEqual([x.st['/setting/system/ddns'].HostName, x.st['/setting/system/ddns'].Password], ['n.ddns.net', 'ddns-pass']);
  await s.run('gp-ddns', JSON.stringify({ svc: 'Disable' }));
  assert.equal(x.st['/setting/system/ddns'].UserName, '');
  assert.match((await s.run('gp-ping', JSON.stringify({ to: '8.8.8.8' }))).msg!, /rtt/);
  for (const bad of ['8.8.8.8; reboot', '-f 1.1.1.1', '$(id)', '']) await assert.rejects(s.run('gp-ping', JSON.stringify({ to: bad })), (e: any) => e.noChange === true);
  assert.match((await s.run('gp-iperf', JSON.stringify({ ip: '1.2.3.4', port: '5201', mport: '5202', sec: '5', proto: 'UDP', len: '1400', bw: '50M' }))).msg!, /100M/);
  const ip = x.log[x.log.length - 1].b;
  assert.deepEqual([ip.WindowSize, ip.TcpClientNumber, ip.DataLength, ip.ServerPort], [0, 0, '1400', 5201]);
  await assert.rejects(s.run('gp-upgrade'), (e: any) => e.noChange === true);
  assert.match((await s.run('gp-ota')).msg!, /V9/);
  assert.ok(item(await s.items(), 'gp-upgrade').confirm);
  assert.equal((await s.run('gp-backup')).url, 'http://192.168.0.1/download/cfg.bin');
  assert.equal(routerUrl('https://evil.example/x?a=1', 'http://192.168.0.1'), 'http://192.168.0.1/x?a=1');
  assert.throws(() => routerUrl('javascript:alert(1)', 'http://192.168.0.1'));
  assert.throws(() => routerUrl('', 'http://192.168.0.1'));
});

test('إعدادات Green Packet: الراوتر ما حفظ ← نقولها', async () => {
  const { s } = make(io(state(), { ignore: true }));
  await assert.rejects(s.run('gp-alg:SIPPassthrough', '0'), /مختلفة/);
  await assert.rejects(s.run('gp-ipfdel:1'), /مختلفة/);
  await assert.rejects(s.run('gp-zzz'), /غير معروفة/);
});

function driver(x: ReturnType<typeof io>) {
  const { GreenPacketDriver } = require('../src/drivers/greenpacket/index');
  const d = new GreenPacketDriver();
  const res = (body: unknown) => ({ ok: true, status: 200, url: 'http://192.168.0.1/', headers: { get: () => null }, text: async () => JSON.stringify(body) });
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), p = u.pathname.replace('/web/v1', '') + u.search, m = init?.method ?? 'GET', b = init?.body ? JSON.parse(init.body) : undefined;
    if (p === '/user/login') return res({ code: 200, data: { Authorization: 't' } });
    try { return res({ code: 200, data: await (m === 'GET' ? x.get(p) : m === 'DELETE' ? x.del(p, b) : x.post(p, b)) }); } catch { return res({ code: 501, msg: 'Not Implemented' }); }
  };
  return d;
}

test('Green Packet APN: الملف الشغّال من الإحصائيات، والتعديل يحافظ على كلمة المرور والباقي', async () => {
  const x = io(), d = driver(x);
  await d.login('192.168.0.1', 'admin', 'admin');
  const ps = await d.getApnProfiles();
  assert.deepEqual(ps.map((p: any) => [p.apn, p.authMode, p.current]), [['tr', '0', false], ['internet', '3', true]]);
  await d.setApn({ index: '2', name: 'x', apn: 'zain', username: 'u', password: '', authMode: '3' });
  const b = x.log.find(l => l.p.endsWith('apnmanagement'))!.b.Items;
  assert.deepEqual(b.map((r: any) => [r.ApnName, r.Auth, r.Password, r.IpType, r.OperateType]), [['tr', 'None', '', 'IP', 'none'], ['zain', 'PAP/CHAP', 'apn-pass', 'IPV4V6', 'update']]);
  const n = x.log.length;
  await d.setApn({ index: '2', name: 'x', apn: 'zain', username: 'u', password: '', authMode: '3' });
  assert.equal(x.log.length, n);
  assert.equal(apnsFrom(null).length, 0);
});

test('Green Packet مركز التحكم: المنافذ والتحديث التلقائي والمدة والتجوال', async () => {
  const x = io(), d = driver(x);
  await d.login('192.168.0.1', 'admin', 'admin');
  let ex = await d.getExtras();
  assert.deepEqual(ex.ports, [{ name: 'cam', on: true, ip: '192.168.0.9', from: 8080, to: 8080, lanFrom: 80, proto: 'tcp' }]);
  assert.deepEqual([ex.portMax, ex.behindNat, ex.autoUpdate, ex.uptime], [16, true, true, '01:02:03']);
  await d.addPort({ name: 'PS5', on: true, ip: '192.168.0.20', from: 3074, to: 3074, proto: 'both' });
  assert.deepEqual(x.log[0].b.PortForwardings[1], { Application: 'PS5', PortFrom: 3074, Protocol: 'Both', IpAddress: '192.168.0.20', PortTo: 3074, Enable: true, IndexId: '', OperateType: 'insert' });
  for (const bad of [{ from: 1, to: 9 }, { from: 8080, to: 8080 }, { ip: 'x' }]) await assert.rejects(d.addPort({ name: 'a', on: true, ip: '192.168.0.20', from: 5, to: 5, proto: 'both', ...bad }), (e: any) => e.noChange === true);
  ex = await d.getExtras();
  await d.editPort(ex.ports[0], false);
  await d.editPort(ex.ports[1]);
  ex = await d.getExtras();
  assert.deepEqual(ex.ports.map((p: any) => [p.from, p.on, p.lanFrom]), [[8080, false, 80]]);
  await d.setAutoUpdate(false);
  assert.equal((await d.getExtras()).autoUpdate, false);
  assert.deepEqual(await d.getRoaming(), { home: '42004', serving: '42001' });
});

test('D5H بدون cainfo: الأبراج والترددات من قراءات اللوحة', () => {
  const r = { radio: { WorkMode: '5G NR NSA', LTEBand: 'B3', NRBand: 'n78' }, lte: { RSRP: '-97', RSRQ: '-11', SINR: '12' }, g5: { SSB_RSRP: '-89', SSB_SINR: '16' }, nsa: { PCI: '311' }, nr: { NR_PCI: '502' } };
  assert.deepEqual(cellsFrom(r).map(c => [c.tech, c.kind, c.band, c.pci, c.rsrp]), [['LTE', 'serving', 3, '311', -97], ['NR', 'secondary', 78, '502', -89]]);
  assert.deepEqual(carriersFrom(r).map(c => c.band), [3, 78]);
  assert.deepEqual(cellsFrom({}), []);
});
