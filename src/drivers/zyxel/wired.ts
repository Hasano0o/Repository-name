/**
 * زيكسل بدون شريحة (EX3301-T0 — عضو ٢٦ ديسمبر): دوال صافية منقولة من app.js في صفحة هالموديل نفسه.
 * القراءة (oid=status · wlan · lanhosts) لكل موديلات الكيبل، والكتابة بس للموديل اللي عندنا كود صفحته.
 */
import { kindOf, zxKind } from '../hostName';
import type { ConnectedDevice, LineInfo, RouterExtras, Uplink } from '../types';

/** الموديلات اللي قرينا كود الحفظ من صفحتها — غيرها قراءة بس */
export const zxWiredWritable = (model: string): boolean => /^EX3301-T0/i.test(model.trim());

const s = (v: unknown): string => (v === undefined || v === null ? '' : String(v));
const ipOk = (v: unknown) => /^\d+\.\d+\.\d+\.\d+$/.test(s(v)) && s(v) !== '0.0.0.0';
const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const secs = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined; };

// ═══ صفحة الحالة (oid=status) ═══
export interface ZxStatus { uplink: Uplink; model?: string; software?: string; dns?: string; connected?: boolean }

export function zxStatus(o: any, ethPort = 4): ZxStatus | null {
  if (!o || typeof o !== 'object' || (!o.DeviceInfo && !Array.isArray(o.WanLanInfo))) return null;
  const wans: any[] = (Array.isArray(o.WanLanInfo) ? o.WanLanInfo : []).filter((w: any) => w?.X_ZYXEL_Type === 'WAN' && w.Enable);
  const ipOf = (w: any) => { const a = w?.IPv4Address?.[0]; return a && a.Status === 'Enabled' && ipOk(a.IPAddress) ? s(a.IPAddress) : ''; };
  // الواجهة اللي عليها النت: البوابة الافتراضية ← اللي أخذت آي بي ← أول وحدة
  const w = wans.find(x => x.X_ZYXEL_DefaultGatewayIface && ipOf(x)) ?? wans.find(x => ipOf(x)) ?? wans.find(x => x.X_ZYXEL_DefaultGatewayIface) ?? wans[0];
  const wanIp = ipOf(w) || undefined;
  const connected = w ? !!wanIp && s(w.Status) === 'Up' : undefined;
  const dns = s(w?.dnsv4Server?.[0]?.DNSServer).split(',').map(x => x.trim()).filter(ipOk);
  const link = s(w?.LinkType);
  const ports: any[] = Array.isArray(o.LanPortInfo) ? o.LanPortInfo : [];
  const port = ports.find(p => s(p?.X_ZYXEL_LanPort) === 'ETHWAN') ?? ports[ethPort];
  const eth = !link || link === 'ETH';
  const rate = Number(port?.MaxBitRate);
  const ppp = s(w?.Encapsulation) === 'PPPoE';
  const line: LineInfo = {
    kind: link === 'PON' ? 'pon' : link === 'SFP' ? 'sfp' : link === 'PTM' || link === 'ATM' ? 'dsl' : link === 'USB' ? 'usb' : 'eth',
    cable: eth && port ? s(port.Status) === 'Up' : undefined,
    mbps: eth && s(port?.Status) === 'Up' && rate > 0 ? rate : undefined,
    half: eth && /half/i.test(s(port?.DuplexMode)) ? true : undefined,
    upSecs: connected ? secs(ppp ? w?.pppoeConnectionUpTime : o.X_ZYXEL_InterfaceUpTime) ?? secs(o.X_ZYXEL_InterfaceUpTime) : undefined,
    ppp: ppp || undefined,
  };
  // جهاز قبله يعمل راوتر (آي بي الـ WAN خاص والـ DNS في نفس شبكته) — نقدر نفتح صفحته
  const upstream = wanIp && isPrivate(wanIp) ? dns.find(d => d !== wanIp && d.replace(/\.\d+$/, '') === wanIp.replace(/\.\d+$/, '')) : undefined;
  return {
    uplink: { access: link || 'ETH', connected: !!connected, wanIp, upstream, line },
    model: s(o.DeviceInfo?.ModelName) || undefined, software: s(o.DeviceInfo?.SoftwareVersion) || undefined,
    dns: dns.join(', ') || undefined, connected,
  };
}

// ═══ الواي فاي (submit في «Wifisetting» و«Guest WiFi») ═══
// يختلف عن NR/FWA: WPA3 = wpa3sae · encryp يرجع كما هو · «شبكة وحدة» ← البيانات في عنصر 5G مو 2.4 · بدون عناصر 2 و 6
const SEC: Record<string, string> = {
  'WPA2-Personal': 'wpa2psk', 'WPA3-Personal': 'wpa3sae', 'WPA3-Personal-Transition': 'wpa2pskwpa3sae', 'WPA-WPA2-Personal': 'wpawpa2psk', 'WPA-Personal': 'wpapsk',
};
export const zxwSecured = (o: any): boolean => !!s(o?.SecurityMode) && !/^(none|nosecurity)$/i.test(s(o?.SecurityMode));
/** الصفحة ترسل NoSecurity لأي حماية ما تعرفها — إحنا نوقف بدل ما نفتح شبكة العضو */
export const zxwKnownSec = (o: any): boolean => !zxwSecured(o) || s(o?.SecurityMode) in SEC;
const oneSsidOf = (o: any): boolean => !!o?.oneSsidEnable || Number(o?.bandstreeringEnable) === 1 || Number(o?.MeshEnable) === 1;
export const zxwOneSsid = oneSsidOf;

export interface ZxwEdit { name?: string; pass?: string; on?: boolean }
function full(o: any, index: number, oneSsid: boolean, w2: any, e: ZxwEdit | undefined, guest: boolean): Record<string, unknown> {
  const wpa = SEC[s(o.SecurityMode)];
  return {
    Index: index, wlEnable: e?.on ?? !!o.wlEnable, oneSsidEnable: oneSsid,
    ...(guest ? { bandwidth: o.bandwidth, channel: o.channel } : { oneSsidEnable_ori: w2.oneSsidEnable_ori, bandstreeringEnable: w2.bandstreeringEnable }),
    SSID: e?.name ?? o.SSID, wlHide: o.wlHide,
    securityLevel: wpa ? 'MoreSecure' : 'NoSecurity', wpaMode: wpa ?? o.wpaMode, encryp: o.encryp,
    AutoGenPSK: e?.pass ? false : o.AutoGenPSK, psk_value: e?.pass ?? o.PskDisplay, RekeyingInterval: o.RekeyingInterval,
    wep: o.wep, AutoGenWepKey: o.AutoGenWepKey, WEPKey: o.WEPKey, WEPKey2: o.WEPKey2, WEPKey3: o.WEPKey3, WEPKey4: o.WEPKey4,
    WEP64Key1: o.WEP64Key1, WEP64Key2: o.WEP64Key2, WEP64Key3: o.WEP64Key3, WEP64Key4: o.WEP64Key4, wepid: o.wepid,
  };
}
/** جسم PUT oid=wlan — null لو الرد ناقص أو حمايته مو معروفة (ما نكتب) */
export function zxwWlanPayload(list: any[], n24: number, edit: { two?: ZxwEdit; five?: ZxwEdit }, guest = false): unknown[] | null {
  const g = guest ? 1 : 0;
  const a = list[g], b = list[n24 + g];
  if (!a || !b || !zxwKnownSec(a) || !zxwKnownSec(b)) return null;
  const i2 = 1 + g, i5 = n24 + 1 + g;
  if (oneSsidOf(a)) {
    const first: Record<string, unknown> = { Index: i2, ...(guest ? { oneSsidEnable: true } : {}), wlEnable: edit.two?.on ?? !!a.wlEnable };
    return [first, full(b, i5, true, a, edit.five, guest)];
  }
  return [full(a, i2, false, a, edit.two, guest), full(b, i5, false, a, edit.five, guest)];
}
export function zxwExtras(list: any[], n24: number): RouterExtras {
  const a = list[0], b = list[n24];
  if (!a || !b) return {};
  const one = oneSsidOf(a);
  const ex: RouterExtras = {
    wifiNets: one ? [{ index: '1', band: '2.4', name: s(b.SSID ?? a.SSID), secured: zxwSecured(b) }]
      : [{ index: '1', band: '2.4', name: s(a.SSID), secured: zxwSecured(a) }, { index: '5', band: '5', name: s(b.SSID), secured: zxwSecured(b) }],
    bands: [{ band: '2.4', on: !!a.wlEnable }, { band: '5', on: !!b.wlEnable }],
  };
  const g = list[1], g5 = list[n24 + 1];
  if (g?.SSID !== undefined && g5) ex.guest = { on: !!g.wlEnable || !!g5.wlEnable, name: s((oneSsidOf(g) ? g5 : g).SSID), open: !zxwSecured(g) || !zxwSecured(g5), offHours: 0, noTimer: true };
  return ex;
}

// ═══ الأجهزة وإيقاف النت عن جهاز (oid=lanhosts — صفحة Connectivity) ═══
const ICONS = ['imobile', 'igame', 'ipc', 'icamera', 'itv', 'iothers', 'istb', 'irouter', 'istereo', 'iprinter', 'iserver', 'itelephone'];
const hosts = (o: any): any[] => (Array.isArray(o?.lanhosts) ? o.lanhosts : []).filter((h: any) => /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(s(h?.PhysAddress)));
const hostName = (h: any) => s(h.curHostName) || s(h.DeviceName);
const dev = (h: any): ConnectedDevice => ({ mac: s(h.PhysAddress).toUpperCase(), ip: ipOk(h.IPAddress) ? s(h.IPAddress) : undefined, name: /^unknown$/i.test(hostName(h)) ? undefined : hostName(h) || undefined, ...(s(h.curHostName) && s(h.DeviceName) ? { hostName: s(h.DeviceName) } : {}), ...kindOf(zxKind(h.X_ZYXEL_ConnectionType)) });
/** الصفحة نفسها فيها خانة الاسم (curHostName) */
export const zxNameable = (o: any): boolean => hosts(o).some(h => 'curHostName' in h);
export const zxNameOf = (o: any, mac: string): string | null => { const h = hosts(o).find(x => s(x.PhysAddress).toUpperCase() === mac.toUpperCase()); return h ? hostName(h) : null; };
export const zxNamePayload = (o: any, mac: string, name: string) => { const h = hosts(o).find(x => s(x.PhysAddress).toUpperCase() === mac.toUpperCase()); const b = h && zxwBlockPayload(o, mac, !!h.Internet_Blocking_Enable); return b ? { ...b, HostName: name } : null; };
const active = (h: any) => h.Active === undefined || h.Active === true || Number(h.Active) === 1;
export const zxwDevices = (o: any): ConnectedDevice[] => hosts(o).filter(h => active(h) && !h.Internet_Blocking_Enable).map(dev);
export const zxwBlocked = (o: any): ConnectedDevice[] => hosts(o).filter(h => !!h.Internet_Blocking_Enable).map(h => ({ ...dev(h), blocked: true }));
/** null = الجهاز مو في قائمة الراوتر */
export function zxwBlockPayload(o: any, mac: string, block: boolean): Record<string, unknown> | null {
  const h = hosts(o).find(x => s(x.PhysAddress).toUpperCase() === mac.toUpperCase());
  if (!h) return null;
  const icon = s(h.icon).toLowerCase();
  return { HostName: hostName(h), DeviceIcon: ICONS.includes(icon) ? icon : ICONS[0], MacAddress: h.PhysAddress, Internet_Blocking_Enable: block };
}

// ═══ الحظر الفعلي (٢٨ ديسمبر — عضو: Internet_Blocking انحفظ والنت شغال عند التلفزيون والشاومي) ═══
// من صفحات EX3301-T0: MAC Authentication (واي فاي) ‎oid=wifi_macfilter: قراءة [{ssid, mode 0 مطفي·1 منع·2 سماح, list:"mac,mac"}]
// بنفس ترتيب wlan، وحفظ {FilterLists, FilterMode:"1", Index} لكل شبكة (٢٥ بالكثير). MAC Filter العام ‎oid=macfilter للكيبل بس (نص مساعدته).
const same = (a: unknown, b: string) => s(a).trim().replace(/-/g, ':').toUpperCase() === b.toUpperCase();
const macsOf = (x: any) => s(x?.list).split(',').map(m => m.trim()).filter(Boolean);
export const zxwLink = (o: any, mac: string): 'wifi' | 'wired' | null => {
  const t = s(hosts(o).find(h => same(h.PhysAddress, mac))?.X_ZYXEL_ConnectionType);
  return /wi-?fi/i.test(t) ? 'wifi' : /ethernet/i.test(t) ? 'wired' : null;
};
export interface ZxwDeny { FilterLists: string; FilterMode: string; Index: unknown }
/**
 * أوامر منع/سماح جهاز على كل شبكة واي فاي شغالة. الشبكة اللي على «السماح فقط» ما نلمسها (allow = عددها).
 * full = قائمة شبكة وصلت ٢٥. null = الردين ما يتطابقون (ما نكتب)
 */
export function zxwWifiDeny(wlan: any[], auth: any[], mac: string, block: boolean): { puts: ZxwDeny[]; allow: number; full: boolean } | null {
  if (!wlan.length || wlan.length !== auth.length) return null;
  const puts: ZxwDeny[] = []; let allow = 0, full = false;
  for (let i = 0; i < wlan.length; i++) {
    const w = wlan[i], a = auth[i], mode = Number(a?.mode);
    if (s(w?.SSID) !== s(a?.ssid) || w?.Index === undefined || ![0, 1, 2].includes(mode)) { if (w?.wlEnable) return null; continue; }
    const cur = macsOf(a), has = cur.some(m => same(m, mac));
    if (mode === 2) { if (w.wlEnable) allow++; continue; }
    if (block) {
      if (!w.wlEnable || Number(w.X_ZYXEL_Attribute ?? 0) !== 0 || (mode === 1 && has)) continue;
      // الفلتر مطفي وفيه قائمة قديمة ← تشغيله يمنع أجهزة ما طلبها العضو: نبدأ بالجهاز هذا بس
      const base = mode === 1 ? cur : [];
      if (base.length >= 25) { full = true; continue; }
      puts.push({ FilterLists: [...base, mac].join(','), FilterMode: '1', Index: w.Index });
    } else if (mode === 1 && has) {
      const left = cur.filter(m => !same(m, mac));
      puts.push({ FilterLists: left.join(','), FilterMode: left.length ? '1' : '0', Index: w.Index });
    }
  }
  return { puts, allow, full };
}
export const zxwWifiBlocked = (auth: any[]): string[] => [...new Set(auth.filter(a => Number(a?.mode) === 1).flatMap(macsOf).map(m => m.replace(/-/g, ':').toUpperCase()))];
/** فلتر الكيبل: نشغّله بس لو أصلاً «منع»، أو مطفي وما فيه قواعد مفعّلة (تشغيله ما يمس جهاز ثاني) */
export const zxwLanFilterOk = (o: any): boolean => (!!o?.MAC?.Filter_Enable && !!o.MAC.Restrict)
  || (!!o?.MAC && !o.MAC.Filter_Enable && !(Array.isArray(o.whitelist) ? o.whitelist : []).some((x: any) => x?.List_Enable && x?.MACAddress));
