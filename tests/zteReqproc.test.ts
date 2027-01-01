/** Cool4G E815A — واجهة ZTE القديمة على /reqproc/proc_get · proc_post (ملفات «مو مدعوم؟» ٤ و١٠ ديسمبر) على راوتر محاكى */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
(globalThis as any).__DEV__ = false;

const INDEX = '<!DOCTYPE html><html><body><script>document.write("<script data-main=\'js/main\' src=\'js/3rd/require-jquery.js\'></s"+"cript>");</script></body></html>';

function router(o: { password?: string; encode?: boolean | null } = {}) {
  const st: any = {
    logged: false, fail: 5, logins: [] as Record<string, string>[],
    db: {
      cr_version: 'E815A_V1.0.3', hw_version: 'E815A', modem_main_state: 'modem_init_complete',
      network_type: 'LTE', sub_network_type: 'FDD_LTE', network_provider: 'STC', lte_rsrp: '-96', nv_rsrq: '-12', lte_sinr: '', nv_sinr: '9',
      nv_pci: '221', nv_arfcn: '1300', cell_id: '7654321', lte_band: '3', rssi: '-69', signalbar: '4', ppp_status: 'ppp_connected', wan_ipaddr: '10.1.2.3',
    } as Record<string, string>,
  };
  const res = (status: number, text: string) => ({ ok: status < 400, status, url: 'http://192.168.100.1/', headers: { get: () => null }, text: async () => text } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname === '/js/set.js') return o.encode === null ? res(404, '') : res(200, `define(function(){return{DEVICE:"e815a",PASSWORD_ENCODE:${o.encode === false ? 'false' : 'true'},HAS_LOGIN:true}})`);
    if (u.pathname === '/reqproc/proc_get') {
      const out: any = {};
      for (const k of u.searchParams.get('cmd')!.split(',')) out[k] = k === 'loginfo' ? (st.logged ? 'ok' : '') : k === 'psw_fail_num_str' ? String(st.fail) : (st.db[k] ?? '');
      return res(200, JSON.stringify(out));
    }
    if (u.pathname === '/reqproc/proc_post') {
      const b: Record<string, string> = Object.fromEntries(new URLSearchParams(init.body));
      if (b.goformId === 'LOGIN') {
        st.logins.push(b);
        const pw = o.encode === false ? b.password : atob(b.password);
        const ok = pw === (o.password ?? 'admin');
        if (!ok) st.fail--;
        st.logged = ok;
        return res(200, JSON.stringify({ result: ok ? '0' : '3' }));
      }
      if (b.goformId === 'RESET_LEFTTimes') { st.resets = (st.resets ?? 0) + 1; st.fail = 5; return res(200, JSON.stringify({ result: 'success' })); }
      return res(200, JSON.stringify({ result: 'failure' }));
    }
    // أي مسار ثاني يرجّع صفحة البداية (مثل الراوتر الحقيقي)
    return res(200, INDEX);
  };
  return st;
}
const driver = () => { const { ZteReqprocDriver } = require('../src/drivers/zteufi/reqproc'); return new ZteReqprocDriver(); };

test('Cool4G: يتعرف عليه، يدخل بـ base64 بدون username، ويقرأ الإشارة', async () => {
  const st = router();
  const d = driver();
  assert.equal(await d.detect('192.168.100.1'), true);
  assert.match((await d.identify()).label, /E815A/);
  await d.login('192.168.100.1', 'admin', 'admin', { fresh: true });
  assert.equal(st.logins.length, 1);
  assert.equal(st.logins[0].username, undefined);
  assert.equal(st.logins[0].password, btoa('admin'));
  const s = await d.getSignal();
  assert.equal(s.rsrp, -96); assert.equal(s.rsrq, -12); assert.equal(s.sinr, 9); assert.equal(s.pci, '221');
  assert.equal(s.band, 'B3'); assert.equal(s.earfcn, '1300'); assert.equal(s.cellId, '7654321'); assert.equal(s.network, '4G');
  const n = await d.getNetworkInfo();
  assert.equal(n.operator, 'STC'); assert.equal(n.connected, true); assert.equal(n.supports5g, false);
  assert.equal((await d.getCells()).length, 1);
});

test('Cool4G: PASSWORD_ENCODE=false في set.js ← الكلمة عادية', async () => {
  const st = router({ encode: false, password: 'x1' });
  const d = driver();
  await d.detect('192.168.100.1');
  await d.login('192.168.100.1', '', 'x1', { fresh: true });
  assert.equal(st.logins[0].password, 'x1');
});

test('Cool4G: كلمة غلط ← رسالة واضحة · باقي محاولة وحدة ← نوقف قبل ما نرسل', async () => {
  const st = router({ password: 'right' });
  const d = driver();
  await d.detect('192.168.100.1');
  await assert.rejects(d.login('192.168.100.1', '', 'wrong', { fresh: true }), /غلط/);
  st.fail = 1;
  await assert.rejects(d.login('192.168.100.1', '', 'wrong', { fresh: true }), (e: any) => e.code === 'LAST_TRY');
  assert.equal(st.logins.length, 1);
});

test('Cool4G: راوتر يرجّع صفحة لأي مسار ما ينحسب Cool4G · و goform UFI ما يمسكه', async () => {
  (globalThis as any).fetch = async () => ({ ok: true, status: 200, url: 'http://192.168.1.1/', headers: { get: () => null }, text: async () => INDEX } as any);
  assert.equal(await driver().detect('192.168.1.1'), false);
  router();
  const { ZteUfiDriver } = require('../src/drivers/zteufi/index');
  assert.equal(await new ZteUfiDriver().detect('192.168.100.1'), false);
});

test('Cool4G: FULL — ردود القراءة بدون أوامر خطرة', async () => {
  router();
  const d = driver();
  await d.detect('192.168.100.1');
  await d.login('192.168.100.1', '', 'admin', { fresh: true });
  assert.ok(d.afterLoginPages().includes('/js/set.js'));
  const r = await d.fetchAuthPage('/_bandly/reqproc/signal.json');
  assert.ok(r.text.includes('"lte_rsrp"'));
  assert.equal((await d.fetchAuthPage('/reqproc/reboot')).ok, false);
  assert.match(String((await d.getDeviceDetails()).software), /rp-pages-1$/);
});

test('MR46: القفل خلص والعدّاد واقف على ٠ ← نصفّره مثل الصفحة وندخل (بضغطة العضو بس)', async () => {
  const st = router();
  st.fail = 0; st.db.login_lock_time = '0';
  const d = driver();
  await d.detect('192.168.8.1');
  await assert.rejects(d.login('192.168.8.1', 'admin', 'admin'), /بعد 1 دقايق/);
  assert.equal(st.resets, undefined);
  await d.login('192.168.8.1', 'admin', 'admin', { fresh: true });
  assert.equal(st.resets, 1); assert.equal(st.logins.length, 1);
});

test('MR46: القفل لسا شغال ← ما نصفّر ولا نرسل دخول', async () => {
  const st = router();
  st.fail = 0; st.db.login_lock_time = '240';
  const d = driver();
  await d.detect('192.168.8.1');
  await assert.rejects(d.login('192.168.8.1', 'admin', 'admin', { fresh: true }), /بعد 4 دقايق/);
  assert.equal(st.resets, undefined); assert.equal(st.logins.length, 0);
});
