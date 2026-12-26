/**
 * TP-Link Deco (BE65 · X50-5G …) — واجهة /webpages/ + /cgi-bin/luci/;stok=…/ — ٢٦ ديسمبر ٢٠٢٦.
 * التشفير من صفحة راوتر عضو BE65 (archive/router-TP-link-be65-1225-0311.zip — tpEncrypt.js و frame.js)، ونفسها عند عضوين X50-5G.
 * صيغة الدخول وأسماء خانات القراءة من مكتبات مفتوحة تشتغل على Deco (كود صفحة الدخول نفسها ما وصل بالملف).
 * بدون react-native — ينختبر في node.
 */
import type { ConnectedDevice, LabItem, Signal, Traffic, Uplink } from '../types';
import { fromUtf8, unb64 } from '../zyxel/crypto';

export const DECO_PATH = {
  keys: 'login?form=keys', auth: 'login?form=auth', login: 'login?form=login',
  devices: 'admin/device?form=device_list', clients: 'admin/client?form=client_list',
  wan: 'admin/network?form=wan_ipv4', perf: 'admin/network?form=performance', internet: 'admin/network?form=internet',
  mode: 'admin/device?form=mode', wlan: 'admin/wireless?form=wlan',
} as const;

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v: unknown) => { const n = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) ? n : undefined; };
const list = (v: any, k: string): any[] => (Array.isArray(v?.[k]) ? v[k].filter((x: any) => x && typeof x === 'object') : []);

export const decoIsPage = (html: string) => /URL=\/webpages\/index\.html/i.test(html ?? '');

const HEX = /^[0-9a-f]{64,1024}$/i;
/** [n, e] بالـ hex */
export function decoKey(v: unknown): { n: string; e: string } | null {
  return Array.isArray(v) && HEX.test(s(v[0])) && /^[0-9a-f]{1,8}$/i.test(s(v[1])) ? { n: s(v[0]), e: s(v[1]) } : null;
}

/** الأسماء base64 — لو مو base64 صحيح ترجع مثل ما هي */
export function decoName(v: unknown): string {
  const t = s(v);
  if (!t || t.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return t;
  try { const d = fromUtf8(unb64(t)); return /[\u0000-\u001f\ufffd]/.test(d) ? t : d.trim() || t; } catch { return t; }
}

const mac = (v: unknown) => s(v).replace(/-/g, ':').toUpperCase();
const goodMac = (m: string) => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(m) && m !== '00:00:00:00:00:00';
const ip = (v: unknown) => (/^(\d{1,3}\.){3}\d{1,3}$/.test(s(v)) && s(v) !== '0.0.0.0' ? s(v) : undefined);

export function decoClients(o: any): ConnectedDevice[] {
  return list(o, 'client_list').filter(c => c.online && goodMac(mac(c.mac)))
    .map(c => ({ mac: mac(c.mac), ip: ip(c.ip), name: decoName(c.name) || undefined }));
}
/** سرعة البيت = مجموع الأجهزة (الراوتر يعطيها بالكيلوبايت في الثانية) */
export function decoTraffic(o: any): Traffic {
  let d = 0, u = 0;
  for (const c of list(o, 'client_list')) if (c.online) { d += num(c.down_speed) ?? 0; u += num(c.up_speed) ?? 0; }
  return { downBytesPerSec: d * 1024, upBytesPerSec: u * 1024, connectedSecs: 0 };
}

export function decoMaster(o: any): { model?: string; hardware?: string; software?: string } | null {
  const l = list(o, 'device_list');
  const m = l.find(x => x.role === 'master') ?? l[0];
  return m ? { model: s(m.device_model) || undefined, hardware: s(m.hardware_ver) || undefined, software: s(m.software_ver) || undefined } : null;
}

const isPrivate = (v: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v);
export function decoUplink(o: any): Uplink | null {
  const w = o?.wan;
  if (!w || typeof w !== 'object') return null;
  const i = w.ip_info ?? w.mobile_cpe ?? {};
  const wanIp = ip(i.ip), gw = ip(i.gateway);
  return { access: w.ip_info ? 'Ethernet' : 'Cellular', connected: !!wanIp, wanIp, upstream: w.ip_info && gw && isPrivate(gw) ? gw : undefined };
}

const NET: Record<string, string> = { lte: '4G', lte_plus: '4G+', '5g_nr': '5G', '5g_nsa': '5G NSA', '5g_sa': '5G SA', wcdma: '3G', gsm: '2G' };
/** Deco فيه شريحة (X50-5G/4G) — null = بدون شريحة */
export const decoCpe = (o: any): any | null => (o?.mobile_cpe && typeof o.mobile_cpe === 'object' && o.mobile_cpe.sim_status !== undefined ? o.mobile_cpe : null);
/** الراوتر يعطي قراءة وحدة بدون تردد ولا برج. الصفر = ما فيه قراءة */
export function decoSignal(o: any): Signal {
  const c = decoCpe(o);
  if (!c) return {};
  const t = s(c.network_type).toLowerCase();
  const neg = (v: unknown) => { const n = num(v); return n !== undefined && n < 0 ? n : undefined; };
  const rsrp = neg(c.rsrp), rsrq = neg(c.rsrq), sinr = rsrp === undefined ? undefined : num(c.snr);
  const network = NET[t] ?? (t || undefined);
  return t === '5g_nr' || t === '5g_sa' ? { network, nrRsrp: rsrp, nrRsrq: rsrq, nrSinr: sinr } : { network, rsrp, rsrq, sinr, rssi: neg(c.rssi) };
}

/** «مزايا تجريبية» — عرض بس */
export function decoLabs(devs: any, perf: any): LabItem[] {
  const out: LabItem[] = [];
  const l = list(devs, 'device_list');
  if (l.length) out.push({
    id: 'mesh', group: 'وحدات الديكو', kind: 'info', title: `وحدات الديكو (${l.length})`, cmd: 'device_list',
    rows: [...l].sort((a, b) => Number(b.role === 'master') - Number(a.role === 'master')).slice(0, 12).map(d => {
      const g = d.signal_level ?? {};
      const best = Math.max(num(g.band5) ?? 0, num(g.band2_4) ?? 0);
      const main = d.role === 'master';
      return {
        label: `${decoName(d.custom_nickname || d.nickname) || s(d.device_model) || 'Deco'}${main ? ' · الأساسي' : ''}`,
        value: s(d.group_status) !== 'connected' ? 'مفصول' : s(d.inet_status) !== 'online' ? 'بدون إنترنت' : !main && best > 0 ? `متصل · الإشارة ${best}` : 'متصل ✓',
      };
    }),
  });
  const pct = (v: unknown) => { const n = num(v); return n === undefined ? '' : `${Math.round(n * 100)}٪`; };
  const rows = [{ label: 'المعالج', value: pct(perf?.cpu_usage) }, { label: 'الذاكرة', value: pct(perf?.mem_usage) }].filter(r => r.value);
  if (rows.length) out.push({ id: 'perf', group: 'وحدات الديكو', kind: 'info', title: 'حمل الراوتر', cmd: 'performance', rows });
  return out;
}

/** للملفات: نخفي الأسماء والكلمات والأرقام */
export function decoScrub(v: any): any {
  if (Array.isArray(v)) return v.map(decoScrub);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x !== 'object' && x !== '' && /pass|pwd|ssid|mac|name|_id$|^id$|key|imei|imsi|iccid|sim_number|phone|bssid|previous|serial/i.test(k) ? '•' : decoScrub(x)]));
}
