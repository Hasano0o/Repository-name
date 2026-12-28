/**
 * MikroTik RouterOS — دوال صافية. المصدر: توثيق MikroTik الرسمي (REST API · DHCP lease · LTE monitor · firewall filter · simple queue · wifi) — ٢٨ ديسمبر ٢٠٢٦.
 * كل القيم في رد REST نصوص، حتى الأرقام و true/false.
 */
import type { ConnectedDevice, DeviceTemp, LabItem, NetworkInfo, RouterExtras, Signal, SpeedLimit, Uplink } from '../types';

export type MtRow = Record<string, string | undefined>;
const s = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());
export const mtYes = (v: unknown): boolean => /^(true|yes)$/i.test(s(v));
export const mtNum = (v: unknown): number | undefined => {
  const m = s(v).match(/^-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : undefined;
};
const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;

/** «1w2d3h4m5s» ← ثواني */
export function mtSecs(v: unknown): number {
  const k: Record<string, number> = { w: 604800, d: 86400, h: 3600, m: 60, s: 1 };
  let n = 0;
  for (const m of s(v).matchAll(/(\d+)([wdhms])(?!s)/g)) n += Number(m[1]) * k[m[2]];
  return n;
}

/** صفحة WebFig */
export const mtIsPage = (html: string): boolean => /RouterOS|mikrotik|webfig/i.test(html.slice(0, 20000));

/** النسخة المكتوبة في صفحة WebFig: «RouterOS v6.48.6» ← «6.48.6» */
export const mtPageVersion = (html: string): string | undefined => html.replace(/<[^>]+>/g, ' ').match(/RouterOS\s*v?\s*(\d+\.\d+(?:\.\d+)?)/i)?.[1];

/** الأجهزة من DHCP، ولو الراوتر مو هو اللي يوزّع العناوين ← جدول ARP */
export function mtDevices(leases: MtRow[], arp: MtRow[] = []): ConnectedDevice[] {
  const out = new Map<string, ConnectedDevice>();
  for (const l of leases) {
    if (s(l.status) !== 'bound' || mtYes(l.disabled)) continue;
    const mac = s(l['active-mac-address'] || l['mac-address']).toUpperCase();
    if (MAC.test(mac)) out.set(mac, { mac, ip: s(l['active-address'] || l.address) || undefined, name: s(l.comment) || s(l['host-name']) || undefined });
  }
  if (!out.size) for (const a of arp) {
    const mac = s(a['mac-address']).toUpperCase();
    if (MAC.test(mac) && mtYes(a.complete) && !mtYes(a.disabled)) out.set(mac, { mac, ip: s(a.address) || undefined, name: s(a.comment) || undefined });
  }
  return [...out.values()];
}

export interface MtWan { iface?: string; gateway?: string; ip?: string }
/** المسار الافتراضي الشغّال ← منفذ النت وعنوانه */
export function mtWan(routes: MtRow[], addrs: MtRow[], ifaces: MtRow[]): MtWan {
  const def = routes.filter(r => s(r['dst-address']) === '0.0.0.0/0' && !mtYes(r.disabled) && !mtYes(r.inactive));
  const r = def.find(x => mtYes(x.active)) ?? (def.some(x => x.active !== undefined) ? undefined : def[0]);
  if (!r) return {};
  const gw = s(r.gateway), names = ifaces.map(i => s(i.name));
  const iface = s(r['immediate-gw']).split('%')[1] || gw.split('%')[1] || (names.includes(gw) ? gw : undefined);
  const ip = iface ? s(addrs.find(a => (s(a.interface) === iface || s(a['actual-interface']) === iface) && !mtYes(a.disabled))?.address).split('/')[0] : '';
  return { iface, gateway: /^\d+\.\d+\.\d+\.\d+/.test(gw) ? gw.split('%')[0] : undefined, ip: ip || undefined };
}
const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
export function mtUplink(w: MtWan, ifaces: MtRow[]): Uplink {
  const t = s(ifaces.find(i => s(i.name) === w.iface)?.type);
  return {
    access: /ppp/i.test(t) ? 'PPPoE' : t === 'lte' ? 'LTE' : t === 'wlan' || t === 'wifi' ? 'Wi-Fi' : 'Ethernet',
    connected: !!w.iface || !!w.gateway, wanIp: w.ip, upstream: w.gateway && isPrivate(w.gateway) ? w.gateway : undefined,
  };
}

// ═══ الشريحة (Chateau · LtAP · SXT …) — /interface/lte/monitor ═══
/** «B3@20Mhz earfcn: 1300 phy-cellid: 480» */
function carrier(t: string) {
  const b = t.match(/\b([Bn])\s?(\d+)/);
  return { band: b ? (b[1] === 'n' ? 'n' : 'B') + b[2] : undefined, bw: t.match(/@\s*(\d+)/)?.[1], arfcn: t.match(/arfcn:\s*(\d+)/i)?.[1], pci: t.match(/phy-cellid:\s*(\d+)/i)?.[1] };
}
export const mtHasSim = (m: MtRow | null): boolean => !!m && (mtNum(m.rsrp) !== undefined || mtNum(m['nr-rsrp']) !== undefined || !!s(m['primary-band']));
export function mtSignal(m: MtRow): Signal {
  const p = carrier(s(m['primary-band'])), dc = s(m['data-class'] || m['access-technology']);
  const nrOnly = !!p.band?.startsWith('n');
  const nr = nrOnly ? p : s(m['ca-band']).split(/,(?=\s*[Bn]\d)/).map(carrier).find(c => c.band?.startsWith('n'));
  const hasNr = !!nr || mtNum(m['nr-rsrp']) !== undefined;
  const out: Signal = { network: hasNr ? (nrOnly ? '5G SA' : '5G NSA') : /LTE|4G|E-?UTRAN/i.test(dc) || p.band ? '4G' : dc || undefined };
  if (hasNr) {
    out.nrBand = nr?.band; out.nrPci = nr?.pci; out.nrArfcn = nr?.arfcn; out.nrDlBandwidth = nr?.bw;
    out.nrRsrp = mtNum(m['nr-rsrp']) ?? (nrOnly ? mtNum(m.rsrp) : undefined);
    out.nrRsrq = mtNum(m['nr-rsrq']) ?? (nrOnly ? mtNum(m.rsrq) : undefined);
    out.nrSinr = mtNum(m['nr-sinr']) ?? (nrOnly ? mtNum(m.sinr) : undefined);
  }
  if (!nrOnly) {
    out.band = p.band; out.pci = p.pci ?? (s(m['phy-cellid']) || undefined); out.earfcn = p.arfcn ?? (s(m.earfcn).match(/^\d+/)?.[0]); out.dlBandwidth = p.bw;
    out.rsrp = mtNum(m.rsrp); out.rsrq = mtNum(m.rsrq); out.sinr = mtNum(m.sinr); out.rssi = mtNum(m.rssi);
  }
  out.cellId = s(m['current-cellid']) || undefined; out.enodebId = s(m['enb-id']) || undefined;
  return out;
}
export function mtNetwork(m: MtRow): NetworkInfo {
  const st = s(m.status || m['registration-status']);
  return { operator: s(m['current-operator']) || undefined, mode: mtSignal(m).network, connected: st ? /^(connected|running|registered|roaming)/i.test(st) : undefined };
}

export const mtTemps = (h: MtRow[]): DeviceTemp[] => h.filter(x => /temperature/i.test(s(x.name)) && mtNum(x.value) !== undefined)
  .map(x => ({ key: s(x.name), label: /cpu/i.test(s(x.name)) ? 'المعالج' : /board/i.test(s(x.name)) ? 'اللوحة' : 'الجهاز', c: mtNum(x.value)! }));

// ═══ الواي فاي — wifi (الجديد) و wireless (القديم) ═══
export interface MtWifi {
  stack: 'wifi' | 'wireless'; id: string; name: string; ssid?: string; band?: '2.4' | '5'; on: boolean;
  secured: boolean; /** نقدر نغيّر الاسم/الكلمة مباشرة على الشبكة نفسها */ ownSsid: boolean; ownPass: boolean; profile?: string;
}
const bandOf = (...v: unknown[]): '2.4' | '5' | undefined => {
  for (const x of v) { const t = s(x); if (/^2(ghz|4\d\d)/i.test(t)) return '2.4'; if (/^5(ghz|\d\d\d)/i.test(t)) return '5'; }
  return undefined;
};
export function mtWifis(stack: 'wifi' | 'wireless', rows: MtRow[], extra: MtRow[] = []): MtWifi[] {
  return rows.filter(r => !s(r['master-interface']) && s(r['.id']) && !/capsman/i.test(s(r['configuration.manager']))).map(r => {
    if (stack === 'wireless') {
      const prof = extra.find(p => s(p.name) === s(r['security-profile']));
      return { stack, id: s(r['.id']), name: s(r.name), ssid: s(r.ssid) || undefined, band: bandOf(r.band, r.frequency), on: !mtYes(r.disabled),
        secured: !!prof && s(prof.mode) !== 'none', ownSsid: !!s(r.ssid), ownPass: /wpa2-psk/.test(s(prof?.['authentication-types'])), profile: s(prof?.['.id']) || undefined };
    }
    const radio = extra.find(x => s(x.interface) === s(r.name));
    const types = s(r['security.authentication-types']);
    return { stack, id: s(r['.id']), name: s(r.name), ssid: s(r['configuration.ssid']) || undefined, band: bandOf(r['channel.band'], r['channel.frequency'], radio?.bands), on: !mtYes(r.disabled),
      secured: !!types || !!s(r['security.passphrase']) || !!s(r.security), ownSsid: !!s(r['configuration.ssid']) && !s(r.configuration),
      ownPass: !s(r.security) && (!!types || !!s(r['security.passphrase'])) };
  });
}
export function mtExtras(w: MtWifi[], upnp: MtRow | null, upnpIfs: MtRow[], res: MtRow | null): RouterExtras {
  const ex: RouterExtras = {};
  const known = w.filter(x => x.band);
  const bands = (['2.4', '5'] as const).filter(b => known.some(x => x.band === b)).map(band => ({ band, on: known.some(x => x.band === band && x.on) }));
  if (bands.length) ex.bands = bands;
  const nets = known.filter(x => x.ownSsid).map(x => ({ index: x.stack + x.id, band: x.band!, name: x.ssid!, secured: x.secured }));
  if (nets.length) ex.wifiNets = nets;
  // UPnP يشتغل بس لو منفذ النت والشبكة الداخلية معرّفين له — غيره الزر ما يفيد
  const has = (t: string) => upnpIfs.some(i => s(i.type) === t && !mtYes(i.disabled));
  if (upnp && has('external') && has('internal')) ex.upnp = mtYes(upnp.enabled);
  if (s(res?.uptime)) ex.uptime = s(res!.uptime);
  return ex;
}

// ═══ إيقاف النت عن جهاز + تحديد السرعة — كل قواعدنا عليها علامة Bandly، وما نلمس غيرها ═══
export const BLOCK_TAG = 'Bandly block';
export const LIMIT_TAG = 'Bandly limit';
/** تعليق RouterOS: حروف بسيطة بس */
const clean = (v = '') => v.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40);
export const mtBlockBody = (mac: string, name: string | undefined, before?: string): MtRow => ({
  chain: 'forward', action: 'drop', 'src-mac-address': mac.toUpperCase(), comment: `${BLOCK_TAG} ${clean(name)}`.trim(), ...(before ? { 'place-before': before } : {}),
});
export const mtBlockRules = (rules: MtRow[], mac?: string): MtRow[] => rules.filter(r => s(r.comment).startsWith(BLOCK_TAG) && s(r.action) === 'drop' && (!mac || s(r['src-mac-address']).toUpperCase() === mac.toUpperCase()));
export const mtBlocked = (rules: MtRow[]): ConnectedDevice[] => mtBlockRules(rules).filter(r => !mtYes(r.disabled)).map(r => ({
  mac: s(r['src-mac-address']).toUpperCase(), name: s(r.comment).slice(BLOCK_TAG.length).trim() || undefined, blocked: true,
}));
/** أول قاعدة نقدر نحط قبلها (القواعد التلقائية D ما ينحط قبلها) */
export const mtFirst = (rules: MtRow[]): string | undefined => s(rules.find(r => !mtYes(r.dynamic))?.['.id']) || undefined;
export const mtFasttrack = (rules: MtRow[]): string | undefined => s(rules.find(r => s(r.action) === 'fasttrack-connection' && !mtYes(r.disabled) && !mtYes(r.dynamic))?.['.id']) || undefined;

const kbps = (v: string): number => { const m = v.match(/^(\d+(?:\.\d+)?)([kMG]?)/); return m ? Math.round(Number(m[1]) * ({ '': 0.001, k: 1, M: 1000, G: 1e6 } as Record<string, number>)[m[2]]) : 0; };
const limitTag = (mac: string) => `${LIMIT_TAG} ${mac.toUpperCase()}`;
export const mtMine = (rows: MtRow[], mac: string): MtRow[] => rows.filter(r => s(r.comment) === limitTag(mac));
/** max-limit = رفع/تنزيل */
export function mtLimitOf(queues: MtRow[], mac: string): SpeedLimit {
  const [up = '0', down = '0'] = s(mtMine(queues, mac)[0]?.['max-limit']).split('/');
  return { upKbps: kbps(up), downKbps: kbps(down) };
}
const rate = (n: number) => (n > 0 ? `${Math.round(n)}k` : '0');
export const mtQueueBody = (mac: string, ip: string, l: SpeedLimit): MtRow => ({
  name: `bandly-${mac.toUpperCase().replace(/:/g, '')}`, target: `${ip}/32`, 'max-limit': `${rate(l.upKbps)}/${rate(l.downKbps)}`, comment: limitTag(mac),
});
/** FastTrack يتخطى تحديد السرعة ← الجهاز المحدود يمر قبله بقاعدتين accept (رايح وجاي) */
export const mtNoFastBodies = (mac: string, ip: string, before: string): MtRow[] => (['src-address', 'dst-address'] as const).map(k => ({
  chain: 'forward', action: 'accept', 'connection-state': 'established,related', [k]: ip, comment: limitTag(mac), 'place-before': before,
}));

const mb = (v: unknown) => { const n = mtNum(v); return n === undefined ? '' : `${Math.round(n / 1048576)} MB`; };
export function mtLabs(res: MtRow, fast: boolean): LabItem[] {
  const rows = [
    { label: 'الموديل', value: s(res['board-name']) }, { label: 'نسخة RouterOS', value: s(res.version) }, { label: 'المعالج', value: s(res['cpu-load']) ? `${s(res['cpu-load'])}%` : '' },
    { label: 'الذاكرة الفاضية', value: mb(res['free-memory']) }, { label: 'مدة التشغيل', value: s(res.uptime) }, { label: 'FastTrack', value: fast ? 'شغال' : 'طافي' },
  ].filter(r => r.value);
  return [{ id: 'mt-health', group: 'معلومات الراوتر', title: 'صحة الراوتر', kind: 'info', rows }];
}
/** نسخة الراوتر أقدم من REST؟ */
export const mtVersion = (v: unknown): number => { const m = s(v).match(/^(\d+)\.(\d+)/); return m ? Number(m[1]) * 100 + Number(m[2]) : 0; };
