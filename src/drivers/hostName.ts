/**
 * اقتراح عضو ٢٩ ديسمبر ٢٠٢٦: «نوع الشبكة ٢.٤ أو ٥ جنب كل جهاز» و«الاسم اللي أكتبه ينتقل للراوتر نفسه».
 * كل أمر وخانة هنا من كود صفحات الأعضاء وردودها (مو تخمين):
 *  • هواوي: GET system/HostInfo ← [{ID, MACAddress, HostName, ActualName, InterfaceType:"Wireless"|"Ethernet", Frequency:"2.4GHz"|"5GHz"}] (رد 5G CPE 5)
 *           POST lan/changedevicename <ID/><ActualName/> — الحد ٦٤ بايت، وبس لو module-switch: hostnamechange_enabled=1 (common.js في H155-383)
 *  • ZTE:   cmd=hostNameList ← {devices:[{mac, hostname}]} · goformId=EDIT_HOSTNAME {mac, hostname} — الحد ٢٠ حرف وبدون رموز (station_info في MU5001 / MC801A)
 *           النطاق من interfacetype (3 أو 4 أو 6 = ٥ جيجا) — صفحة MC801A Pro. صفحة MU5001 ما تعرضه ← ما نعرض شي بدل ما نخمّن.
 * بعد كل كتابة نقرأ الاسم من الراوتر: لو ما انحفظ نقولها.
 */
import type { ConnectedDevice, WifiKind } from './types';
import { noChange } from './noChange';

const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const up = (v: unknown) => s(v).toUpperCase().replace(/-/g, ':');
type Wait = (ms: number) => Promise<void>;

/** طول النص بالبايت مثل ما تحسبه صفحة هواوي */
export function nameBytes(t: string): number {
  let n = 0;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); n += c < 128 ? 1 : c < 2048 ? 2 : 3; }
  return n;
}
export const freqKind = (freq: unknown, iface?: unknown): WifiKind | undefined => {
  if (/^ethernet$/i.test(s(iface))) return 'wired';
  const f = s(freq);
  return /^2\.4\s*G/i.test(f) ? '2.4' : /^5\s*G/i.test(f) ? '5' : /^6\s*G/i.test(f) ? '6' : undefined;
};

// ═══ هواوي ═══
export interface HwHost { id: string; mac: string; host: string; actual: string; wifi?: WifiKind }
export function hwHosts(text: string): HwHost[] | null {
  let j: any;
  try { j = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(j)) return null;
  return j.filter(h => up(h?.MACAddress)).map(h => ({
    id: s(h.ID), mac: up(h.MACAddress), host: s(h.HostName), actual: s(h.ActualName), wifi: freqKind(h.Frequency, h.InterfaceType),
  }));
}
/** قائمة الأجهزة + النطاق والاسم المكتوب في الراوتر */
export function hwMerge(list: ConnectedDevice[], hosts: HwHost[] | null): ConnectedDevice[] {
  if (!hosts?.length) return list;
  const by = new Map(hosts.map(h => [h.mac, h] as const));
  return list.map(d => {
    const h = by.get(up(d.mac));
    if (!h) return d;
    // ActualName أحياناً الماك نفسه (جوال بدون اسم) ← ما نبدّل فيه اسم أوضح
    const named = h.actual && up(h.actual) !== h.mac ? h.actual : '';
    return { ...d, name: named || d.name, hostName: h.host || d.name, ...(h.wifi ? { wifi: h.wifi } : {}) };
  });
}
export async function hwRename(io: { hosts: () => Promise<string>; post: (body: string) => Promise<unknown> }, mac: string, raw: string, wait: Wait): Promise<void> {
  const name = raw.trim();
  if (!name) throw noChange('اكتب اسم للجهاز.');
  if (nameBytes(name) > 64) throw noChange('الاسم طويل على الراوتر، اختصره.');
  if (/[<>&"'`]/.test(name)) throw noChange('الراوتر ما يقبل الرموز في الاسم.');
  const find = async () => hwHosts(await io.hosts())?.find(h => h.mac === up(mac));
  const h = await find();
  if (!h?.id) throw noChange('ما لقينا الجهاز في قائمة الراوتر.');
  if (h.actual === name) return;
  await io.post(`<ID>${h.id}</ID><ActualName>${name}</ActualName>`);
  for (let i = 0; i < 3; i++) {
    await wait(1000);
    if ((await find().catch(() => undefined))?.actual === name) return;
  }
  throw new Error('الراوتر قبل الاسم بس ما حفظه');
}

// ═══ ZTE ═══
export function zteWifi(iface: unknown): WifiKind | undefined {
  const t = s(iface);
  // نفس شرط الصفحة، بس على أرقام فقط: قيمة ما نعرفها ← بدون نطاق
  return /^\d[\d,;]*$/.test(t) ? (/[346]/.test(t) ? '5' : '2.4') : undefined;
}
export function zteNames(raw: Record<string, unknown> | null | undefined): Map<string, string> {
  const r = raw as any;
  const l: any[] = Array.isArray(r?.devices) ? r.devices : Array.isArray(r?.hostNameList?.devices) ? r.hostNameList.devices : Array.isArray(r?.hostNameList) ? r.hostNameList : [];
  return new Map(l.filter(x => up(x?.mac) && s(x?.hostname)).map(x => [up(x.mac), s(x.hostname)] as const));
}
export async function zteRename(
  io: { getRaw: (f: string) => Promise<Record<string, unknown> | null>; act: (b: Record<string, string>) => Promise<string>; refused: (out: string) => Error },
  mac: string, raw: string, wait: Wait,
): Promise<void> {
  const name = raw.trim();
  if (!name) throw noChange('اكتب اسم للجهاز.');
  if (name.length > 20) throw noChange('راوترك يقبل ٢٠ حرف بالكثير، اختصر الاسم.');
  // نفس فحص الصفحة (modify_hostname_invalid)
  if (/[*$[&:,;<>'"\\`#+\]￥]/.test(name)) throw noChange('الراوتر ما يقبل الرموز في الاسم.');
  // الصفحة ترسل الماك مثل ما جاها من الراوتر وتقارنه حرفياً ← ناخذه بنفس شكله
  let real = '';
  for (const f of ['station_list', 'lan_station_list']) {
    const l = ((await io.getRaw(f).catch(() => null)) as any)?.[f];
    real = (Array.isArray(l) ? l : []).map((x: any) => s(x?.mac_addr)).find((m: string) => up(m) === up(mac)) ?? '';
    if (real) break;
  }
  if (!real) throw noChange('ما لقينا الجهاز في قائمة الراوتر.');
  const out = await io.act({ goformId: 'EDIT_HOSTNAME', mac: real, hostname: name });
  if (!/success/i.test(out)) throw io.refused(out);
  for (let i = 0; i < 3; i++) {
    await wait(700);
    if (zteNames(await io.getRaw('hostNameList').catch(() => null)).get(up(mac)) === name) return;
  }
  throw new Error('الراوتر قبل الاسم بس ما حفظه');
}

// ═══ باقي العائلات (حسن ٢٩ ديسمبر: «خله للكل») — كل أمر من صفحة راوتر عضو ═══
//  زيكسل PUT lanhosts {HostName, DeviceIcon, MacAddress, Internet_Blocking_Enable} (NR5103EV2، ١٦ حرف) · ZTE الجديد router_modify_lan_hostname (U60 Pro، ٣٢)
//  OPPO TerminalMgr/SetTerminalName {Name, Mac} (T2، ٣٢ بايت) · Green Packet POST setting/host/hostname {HostName, IndexId}
//  فايبرهوم Hosts.Host.<n>.DevName (LG6851F، ٣٢ وبدون مسافة ولا عربي) · Aurora statistics.set_alias {mac, alias} (٢٠)
//  TP-Link الجديدة «main staMgt -add mac: name:» (C80، ٣٢) · هواوي فايبر set.cgi x.UserDevAlias (HG8145X6-10)
/** رموز تكسر الأوامر أو صفحات الراوتر — نمنعها عند الكل */
export const BAD_NAME = /[<>&"'`\\;,]/;
/** ينظّف ويفحص ← يكتب ← يقرأ الاسم من الراوتر ويتأكد */
export async function saveName(o: {
  raw: string; max: number; bytes?: boolean; bad?: RegExp;
  write: (name: string) => Promise<unknown>;
  /** الاسم الحالي في الراوتر — null = الجهاز ما طلع في القائمة */
  read: () => Promise<string | null | undefined>;
  wait?: Wait; gap?: number; tries?: number;
}): Promise<void> {
  const name = o.raw.trim(), wait = o.wait ?? (ms => new Promise<void>(r => setTimeout(r, ms)));
  if (!name) throw noChange('اكتب اسم للجهاز.');
  if ((o.bytes ? nameBytes(name) : name.length) > o.max) throw noChange(o.bytes ? 'الاسم طويل على الراوتر، اختصره.' : `الاسم طويل، راوترك يقبل ${o.max} حرف بالكثير.`);
  if ((o.bad ?? BAD_NAME).test(name)) throw noChange('الراوتر ما يقبل الرموز في الاسم.');
  await o.write(name);
  let seen = false;
  for (let i = 0; i < (o.tries ?? 3); i++) {
    await wait(o.gap ?? 1000);
    const now = await o.read().catch(() => null);
    if (now === name) return;
    if (now !== null) seen = true;
  }
  throw new Error(seen ? 'الراوتر قبل الاسم بس ما حفظه' : 'أرسلنا الاسم بس ما قدرنا نتأكد إنه انحفظ');
}
export const nameIn = (l: ConnectedDevice[], mac: string): string | null => { const d = l.find(x => up(x.mac) === up(mac)); return d ? d.name ?? '' : null; };

/** زيكسل X_ZYXEL_ConnectionType: «Wi-Fi 2.4GHz» · «Wi-Fi 5GHz» · «Ethernet» */
export const zxKind = (t: unknown): WifiKind | undefined => freqKind(s(t).replace(/^wi-?fi\s*/i, ''), t);
/** ZTE الجديد interface_type — نفس getConnectedSsidInfo في util.js (‎2.4 قبل 5) */
export const ngKind = (t: unknown): WifiKind | undefined => (s(t).includes('2.4') ? '2.4' : s(t).includes('5') ? '5' : undefined);
/** TP-Link الجديدة: نوع الجهاز (basicDevice/models.js) */
export const suKind = (t: unknown): WifiKind | undefined => {
  const n = s(t);
  return n === '0' ? 'wired' : ['1', '2', '5', '6', '7', '8', '13'].includes(n) ? '2.4' : ['3', '4', '9', '10', '11', '12', '14'].includes(n) ? '5' : undefined;
};
/** هواوي فايبر: LANn = كيبل · SSID1–4 = ٢.٤ · SSID5–8 = ٥ */
export const ontKind = (port: unknown): WifiKind | undefined => (/^LAN[1-9]/i.test(s(port)) ? 'wired' : /^SSID[1-4]$/i.test(s(port)) ? '2.4' : /^SSID[5-8]$/i.test(s(port)) ? '5' : undefined);
/** الراوتر يقول «كيبل» بس وما يعطي نطاق الواي فاي */
export const wiredOnly = (t: unknown): { wifi?: WifiKind } => (/^eth/i.test(s(t)) ? { wifi: 'wired' } : {});
export const kindOf = (k: WifiKind | undefined): { wifi?: WifiKind } => (k ? { wifi: k } : {});
