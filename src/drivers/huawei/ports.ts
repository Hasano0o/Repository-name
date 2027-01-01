/**
 * فتح منفذ · آي بي ثابت لجهاز · التحديث التلقائي — واجهة هواوي القديمة (H138-380).
 * الأوامر من كود صفحته (تسجيل جهاز حسن router-Huawei-LTE-5G--1229-1600، ٢٩ ديسمبر):
 *   js/virtualserver.js  POST security/virtual-servers    <Servers><Server>…كل القواعد…</Server></Servers>  (0 = TCP+UDP · 6 · 17)
 *   js/dhcp.js           POST dhcp/static-addr-info       <Hosts><Host>index·hostname·HostHw·HostIp</Host>…</Hosts>
 *   js/upgrade.js        POST online-update/autoupdate-config  auto_update · auto_download_trigger · ui_download
 *   js/systemsettings.js POST online-update/configuration      autoUpdateInterval · server_force_enable (التحديث الإجباري — مفتاح ثاني غير الليلي)
 * الواجهة الجديدة (Vue — H168-383 وأخواته، كود صفحاتها ١ يناير ٢٠٢٧): نفس الروابط والحقول، والفروق:
 *   virtualserver-virtualserver-vue.js  الإضافة قبلها <virtual_server_check_upnp>1 ومعها VirtualServerMacAddress (فاضي = عنوان مكتوب باليد) · 126001 = UPnP فاتح نفس المنفذ
 *   dhcp-dhcp-vue.js                    نفس القديمة، وتطلع بس لو config/lan/config.xml ‏<ipmacdisplay>1
 *   common.js (autoUpdateSwitch)        autoupdate-config: auto_update · ui_download بس · forceupdate-config: server_force_enable بس (لو force_update_feature_enabled=1)
 * ما نعرض شي إلا لو ملف صفحة الراوتر نفسه فيه نفس الحقول.
 */
import type { FixedIp, PortRule, RouterExtras } from '../types';
import { noChange } from '../noChange';
import type { Io } from './apn-dns';

export interface OldPages { ports: boolean; fixed: boolean; update: boolean; force: boolean; vue?: boolean }
export type PortIo = Io & { memo?: { pages?: OldPages } };

const tag = (x: string, t: string) => x.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s = '') => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const xml = (o: [string, string][]) => o.map(([k, v]) => `<${k}>${esc(v)}</${k}>`).join('');
const ok = async (io: Io, p: string) => { try { const x = await io.get(p); return x.includes('<error>') ? null : x; } catch { return null; } };

/** صفحة الراوتر نفسه فيها نفس الأوامر؟ مرة وحدة لكل جلسة، والانقطاع ما ينحفظ */
export async function oldPages(io: PortIo): Promise<OldPages> {
  const none: OldPages = { ports: false, fixed: false, update: false, force: false };
  if (io.memo?.pages) return io.memo.pages;
  if (!io.page) return none;
  try {
    const has = (s: string, ...w: string[]) => w.every(k => s.includes(k));
    const out = { ...none };
    out.ports = has(await io.page('js/virtualserver.js'), "'security/virtual-servers'", 'VirtualServerWanEndPort', 'VirtualServerLanEndPort', 'VirtualServerRemoteIP');
    if (out.ports) {
      out.fixed = has(await io.page('js/dhcp.js'), "'dhcp/static-addr-info'", 'HostHw', 'HostIp', 'hostname');
      out.update = has(await io.page('js/upgrade.js'), "'online-update/autoupdate-config'", 'auto_download_trigger', 'ui_download');
      out.force = has(await io.page('js/systemsettings.js'), "'online-update/configuration'", 'autoUpdateInterval', "'server_force_enable'");
    }
    else await vuePages(io, out, has);
    if (io.memo) io.memo.pages = out;
    return out;
  } catch { return none; }
}

async function vuePages(io: PortIo, out: OldPages, has: (s: string, ...w: string[]) => boolean) {
  const page = (n: string) => io.page!(`js/${n}-${n}-vue.js`);
  out.ports = out.vue = has(await page('virtualserver'), 'name:"virtualServer"', 'virtual_server_check_upnp', 'VirtualServerMacAddress', 'VirtualServerWanEndPort', 'VirtualServerLanEndPort', 'VirtualServerRemoteIP');
  if (!out.vue) return;
  out.fixed = has(await page('dhcp'), 'name:"staticAddrInfo"', 'HostHw', 'HostIp', 'hostname')
    && /<ipmacdisplay>\s*1\s*</.test(await io.page!('config/lan/config.xml'));
  // المفتاحين في common.js (٩٥٠ ألف حرف) — ما نسحبه: نفس الكود في H168 و H155 و H173، والقراءة تحسم وجودهم
  out.update = true;
  out.force = tag((await ok(io, 'global/module-switch')) ?? '', 'force_update_feature_enabled') === '1';
}

const PROTO: Record<string, PortRule['proto']> = { 0: 'both', 6: 'tcp', 17: 'udp' };
const CODE = { both: '0', tcp: '6', udp: '17' } as const;
const blocks = (x: string, t: string) => [...x.matchAll(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, 'g'))].map(m => m[1]);
const parsePort = (b: string): PortRule => ({
  name: unesc(tag(b, 'VirtualServerIPName')), on: tag(b, 'VirtualServerStatus') === '1', ip: tag(b, 'VirtualServerIPAddress') ?? '',
  from: Number(tag(b, 'VirtualServerWanPort')), to: Number(tag(b, 'VirtualServerWanEndPort')),
  lanFrom: Number(tag(b, 'VirtualServerLanPort')), proto: PROTO[tag(b, 'VirtualServerProtocol') ?? ''] ?? 'both',
});
const parseFixed = (b: string): FixedIp => ({ mac: (tag(b, 'HostHw') ?? '').toUpperCase(), ip: tag(b, 'HostIp') ?? '', name: unesc(tag(b, 'hostname')) });
/** المنافذ اللي الراوتر حاجزها لنفسه */
const reserved = (x: string): [number, number][] => ['virtual_server_special_ports', 'virtual_server_special_portintervals']
  .flatMap(t => (tag(x, t) ?? '').split(',')).map(s => s.trim()).filter(Boolean)
  .map(s => { const [a, b] = s.split('-').map(Number); return [a, b || a] as [number, number]; });
const num = (ip: string) => {
  const p = ip.split('.');
  return p.length === 4 && p.every(o => /^\d{1,3}$/.test(o) && +o <= 255) ? p.reduce((n, o) => n * 256 + +o, 0) : null;
};
/** آي بي داخلي من المشغّل (CGNAT) ← ما أحد يوصل للمنفذ من برّا */
export function privateIp(ip: string): boolean | undefined {
  const n = num(ip); if (!n) return undefined;
  const a = Math.floor(n / 2 ** 24), b = Math.floor(n / 65536) % 256;
  return a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128);
}
export const samePort = (a: PortRule, b: PortRule) => a.ip === b.ip && a.from === b.from && a.to === b.to && a.proto === b.proto;

export async function readPorts(io: PortIo): Promise<Pick<RouterExtras, 'ports' | 'portMax' | 'behindNat' | 'fixedIps' | 'fixedMax' | 'autoUpdate'>> {
  const out: Awaited<ReturnType<typeof readPorts>> = {};
  const pg = await oldPages(io);
  if (pg.ports) {
    const x = await ok(io, 'security/virtual-servers');
    if (x && /<Servers\s*\/?>/.test(x)) {
      out.ports = blocks(x, 'Server').map(parsePort); out.portMax = await portMax(io);
      const wan = tag((await ok(io, 'device/information')) ?? '', 'WanIPAddress');
      if (wan) out.behindNat = privateIp(wan);
    }
  }
  if (pg.fixed) {
    const x = await ok(io, 'dhcp/static-addr-info');
    if (x && /<Hosts\s*\/?>/.test(x)) { out.fixedIps = blocks(x, 'Host').map(parseFixed); out.fixedMax = 32; }
  }
  if (pg.update) {
    const v = tag((await ok(io, 'online-update/autoupdate-config')) ?? '', 'auto_update');
    if (v === '0' || v === '1') out.autoUpdate = v === '1' || (pg.force && (await forced(io, pg.vue))?.on === true);
  }
  return out;
}
/** المفتاح الثاني — null = الراوتر ما عنده */
async function forced(io: Io, vue?: boolean) {
  const x = (await ok(io, 'online-update/configuration')) ?? '', v = tag(x, 'server_force_enable'), every = tag(x, 'autoUpdateInterval');
  return (v === '0' || v === '1') && (vue || every !== undefined) ? { on: v === '1', every: every ?? '' } : null;
}
const portMax = async (io: Io) => Number((io.page ? await io.page('config/webuicfg/config.xml').catch(() => '') : '').match(/<virtualserver>[\s\S]*?<number>(\d+)</)?.[1]) || 16;

const need = async (io: Io, p: string, t: string) => {
  const x = await ok(io, p);
  if (!x || !new RegExp(`<${t}\\s*/?>`).test(x)) throw noChange('ما قدرنا نقرأ القائمة الحالية من راوترك — ما غيّرنا شي.');
  return x;
};
const guard = async (io: PortIo, k: keyof OldPages) => { if (!(await oldPages(io))[k]) throw noChange('راوترك ما يدعم هالإعداد من التطبيق — ما غيّرنا شي.'); };

/** نفس فحص الصفحة: داخل الشبكة، ومو عنوان الراوتر ولا أول/آخر عنوان */
async function checkLan(io: Io, ip: string) {
  const d = (await ok(io, 'dhcp/settings')) ?? '';
  const n = num(ip), gw = num(tag(d, 'DhcpIPAddress') ?? ''), mask = num(tag(d, 'DhcpLanNetmask') ?? '');
  if (!gw || !mask) throw noChange('ما قدرنا نقرأ عنوان شبكتك من الراوتر — ما غيّرنا شي.');
  const size = 2 ** 32 - mask, base = Math.floor(gw / size) * size;
  if (n === null || n === gw || n <= base || n >= base + size - 1) throw noChange('الآي بي لازم يكون من نفس شبكة الراوتر، ومو عنوان الراوتر نفسه.');
}

const postPorts = (io: Io, list: string[], head = '') => io.post('security/virtual-servers', `${head}<Servers>${list.map(b => `<Server>${b}</Server>`).join('')}</Servers>`);

export async function addPort(io: PortIo, r: PortRule): Promise<void> {
  await guard(io, 'ports');
  if (![r.from, r.to].every(p => Number.isInteger(p) && p >= 1 && p <= 65535) || r.from > r.to) throw noChange('رقم المنفذ لازم يكون من ١ إلى ٦٥٥٣٥.');
  await checkLan(io, r.ip);
  const x = await need(io, 'security/virtual-servers', 'Servers');
  const cur = blocks(x, 'Server'), hit = (a: number, b: number) => r.from <= b && r.to >= a;
  if (reserved(x).some(([a, b]) => hit(a, b))) throw noChange('هالمنفذ محجوز لخدمات الراوتر نفسه. اختر رقم ثاني.');
  if (cur.map(parsePort).some(p => hit(p.from, p.to) && (p.proto === 'both' || r.proto === 'both' || p.proto === r.proto))) throw noChange('هالمنفذ مفتوح من قبل لجهاز. احذفه أول أو اختر رقم ثاني.');
  if (cur.length >= await portMax(io)) throw noChange('وصلت حد الراوتر من المنافذ. احذف واحد أول.');
  const lan = r.lanFrom || r.from, vue = (await oldPages(io)).vue;
  const mac: [string, string][] = vue ? [['VirtualServerMacAddress', '']] : [];
  try { await postPorts(io, [...cur, xml([
    ['VirtualServerIPName', r.name.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 32) || `Port ${r.from}`], ['VirtualServerStatus', '1'], ['VirtualServerRemoteIP', ''],
    ['VirtualServerWanPort', String(r.from)], ['VirtualServerWanEndPort', String(r.to)],
    ['VirtualServerLanPort', String(lan)], ['VirtualServerLanEndPort', String(lan + r.to - r.from)],
    ['VirtualServerIPAddress', r.ip], ...mac, ['VirtualServerProtocol', CODE[r.proto]],
  ])], vue ? '<virtual_server_check_upnp>1</virtual_server_check_upnp>' : ''); } catch (e: any) {
    // صفحته تسأل «تكمّل؟» وتعيد بدون الفحص — إحنا ما نتخطى فتحة UPnP شغّالة لجهاز ثاني
    if (String(e?.code) === '126001') throw noChange('هالمنفذ فاتحه UPnP لجهاز الحين. اختر رقم ثاني، أو أطفئ UPnP وجرّب مرة ثانية.');
    throw e;
  }
}
/** on = undefined ← حذف. باقي القواعد ترجع مثل ما قريناها */
export async function editPort(io: PortIo, r: PortRule, on?: boolean): Promise<void> {
  await guard(io, 'ports');
  const cur = blocks(await need(io, 'security/virtual-servers', 'Servers'), 'Server');
  const i = cur.findIndex(b => samePort(parsePort(b), r));
  if (i < 0) throw noChange('ما لقينا هالمنفذ في الراوتر — ممكن انحذف من صفحته.');
  if (on === undefined) cur.splice(i, 1);
  else cur[i] = cur[i].replace(/<VirtualServerStatus>[^<]*</, `<VirtualServerStatus>${on ? '1' : '0'}<`);
  await postPorts(io, cur);
}

const postFixed = (io: Io, l: FixedIp[]) => io.post('dhcp/static-addr-info',
  `<Hosts>${l.map((h, i) => `<Host>${xml([['index', String(i + 1)], ['hostname', h.name || h.mac], ['HostHw', h.mac.toUpperCase()], ['HostIp', h.ip]])}</Host>`).join('')}</Hosts>`);
/** ip = null ← شيل التثبيت */
export async function setFixedIp(io: PortIo, h: { mac: string; ip: string | null; name?: string }): Promise<void> {
  await guard(io, 'fixed');
  const mac = h.mac.toUpperCase();
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) throw noChange('عنوان الجهاز (MAC) مو واضح — ما غيّرنا شي.');
  if (h.ip) await checkLan(io, h.ip);
  const cur = blocks(await need(io, 'dhcp/static-addr-info', 'Hosts'), 'Host').map(parseFixed), i = cur.findIndex(x => x.mac === mac);
  if (!h.ip) { if (i < 0) return; cur.splice(i, 1); } else {
    if (cur.some(x => x.ip === h.ip && x.mac !== mac)) throw noChange('هالآي بي مثبّت لجهاز ثاني. اختر رقم غيره.');
    if (i < 0 && cur.length >= 32) throw noChange('وصلت حد الراوتر من الأجهزة المثبتة. احذف واحد أول.');
    if (i >= 0) { if (cur[i].ip === h.ip) return; cur[i] = { ...cur[i], ip: h.ip }; } else cur.push({ mac, ip: h.ip, name: h.name || mac });
  }
  await postFixed(io, cur);
}

export async function setAutoUpdate(io: PortIo, on: boolean): Promise<void> {
  await guard(io, 'update');
  const pg = await oldPages(io), v = on ? '1' : '0';
  await io.post('online-update/autoupdate-config', xml([['auto_update', v], ...(pg.vue ? [] : [['auto_download_trigger', '0'] as [string, string]]), ['ui_download', '0']]));
  const f = pg.force ? await forced(io, pg.vue) : null;
  if (!f || f.on === on) return;
  if (pg.vue) await io.post('online-update/forceupdate-config', xml([['server_force_enable', v]]));
  else await io.post('online-update/configuration', xml([['autoUpdateInterval', f.every], ['server_force_enable', v]]));
}
