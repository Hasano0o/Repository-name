/** Pro7 «TTL Setting» — النموذج منقول من صفحة العضو (AUTH ٢٣ ديسمبر)، والقيم المخفية معبّاة بقيم تجربة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LuciDriver } from '../src/drivers/luci';

(globalThis as any).__DEV__ = false;
const realST = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: any, ms?: number, ...a: any[]) => realST(f, ms === 4000 ? 0 : ms, ...a);
const STOK = 'a1b2c3d4e5f60718';

function router(o: { menu?: boolean; ignore?: boolean; page?: string } = {}) {
  const st = { on: false, val: '64' }, posts: string[] = [];
  const page = () => o.page ?? `<form method="post" name="cbi" action="/cgi-bin/luci/;stok=${STOK}/admin/ttl/ttl" enctype="multipart/form-data">
<input type="hidden" name="cbi.submit" value="1" />
<input type="hidden" value="1" name="cbi.cbe.ttl.ttl.enabled" />
<input class="cbi-input-checkbox" type="checkbox" id="cbid.ttl.ttl.enabled" name="cbid.ttl.ttl.enabled" value="1"${st.on ? ' checked="checked"' : ''} />
<input type="text" class="cbi-input-text" name="cbid.ttl.ttl.ttl_value" id="cbid.ttl.ttl.ttl_value" value="${st.val}" />
<input class="cbi-button cbi-button-apply" type="submit" name="cbi.apply" value="Save" /></form>`;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string, fin = url) => ({ ok: status < 400, status, url: fin, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/cgi-bin/luci' && init?.method === 'POST') return res(200, `<title>Pro7 - System Status</title>${o.menu === false ? '' : `<a href="/cgi-bin/luci/;stok=${STOK}/admin/ttl/ttl">TTL Setting</a>`}`, `http://${u.host}/cgi-bin/luci/;stok=${STOK}/`);
    if (u.pathname.endsWith('/admin/ttl/ttl')) {
      if (init?.method === 'POST') {
        const b = String(init.body); posts.push(b);
        const v = (n: string) => b.match(new RegExp(`name="${n.replace(/\./g, '\\.')}"\\r\\n\\r\\n([^\\r]*)`))?.[1];
        assert.equal(v('cbi.submit'), '1'); assert.equal(v('cbi.apply'), 'Save');
        if (!o.ignore) { st.on = v('cbid.ttl.ttl.enabled') === '1'; st.val = v('cbid.ttl.ttl.ttl_value') ?? ''; }
      }
      return res(200, page());
    }
    return res(404, '');
  };
  return { st, posts };
}
async function login() { const d = new LuciDriver(); await d.login('192.168.1.1', 'admin', 'admin'); return d; }

test('Pro7 TTL: تشغيل · نفس القيمة · إطفاء يخلي الرقم', async () => {
  const r = router(); const d = await login();
  const it = (await d.getLabs!())[0];
  assert.equal(it.value, 'off'); assert.deepEqual(it.options!.map(o => o.value), ['off', '64', '65', '128']);
  assert.match(String(await d.runLab!('ttl', '65')), /65/);
  assert.deepEqual(r.st, { on: true, val: '65' });
  await d.runLab!('ttl', '65');
  assert.equal(r.posts.length, 1, 'نفس القيمة ما تنرسل');
  assert.equal((await d.getLabs!())[0].value, '65');
  await d.runLab!('ttl', 'off');
  assert.deepEqual(r.st, { on: false, val: '65' });
});
test('Pro7 TTL: قيمة غلط أو صفحة مختلفة ← ولا إرسال · ما تغيّر ← خطأ', async () => {
  let r = router(); let d = await login();
  for (const v of ['0', '256', 'abc', undefined]) await assert.rejects(d.runLab!('ttl', v), (e: any) => e.noChange === true);
  assert.equal(r.posts.length, 0);
  r = router({ page: '<form name="cbi"><input type="text" name="cbid.x.y.z" value="1"></form>' }); d = await login();
  assert.deepEqual(await d.getLabs!(), []);
  await assert.rejects(d.runLab!('ttl', '64'), (e: any) => e.noChange === true);
  assert.equal(r.posts.length, 0);
  router({ ignore: true }); d = await login();
  await assert.rejects(d.runLab!('ttl', '65'), /مختلفة/);
});
test('Pro7 بدون صفحة TTL في القائمة ← ما تطلع الميزة', async () => {
  router({ menu: false }); const d = await login();
  assert.equal(d.getLabs, undefined);
});
