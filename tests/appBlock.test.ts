/** قسم العائلة: حجب التطبيقات — المنطق + الحفظ بأمان على راوتر محاكى + صيغة هواوي وZTE */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPS, appState, applyApps, blockedApps, blockedMacs, clearScope, saveBlocks, verify, UrlBlock } from '../src/utils/appBlockCore';
import { enableUrlFilter, getExtras, setUrlBlocks } from '../src/drivers/huawei/extras';
import { zteSetUrlBlocks } from '../src/drivers/zte/extras';

const KID = '3C:22:FB:7E:10:42', TV = '58:D5:6E:01:C9:77';
const app = (id: string) => APPS.find(a => a.id === id)!;

test('النطاقات: بدون تكرار بين التطبيقات، وما فيه نطاق قصير يحجب غيره', () => {
  const all = APPS.flatMap(a => a.domains);
  assert.equal(new Set(all).size, all.length);
  for (const d of all) for (const other of ['netflix.com', 'dropbox.com', 'google.com', 'googleapis.com', 'apple.com', 'stc.com.sa']) assert.ok(!other.includes(d), d);
});
test('حجب جهاز ما يمس جهاز ثاني ولا مواقع العضو', () => {
  const mine: UrlBlock[] = [{ url: 'example.com', macs: [] }];
  const a = applyApps(mine, { tiktok: true }, KID);
  const b = applyApps(a, { tiktok: true, youtube: true }, TV.toLowerCase());
  assert.equal(appState(b, app('tiktok'), KID), 'on');
  assert.deepEqual(blockedApps(b, TV).map(x => x.id), ['tiktok', 'youtube']);
  assert.deepEqual(blockedMacs(b).sort(), [KID, TV].sort());
  const c = clearScope(b, TV);
  assert.deepEqual(c, a);
  assert.deepEqual(clearScope(c, KID), mine);
});
test('محجوب على الكل: الجهاز يشوفه «على الكل» وما ينشال عنه لحاله', () => {
  const all = applyApps([], { snapchat: true }, '');
  assert.equal(appState(all, app('snapchat'), KID), 'all');
  assert.deepEqual(applyApps(all, { snapchat: false }, KID), all);
  assert.deepEqual(applyApps(all, { snapchat: false }, ''), []);
  // إزالة «الكل» ما تشيل حجب جهاز خاص
  const one = applyApps([], { x: true }, KID);
  assert.deepEqual(clearScope(one, ''), one);
});
test('ZTE (١٠ خانات): نطاقين لكل تطبيق', () => {
  assert.equal(applyApps([], { tiktok: true, youtube: true }, '', 10).length, 4);
});

function fake(start: UrlBlock[], quirk?: 'ignoreMacs' | 'max3', max?: number) {
  let cur = start; const writes: UrlBlock[][] = [];
  return { writes, get cur() { return cur; }, d: {
    getExtras: async () => ({ urlBlocks: JSON.parse(JSON.stringify(cur)) as UrlBlock[], urlBlockMax: max }),
    setUrlBlocks: async (l: UrlBlock[]) => { writes.push(l); cur = quirk === 'ignoreMacs' ? l.map(x => ({ ...x, macs: [] })) : quirk === 'max3' ? l.slice(0, 3) : l; },
  } };
}
test('الحفظ: ينحفظ ويتأكد، وبدون تغيير ما يكتب', async () => {
  const f = fake([]);
  const got = await saveBlocks(f.d, c => applyApps(c, { whatsapp: true }, KID), 0);
  assert.equal(verify(got, f.cur), 'ok'); assert.equal(f.writes.length, 1);
  await saveBlocks(f.d, c => applyApps(c, { whatsapp: true }, KID), 0);
  assert.equal(f.writes.length, 1);
});
test('راوتر يتجاهل الجهاز ويحجب الكل ← نرجّع القائمة ونقول', async () => {
  const f = fake([], 'ignoreMacs');
  await assert.rejects(saveBlocks(f.d, c => applyApps(c, { whatsapp: true }, KID), 0), /الأجهزة المختارة[\s\S]*رجّعنا/);
  assert.deepEqual(f.cur, []);
});
test('راوتر يقص القائمة ← نرجّع القديمة', async () => {
  const old = [{ url: 'example.com', macs: [] }];
  const f = fake(old, 'max3');
  await assert.rejects(saveBlocks(f.d, c => applyApps(c, { tiktok: true }, ''), 0), /ما حفظ القائمة كاملة[\s\S]*رجّعنا/);
  assert.deepEqual(f.cur, old);
});
test('فوق حد الصفحة أو القائمة ما انقرت ← ولا كتابة', async () => {
  const f = fake(Array.from({ length: 9 }, (_, i) => ({ url: `s${i}.com`, macs: [] })), undefined, 10);
  await assert.rejects(saveBlocks(f.d, (c, e) => applyApps(c, { tiktok: true }, '', e.urlBlockMax), 0), /10 مواقع/);
  assert.equal(f.writes.length, 0);
  let wrote = false;
  await assert.rejects(saveBlocks({ getExtras: async () => ({}), setUrlBlocks: async () => { wrote = true; } }, c => c, 0), /ما قدرنا نقرأ/);
  assert.equal(wrote, false);
});

test('هواوي: الكتابة تنقرأ نفسها، وجدار الحماية الطافي ينكشف', async () => {
  let body = '<urlfilters></urlfilters>';
  let fw = '1', dev = '1', white = '0', sent = '';
  const io: any = {
    get: async (p: string) => p === 'security/url-filter' ? `<response>${body}</response>`
      : p === 'security/firewall-switch' ? `<response><FirewallMainSwitch>1</FirewallMainSwitch><firewallurlfilterswitch>${fw}</firewallurlfilterswitch><FirewallIPFilterSwitch>0</FirewallIPFilterSwitch><firewallmainswitchdisplayenable>1</firewallmainswitchdisplayenable></response>`
      : p === 'security/feature-switch' ? `<response><url_devmac_enable>${dev}</url_devmac_enable><url_whitelist_display>1</url_whitelist_display></response>`
      : p === 'security/white-url-filter' ? `<response><currentmode>${white}</currentmode></response>`
      : '<error><code>100002</code></error>',
    page: async () => '<config><urlfilter><number>20</number></urlfilter></config>',
    post: async (p: string, b: string) => { if (p === 'security/firewall-switch') { sent = b; return '<response>OK</response>'; } assert.equal(p, 'security/url-filter'); body = b; return '<response>OK</response>'; },
  };
  const want = applyApps([], { tiktok: true }, KID);
  await setUrlBlocks(io, want);
  const ex = await getExtras(io);
  assert.equal(verify(want, ex.urlBlocks!), 'ok');
  assert.equal(ex.urlBlockPerDevice, true); assert.equal(ex.urlFilterOff, undefined);
  fw = '0';
  assert.equal((await getExtras(io)).urlFilterOff, true);
  assert.equal(ex.urlBlockMax, 20);
  await enableUrlFilter(io);
  assert.equal(sent, '<FirewallMainSwitch>1</FirewallMainSwitch><firewallurlfilterswitch>1</firewallurlfilterswitch><FirewallIPFilterSwitch>0</FirewallIPFilterSwitch>');
  // موديل قديم: ما يخصص جهاز ← كل الأجهزة. والموقع المطفي (status 0) يبقى وما ينحسب محجوب
  dev = '0'; body = '<urlfilters><urlfilter><value>old.com</value><status>0</status></urlfilter></urlfilters>';
  const o = await getExtras(io);
  assert.equal(o.urlBlockPerDevice, undefined); assert.deepEqual(o.urlBlocks, []);
  await setUrlBlocks(io, applyApps([], { whatsapp: true }, '', 16));
  assert.match(body, /old\.com<\/value><status>0/); assert.equal((await getExtras(io)).urlBlocks!.length, 2);
  // «المسموح بس»
  white = '1';
  const w = await getExtras(io);
  assert.equal(w.urlBlocks, undefined); assert.equal(w.urlFilterWhite, true);
});
test('ZTE: الإضافة والحذف بأوامر صفحته', async () => {
  let cur = ['example.com'];
  const io: any = { get: async () => ({ websURLFilters: cur.join(';') }), act: async (b: any) => {
    if (b.goformId === 'URL_FILTER_ADD') cur.push(b.addURLFilter);
    else { const del = b.url_filter_delete_id.split(';').filter(Boolean).map(Number); cur = cur.filter((_, i) => !del.includes(i)); }
    return JSON.stringify({ result: 'success' });
  } };
  const list = () => cur.map(url => ({ url, macs: [] as string[] }));
  await zteSetUrlBlocks(io, applyApps(list(), { snapchat: true }, '', 10));
  assert.deepEqual(cur, ['example.com', 'snapchat.com', 'sc-gw.com']);
  await zteSetUrlBlocks(io, clearScope(list(), ''));
  assert.deepEqual(cur, ['example.com']);
});
