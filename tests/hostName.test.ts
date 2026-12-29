/** نوع الشبكة لكل جهاز + كتابة الاسم في الراوتر. الردود بنفس خانات الراوترات الحقيقية، والقيم مصطنعة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hwHosts, hwMerge, hwRename, nameBytes, ngKind, ontKind, saveName, suKind, zteNames, zteRename, zteWifi, zxKind } from '../src/drivers/hostName';
import { fhKind } from '../src/drivers/fiberhome/v2extra';
import { srtKind } from '../src/drivers/srt/parse';
import { zxNameable, zxNameOf, zxNamePayload } from '../src/drivers/zyxel/wired';
import { userDevices } from '../src/drivers/hgont/parse';
import { aliasReq, nameShown } from '../src/drivers/hgont/x6';

const A = 'AA:BB:CC:00:00:01', B = 'AA:BB:CC:00:00:02', C = 'AA:BB:CC:00:00:03';
const now = async () => {};
const host = (o: object) => ({ ID: 'InternetGatewayDevice.LANDevice.1.Hosts.Host.12.', InterfaceType: 'Wireless', Frequency: '5GHz', ...o });

test('هواوي: 2.4 و5 والكيبل من HostInfo، والاسم المكتوب في الراوتر يغلب', () => {
  const h = hwHosts(JSON.stringify([
    host({ MACAddress: A, HostName: 'HONOR-X6c', ActualName: 'جوال أبوي' }),
    host({ MACAddress: B, HostName: 'tv', ActualName: B.replace(/:/g, '-'), Frequency: '2.4GHz' }),
    host({ MACAddress: C, HostName: 'pc', ActualName: 'pc', InterfaceType: 'Ethernet', Frequency: '' }),
  ]));
  const l = hwMerge([{ mac: A, name: 'HONOR-X6c' }, { mac: B, name: 'tv' }, { mac: C, name: 'pc' }, { mac: 'AA:BB:CC:00:00:09', name: 'x' }], h);
  assert.deepEqual(l.map(d => [d.name, d.wifi]), [['جوال أبوي', '5'], ['tv', '2.4'], ['pc', 'wired'], ['x', undefined]]);
  assert.equal(l[0].hostName, 'HONOR-X6c');
  assert.equal(hwHosts('<error/>'), null);
  assert.deepEqual(hwMerge([{ mac: A }], null), [{ mac: A }]);
});

test('هواوي: يرسل ID الراوتر والاسم ويتأكد إنه انحفظ', async () => {
  let name = 'old'; const posts: string[] = [];
  const io = (keep: boolean) => ({
    hosts: async () => JSON.stringify([host({ MACAddress: A, HostName: 'old', ActualName: name })]),
    post: async (b: string) => { posts.push(b); if (keep) name = b.match(/<ActualName>(.*)<\/ActualName>/)![1]; },
  });
  await hwRename(io(true), A, ' جوال أبوي ', now);
  assert.deepEqual(posts, ['<ID>InternetGatewayDevice.LANDevice.1.Hosts.Host.12.</ID><ActualName>جوال أبوي</ActualName>']);
  await assert.rejects(hwRename(io(false), A, 'ثاني', now), /ما حفظه/);
  posts.length = 0;
  await assert.rejects(hwRename(io(true), A, 'ا'.repeat(33), now), /طويل/);
  await assert.rejects(hwRename(io(true), A, 'a<b', now), /الرموز/);
  await assert.rejects(hwRename(io(true), B, 'x', now), /ما لقينا/);
  assert.equal(posts.length, 0);
  assert.equal(nameBytes('aب'), 3);
});

test('ZTE: النطاق بنفس شرط الصفحة، وقيمة غريبة ← بدون نطاق', () => {
  assert.deepEqual(['1', '3', '4', '6', '', undefined, 'LAN'].map(zteWifi), ['2.4', '5', '5', '5', undefined, undefined, undefined]);
});

test('ZTE: EDIT_HOSTNAME بالماك مثل ما يكتبه الراوتر، والتأكد من hostNameList', async () => {
  const devs: any[] = []; const sent: any[] = [];
  const io = (keep = true, reply = '{"result":"success"}') => ({
    getRaw: async (f: string): Promise<any> => (f === 'station_list' ? { station_list: [{ mac_addr: A.toLowerCase(), hostname: 'x' }] } : f === 'hostNameList' ? { devices: devs } : {}),
    act: async (b: Record<string, string>) => { sent.push(b); if (keep) devs.push({ mac: b.mac, hostname: b.hostname }); return reply; },
    refused: () => new Error('رفض'),
  });
  await zteRename(io(), A, 'جوال أبوي', now);
  assert.deepEqual(sent, [{ goformId: 'EDIT_HOSTNAME', mac: A.toLowerCase(), hostname: 'جوال أبوي' }]);
  assert.equal(zteNames({ devices: devs }).get(A), 'جوال أبوي');
  assert.equal(zteNames({ hostNameList: '' }).size, 0);
  await assert.rejects(zteRename(io(false), A, 'ثاني', now), /ما حفظه/);
  await assert.rejects(zteRename(io(false, '{"result":"failure"}'), A, 'ثالث', now), /رفض/);
  sent.length = 0;
  await assert.rejects(zteRename(io(), A, 'x'.repeat(21), now), /٢٠/);
  await assert.rejects(zteRename(io(), A, 'a;b', now), /الرموز/);
  await assert.rejects(zteRename(io(), B, 'x', now), /ما لقينا/);
  assert.equal(sent.length, 0);
});

test('نوع الشبكة لباقي العائلات، والقيمة الغريبة ← بدون علامة', () => {
  assert.deepEqual(['Wi-Fi 2.4GHz', 'Wi-Fi 5GHz', 'Ethernet', 'Unknown', undefined].map(zxKind), ['2.4', '5', 'wired', undefined, undefined]);
  assert.deepEqual(['main_2.4g', 'guest_5g', 'mlo', ''].map(ngKind), ['2.4', '5', undefined, undefined]);
  assert.deepEqual(['0', '1', '3', '14', '99', undefined].map(suKind), ['wired', '2.4', '5', '5', undefined, undefined]);
  assert.deepEqual(['LAN1', 'SSID1', 'SSID5', 'LAN0', 'SSID0', '--'].map(ontKind), ['wired', '2.4', '5', undefined, undefined, undefined]);
  assert.deepEqual(['IGD.LANDevice.1.WLANConfiguration.1', 'IGD.LANDevice.1.WLANConfiguration.9.', 'IGD.LANDevice.1.LANEthernetInterfaceConfig.2', ''].map(x => fhKind(x, 9)), ['2.4', '5', 'wired', undefined]);
  assert.equal(fhKind('IGD.LANDevice.1.WLANConfiguration.1', 0), undefined);
  assert.deepEqual([{ rt_hosts_wifi_ap_index: 3 }, { rt_hosts_type: 'eth' }, { rt_hosts_type: 'wifi', rt_hosts_wifi_ap_index: 4 }, { rt_hosts_type: 'wifi', rt_hosts_wifi_ap_index: 1 }, { rt_hosts_type: 'usb' }].map(srtKind), ['5', 'wired', '5', '2.4', undefined]);
});

test('زيكسل: الاسم بنفس نموذج الصفحة، والحظر يبقى مثل ما هو', () => {
  const o = { lanhosts: [{ PhysAddress: 'aa:bb:cc:00:00:01', DeviceName: 'tv', curHostName: 'TV', icon: 'itv', Active: true, Internet_Blocking_Enable: true, X_ZYXEL_ConnectionType: 'Wi-Fi 5GHz' }] };
  assert.equal(zxNameable(o), true); assert.equal(zxNameable({ lanhosts: [{ PhysAddress: 'aa:bb:cc:00:00:01' }] }), false);
  assert.deepEqual(zxNamePayload(o, A, 'شاشة'), { HostName: 'شاشة', DeviceIcon: 'itv', MacAddress: 'aa:bb:cc:00:00:01', Internet_Blocking_Enable: true });
  assert.equal(zxNamePayload(o, B, 'x'), null); assert.equal(zxNameOf(o, A), 'TV');
});

test('هواوي فايبر: الاسم المستعار يغلب، وما يفتح إلا لو الصفحة تعرض الخانة', () => {
  const row = (alias: string) => `new USERDevice("InternetGatewayDevice.LANDevice.1.X_HW_UserDev.4","192\\x2e168\\x2e100\\x2e10","aa\\x3abb\\x3acc\\x3a00\\x3a00\\x3a01","SSID5","DHCP","","Online","WIFI","0\\x3a39","PS5","1","0","0","${alias}","0","1")`;
  const [a, b] = userDevices(`var x = new Array(${row('سوني')},${row('')},null);`);
  assert.deepEqual([a.name, a.hostName, a.type, a.port], ['سوني', 'PS5', '0', 'SSID5']); assert.equal(b.name, 'PS5');
  assert.equal(nameShown("var IsDevTypeFlag = '0';"), false); assert.equal(nameShown("var IsDevTypeFlag = '1';"), true); assert.equal(nameShown(''), false);
  assert.equal(aliasReq('D.1', 'x', '0').path, '/set.cgi?x=D.1&RequestFile=html/bbsp/userdevinfo/userdetdevinfo.asp');
});

test('الجهاز اختفى من القائمة بعد الكتابة ← ما نقول «ما انحفظ»', async () => {
  await assert.rejects(saveName({ raw: 'x', max: 20, write: async () => {}, read: async () => null, wait: now }), /نتأكد/);
});
