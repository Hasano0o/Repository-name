/** حجب المواقع لغير هواوي وZTE: راوتر محاكى بنفس ردود/أوامر صفحة كل عائلة، والحفظ من saveBlocks نفسها */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyApps, clearScope, enableFilter, saveBlocks } from '../src/utils/appBlockCore';
import * as u from '../src/drivers/urlFilter';

type Drv = { getExtras: () => Promise<u.UrlPart>; setUrlBlocks: (l: u.UrlB[]) => Promise<void>; enableUrlFilter: () => Promise<void> };
/** نفس السيناريو لكل عائلة: حجب تطبيقين مع بقاء موقع العضو ← إزالة ← القائمة القديمة */
async function cycle(d: Drv, mine: string[]) {
  const on = await saveBlocks(d, (c, e: any) => applyApps(c, { tiktok: true, snapchat: true }, '', e.urlBlockMax, e.urlBlockNoDash), 0);
  const urls = on.map(x => x.url);
  for (const x of [...mine, 'tiktokv.com', 'snapchat.com']) assert.ok(urls.includes(x), x);
  assert.equal((await d.getExtras()).urlFilterOff, undefined);
  const off = await saveBlocks(d, c => clearScope(c, ''), 0);
  assert.deepEqual(off.map(x => x.url), mine);
}

function srt(type: string, init: Record<number, string> = {}, main = 'enable') {
  const st = { type, slots: Array.from({ length: 32 }, (_, i) => init[i] ?? ''), sent: [] as any[] };
  const io: u.SrtIo = {
    mg: async keys => Object.fromEntries(keys.map(k => [k, k === 'rt_urlfilter_type' ? st.type : k === 'rt_firewall_main_switch' ? main : st.slots[+k.split('_').pop()!]])),
    set: async b => {
      st.sent.push(b);
      if (b.rt_obj_opt_type === 'switch') { st.type = b.rt_urlfilter_type; return; }
      const id = b.rt_obj_value_info.split(',')[0];
      if (b.rt_obj_opt_type === 'del') st.slots[st.slots.findIndex(x => x.split(',')[0] === id && x !== '')] = '';
      else if (b.rt_obj_opt_type === 'modify') st.slots[st.slots.findIndex(x => x !== '' && x.split(',')[0] === id)] = b.rt_obj_value_info;
      else { assert.equal(st.type, 'blacklist'); assert.equal(st.slots[+id], ''); st.slots[+id] = b.rt_obj_value_info; }
    },
  };
  return { st, d: { getExtras: () => u.srtUrlRead(io), setUrlBlocks: (l: u.UrlB[]) => u.srtUrlSet(io, l), enableUrlFilter: () => u.srtUrlOn(io) } };
}
test('SRT858M: الدورة كاملة، والفلتر الطافي الفاضي يشتغل مع أول حجب', async () => {
  await cycle(srt('blacklist', { 0: '0,example.com,enable' }).d, ['example.com']);
  const f = srt('disablefilter');
  await cycle(f.d, []);
  assert.deepEqual(f.st.sent[0], { rt_obj_opt_type: 'switch', rt_urlfilter_type: 'blacklist' });
  assert.deepEqual(f.st.sent[1], { rt_obj_opt_type: 'add', rt_obj_value_info: '0,snapchat.com,enable' });
});
test('SRT858M: صف مطفي ينتشغل بـ modify، والخانة الأخيرة المليانة ترجع لأول فراغ', async () => {
  const f = srt('blacklist', { 0: '0,tiktok.com,disable', 31: '31,example.com,enable' });
  assert.deepEqual((await f.d.getExtras()).urlBlocks!.map(x => x.url), ['example.com']);
  await f.d.setUrlBlocks([{ url: 'example.com', macs: [] }, { url: 'tiktok.com', macs: [] }, { url: 'x1.com', macs: [] }]);
  assert.equal(f.st.slots[0], '0,tiktok.com,enable'); assert.equal(f.st.slots[1], '1,x1.com,enable');
});
test('طافي وفيه مواقع العضو ← ما نكتب، وبعد زر التشغيل يمشي', async () => {
  const f = srt('disablefilter', { 0: '0,example.com,enable' });
  const ex = await f.d.getExtras();
  assert.ok(ex.urlFilterOff && ex.urlFilterCanOn);
  await assert.rejects(saveBlocks(f.d, c => applyApps(c, { tiktok: true }, ''), 0), (e: any) => /شغّل الفلتر أول/.test(e.message) && !/رجّعنا/.test(e.message));
  assert.equal(f.st.sent.length, 0);
  await enableFilter(f.d, 0);
  await cycle(f.d, ['example.com']);
});
test('المسموح بس أو ما فيه فلتر ← ما نعرض قائمة ولا نكتب', async () => {
  const f = srt('whitelist', { 0: '0,example.com,enable' });
  assert.deepEqual(await f.d.getExtras(), { urlFilterWhite: true });
  await assert.rejects(f.d.setUrlBlocks([{ url: 'a.com', macs: [] }]), /المسموح بس/);
  assert.deepEqual(await srt('').d.getExtras(), {});
  assert.equal((await srt('blacklist', {}, 'disable').d.getExtras()).urlFilterCanOn, undefined);
  assert.deepEqual(u.ngUrlRead({ accesscontrol: { blocksites: { enabled: true, patternMode: 'Whitelist', patternList: [{}] } } }), { urlFilterWhite: true });
  assert.deepEqual(u.ngUrlRead({}), {});
  assert.deepEqual(await u.oppoUrlRead({ api: async () => ({ ErrorCode: 3 }), must: async () => null }), {});
});

test('OPPO: الإضافة والحذف بالـ ID، والتشغيل بعد أول حجب', async () => {
  let on = 0, n = 5; let l = [] as { ID: number; Domain: string }[];
  const io: u.OppoIo = {
    api: async p => (p.endsWith('GetEnable') ? { Enable: on } : { DomainList: l }),
    must: async (p, d: any) => {
      if (p.endsWith('SetEnable')) on = d.Enable;
      else if (p.endsWith('AddDomain')) l = [...l, { ID: n++, Domain: d.Domain }];
      else if (p.endsWith('DelDomain')) { assert.equal(typeof d.ID, 'number'); l = l.filter(x => x.ID !== d.ID); } else assert.ok(false, p);
    },
  };
  const d = { getExtras: () => u.oppoUrlRead(io), setUrlBlocks: (x: u.UrlB[]) => u.oppoUrlSet(io, x), enableUrlFilter: async () => { await u.oppoUrlOn(io); } };
  await cycle(d, []);
  assert.equal(on, 1);
  l = [{ ID: 1, Domain: 'Example.com' }];
  await cycle(d, ['example.com']);
});
test('Green Packet: insert مع القائمة الحالية، وdelete بنفس العنصر', async () => {
  let on: any = false, n = 1; let l = [] as any[];
  const io: u.GpIo = {
    get: async p => (p.endsWith('config') ? { ServiceEnable: on } : { Forwardings: l.map(x => ({ ...x })) }),
    post: async (p, b: any) => {
      if (p.endsWith('config')) { on = b.ServiceEnable; return; }
      assert.equal(on, true);
      for (const x of b.Forwardings) if (x.OperateType === 'insert') l.push({ IndexId: String(n++), Url: x.Url, OperateType: 'none' });
    },
    del: async (_p, b: any) => { l = l.filter(x => x.IndexId !== b.Forwardings[0].IndexId); },
  };
  const d = { getExtras: () => u.gpUrlRead(io), setUrlBlocks: (x: u.UrlB[]) => u.gpUrlSet(io, x), enableUrlFilter: () => u.gpUrlOn(io) };
  await cycle(d, []);
  l = [{ IndexId: '90', Url: 'example.com', OperateType: 'none' }];
  await cycle(d, ['example.com']);
});
test('D-Link: وضع الحظر قبل الإضافة، وبدون نطاقات فيها شرطة', async () => {
  const st = { enable: 0, mode: 0 }; let n = 1; let l = [] as any[];
  const io: u.DlIo = {
    get: async () => ({ ...st }), list: async (_p, b: any) => { assert.equal(b.mode, 1); return { info: { list: l } }; },
    post: async (p, b: any) => {
      if (p === 'setUrlFilterInfo') Object.assign(st, b);
      else if (p === 'addUrlFilterRule') { assert.equal(st.mode, 1); assert.deepEqual(Object.keys(b), ['urlKey', 'weekDays']); assert.ok(!b.urlKey.includes('-')); l.push({ id: n++, urlKey: b.urlKey, weekDays: 'ANY' }); }
      else if (p === 'delUrlFilter') l = l.filter(x => !String(b.id).split(',').includes(String(x.id)));
      else assert.ok(false, p);
    },
  };
  const d = { getExtras: () => u.dlUrlRead(io), setUrlBlocks: (x: u.UrlB[]) => u.dlUrlSet(io, x), enableUrlFilter: () => u.dlUrlOn(io) };
  await cycle(d, []);
  l = [{ id: 70, urlKey: 'example.com' }];
  await cycle(d, ['example.com']);
  await assert.rejects(d.setUrlBlocks([{ url: 'a-b.com', macs: [] }]), /الشرطة/);
});
test('نتقير: الموقع وفروعه إدخالين وينقرأون موقع واحد، ونمط العضو ما ينلمس', async () => {
  const b: any = { enabled: false, patternMode: 'Blacklist', patternList: [{}] }; let n = 1;
  const io: u.NgIo = {
    model: async () => ({ accesscontrol: { blocksites: JSON.parse(JSON.stringify(b)) } }),
    write: async (f, path) => {
      if (f['accesscontrol.blocksites.enabled']) { assert.equal(path, undefined); b.enabled = true; return; }
      assert.equal(path, '/Forms/accesscontrol');
      if (f.action === 'create') b.patternList.unshift({ id: String(n++), string: f['blocksites.pattern.string'] });
      else b.patternList = b.patternList.filter((x: any) => x.id !== f['blocksites.pattern.id']);
    },
  };
  const d = { getExtras: async () => u.ngUrlRead(await io.model()), setUrlBlocks: (x: u.UrlB[]) => u.ngUrlSet(io, x), enableUrlFilter: () => u.ngUrlOn(io) };
  await cycle(d, []);
  b.patternList = [{ id: '50', string: '*.site.*' }, {}];
  await d.setUrlBlocks([...(await d.getExtras()).urlBlocks!, { url: 'tiktok.com', macs: [] }]);
  assert.deepEqual(b.patternList.filter((x: any) => x.id).map((x: any) => x.string).sort(), ['*.site.*', '*.tiktok.com', 'tiktok.com']);
  await cycle(d, (await d.getExtras()).urlBlocks!.map(x => x.url).filter(x => x === '*.site.*'));
});
