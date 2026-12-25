import { Signal, Carrier, CellTower, DeviceTemp, AntennaSetInfo, CellLockState } from '../types';
import { bandOfArfcn } from './qmodem';

/**
 * luci-app-5gmodem (NoobWRT — AW1000، AUTH ٢٣ ديسمبر ٢٠٢٦): صفحته تشغّل سكربتات الراوتر عبر ubus file.exec (LuCI fs.exec):
 *   القراءة  /usr/share/5gmodem/5gmodem.sh cached 10        ← JSON (نفس اللي ترسله صفحة 5gdetail.js كل تحديث)
 *   الترددات /usr/share/5gmodem/bands.sh mgmtjson            ← {source, bands:{supported:[{band}], enabled:[], supported5gnsa, modes, celllock…}}
 *   الكتابة  bands.sh setall lte="1 3" nsa="78" | default    ← {id, state, takeover, failed} ثم applyresult (bandsui.js)
 *            bands.sh setmode <id> · setcelllock[5g] cell <قناة> <PCI> | off
 * كل صيغة من كود الصفحة نفسها. ما شفنا رد حقيقي بعد ← أي خانة ناقصة أو خارج المعقول تنشال.
 */
export type M5Json = Record<string, any>;

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();
const val = (v: unknown) => { const x = s(v); return x && x !== '-' ? x : undefined; };
function num(v: unknown, lo: number, hi: number): number | undefined {
  const m = s(v).match(/-?\d+(?:\.\d+)?/);
  const x = m ? Number(m[0]) : NaN;
  return x >= lo && x <= hi ? x : undefined;
}
const digits = (v: unknown) => { const m = s(v).match(/^\d{1,7}/); return m ? m[0] : undefined; };

export function m5Json(text: unknown): M5Json | null {
  try { const j = JSON.parse(s(text)); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; }
}
export const m5IsStatus = (j: M5Json | null): j is M5Json => !!j && 'rsrp' in j && ('pband' in j || 'mode' in j);

/** «B3 @20MHz» · «n78 (3500 MHz) @100MHz» ← تقنية + رقم + عرض */
export function m5Band(v: unknown): { nr: boolean; band: number; bw?: number } | null {
  const t = s(v);
  const m = t.match(/^(?:LTE\s*|NR5?G?\s*)?(n|b|band\s*)(\d{1,3})\b/i);
  if (!m) return null;
  const at = t.split(/\s*@\s*/)[1];
  const bw = at ? num(at, 1, 400) : undefined;
  return { nr: m[1].toLowerCase() === 'n' || /^NR/i.test(t), band: Number(m[2]), bw };
}
/** نفس sinrUnmeasured في صفحتهم: SINR = 0 والجودة زينة = ما انقاس */
const sinr = (v: unknown, rsrq: unknown) => {
  const x = num(v, -30, 50), q = num(rsrq, -43, 20);
  return x === 0 && (q === undefined || q >= -14) ? undefined : x;
};

export function m5Carriers(j: M5Json): Carrier[] {
  const out: Carrier[] = [];
  const add = (role: 'PCC' | 'SCC', band: unknown, bw: unknown, g: (k: string) => unknown) => {
    const b = m5Band(band);
    if (!b) return;
    out.push({
      tech: b.nr ? 'NR' : 'LTE', band: b.band, role, bandwidth: b.bw ?? num(bw, 1, 400),
      arfcn: digits(g('earfcn')), pci: digits(g('pci')), rsrp: num(g('rsrp'), -156, -30), rsrq: num(g('rsrq'), -43, 20), sinr: sinr(g('sinr'), g('rsrq')),
    });
  };
  add('PCC', j.pband, j.bandwidth, k => j[k]);
  for (let i = 1; i <= 4; i++) {
    if (/deactiv|inactiv/i.test(s(j[`s${i}state`]))) continue;
    add('SCC', j[`s${i}band`], undefined, k => j[`s${i}${k}`]);
  }
  return out;
}

export function m5Network(j: M5Json): string | undefined {
  const c = m5Carriers(j), m = s(j.mode).toUpperCase();
  if (c[0]?.tech === 'NR') return '5G SA';
  if (c[0] && (c.some(x => x.tech === 'NR') || /NSA/.test(m))) return '5G NSA';
  if (/NSA/.test(m)) return '5G NSA';
  if (c[0]) return '4G';
  if (/5G|NR/.test(m)) return '5G SA';
  if (/LTE|4G/.test(m)) return '4G';
  if (/UMTS|WCDMA|HSPA|3G/.test(m)) return '3G';
  return undefined;
}

export function m5Signal(j: M5Json): Signal {
  const network = m5Network(j), cs = m5Carriers(j);
  const lte = cs.find(c => c.tech === 'LTE' && c.role === 'PCC'), nr = cs.find(c => c.tech === 'NR');
  const sig: Signal = { network, cellId: val(j.cid_dec), tac: val(j.tac_d) ?? val(j.tac_dec) ?? val(j.lac_dec), enodebId: val(j.enbid) };
  const mhz = (x?: number) => (x ? `${x}MHz` : undefined);
  const sa = network === '5G SA';
  if (!sa) {
    Object.assign(sig, {
      band: lte ? 'B' + lte.band : undefined, dlBandwidth: mhz(lte?.bandwidth), pci: digits(j.pci), earfcn: digits(j.earfcn),
      rsrp: num(j.rsrp, -150, -30), rsrq: num(j.rsrq, -40, 0), sinr: sinr(j.sinr, j.rsrq), rssi: num(j.rssi, -125, -10),
      dlStreams: num(j.pmimo, 1, 4),
    });
  }
  if (nr || sa) {
    Object.assign(sig, {
      nrBand: nr ? 'n' + nr.band : undefined, nrDlBandwidth: mhz(nr?.bandwidth), nrActiveFromStatus: true,
      nrPci: nr?.pci ?? (sa ? digits(j.pci) : undefined), nrArfcn: nr?.arfcn ?? (sa ? digits(j.earfcn) : undefined),
      nrRsrp: nr ? nr.rsrp : num(j.rsrp, -156, -31), nrRsrq: nr ? nr.rsrq : num(j.rsrq, -43, 20), nrSinr: nr ? nr.sinr : sinr(j.sinr, j.rsrq),
    });
  }
  if (cs.length > 1) {
    sig.caCount = cs.length;
    const bw = cs.reduce((a, c) => a + (c.bandwidth ?? 0), 0);
    if (bw && cs.every(c => c.bandwidth)) sig.caBandwidthMhz = bw;
  }
  for (const k of Object.keys(sig) as (keyof Signal)[]) if (sig[k] === undefined) delete sig[k];
  return sig;
}

/** neighbors: [{band, pci, earfcn, rsrp, rsrq, rssi, serving}] — صفحتهم تكتبها «B» دايماً (4G) */
export function m5Neighbours(j: M5Json): CellTower[] {
  const out: CellTower[] = [];
  for (const c of Array.isArray(j.neighbors) ? j.neighbors : []) {
    if (!c || s(c.serving) === '1' || c.serving === true) continue;
    const pci = digits(c.pci), arfcn = digits(c.earfcn);
    if (!pci) continue;
    out.push({
      kind: 'neighbor', tech: 'LTE', pci, arfcn, band: num(c.band, 1, 255) ?? bandOfArfcn(arfcn, false),
      rsrp: num(c.rsrp, -150, -30), rsrq: num(c.rsrq, -40, 0), rssi: num(c.rssi, -125, -10),
    });
  }
  return out;
}

const TEMPS: Record<string, string> = { modem: 'المودم', pa: 'مضخّم الإشارة', cpu: 'المعالج', wifi: 'الواي فاي' };
/** «modem=45 pa=41.5» · أو mtemp لحالها */
export function m5Temps(j: M5Json): DeviceTemp[] {
  const out: DeviceTemp[] = [];
  for (const p of s(j.temps).split(/\s+/)) {
    const [k, v] = p.split('=');
    const c = num(v, 1, 130);
    if (TEMPS[k] && c !== undefined) out.push({ key: k, label: TEMPS[k], c });
  }
  const one = num(j.mtemp, 1, 130);
  if (!out.length && one !== undefined) out.push({ key: 'modem', label: TEMPS.modem, c: one });
  return out;
}

/** «0:-95:-11 1:-97:-12:-65» = منفذ:RSRP:RSRQ[:RSSI] (fillAntPorts) — ‎-130 وتحت = المنفذ ما يسمع */
export function m5Antennas(j: M5Json): AntennaSetInfo[] {
  const ports: AntennaSetInfo['ports'] = [];
  for (const l of s(j.antports).split(/\s+/)) {
    const m = l.match(/^(\d+):(-?\d+(?:\.\d+)?)?:(-?\d+(?:\.\d+)?)?(?::.*)?$/);
    if (m && (m[2] || m[3])) ports.push({ idx: Number(m[1]), rsrp: num(m[2], -156, -30), rsrq: num(m[3], -43, 20) });
  }
  if (!ports.length) return [];
  const p = m5Band(j.pband);
  return [{ tech: p?.nr ? 'NR' : 'LTE', band: p?.band, ports }];
}

// ═══════════ الترددات والبرج ═══════════
export interface M5Bands {
  /** المصدر ModemManager: كتابته لها أوامر ثانية ← قراءة بس */
  mm: boolean;
  lte: number[]; lteOn: number[]; nr: number[]; nrOn: number[];
  modes: { value: string; label: string }[]; mode: string;
  readonly: boolean; takeover: boolean; blind: boolean;
  cell: string; cell5: string; mode5g: string;
}
const bandNums = (v: unknown): number[] => {
  const l = (Array.isArray(v) ? v : []).map((x: any) => Number(s(x && typeof x === 'object' ? x.band : x).match(/(\d{1,3})$/)?.[1])).filter(n => n > 0);
  return [...new Set(l)].sort((a, b) => a - b);
};
export function m5Bands(j: M5Json | null): M5Bands | null {
  if (!j || !j.source) return null;
  if (j.source === 'mmcli') {
    const of = (l: unknown, p: string) => bandNums((Array.isArray(l) ? l : []).filter(x => s(x).startsWith(p)));
    return {
      mm: true, lte: of(j.sup4g, 'eutran-'), lteOn: of(j.cur4g, 'eutran-'), nr: of(j.sup5g, 'ngran-'), nrOn: of(j.cur5g, 'ngran-'),
      modes: [], mode: '', readonly: true, takeover: false, blind: false, cell: '', cell5: '', mode5g: '',
    };
  }
  const b = j.bands;
  if (!b || typeof b !== 'object' || b.error) return null;
  return {
    mm: false, lte: bandNums(b.supported), lteOn: bandNums(b.enabled), nr: bandNums(b.supported5gnsa), nrOn: bandNums(b.enabled5gnsa),
    modes: (Array.isArray(b.modes) ? b.modes : []).filter((m: any) => /^\w{1,12}$/.test(s(m?.id))).map((m: any) => ({ value: s(m.id), label: s(m.label) || s(m.id) })),
    mode: s(b.currentmode), readonly: !!b.readonly, takeover: !!b.takeover, blind: !!(b.mm_at_static || b.noat_static),
    cell: s(b.celllock), cell5: s(b.celllock5g), mode5g: s(b.mode5g),
  };
}
/** بعض المدعوم بس = مقفول. الكل أو فاضي = تلقائي */
export const m5Locked = (sup: number[], on: number[]) => (on.length && sup.some(b => !on.includes(b)) ? on.filter(b => sup.includes(b)) : []);

/** «cell 1300 60» · «arfcn 1300» — الباقي (off / Unsupported / unlockable) = مو مثبّت */
export function m5CellState(text: string, tech: 'LTE' | 'NR'): CellLockState | null {
  const m = text.match(/^(cell|arfcn)\s+(\d{1,7})(?:\s+(\d{1,4}))?/);
  if (!m) return null;
  return { tech, arfcn: m[2], pci: m[1] === 'cell' ? m[3] : undefined, band: bandOfArfcn(m[2], tech === 'NR') };
}
/** نفس شرط زر «Lock» في صفحتهم + الحالة لازم تنقرا (unlockable = المودم ما يقولها ← ما نقدر نتأكد) */
export const m5CellWritable = (text: string) => !!text && text !== 'Unsupported' && !/(readonly|unlockable)$/.test(text);

/** وسيطات setall مثل applyBandsModemband — undefined = ما نلمس القسم · [] = default */
export function m5SetAll(lte?: number[], nsa?: number[]): string[] {
  const f = (k: string, l?: number[]) => (l ? [`${k}=${l.length ? [...new Set(l)].sort((a, b) => a - b).join(' ') : 'default'}`] : []);
  return ['setall', ...f('lte', lte), ...f('nsa', nsa)];
}

/** للسحب (AUTH): خانات معروفة بس — ما فيها IMEI/IMSI/رقم/آي بي/موقع */
const KEEP = /^(mode|modem|rsrp|rsrq|rssi|sinr|pci|earfcn|pband|bandwidth|s[1-4]\w+|neighbors|antports|rxdiv|pmimo|pmod|temps|mtemp|signal|registration|backend|operator_name|operator_mcc|operator_mnc|iface_proto|roaming|vidpid|firmware|error)$/;
export const m5Mask = (j: M5Json) => Object.fromEntries(Object.entries(j).filter(([k]) => KEEP.test(k)));
