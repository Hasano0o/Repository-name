/**
 * OpenWrt الحديث بدون شريحة (KT · LG · شاومي المعدّلة وأي راوتر واي فاي) — دوال صافية.
 * الأوامر من كود LuCI المفتوح (uci.js · reboot.js · صلاحيات rpcd) وقائمة خدمات ubus من راوترات أعضاء (NoobWRT · eSimIRAQ) — ٢٨ ديسمبر ٢٠٢٦.
 */
import type { ConnectedDevice, RouterExtras, Uplink, WifiRadio } from '../types';

const s = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());
const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const MODEM = /^(qmi|mbim|ncm|3g|modemmanager|quectel|fibocom|directip|hso|atc|xmm|rmnet|wwan|qmap)/i;
const MODEM_DEV = /^(wwan|rmnet|ccmni|qmimux)/i;

/** فيه مودم شريحة؟ null = ما قرينا الشبكة (يبقى مثل قبل) */
export function owHasModem(dump: any): boolean | null {
  if (!Array.isArray(dump?.interface)) return null;
  return dump.interface.some((i: any) => MODEM.test(s(i?.proto)) || MODEM_DEV.test(s(i?.l3_device || i?.device)));
}
export function owWan(dump: any): any | null {
  const l: any[] = Array.isArray(dump?.interface) ? dump.interface : [];
  return l.find(i => i?.up && (i.route ?? []).some((r: any) => s(r?.target) === '0.0.0.0' && Number(r?.mask) === 0)) ?? l.find(i => s(i?.interface) === 'wan') ?? null;
}
const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
export function owUplink(dump: any): Uplink | null {
  const w = owWan(dump);
  if (!w) return null;
  const gw = s((w.route ?? []).find((r: any) => s(r?.target) === '0.0.0.0')?.nexthop);
  return { access: /ppp/i.test(s(w.proto)) ? 'PPPoE' : 'Ethernet', connected: !!w.up, wanIp: s(w['ipv4-address']?.[0]?.address) || undefined, upstream: gw && isPrivate(gw) ? gw : undefined };
}
/** الأجهزة: DHCP + المتصلين بالواي فاي، والأسماء من getHostHints */
export function owDevices(leases: any, hints: any, macs: string[]): ConnectedDevice[] {
  const out = new Map<string, ConnectedDevice>();
  for (const l of Array.isArray(leases?.dhcp_leases) ? leases.dhcp_leases : []) {
    const mac = s(l?.macaddr).toUpperCase(), name = s(l?.hostname);
    if (MAC.test(mac)) out.set(mac, { mac, ip: s(l?.ipaddr) || undefined, name: name && name !== '*' && name !== '?' ? name : undefined });
  }
  for (const m of macs.map(x => x.toUpperCase())) if (MAC.test(m) && !out.has(m)) {
    const h = hints?.[m];
    out.set(m, { mac: m, ip: s(h?.ipaddrs?.[0] ?? h?.ipv4) || undefined, name: s(h?.name) || undefined });
  }
  return [...out.values()];
}

export interface OwNet { radio: string; section: string; band: '2.4' | '5'; name: string; secured: boolean; on: boolean; ifname?: string; channel: string }
/** رد luci-rpc getWirelessDevices ← شبكات البث (ap) */
export function owNets(w: any): OwNet[] {
  const out: OwNet[] = [];
  for (const [radio, r] of Object.entries<any>(w && typeof w === 'object' ? w : {})) {
    const c = r?.config ?? {}, b = s(c.band), hw = s(c.hwmode);
    const band = b === '2g' || /11(b|g)/.test(hw) ? '2.4' : b === '5g' || /11a/.test(hw) ? '5' : null;
    if (!band) continue;
    for (const i of Array.isArray(r?.interfaces) ? r.interfaces : []) {
      const ic = i?.config ?? {};
      if (s(ic.mode) !== 'ap' || !s(ic.ssid) || !s(i.section)) continue;
      const enc = s(ic.encryption);
      out.push({ radio, section: s(i.section), band, name: s(ic.ssid), secured: !!enc && enc !== 'none' && enc !== 'owe', on: !r.disabled && !c.disabled && !ic.disabled, ifname: s(i.ifname) || undefined, channel: /^\d+$/.test(s(c.channel)) ? s(c.channel) : '0' });
    }
  }
  return out;
}
export function owExtras(nets: OwNet[], uptime?: number): RouterExtras {
  const ex: RouterExtras = {};
  const bands = (['2.4', '5'] as const).filter(b => nets.some(n => n.band === b)).map(band => ({ band, on: nets.some(n => n.band === band && n.on) }));
  if (bands.length) ex.bands = bands;
  // أول شبكة في كل راديو = الأساسية (الباقي ضيوف غالباً)
  const main = [...new Map([...nets].reverse().map(n => [n.radio, n])).values()].reverse();
  if (main.length) ex.wifiNets = main.map(n => ({ index: n.section, band: n.band, name: n.name, secured: n.secured }));
  if (uptime) ex.uptime = `${Math.floor(uptime / 3600)}:${String(Math.floor(uptime / 60) % 60).padStart(2, '0')}:${String(Math.floor(uptime) % 60).padStart(2, '0')}`;
  return ex;
}
export const owRadios = (nets: OwNet[], freq: Record<string, string[]>): WifiRadio[] => [...new Map([...nets].reverse().map(n => [n.band, n])).values()].reverse()
  .map(n => ({ band: n.band, channel: n.channel, allowed: freq[n.radio], writable: !!freq[n.radio]?.length }));
export const owChannels = (j: any): string[] => (Array.isArray(j?.results) ? j.results : []).filter((x: any) => !x?.restricted).map((x: any) => s(x?.channel)).filter((c: string) => /^\d+$/.test(c) && c !== '0');

// ═══ إيقاف النت عن جهاز: قاعدة جدار ناري باسم Bandly ═══
const TAG = 'Bandly-block';
export const owRuleValues = (mac: string): Record<string, unknown> => ({ name: `${TAG}-${mac.toUpperCase().replace(/:/g, '')}`, src: 'lan', dest: 'wan', src_mac: [mac.toUpperCase()], proto: ['all'], target: 'REJECT' });
export function owRules(fw: any): { section: string; mac: string }[] {
  return Object.entries<any>(fw?.values ?? {}).filter(([, v]) => s(v?.['.type']) === 'rule' && s(v?.name).startsWith(TAG) && s(v?.enabled) !== '0')
    .map(([section, v]) => ({ section, mac: s(Array.isArray(v.src_mac) ? v.src_mac[0] : v.src_mac).toUpperCase() })).filter(x => MAC.test(x.mac));
}
/** الجدار فيه منطقتين lan و wan؟ بدونها القاعدة ما لها معنى */
export const owZones = (fw: any): boolean => ['lan', 'wan'].every(z => Object.values<any>(fw?.values ?? {}).some(v => s(v?.['.type']) === 'zone' && s(v?.name) === z));
