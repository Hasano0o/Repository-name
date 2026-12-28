/**
 * شاومي / ريدمي بالنظام الأصلي (MiWiFi) — دوال صافية.
 * الدخول من كود صفحة عضو (Mi Router 4C، «مو مدعوم؟» ٨ ديسمبر) · باقي الأوامر من مشروع hass-miwifi المفتوح وملفات اختباره (RA67) — ٢٨ ديسمبر ٢٠٢٦.
 */
import type { ConnectedDevice, DeviceTemp, DeviceUsageReport, RouterExtras, Traffic, Uplink, WifiRadio } from '../types';

const s = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());
const n = (v: unknown): number | undefined => { const x = Number(s(v)); return s(v) !== '' && Number.isFinite(x) ? x : undefined; };

/** ثابت في كل صفحات MiWiFi — ناخذه من الصفحة أول، وهذا احتياط */
export const MI_KEY = 'a2ffa5c9be07488bbb04a3a47d3c5f6a';
export const miIsPage = (html: string): boolean => /xiaoqiang\/web|miwifi/i.test(html) && /nonceCreat|xqsystem/.test(html);
export const miIsInit = (j: any): boolean => !!j && Number(j.code) === 0 && !!s(j.hardware) && (!!s(j.romversion) || !!s(j.routername));
export function miLoginVars(html: string): { key: string; deviceId?: string } {
  return { key: html.match(/\bkey:\s*'([0-9a-f]{32})'/i)?.[1] ?? MI_KEY, deviceId: html.match(/deviceId\s*=\s*'([0-9a-f:]{17})'/i)?.[1] };
}
export const miNonce = (deviceId: string, nowMs: number, rnd: number): string => [0, deviceId, Math.floor(nowMs / 1000), Math.floor(rnd * 10000)].join('_');
/** SHA(nonce + SHA(كلمة + مفتاح)) */
export const miHash = (sha: (t: string) => string, nonce: string, pw: string, key: string): string => sha(nonce + sha(pw + key));

const list = (j: any): any[] => (Array.isArray(j?.list) ? j.list : []);
const dev = (d: any): ConnectedDevice => ({
  mac: s(d.mac).toUpperCase(), ip: s((Array.isArray(d.ip) ? d.ip.find((x: any) => Number(x?.active) === 1) ?? d.ip[0] : null)?.ip) || undefined, name: s(d.name) || s(d.oname) || undefined,
});
const real = (d: any) => /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(s(d?.mac)) && !Number(d?.isap);
const cut = (d: any) => d?.authority?.wan !== undefined && Number(d.authority.wan) === 0;
export const miDevices = (j: any): ConnectedDevice[] => list(j).filter(d => real(d) && Number(d.online) === 1 && !cut(d)).map(dev);
export const miBlocked = (j: any): ConnectedDevice[] => list(j).filter(d => real(d) && cut(d)).map(d => ({ ...dev(d), blocked: true }));

const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const ipOk = (v: unknown) => /^\d+\.\d+\.\d+\.\d+$/.test(s(v)) && s(v) !== '0.0.0.0';
export function miUplink(j: any): Uplink | null {
  const i = j?.info;
  if (!i) return null;
  const ip = [Array.isArray(i.ipv4) ? i.ipv4[0]?.ip : '', i.details?.ipaddr].find(ipOk), gw = [i.gateWay, i.details?.gateway].find(ipOk);
  return { access: /ppp/i.test(s(i.details?.wanType)) ? 'PPPoE' : 'Ethernet', connected: Number(i.status) === 1, wanIp: ip ? s(ip) : undefined, upstream: gw && isPrivate(s(gw)) ? s(gw) : undefined };
}
export const miDns = (j: any): string | undefined => [j?.info?.dnsAddrs, j?.info?.dnsAddrs1].map(s).filter(ipOk).join(', ') || undefined;
export const miTraffic = (j: any): Traffic => ({
  downBytesPerSec: n(j?.wan?.downspeed) ?? 0, upBytesPerSec: n(j?.wan?.upspeed) ?? 0, connectedSecs: Math.floor(n(j?.upTime) ?? 0), sessionDownBytes: n(j?.wan?.download), sessionUpBytes: n(j?.wan?.upload),
});
export const miTemps = (j: any): DeviceTemp[] => { const c = n(j?.temperature); return c && c > 0 ? [{ key: 'device', label: 'الجهاز', c }] : []; };
export function miUsage(j: any): DeviceUsageReport | null {
  if (!Array.isArray(j?.dev)) return null;
  return { enabled: true, canEnable: false, list: j.dev.filter(real).map((d: any) => {
    const down = n(d.download) ?? 0, up = n(d.upload) ?? 0;
    return { mac: s(d.mac).toUpperCase(), name: s(d.devname) || undefined, down, up, total: down + up };
  }) };
}

// ═══ الواي فاي (xqnetwork/wifi_detail_all ← xqnetwork/set_wifi) ═══
export const miBand = (w: any): '2.4' | '5' => { const c = n(w?.channelInfo?.channel) || n(w?.channel) || 0; return c ? (c <= 14 ? '2.4' : '5') : s(w?.ifname) === 'wl1' ? '2.4' : '5'; };
/** الشبكتين الأساسيتين: wifiIndex 1 = 2.4 · 2 = 5 */
export function miWifis(j: any): { index: 1 | 2; band: '2.4' | '5'; w: any }[] {
  const all: any[] = Array.isArray(j?.info) ? j.info : [];
  return (['2.4', '5'] as const).flatMap((band, i) => { const w = all.find(x => miBand(x) === band && s(x.ssid)); return w ? [{ index: (i + 1) as 1 | 2, band, w }] : []; });
}
/** الدمج الذكي (اسم واحد للشبكتين) — صفحته تحفظ بأمر ثاني، فما نكتب */
export const miMerged = (j: any): boolean => Number(j?.bsd) === 1;
const FIELDS: [string, string][] = [['ssid', 'ssid'], ['password', 'pwd'], ['encryption', 'encryption'], ['channel', 'channel'], ['bandwidth', 'bandwidth'], ['txpwr', 'txpwr'], ['hidden', 'hidden'], ['status', 'on'],
  ['txbf', 'txbf'], ['weakenable', 'weakenable'], ['weakthreshold', 'weakthreshold'], ['kickthreshold', 'kickthreshold']];
export const miSecured = (w: any): boolean => !!s(w?.encryption) && s(w.encryption) !== 'none';
/** كل خانات الشبكة كما هي + التغيير. null = الرد ناقص (ما نكتب) */
export function miWifiBody(index: number, w: any, ch: Record<string, string>): Record<string, string> | null {
  if (!s(w?.ssid) || !s(w?.encryption) || w?.channel === undefined || w?.status === undefined || (miSecured(w) && !s(w.password))) return null;
  const o: Record<string, string> = { wifiIndex: String(index) };
  for (const [from, to] of FIELDS) if (w[from] !== undefined && w[from] !== null) o[to] = String(w[from]);
  return { ...o, ...ch };
}
export function miExtras(wifi: any, led: any, status: any): RouterExtras {
  const ex: RouterExtras = {}, l = miWifis(wifi);
  if (l.length && !miMerged(wifi)) {
    ex.bands = l.map(x => ({ band: x.band, on: s(x.w.status) === '1' }));
    ex.wifiNets = l.map(x => ({ index: String(x.index), band: x.band, name: s(x.w.ssid), secured: miSecured(x.w) }));
  }
  if (Number(led?.code) === 0 && led.status !== undefined) ex.led = Number(led.status) === 1;
  const up = n(status?.upTime);
  if (up) ex.uptime = `${Math.floor(up / 3600)}:${String(Math.floor(up / 60) % 60).padStart(2, '0')}:${String(Math.floor(up) % 60).padStart(2, '0')}`;
  return ex;
}
export const miRadios = (wifi: any, allowed: Partial<Record<'2.4' | '5', string[]>>): WifiRadio[] => miWifis(wifi).map(x => ({
  band: x.band, channel: s(x.w.channel) || '0', allowed: allowed[x.band], writable: !miMerged(wifi) && !!allowed[x.band]?.length,
}));
export const miChannels = (j: any): string[] => list(j).map(c => s(c?.c)).filter(c => /^\d+$/.test(c) && c !== '0');

const HIDE = /pass|pwd|ssid|^sn$|mac$|^mac|^id$|routerId|^ip|gateway|ipaddr|token|name$|dns/i;
export const miScrub = (v: any): any => Array.isArray(v) ? v.map(miScrub) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x && typeof x === 'object' ? miScrub(x) : HIDE.test(k) && s(x) ? '«محذوف»' : x])) : v;
