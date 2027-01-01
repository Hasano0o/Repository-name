/** فتح منفذ وآي بي ثابت والتحديث التلقائي — الواجهة القديمة (H138-380). الردود على شكل تسجيل الصفحة، والأجهزة مصطنعة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPort, editPort, privateIp, readPorts, setAutoUpdate, setFixedIp } from '../src/drivers/huawei/ports';
import { isNoChange } from '../src/drivers/noChange';

const A = 'AA:BB:CC:00:00:01', B = 'AA:BB:CC:00:00:02';
const srv = (name: string, port: number, ip: string, proto = '0') => `<Server><VirtualServerIPName>${name}</VirtualServerIPName><VirtualServerStatus>1</VirtualServerStatus><VirtualServerRemoteIP></VirtualServerRemoteIP><VirtualServerWanPort>${port}</VirtualServerWanPort><VirtualServerWanEndPort>${port}</VirtualServerWanEndPort><VirtualServerLanPort>${port}</VirtualServerLanPort><VirtualServerLanEndPort>${port}</VirtualServerLanEndPort><VirtualServerIPAddress>${ip}</VirtualServerIPAddress><VirtualServerProtocol>${proto}</VirtualServerProtocol></Server>`;
const PAGES: Record<string, string> = {
  'js/virtualserver.js': "objName: 'security/virtual-servers' VirtualServerWanEndPort VirtualServerLanEndPort VirtualServerRemoteIP",
  'js/dhcp.js': "objName: 'dhcp/static-addr-info' HostHw HostIp hostname",
  'js/upgrade.js': "objName: 'online-update/autoupdate-config' auto_download_trigger ui_download",
  'js/systemsettings.js': "objName: 'online-update/configuration' 'autoUpdateInterval' 'server_force_enable'",
  'config/webuicfg/config.xml': '<config><virtualserver><number>32</number></virtualserver></config>',
};
function fake(o: { servers?: string; hosts?: string; pages?: Record<string, string> } = {}) {
  const posts: [string, string][] = [], pages: string[] = [];
  const get: Record<string, string> = {
    'security/virtual-servers': `<response><virtualserverexcludeports><excludeport><virtual_server_special_portintervals>50000-50020</virtual_server_special_portintervals><virtual_server_special_ports>68, 1701, 500, 4500, 10000</virtual_server_special_ports></excludeport></virtualserverexcludeports><Servers>${o.servers ?? ''}</Servers></response>`,
    'dhcp/static-addr-info': `<response><Hosts>${o.hosts ?? ''}</Hosts></response>`,
    'dhcp/settings': '<response><DhcpIPAddress>192.168.8.1</DhcpIPAddress><DhcpLanNetmask>255.255.255.0</DhcpLanNetmask></response>',
    'device/information': '<response><WanIPAddress>10.20.30.40</WanIPAddress></response>',
    'online-update/autoupdate-config': '<response><auto_update>1</auto_update><ui_download>0</ui_download></response>',
    'online-update/configuration': '<response><autoUpdateInterval>1</autoUpdateInterval><server_force_enable>1</server_force_enable></response>',
  };
  const io = {
    memo: {}, log() {}, get: async (p: string) => get[p] ?? '<error><code>100002</code></error>',
    post: async (p: string, b: string) => { posts.push([p, b]); return '<response>OK</response>'; },
    page: async (p: string) => { pages.push(p); return (o.pages ?? PAGES)[p] ?? ''; },
  };
  return { io, posts, pages };
}
const rule = (o: object = {}) => ({ name: 'PS5', on: true, ip: '192.168.8.120', from: 3074, to: 3074, proto: 'both' as const, ...o });

test('قراءة: القوائم والحد وبدون آي بي عام والتحديث', async () => {
  const r = await readPorts(fake({ servers: srv('Cam', 8000, '192.168.8.110', '6'), hosts: `<Host><index>1</index><hostname>TV</hostname><HostHw>${A}</HostHw><HostIp>192.168.8.110</HostIp></Host>` }).io);
  assert.deepEqual(r.ports, [{ name: 'Cam', on: true, ip: '192.168.8.110', from: 8000, to: 8000, lanFrom: 8000, proto: 'tcp' }]);
  assert.deepEqual([r.portMax, r.behindNat, r.fixedMax, r.autoUpdate], [32, true, 32, true]);
  assert.deepEqual(r.fixedIps, [{ mac: A, ip: '192.168.8.110', name: 'TV' }]);
});
test('واجهة ما نعرف أوامرها ← ما نعرض ولا نرسل', async () => {
  const f = fake({ pages: {} });
  assert.deepEqual(await readPorts(f.io), {});
  for (const go of [() => addPort(f.io, rule()), () => editPort(f.io, rule()), () => setFixedIp(f.io, { mac: A, ip: '192.168.8.9' }), () => setAutoUpdate(f.io, false)]) await assert.rejects(go(), isNoChange);
  assert.equal(f.posts.length, 0); assert.deepEqual(f.pages, ['js/virtualserver.js', 'js/virtualserver-virtualserver-vue.js']);
});
test('فتح منفذ: نفس حقول الصفحة وترتيبها، والقديم يبقى', async () => {
  const old = srv('Cam', 8000, '192.168.8.110'), f = fake({ servers: old });
  await addPort(f.io, rule({ from: 3074, to: 3080, name: 'بلاي PS5' }));
  assert.deepEqual(f.posts, [['security/virtual-servers', `<Servers>${old}<Server><VirtualServerIPName>PS5</VirtualServerIPName><VirtualServerStatus>1</VirtualServerStatus><VirtualServerRemoteIP></VirtualServerRemoteIP><VirtualServerWanPort>3074</VirtualServerWanPort><VirtualServerWanEndPort>3080</VirtualServerWanEndPort><VirtualServerLanPort>3074</VirtualServerLanPort><VirtualServerLanEndPort>3080</VirtualServerLanEndPort><VirtualServerIPAddress>192.168.8.120</VirtualServerIPAddress><VirtualServerProtocol>0</VirtualServerProtocol></Server></Servers>`]]);
});
test('فتح منفذ: محجوز، متعارض، عنوان غلط ← ما نرسل شي', async () => {
  const f = fake({ servers: srv('Cam', 8000, '192.168.8.110', '6') });
  for (const bad of [{ from: 500, to: 500 }, { from: 49990, to: 50001 }, { from: 7999, to: 8001 }, { from: 0, to: 0 }, { from: 9, to: 8 }, { ip: '192.168.8.1' }, { ip: '192.168.9.5' }, { ip: '192.168.8.255' }, { ip: 'x' }]) await assert.rejects(addPort(f.io, rule(bad)), isNoChange);
  assert.equal(f.posts.length, 0);
  await addPort(f.io, rule({ from: 8000, to: 8000, proto: 'udp' })); // TCP و UDP ما يتعارضون
  assert.equal(f.posts.length, 1);
});
test('إطفاء وحذف منفذ', async () => {
  const a = srv('A', 1000, '192.168.8.5'), b = srv('B', 2000, '192.168.8.6'), f = fake({ servers: a + b });
  const p = rule({ ip: '192.168.8.6', from: 2000, to: 2000 });
  await editPort(f.io, p, false); assert.equal(f.posts[0][1], `<Servers>${a}${b.replace('Status>1<', 'Status>0<')}</Servers>`);
  await editPort(f.io, p); assert.equal(f.posts[1][1], `<Servers>${a}</Servers>`);
  await assert.rejects(editPort(f.io, rule()), isNoChange);
});
test('آي بي ثابت: إضافة وحذف وتعارض', async () => {
  const f = fake({ hosts: `<Host><index>1</index><hostname>TV</hostname><HostHw>${A}</HostHw><HostIp>192.168.8.110</HostIp></Host>` });
  await setFixedIp(f.io, { mac: B.toLowerCase(), ip: '192.168.8.120', name: 'PS5' });
  assert.equal(f.posts[0][1], `<Hosts><Host><index>1</index><hostname>TV</hostname><HostHw>${A}</HostHw><HostIp>192.168.8.110</HostIp></Host><Host><index>2</index><hostname>PS5</hostname><HostHw>${B}</HostHw><HostIp>192.168.8.120</HostIp></Host></Hosts>`);
  await assert.rejects(setFixedIp(f.io, { mac: B, ip: '192.168.8.110' }), isNoChange);
  await setFixedIp(f.io, { mac: A, ip: null }); assert.equal(f.posts[1][1], '<Hosts></Hosts>');
});
test('التحديث التلقائي: المفتاحين سوا', async () => {
  const f = fake(); await setAutoUpdate(f.io, false);
  assert.deepEqual(f.posts, [['online-update/autoupdate-config', '<auto_update>0</auto_update><auto_download_trigger>0</auto_download_trigger><ui_download>0</ui_download>'], ['online-update/configuration', '<autoUpdateInterval>1</autoUpdateInterval><server_force_enable>0</server_force_enable>']]);
});
test('آي بي داخلي أو عام', () => {
  assert.deepEqual(['10.1.1.1', '100.70.1.1', '172.20.1.1', '192.168.1.1', '51.1.1.1', '100.10.1.1', '', '0.0.0.0'].map(privateIp), [true, true, true, true, false, false, undefined, undefined]);
});

/** الواجهة الجديدة (H168-383): مقاطع من كود صفحاتها الحقيقي */
const VUE: Record<string, string> = {
  'js/virtualserver-virtualserver-vue.js': 'VirtualServerRemoteIP VirtualServerWanEndPort VirtualServerLanEndPort VirtualServerMacAddress var c={virtual_server_check_upnp:t.STRING_ONE} commonPost",{name:"virtualServer",data:c',
  'js/dhcp-dhcp-vue.js': 'i.hostname i.HostHw i.HostIp commonPost",{name:"staticAddrInfo",data:i',
  'config/lan/config.xml': '<config><dhcps><ipmacdisplay>1</ipmacdisplay></dhcps></config>',
  'config/webuicfg/config.xml': PAGES['config/webuicfg/config.xml'],
};
const vueFake = (force = '1', o: Parameters<typeof fake>[0] = {}) => {
  const f = fake({ pages: VUE, ...o }), get = f.io.get;
  f.io.get = async p => p === 'global/module-switch' ? `<response><force_update_feature_enabled>${force}</force_update_feature_enabled></response>` : p === 'online-update/configuration' ? '<response><server_force_enable>1</server_force_enable></response>' : get(p);
  return f;
};
test('الواجهة الجديدة: تقرأ القوائم وتفتح منفذ بحقول صفحتها', async () => {
  const old = srv('Cam', 8000, '192.168.8.110'), f = vueFake('1', { servers: old }), r = await readPorts(f.io);
  assert.deepEqual([r.ports?.length, r.portMax, r.fixedIps?.length, r.autoUpdate], [1, 32, 0, true]);
  await addPort(f.io, rule());
  assert.equal(f.posts[0][1], `<virtual_server_check_upnp>1</virtual_server_check_upnp><Servers>${old}${srv('PS5', 3074, '192.168.8.120').replace('<VirtualServerProtocol>', '<VirtualServerMacAddress></VirtualServerMacAddress><VirtualServerProtocol>')}</Servers>`);
  await editPort(f.io, rule({ ip: '192.168.8.110', from: 8000, to: 8000 }));
  assert.equal(f.posts[1][1], '<Servers></Servers>');
});
test('الواجهة الجديدة: UPnP فاتح المنفذ ← نوضح وما نتخطاه', async () => {
  const f = vueFake(); let n = 0;
  f.io.post = async () => { n++; throw Object.assign(new Error('x'), { code: '126001' }); };
  await assert.rejects(addPort(f.io, rule()), isNoChange); assert.equal(n, 1);
});
test('الواجهة الجديدة: التحديث التلقائي بروابط صفحتها', async () => {
  const f = vueFake(); await setAutoUpdate(f.io, false);
  assert.deepEqual(f.posts, [['online-update/autoupdate-config', '<auto_update>0</auto_update><ui_download>0</ui_download>'], ['online-update/forceupdate-config', '<server_force_enable>0</server_force_enable>']]);
  const g = vueFake('0'); await setAutoUpdate(g.io, false); assert.equal(g.posts.length, 1);
});
test('الواجهة الجديدة: الآي بي الثابت مخفي في صفحته ← ما نعرضه', async () => {
  const r = await readPorts(vueFake('1', { pages: { ...VUE, 'config/lan/config.xml': '<ipmacdisplay>0</ipmacdisplay>' } }).io);
  assert.equal(r.fixedIps, undefined); assert.ok(r.ports);
});
