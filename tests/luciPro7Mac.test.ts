/** Pro7: الأجهزة المتصلة + فلتر MAC — النماذج من صفحات العضو (AUTH ٢٣ ديسمبر). صفوف الجدول وأزرارها مفترضة على نمط LuCI (كان فاضي في الملف) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LuciDriver } from '../src/drivers/luci';
import { pro7Devices } from '../src/drivers/luci/pro7mac';

(globalThis as any).__DEV__ = false;
const realST = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: any, ms?: number, ...a: any[]) => realST(f, ms === 4000 ? 0 : ms, ...a);
const STOK = 'a1b2c3d4e5f60718', R = `/cgi-bin/luci/;stok=${STOK}`;
const A = 'AA:BB:CC:00:00:01', B = 'AA:BB:CC:00:00:02';
const wifi = JSON.stringify([
  { ssid: 'Pro7', name: 'ssid1', assoclist: '' }, { ssid: 'x', name: 'ssid2', assoclist: [] },
  { ssid: 'Pro7_5G', name: 'ssid5', assoclist: { 1: { mac: 'aa:bb:cc:00:00:01', index: '1', rssi: '-64', sta_ip: '192.168.1.134', sta_name: 'phone ' } } }]);
const lan = JSON.stringify({ leases: [
  { hostname: 'phone', ipaddr: '192.168.1.134', macaddr: 'aabbcc000001', expires: 9 },
  { hostname: 'tv', ipaddr: '192.168.1.148/24', macaddr: 'aabbcc000002', expires: 9 },
  { hostname: '?', ipaddr: '192.168.1.9', macaddr: 'aabbcc000003', expires: 9 }],
  arplist: [{ dest: '192.168.1.148', mac: 'aa:bb:cc:00:00:02', dev: 'br-lan', reachable: true }, { dest: '192.168.1.9', mac: 'aa:bb:cc:00:00:03', dev: 'br-lan', reachable: false }] });

function router(o: { mode?: string; on?: boolean; ignore?: boolean; btn?: (i: number) => string; menu?: boolean; rules?: string[] } = {}) {
  const st = { rules: [...(o.rules ?? [])] }, posts: string[] = [];
  const btn = o.btn ?? ((i: number) => `<input class="cbi-button cbi-input-remove" type="submit" name="cbid.table.${i}.__del" value="Delete" />`);
  const mac = () => `<form method="post" name="cbi" action="${R}/admin/system/security/security_mac" enctype="multipart/form-data">
<input type="hidden" name="cbi.submit" value="1" /><input type="submit" value="Save" class="hidden" />
<form method="post" action="x"><input type="hidden" name="cbi.submit" value="1" />
<input type="text" name="cbid.firewall.1.whitelist_enable" id="cbid.firewall.1.whitelist_enable" value="Black list" readonly="true" />
<input type="text" name="cbid.firewall.1.name" id="cbid.firewall.1.name" value="" />
<select id="cbid.firewall.1.time_rule" name="cbid.firewall.1.time_rule" size="1"><option id="t0" value="0">Always</option></select>
<input type="text" name="cbid.firewall.1.s_mac" id="cbid.firewall.1.s_mac" value="" /> e.g. e8:4e:06:00:00:00
<input class="cbi-button cbi-input-add" type="submit" name="cbid.firewall.1.__add" id="cbid.firewall.1.__add" value="Add" />
<fieldset class="cbi-section" id="cbi-table-table"><table class="cbi-section-table"><tr class="cbi-section-table-titles"><th>Name</th></tr>
${st.rules.map((m, i) => `<tr class="cbi-section-table-row"><td><div>Rule${i}</div></td><td><div>${m}</div></td><td>Always</td><td>Black list</td><td>${btn(i + 1)}</td></tr>`).join('') || '<tr><td colspan="5"><em>This section contains no values yet</em></td></tr>'}
</table></fieldset></form></form>`;
  const sec = `<form method="post" name="cbi" action="x"><input type="hidden" name="cbi.submit" value="1" />
<input type="hidden" value="1" name="cbi.cbe.firewall.globals.enable" /><input type="checkbox" name="cbid.firewall.globals.enable" value="1" checked="checked" />
<select name="cbid.firewall.globals.whitelist_enable"><option value="1"${o.mode === '1' ? ' selected="selected"' : ''}>White list</option><option value="0"${o.mode === '1' ? '' : ' selected="selected"'}>Black list</option></select>
<input type="hidden" value="1" name="cbi.cbe.firewall.globals.mac_enable" /><input type="checkbox" name="cbid.firewall.globals.mac_enable" value="1"${o.on === false ? '' : ' checked="checked"'} />
<input type="submit" name="cbi.apply" value="Save" /></form>`;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, fin = url) => ({ ok: status < 400, status, url: fin, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, `<title>Pro7 - System Status</title>${o.menu === false ? '' : `<a href="${R}/admin/status/wifi">w</a><a href="${R}/admin/system/security">Security</a>`}`, `http://${u.host}${R}/`);
    if (u.pathname.endsWith('/admin/status/wifi')) return res(200, wifi);
    if (u.pathname.endsWith('/admin/status/lan')) return res(200, lan);
    if (u.pathname.endsWith('/security_general')) { assert.ok(init?.method !== "POST"); return res(200, sec); }
    if (u.pathname.endsWith('/security_mac')) {
      if (init?.method === 'POST') {
        const b = String(init.body); posts.push(b);
        const v = (n: string) => b.match(new RegExp(`name="${n.replace(/\./g, '\\.')}"\\r\\n\\r\\n([^\\r]*)`))?.[1];
        const del = b.match(/name="cbid\.table\.(\d+)\.__del"/)?.[1];
        if (!o.ignore) {
          if (del) st.rules.splice(Number(del) - 1, 1);
          else if (v('cbid.firewall.1.__add') === 'Add') { assert.equal(v('cbid.firewall.1.time_rule'), '0'); assert.match(v('cbid.firewall.1.name')!, /^[\w-]{1,32}$/); st.rules.push(v('cbid.firewall.1.s_mac')!); }
        }
      }
      return res(200, mac());
    }
    return res(404, '');
  };
  return { st, posts };
}
async function login() { const d = new LuciDriver(); await d.login('192.168.1.1', 'admin', 'admin'); return d; }
const nc = (e: any) => e.noChange === true;

test('Pro7 الأجهزة: واي فاي + كيبل متصل، والمنقطع ما يطلع', async () => {
  router(); const d = await login();
  assert.deepEqual(await d.getDevices!(), [{ mac: A, ip: '192.168.1.134', name: 'phone' }, { mac: B, ip: '192.168.1.148', name: 'tv' }]);
  assert.equal(pro7Devices('', lan).length, 3, 'بدون الواي فاي ← كل العقود');
  assert.throws(() => pro7Devices('', ''));
});
test('Pro7 الحظر: يضيف مرة · يطلع في المحظورين · فك الحظر يحذف صفه بس', async () => {
  const r = router({ rules: ['aa:bb:cc:00:00:02'] }); const d = await login();
  await d.blockDevice!(A, true, 'جوال'); await d.blockDevice!(A, true);
  assert.equal(r.posts.length, 1); assert.deepEqual(r.st.rules, [B.toLowerCase(), A.toLowerCase()]);
  assert.deepEqual((await d.getBlockedDevices!()).map(x => x.mac), [B, A]);
  await d.blockDevice!(A, false);
  assert.deepEqual(r.st.rules, [B.toLowerCase()]); assert.ok(!r.posts[1].includes("__add"));
  await d.blockDevice!(A, false); assert.equal(r.posts.length, 2);
});
test('Pro7 فك الحظر: قاعدتين لنفس الجهاز تنحذف الثنتين', async () => {
  const r = router({ rules: [A, B, A] }); const d = await login();
  await d.blockDevice!(A, false); assert.deepEqual(r.st.rules, [B]);
});
test('Pro7 الحظر: قائمة بيضاء أو الفلتر مطفي أو MAC غلط ← ولا إرسال', async () => {
  for (const o of [{ mode: '1' }, { on: false }]) { const r = router(o); const d = await login(); await assert.rejects(d.blockDevice!(A, true), nc); assert.equal(r.posts.length, 0); }
  const r = router(); const d = await login(); await assert.rejects(d.blockDevice!('zz', true), nc); assert.equal(r.posts.length, 0);
});
test('Pro7 فك الحظر: زر ما نعرفه ← ما نضغط شي · ما تغيّر ← خطأ', async () => {
  for (const btn of [() => '<input type="submit" name="cbid.table.1.__edit" value="Edit" />', () => '']) {
    const r = router({ rules: [A], btn }); const d = await login(); await assert.rejects(d.blockDevice!(A, false), nc); assert.equal(r.posts.length, 0);
  }
  router({ rules: [A], ignore: true }); let d = await login(); await assert.rejects(d.blockDevice!(A, false), /لسا/);
  router({ ignore: true }); d = await login(); await assert.rejects(d.blockDevice!(A, true), /ما طلع/);
});
test('بدون الصفحتين في القائمة ← ما تطلع الميزة', async () => {
  router({ menu: false }); const d = await login();
  assert.equal(d.blockDevice, undefined); assert.equal(d.getDevices, undefined);
});
