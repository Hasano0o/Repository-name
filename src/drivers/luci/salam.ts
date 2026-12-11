import { Signal } from '../types';
import { num } from './pro7';

/**
 * سلام OpenWrt (ثيم atmaterial_red — «Salam - LuCI»، Digitech S1 وأخواته، 192.168.1.1) — ١١ ديسمبر ٢٠٢٦.
 * صفحة «Modem Status» (admin/status/modem) تسوي XHR.poll(5, '<root>/admin/status/modem', {status: 1}) ← JSON:
 *   mode (رقم — act_t في الصفحة: 2/4/5/6 WCDMA · 7 LTE · 10/11 SA-NR5G · 12 OTHER · 13 NSA-NR5G)
 *   pwr («Signal Received Power») · name (الشركة) · band («network band») · ati (نسخة المودم) · imei · sim · imsi
 * ما فيه SINR ولا RSRQ ولا PCI في صفحتهم. صيغة pwr/band ما شفناها للحين ← نقرأ الرقم بس وبحدود معقولة.
 * صفحات الإعداد: Apn · Model (وضع الشبكة — خيار وحيد «Auto(5G/LTE/3G)») · Locator (مربع celllock + إعادة تشغيل) ← ما فيه تثبيت ترددات.
 */
export type SalamModem = Record<string, unknown>;

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();

export function salamNetwork(mode: unknown): string | undefined {
  const m = s(mode);
  if (['2', '4', '5', '6'].includes(m)) return '3G';
  if (m === '7') return '4G';
  if (m === '10' || m === '11') return '5G SA';
  if (m === '13') return '5G NSA';
  // لو رجع نص بدل الرقم
  const u = m.toUpperCase();
  if (/NSA/.test(u)) return '5G NSA';
  if (/SA|NR/.test(u)) return '5G SA';
  if (/LTE/.test(u)) return '4G';
  if (/WCDMA|UMTS|HSPA/.test(u)) return '3G';
  return undefined;
}

/** «LTE BAND 3» · «B3» · «n78» · «NR5G BAND 78» · «B3 / n78» ← { lte: '3', nr: '78' } */
export function salamBands(band: unknown, net?: string): { lte?: string; nr?: string } {
  const t = s(band);
  if (!t || t === '-') return {};
  const out: { lte?: string; nr?: string } = {};
  for (const part of t.split(/[\/,;+|]/)) {
    const p = part.trim();
    const n = p.match(/(\d{1,3})\s*$/)?.[1] ?? p.match(/\d{1,3}/)?.[0];
    if (!n) continue;
    const isNr = /^\s*n\d|nr|5g/i.test(p);
    const isLte = /^\s*b\d|lte|4g/i.test(p);
    if (isNr && !out.nr) out.nr = n;
    else if (isLte && !out.lte) out.lte = n;
    else if (!isNr && !isLte) {
      // رقم بدون بادئة ← حسب نوع الشبكة
      if (net === '5G SA') { if (!out.nr) out.nr = n; }
      else if (!out.lte) out.lte = n;
    }
  }
  return out;
}

export function salamSignal(j: SalamModem): Signal {
  const network = salamNetwork(j.mode);
  const b = salamBands(j.band, network);
  const out: Signal = { network };
  if (network === '5G SA') {
    out.nrBand = b.nr ? 'n' + b.nr : undefined;
    out.nrRsrp = num(j.pwr, -156, -31);
    out.nrActiveFromStatus = true;
    return out;
  }
  out.band = b.lte ? 'B' + b.lte : undefined;
  out.rsrp = num(j.pwr, -150, -30);
  if (network === '5G NSA') {
    out.nrBand = b.nr ? 'n' + b.nr : undefined;
    out.nrActiveFromStatus = true;
  }
  return out;
}

/** حالة الشريحة من خانة sim (نص حر) — بس الحالات الواضحة */
export function salamSim(v: unknown): 'absent' | 'pin' | 'puk' | undefined {
  const t = s(v).toLowerCase();
  if (!t) return undefined;
  if (/puk/.test(t)) return 'puk';
  if (/pin/.test(t) && !/ready|ok/.test(t)) return 'pin';
  if (/absent|no ?sim|not ?insert|without/.test(t)) return 'absent';
  return undefined;
}

/** نسخة للتشخيص/FULL بدون IMEI/IMSI */
export function salamMask(j: SalamModem): SalamModem {
  const o: SalamModem = { ...j };
  for (const k of Object.keys(o)) if (/imei|imsi|iccid|msisdn|phone/i.test(k)) o[k] = s(o[k]) ? '•••' : '';
  return o;
}

/** صفحة سلام؟ (عنوان «Salam - …» أو ثيم atmaterial_red) */
export const isSalamPage = (html: string) => /<title>\s*Salam\s*-|luci-static\/atmaterial_red\//i.test(html);

/**
 * Wan Status (admin/status/wan?status=1): {ipv4list:[{ifname, ipaddr, mask, gw, dns1, dns2}], ipv6list, portlist}
 * الشريحة = ifname «rmnet_mhi0.1» (من كود الصفحة: MOBILE). غيره ETH.
 */
export function salamWan(text: string): { ip?: string; dns?: string } {
  let j: any;
  try { j = JSON.parse(text); } catch { return {}; }
  const list: any[] = Array.isArray(j?.ipv4list) ? j.ipv4list : [];
  const m = list.find(x => /^rmnet/.test(s(x?.ifname))) ?? list[0];
  if (!m) return {};
  const ip = s(m.ipaddr).split('/')[0];
  const dns = [s(m.dns1), s(m.dns2)].filter(x => /^\d+\.\d+\.\d+\.\d+$/.test(x)).join(' · ');
  return { ip: /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? ip : undefined, dns: dns || undefined };
}

/** واجهة الشريحة لعدّاد السرعة (Realtime Graphs → Traffic: تبويبات rmnet_mhi0 و rmnet_mhi0.1) */
export const SALAM_WAN_IFS = ['rmnet_mhi0.1', 'rmnet_mhi0'];

/**
 * فحص الصفحات المخفية (١١ ديسمبر — طلب حسن): قائمة Modem Settings فيها Apn · Model · Locator بس.
 * نجرّب أسماء صفحات محتملة لتثبيت الترددات/الخلية (عرض بس — GET لصفحة LuCI ما يطبّق شي بدون cbi.submit).
 * ما فيه أي اسم أمر (reboot/apply/scan…) في القائمة.
 */
export const SALAM_PROBE = [
  'network/modem/band', 'network/modem/lockband', 'network/modem/bandlock', 'network/modem/bands',
  'network/modem/cell', 'network/modem/celllock', 'network/modem/cellinfo', 'network/modem/freq', 'network/modem/pci',
  'network/modem/network', 'network/modem/mode', 'network/modem/advanced', 'network/modem/debug', 'network/modem/engineer',
  'network/modem/at', 'network/modem/atcmd', 'network/modem/info', 'network/modem/nr', 'network/modem/lte',
  'network/band', 'network/lockband', 'network/cell', 'network/at',
  'modem/band', 'modem/cell', 'modem/network', 'modem/lockband', 'modem/debug',
  'status/cellinfo', 'status/cell', 'status/neighbor', 'status/nr', 'status/engineering', 'status/debug',
  'system/debug', 'system/engineer', 'services/at', 'debug', 'engineer',
];

/** سطر واحد لكل صفحة: الحالة · العنوان · خانات النموذج (أسماء + خيارات، بدون قيم نصية) · روابط XHR */
export function salamProbeLine(path: string, status: number, html: string): string {
  if (status !== 200) return `${path} → ${status || 'ما رد'}`;
  if (/name=["']?luci_password/i.test(html)) return `${path} → 200 (صفحة الدخول — الجلسة راحت)`;
  const title = html.match(/<title>\s*([^<]{1,80}?)\s*<\/title>/i)?.[1] ?? '';
  const names = new Map<string, string>();
  for (const m of html.matchAll(/<(input|select)\b[^>]*name=["'](cbid\.[^"']+)["'][^>]*>/gi)) {
    const type = m[1].toLowerCase() === 'select' ? 'select' : (m[0].match(/type=["'](\w+)/i)?.[1] ?? 'text');
    const prev = names.get(m[2]);
    names.set(m[2], prev ? (prev.endsWith('×') ? prev : prev + '×') : type);
  }
  const opts: string[] = [];
  for (const m of html.matchAll(/<option\b[^>]*value=["']([^"']*)["'][^>]*>([^<]{0,40})/gi)) opts.push(`${m[1]}=${m[2].trim()}`);
  const xhr = [...html.matchAll(/XHR\.(?:poll|get)\(\s*\d*\s*,?\s*['"]([^'"]+)['"]/g)].map(m => m[1].replace(/;stok=[0-9a-f]+/, ';stok=•••'));
  const tab = [...html.matchAll(/luciLocation\s*=\s*(\[[^\]]*\])/g)].map(m => m[1]);
  return `${path} → 200 · «${title}» · ${tab.join(' ')}`
    + (names.size ? ` · خانات: ${[...names].map(([n, t]) => `${n}(${t})`).join(' ')}` : '')
    + (opts.length ? ` · خيارات: ${opts.slice(0, 60).join(' | ')}` : '')
    + (xhr.length ? ` · XHR: ${xhr.join(' ')}` : '');
}

/** صفحة Locator: مربع واحد cbid.network.modem.celllock (+ cbi.cbe) — «if you select, the device will reboot» */
export const SALAM_LOCK = 'cbid.network.modem.celllock';
