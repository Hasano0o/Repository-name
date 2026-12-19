/**
 * «حجب المواقع» لغير هواوي وZTE goform (١٩ ديسمبر ٢٠٢٦ — طلب حسن: «كمل للاجهزة الاخرى»). يخدم قسم العائلة.
 * كل أمر وحقوله من كود صفحة الراوتر نفسه (ملفات FULL/AUTH لأعضاء):
 *   SRT858M      js/urlfilter.js          router_set_urlfilter_params {rt_obj_opt_type, rt_obj_value_info:"id,domain,status"} · ٣٢ خانة
 *   OPPO T2      chunk-bb1474f6           /DomainFilter/{GetEnable,SetEnable,GetDomainList,AddDomain,DelDomain} · ١٦
 *   Green Packet chunk-2086f916 fireUrlfilt  urlfilterconfig {ServiceEnable} · urlfilterforward {Forwardings:[{IndexId,Url,OperateType}]} · ١٠
 *   D-Link       26.js + 5.js             get/setUrlFilterInfo {enable,mode 1=حظر} · getUrlFilterList · addUrlFilterRule {urlKey,weekDays} · delUrlFilter {id}
 *   Netgear      script.js sitefilter     /Forms/accesscontrol blocksites.pattern.* · accesscontrol.blocksites.enabled
 * كلها على البيت كله (بدون تخصيص جهاز). «القائمة المسموحة» شغالة ← ما نلمس شي.
 * زيكسل متعمّد ما هو هنا: صفحته تقول إن الحجب ما يشتغل على HTTPS.
 * ملف صافي (tests/urlFilter.test.ts).
 */
import { noChange } from './noChange';
import { APPS } from '../utils/appBlockCore';

export interface UrlB { url: string; macs: string[] }
export interface UrlPart { urlBlocks?: UrlB[]; urlBlockMax?: number; urlFilterOff?: boolean; urlFilterCanOn?: boolean; urlFilterWhite?: boolean; urlBlockNoDash?: boolean }
type Row = { id: string; url: string; on?: boolean };

const low = (s: unknown) => String(s ?? '').trim().toLowerCase();
const yes = (v: unknown) => v === true || /^(1|true|enable|on)$/i.test(String(v ?? ''));
const OURS = new Set(APPS.flatMap(a => a.domains));
const toBlocks = (rows: Row[]): UrlB[] => [...new Set(rows.filter(r => r.on !== false).map(r => low(r.url)).filter(Boolean))].map(url => ({ url, macs: [] }));
const wants = (list: UrlB[]) => [...new Set(list.map(x => low(x.url)).filter(Boolean))];
const WHITE = 'فلتر المواقع في راوترك على «المسموح بس» — غيّره من صفحة الراوتر أول. ما غيّرنا شي.';

/** الفلتر طافي وفيه مواقع قديمة أضافها العضو: تشغيله يحجبها معه بدون ما يدري ← يشغّله بنفسه من الزر */
function guardOff(off: boolean, have: string[], want: string[]) {
  if (off && want.some(u => !have.includes(u)) && have.some(u => want.includes(u) && !OURS.has(u))) {
    throw noChange('فلتر المواقع طافي في راوترك وفيه مواقع محفوظة من قبل. شغّل الفلتر أول من صفحة «العائلة»، وبعدها احجب. ما غيّرنا شي.');
  }
}
const diff = (have: string[], want: string[]) => ({ del: have.filter(u => !want.includes(u)), add: want.filter(u => !have.includes(u)) });

// ═══ زين SRT858M ═══
export interface SrtIo { mg(keys: string[]): Promise<Record<string, any>>; set(body: Record<string, string>): Promise<void> }
export const SRT_URL_MAX = 32;
const SRT_KEYS = Array.from({ length: SRT_URL_MAX }, (_, i) => 'rt_urlfilter_black_' + i);
async function srtState(io: SrtIo): Promise<{ type: string; rows: Row[]; next: number } | null> {
  const d = await io.mg(['rt_urlfilter_type', ...SRT_KEYS]);
  const type = String(d.rt_urlfilter_type ?? '');
  if (!/^(disablefilter|blacklist|whitelist)$/.test(type)) return null;
  const rows: Row[] = [];
  let gap = -1, last = -1;
  SRT_KEYS.forEach((k, i) => {
    const p = String(d[k] ?? '').split(',');
    if (p.length < 3) { if (gap < 0) gap = i; return; }
    last = i;
    rows.push({ id: p[0], on: p[p.length - 1] === 'enable', url: p.slice(1, -1).join(',') });
  });
  // نفس صفحته (blackListEndNUll): بعد آخر صف، ولو الأخير مليان ← أول فراغ
  return { type, rows, next: last + 1 < SRT_URL_MAX ? last + 1 : gap };
}
export async function srtUrlRead(io: SrtIo): Promise<UrlPart> {
  const s = await srtState(io);
  if (!s) return {};
  if (s.type === 'whitelist') return { urlFilterWhite: true };
  // صفحته تنبّه لو جدار الحماية الرئيسي طافي (getFirewallSwitchStatus)
  const main = String((await io.mg(['rt_firewall_main_switch']).catch(() => ({} as Record<string, any>))).rt_firewall_main_switch ?? '');
  const fwOff = !!main && main !== 'enable';
  const off = s.type !== 'blacklist';
  return {
    urlBlocks: toBlocks(s.rows), urlBlockMax: SRT_URL_MAX,
    // طافي وفاضي = الوضع الطبيعي: يشتغل لحاله مع أول حجب
    ...(fwOff || (off && s.rows.length) ? { urlFilterOff: true } : {}), ...(off && s.rows.length && !fwOff ? { urlFilterCanOn: true } : {}),
  };
}
export const srtUrlOn = (io: SrtIo) => io.set({ rt_obj_opt_type: 'switch', rt_urlfilter_type: 'blacklist' });
export async function srtUrlSet(io: SrtIo, list: UrlB[]): Promise<void> {
  const want = wants(list);
  let s = await srtState(io);
  if (!s) throw noChange('صفحة راوترك ما فيها فلتر مواقع — ما غيّرنا شي.');
  if (s.type === 'whitelist') throw noChange(WHITE);
  const have = toBlocks(s.rows).map(x => x.url);
  guardOff(s.type !== 'blacklist', have, want);
  const { del, add } = diff(have, want);
  // الأرقام تتغيّر بعد كل أمر ← نقرأ من جديد (مثل الصفحة)
  for (const u of del) {
    const row = s?.rows.find(r => r.on && low(r.url) === u);
    if (row) { await io.set({ rt_obj_opt_type: 'del', rt_obj_value_info: row.id }); s = await srtState(io); }
  }
  if (!add.length) return;
  if (s?.type !== 'blacklist') { await srtUrlOn(io); s = await srtState(io); }
  for (const u of add) {
    if (!s) throw new Error('ما قدرنا نقرأ قائمة الحجب من الراوتر');
    const same = s.rows.find(r => low(r.url) === u);
    if (same) await io.set({ rt_obj_opt_type: 'modify', rt_obj_value_info: `${same.id},${u},enable` });
    else {
      if (s.rows.length >= SRT_URL_MAX || s.next < 0) throw new Error('قائمة الحجب في راوترك مليانة (٣٢ موقع).');
      await io.set({ rt_obj_opt_type: 'add', rt_obj_value_info: `${s.next},${u},enable` });
    }
    s = await srtState(io);
  }
}

// ═══ OPPO 5G CPE ═══
export interface OppoIo { api(path: string, data?: unknown): Promise<any>; must(path: string, data: unknown): Promise<any> }
const oppoRows = (l: any): Row[] | null => (l && typeof l === 'object' && Number(l.ErrorCode ?? 0) === 0
  ? (Array.isArray(l.DomainList) ? l.DomainList : []).map((x: any) => ({ id: x?.ID, url: String(x?.Domain ?? '') })) : null);
export async function oppoUrlRead(io: OppoIo): Promise<UrlPart> {
  const en = await io.api('/DomainFilter/GetEnable');
  if (!en || typeof en !== 'object' || en.Enable === undefined || Number(en.ErrorCode ?? 0) !== 0) return {};
  const rows = oppoRows(await io.api('/DomainFilter/GetDomainList'));
  if (!rows) return {};
  return { urlBlocks: toBlocks(rows), urlBlockMax: 16, ...(!yes(en.Enable) && rows.length ? { urlFilterOff: true, urlFilterCanOn: true } : {}) };
}
export const oppoUrlOn = (io: OppoIo) => io.must('/DomainFilter/SetEnable', { Enable: 1 });
export async function oppoUrlSet(io: OppoIo, list: UrlB[]): Promise<void> {
  const want = wants(list);
  const on = yes((await io.api('/DomainFilter/GetEnable'))?.Enable);
  const rows = oppoRows(await io.api('/DomainFilter/GetDomainList'));
  if (!rows) throw noChange('ما قدرنا نقرأ قائمة الحجب من راوترك — ما غيّرنا شي.');
  const have = toBlocks(rows).map(x => x.url);
  guardOff(!on, have, want);
  const { del, add } = diff(have, want);
  for (const r of rows) if (del.includes(low(r.url))) await io.must('/DomainFilter/DelDomain', { ID: r.id });
  for (const u of add) await io.must('/DomainFilter/AddDomain', { Domain: u });
  if (add.length && !on) await oppoUrlOn(io);
}

// ═══ Green Packet ═══
export interface GpIo { get(p: string): Promise<any>; post(p: string, b: unknown): Promise<any>; del(p: string, b: unknown): Promise<any> }
const GP_C = '/setting/firewall/urlfilterconfig', GP_F = '/setting/firewall/urlfilterforward';
async function gpState(io: GpIo) {
  const c = await io.get(GP_C);
  if (c?.ServiceEnable === undefined) return null;
  const f = await io.get(GP_F);
  return { c, on: yes(c.ServiceEnable), items: (Array.isArray(f?.Forwardings) ? f.Forwardings : []) as any[] };
}
export async function gpUrlRead(io: GpIo): Promise<UrlPart> {
  const s = await gpState(io);
  if (!s) return {};
  const b = toBlocks(s.items.map(x => ({ id: '', url: x?.Url })));
  return { urlBlocks: b, urlBlockMax: 10, ...(!s.on && b.length ? { urlFilterOff: true, urlFilterCanOn: true } : {}) };
}
export async function gpUrlOn(io: GpIo) {
  const c = await io.get(GP_C);
  await io.post(GP_C, { ServiceEnable: typeof c?.ServiceEnable === 'number' ? 1 : true });
}
export async function gpUrlSet(io: GpIo, list: UrlB[]): Promise<void> {
  const want = wants(list);
  let s = await gpState(io);
  if (!s) throw noChange('صفحة راوترك ما فيها فلتر مواقع — ما غيّرنا شي.');
  const have = toBlocks(s.items.map(x => ({ id: '', url: x?.Url }))).map(x => x.url);
  guardOff(!s.on, have, want);
  const { del, add } = diff(have, want);
  // الصفحة ما تعدّل القائمة إلا والفلتر شغّال
  if (add.length && !s.on) await gpUrlOn(io);
  for (const x of s.items) if (del.includes(low(x.Url))) await io.del(GP_F, { Forwardings: [{ IndexId: x.IndexId, Url: x.Url, OperateType: 'delete' }] });
  if (!add.length) return;
  if (del.length) s = (await gpState(io)) ?? s;
  await io.post(GP_F, { Forwardings: [...s.items.filter(x => !del.includes(low(x.Url))), ...add.map(u => ({ IndexId: '', Url: u, OperateType: 'insert' }))] });
}

// ═══ D-Link DWR ═══
export interface DlIo { get(p: string): Promise<any>; list(p: string, b: unknown): Promise<any>; post(p: string, b: unknown): Promise<any> }
async function dlState(io: DlIo) {
  const i = await io.get('getUrlFilterInfo');
  if (!i || i.enable === undefined || i.mode === undefined) return null;
  const l = await io.list('getUrlFilterList', { mode: 1 });
  const arr = l?.info?.list;
  if (!Array.isArray(arr)) return null;
  return { on: yes(i.enable) && Number(i.mode) === 1, white: yes(i.enable) && Number(i.mode) === 0, rows: arr.map((x: any): Row => ({ id: String(x?.id ?? ''), url: String(x?.urlKey ?? '') })) };
}
export async function dlUrlRead(io: DlIo): Promise<UrlPart> {
  const s = await dlState(io);
  if (!s) return {};
  if (s.white) return { urlFilterWhite: true };
  return { urlBlocks: toBlocks(s.rows), urlBlockNoDash: true, ...(!s.on && s.rows.length ? { urlFilterOff: true, urlFilterCanOn: true } : {}) };
}
export const dlUrlOn = (io: DlIo) => io.post('setUrlFilterInfo', { enable: 1, mode: 1 });
export async function dlUrlSet(io: DlIo, list: UrlB[]): Promise<void> {
  const want = wants(list);
  const s = await dlState(io);
  if (!s) throw noChange('صفحة راوترك ما فيها فلتر مواقع — ما غيّرنا شي.');
  if (s.white) throw noChange(WHITE);
  const have = toBlocks(s.rows).map(x => x.url);
  const { del, add } = diff(have, want);
  // صفحته تقبل حروف وأرقام ونقطة بس (legalChars ".")
  const bad = add.find(u => !/^[a-z0-9.]{1,64}$/.test(u));
  if (bad) throw noChange(`راوترك ما يقبل الشرطة في اسم الموقع (${bad}) — ما غيّرنا شي.`);
  guardOff(!s.on, have, want);
  const ids = s.rows.filter(r => r.id && del.includes(low(r.url))).map(r => r.id);
  if (ids.length) await io.post('delUrlFilter', { id: ids.join(',') });
  // الإضافة تروح للقائمة الشغّالة ← لازم وضع الحظر أول
  if (add.length && !s.on) await dlUrlOn(io);
  for (const u of add) await io.post('addUrlFilterRule', { urlKey: u, weekDays: 'ANY' });
}

// ═══ Netgear Nighthawk ═══
/** model = /api/model.json الطازج · write = فورم الصفحة */
export interface NgIo { model(): Promise<any>; write(f: Record<string, string>, path?: string): Promise<void> }
const isName = (u: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(u);
/** نص صفحته: الموقع وفروعه إدخالين منفصلين ← tiktok.com و ‎*.tiktok.com */
const ngPats = (u: string) => (isName(u) ? [u, '*.' + u] : [u]);
function ngState(j: any) {
  const b = j?.accesscontrol?.blocksites;
  if (!b || b.enabled === undefined) return null;
  const rows: Row[] = (Array.isArray(b.patternList) ? b.patternList : []).filter((x: any) => x?.string).map((x: any) => ({ id: String(x.id), url: low(x.string) }));
  const all = new Set(rows.map(r => r.url));
  const urls = [...all].filter(u => !(u.startsWith('*.') && all.has(u.slice(2)) && isName(u.slice(2))));
  return { on: yes(b.enabled), mode: String(b.patternMode ?? ''), rows, urls };
}
export function ngUrlRead(j: any): UrlPart {
  const s = ngState(j);
  if (!s) return {};
  if (s.on && s.mode === 'Whitelist') return { urlFilterWhite: true };
  return { urlBlocks: s.urls.map(url => ({ url, macs: [] })), ...(!s.on && s.urls.length ? { urlFilterOff: true, urlFilterCanOn: true } : {}) };
}
export async function ngUrlOn(io: NgIo) {
  // نفس صفحته: مع enabled ترسل macMode=Whitelist (الأجهزة المستثناة)
  const s = ngState(await io.model());
  await io.write({ 'accesscontrol.blocksites.enabled': 'true', 'accesscontrol.blocksites.macMode': 'Whitelist', ...(s?.mode === 'Whitelist' ? { 'accesscontrol.blocksites.patternMode': 'Blacklist' } : {}) });
}
export async function ngUrlSet(io: NgIo, list: UrlB[]): Promise<void> {
  const want = wants(list);
  const s = ngState(await io.model());
  if (!s) throw noChange('صفحة راوترك ما فيها فلتر مواقع — ما غيّرنا شي.');
  if (s.on && s.mode === 'Whitelist') throw noChange(WHITE);
  guardOff(!s.on, s.urls, want);
  const { del, add } = diff(s.urls, want);
  const gone = new Set(del.flatMap(ngPats));
  for (const r of s.rows) if (gone.has(r.url)) await io.write({ 'blocksites.pattern.id': r.id, action: 'delete' }, '/Forms/accesscontrol');
  const have = new Set(s.rows.map(r => r.url));
  for (const p of add.flatMap(ngPats)) if (!have.has(p) || gone.has(p)) await io.write({ 'blocksites.pattern.string': p, action: 'create' }, '/Forms/accesscontrol');
  if (add.length && !s.on) await ngUrlOn(io);
}
