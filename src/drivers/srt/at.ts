/**
 * زين SRT858M — ردود المودم عبر «/action/atfwd_at_cmd_send_req {atcmd}» (٢٦ ديسمبر).
 * المصدر: js/rf-cells.js + js/nr-cell-lock.js + js/celllock.js من ملف عضو (AUTH 1223-1643). هذي الصفحات في الواجهة المعدّلة،
 * والواجهة الأصلية ما تستخدم الأمر — لذلك الدرايفر يجرّب قراءة AT^CELLLOCK? أول، وما يفتح التثبيت إلا لو ردت صح.
 * ملف صافي (parse بس) — tests/srtDriver.test.ts.
 */
import type { AntennaSetInfo, Carrier, CellLockState } from '../types';

export interface SrtCellLock { rat: number; channel?: number; pci?: number; scs?: number; band?: number }
export interface SrtAtCell { tech: 'LTE' | 'NR'; role: 'PCC' | 'SCC'; state: number; channel?: number; bandwidth?: number; band?: number; pci?: number; rsrp?: number; rsrq?: number; rssi?: number; sinr?: number }
export interface SrtNeighbor { tech: 'LTE' | 'NR'; channel?: number; pci?: number; rsrp?: number; rsrq?: number; rssi?: number }

const num = (v: unknown): number | undefined => { const s = String(v ?? '').trim(); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : undefined; };
const lines = (r: unknown) => String(r ?? '').split(/[\r\n]+/).map(x => x.trim()).filter(Boolean);
const fields = (s: string) => s.split(',').map(x => x.trim().replace(/^"|"$/g, ''));

/** نجح الأمر = retcode 0 + سطر OK + بدون ERROR (nsaCellLockAt) */
export function srtAtOk(o: any): string[] | null {
  if (o?.retcode !== 0 || typeof o?.response !== 'string') return null;
  const l = lines(o.response);
  return l.includes('OK') && !l.some(x => /\bERROR\b/.test(x)) ? l : null;
}

/** nsaCellLockTarget — نفس حدود الصفحة */
export function srtNrTarget(channel: unknown, pci: unknown, scs: unknown, band: unknown): SrtCellLock | null {
  const [c, p, s, b] = [channel, pci, scs, band].map(v => (/^\d+$/.test(String(v ?? '')) ? Number(v) : NaN));
  if (!(c >= 123400 && c <= 3279165 && p >= 0 && p <= 1007 && [15, 30, 60, 120, 240].includes(s) && b >= 1 && b <= 261)) return null;
  return { rat: 4, channel: c, pci: p, scs: s, band: b };
}
/** حدود 4G من checkrole في celllock.js */
export function srtLteTarget(channel: unknown, pci: unknown): SrtCellLock | null {
  const [c, p] = [channel, pci].map(v => (/^\d+$/.test(String(v ?? '')) ? Number(v) : NaN));
  return c >= 0 && c <= 80000 && p >= 0 && p <= 503 ? { rat: 3, channel: c, pci: p } : null;
}
/** تباعد النواقل حسب التردد — نفس onRfPccClick */
export const srtScs = (band: number) => ([1, 3, 5, 8, 20, 28].includes(band) ? 15 : 30);

/** رد AT^CELLLOCK? ← 0 = مفكوك · 3 = 4G · 4 = 5G. null = ما فهمناه */
export function srtLockState(l: string[] | null): SrtCellLock | null {
  const line = l?.find(x => x.startsWith('^CELLLOCK:'));
  if (!line) return null;
  const f = fields(line.slice(10));
  if (f.length === 1 && f[0] === '0') return { rat: 0 };
  if (f[0] !== '1' || f.some(x => !/^\d+$/.test(x))) return null;
  const rat = Number(f[1]);
  if (rat !== 4) return { rat };
  return f.length === 7 && f[2] === '1' ? srtNrTarget(f[3], f[4], f[5], f[6]) : null;
}
/** mnet_cell_lock_info: «…;rat,status,type,freq,cellid,scs,band;…» (getdevicelist يبدأ من العنصر 1) ← خلية 4G المثبتة */
export function srtLteLockInfo(info: unknown): SrtCellLock | null {
  for (const it of String(info ?? '').split(';').slice(1)) {
    const f = it.split(',').map(x => x.trim());
    if (/lte|^0?3$/i.test(f[0] ?? '') && f[1] && f[1] !== '0') return srtLteTarget(f[3], f[2] === '0' ? '' : f[4]);
  }
  return null;
}
export const srtSameLock = (a: SrtCellLock | null | undefined, b: SrtCellLock | null | undefined): boolean =>
  !!a && !!b && a.rat === b.rat && (a.rat === 4 ? a.channel === b.channel && a.pci === b.pci && a.scs === b.scs && a.band === b.band
    : a.rat === 3 ? a.channel === b.channel && a.pci === b.pci : true);
export const srtNrLockCmd = (t: SrtCellLock) => (t.rat === 4 ? `AT^CELLLOCK=1,"04",1,${t.channel},${t.pci},${t.scs},${t.band}` : 'AT^CELLLOCK=0,"04"');
/** جسم mnet_set_celllock_switch — sendPccPayload/onRfPccClick (13/14 = فك 4G/5G) */
export function srtLockBody(t: SrtCellLock | { rat: 13 | 14 }): Record<string, string> {
  const x = t as SrtCellLock;
  return {
    mnet_cell_lock_rat: String(t.rat),
    ...(t.rat === 3 || t.rat === 4 ? { mnet_cell_lock_arfcn: String(x.channel), mnet_cell_lock_pci: String(x.pci) } : {}),
    ...(t.rat === 4 ? { mnet_cell_lock_band: String(x.band), mnet_cell_lock_scs: String(x.scs) } : {}),
    mnet_cell_auto_unlock_switch: 'off', mnet_cell_lock_type: '1',
  };
}
export function srtLockOut(t: SrtCellLock | null): CellLockState[] {
  if (!t || (t.rat !== 3 && t.rat !== 4) || t.pci === undefined) return [];
  return [{ tech: t.rat === 4 ? 'NR' : 'LTE', pci: String(t.pci), arfcn: String(t.channel), ...(t.band ? { band: t.band } : {}) }];
}

/** AT+CELLINFO=1 سطر EN-DC: آخر ٦ حقول band,arfcn,?,pci,scs,? */
export function srtServingNr(l: string[] | null): SrtCellLock | null {
  const line = l?.find(x => /^\+CELLINFO:\s*EN-DC,/.test(x));
  if (!line) return null;
  const n = line.split(',').slice(-6).map(x => x.trim());
  return srtNrTarget(n[1], n[3], n[4], n[0]);
}

const RB: Record<string, number> = { 6: 1.4, 15: 3, 25: 5, 50: 10, 75: 15, 100: 20 };
const info = (x: string) => { const m = x.match(/^\+CELLINFO\s*:\s*(.*)$/i); return m ? fields(m[1]) : null; };
/** AT+CELLINFO=3 — parseActive */
export function srtActive(l: string[] | null): SrtAtCell[] {
  const out: SrtAtCell[] = [];
  for (const x of l ?? []) {
    const f = info(x);
    if (!f) continue;
    const raw = f[0].toUpperCase(), nr = raw.startsWith('NR '), role = nr ? raw.slice(3) : raw;
    if (role !== 'PCC' && role !== 'SCC') continue;
    const o = role === 'PCC' ? 0 : 2;
    if (f.length < 10 + o) continue;
    const sn = num(f[9 + o]);
    out.push({
      tech: nr ? 'NR' : 'LTE', role, state: o ? num(f[2]) ?? 0 : 2,
      channel: num(f[2 + o]), bandwidth: nr ? undefined : RB[f[3 + o]], band: num(f[4 + o]), pci: num(f[5 + o]),
      rsrq: num(f[6 + o]), rsrp: num(f[7 + o]), rssi: num(f[8 + o]),
      sinr: sn === undefined ? undefined : Math.round((sn > 40 ? sn / 10 : sn) * 10) / 10,
    });
  }
  return out;
}
/** AT+CELLINFO=2 — parseNeighbors */
export function srtNeighbors(l: string[] | null): SrtNeighbor[] {
  const out: SrtNeighbor[] = [];
  for (const x of l ?? []) {
    const f = info(x);
    if (!f || f.length < 7 || !/^(intra|inter)$/i.test(f[0])) continue;
    out.push({ tech: /NR|5G/i.test(f[1]) ? 'NR' : 'LTE', channel: num(f[2]), pci: num(f[3]), rsrq: num(f[4]), rsrp: num(f[5]), rssi: num(f[6]) });
  }
  return out;
}
/**
 * ٢ يناير ٢٠٢٧ — قراءات إضافية (صيغتها من Fruwp/SRT858M-Advanced-Dashboard، MIT: cells2.js + qold.sh، بكودنا). كلها قراءة بس.
 * AT$QCRSRP? / AT$QCRSRQ? ← «pci,earfcn,"-070.20",…» خلايا 4G اللي يسمعها المودم (فيها المتصلة).
 */
export function srtQcCells(rsrp: string[] | null, rsrq: string[] | null): SrtNeighbor[] {
  const read = (l: string[] | null, tag: string) => {
    const line = l?.find(x => x.toUpperCase().startsWith(tag));
    const f = line ? fields(line.slice(tag.length)) : [];
    const out: { pci: number; channel: number; v: number }[] = [];
    for (let i = 0; i + 2 < f.length; i += 3) {
      const [pci, channel, v] = [num(f[i]), num(f[i + 1]), num(f[i + 2])];
      if (pci !== undefined && pci >= 0 && pci <= 503 && channel && channel > 0 && v !== undefined && v < 0) out.push({ pci, channel, v });
    }
    return out;
  };
  const q = read(rsrq, '$QCRSRQ:');
  return read(rsrp, '$QCRSRP:').filter(c => c.v >= -140).map(c => ({ tech: 'LTE' as const, channel: c.channel, pci: c.pci, rsrp: c.v, rsrq: q.find(x => x.pci === c.pci && x.channel === c.channel)?.v }));
}
/** AT^DSAMBR=1 ← «dl,ul,…» كيلوبت (أزواج موسّعة؛ الأكبر هو الفعلي) = أقصى سرعة تسمح فيها الشركة للشريحة */
export function srtAmbr(l: string[] | null): { dl: number; ul: number } | null {
  const line = l?.find(x => x.startsWith('^DSAMBR:'));
  if (!line) return null;
  const n = fields(line.slice(8)).map(x => num(x) ?? 0);
  let dl = 0, ul = 0;
  for (let i = 0; i + 1 < n.length; i += 2) { dl = Math.max(dl, n[i]); ul = Math.max(ul, n[i + 1]); }
  return dl > 0 && ul > 0 ? { dl, ul } : null;
}
/** AT^LENDC? ← الخانة ٣ = البرج يسمح بـ 5G فوق 4G (NSA) · الخانة ٥ = 5G شابك الحين */
export function srtEndc(l: string[] | null): { allowed: boolean; active: boolean } | null {
  const line = l?.find(x => x.startsWith('^LENDC:'));
  const f = line ? fields(line.slice(7)) : [];
  return /^[01]$/.test(f[2] ?? '') && /^[01]$/.test(f[4] ?? '') ? { allowed: f[2] === '1', active: f[4] === '1' } : null;
}
export const srtRate = (kbps: number): string => (kbps >= 1e6 ? `${Math.round(kbps / 1e5) / 10} Gbps` : kbps >= 1000 ? `${Math.round(kbps / 100) / 10} Mbps` : `${kbps} kbps`);
/** AT+SGCELLINFOEX? ← عرض 5G الأساسي في NSA (parseExtended) */
export function srtPscell(l: string[] | null): { channel: number; band: number; pci: number; bandwidth: number } | null {
  const v: Record<string, string> = {};
  for (const x of l ?? []) { const m = x.match(/^([A-Z_ ]+?)\s*:\s*(.*)$/i); if (m) v[m[1].toUpperCase()] = m[2].trim(); }
  const bandwidth = num(v['PSCELL BANDWIDTH']), channel = num(v['PSCELL FREQ']), band = num(v['PSCELL BAND']), pci = num(v['PSCELL PCI']);
  if (v.CURR_MODE !== 'EN-DC' || channel === undefined || band === undefined || pci === undefined
    || ![5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100].includes(bandwidth ?? 0)) return null;
  return { channel, band, pci, bandwidth: bandwidth! };
}
/** AT^CELLINFO=4 ← قراءة كل منفذ أنتنا (parseReception) */
export function srtPorts(l: string[] | null): AntennaSetInfo[] {
  const p: Record<'LTE' | 'NR', AntennaSetInfo['ports']> = { LTE: [], NR: [] };
  for (const x of l ?? []) {
    const m = x.match(/^[+^]CELLINFO\s*:\s*(.*)$/i);
    if (!m) continue;
    const f = fields(m[1]), mode = f[0].toUpperCase();
    const t = /^(?:LTE|4G)$/.test(mode) ? 'LTE' : /^(?:NR|NR5G|5G(?: NR)?|NR ?(?:SA|NSA))$/.test(mode) ? 'NR' : null;
    if (!t || f.length !== 8 || !/^[01]$/.test(f[2])) continue;
    const ps = t === 'NR' && /^pscell_/i.test(f[1]);
    const c = f[1].toLowerCase().replace(/^pscell_/, '').match(/^chain_([1-9]\d?)$/);
    const rsrp = num(f[5]);
    if (!c || !(ps || f[2] === '1') || rsrp === undefined || rsrp < -160 || rsrp > -20) continue;
    p[t].push({ idx: Number(c[1]) - 1, rsrp });
  }
  return (['LTE', 'NR'] as const).filter(t => p[t].length).map(tech => ({ tech, ports: p[tech] }));
}

/**
 * نكمّل قائمة الدمج (get_ca_list = تردد وعرض بس) بأرقام المودم لكل ناقل — mergeActive في rf-cells.js:
 * ما نستخدمها إلا لو الأساسي عند المودم هو نفسه اللي في صفحة الراوتر (وإلا القراءتين من وقتين مختلفين).
 * idle = ثانوي جهّزه البرج بس مو شغّال الحين (state ≠ 2).
 */
export function srtMergeCarriers(base: Carrier[], at: SrtAtCell[], ps: ReturnType<typeof srtPscell>): { list: Carrier[]; idle: Carrier[] } {
  const list = base.map(c => ({ ...c })), idle: Carrier[] = [];
  const conv = (c: SrtAtCell, role: 'PCC' | 'SCC'): Carrier => ({
    tech: c.tech, band: c.band!, role, arfcn: c.channel === undefined ? undefined : String(c.channel), pci: c.pci === undefined ? undefined : String(c.pci),
    ...(c.bandwidth ? { bandwidth: c.bandwidth } : {}), rsrp: c.rsrp, rsrq: c.rsrq, sinr: c.sinr,
  });
  let out = list;
  for (const tech of ['LTE', 'NR'] as const) {
    const mine = at.filter(c => c.tech === tech && c.band);
    const pcc = mine.find(c => c.role === 'PCC');
    const head = out.find(c => c.tech === tech);
    if (!pcc || !head || head.band !== pcc.band || (head.pci && String(pcc.pci) !== head.pci)) continue;
    const old = out.filter(c => c.tech === tech && c !== head);
    head.bandwidth ??= pcc.bandwidth;
    if (tech === 'NR' && ps && ps.band === head.band && String(ps.pci) === head.pci) head.bandwidth = ps.bandwidth;
    const scc = mine.filter(c => c.role === 'SCC').map(c => {
      const r = conv(c, 'SCC');
      const i = old.findIndex(o => o.band === r.band);
      const same = i >= 0 ? old.splice(i, 1)[0] : undefined;
      r.bandwidth ??= same?.bandwidth;
      return { r, on: c.state === 2 };
    });
    idle.push(...scc.filter(x => !x.on).map(x => x.r));
    out = [...out.filter(c => c.tech !== tech || c === head), ...scc.filter(x => x.on).map(x => x.r), ...old];
  }
  return { list: [...out.filter(c => c.tech === 'LTE'), ...out.filter(c => c.tech === 'NR')], idle };
}

// ── خدمة الصحة في الواجهة المعدّلة (system-health-compact.js + readNasNeighbors) — ملفات JSON قراءة بس، ما تنوجد في الأصلية ──
export interface SrtHealth { temps: { key: string; label: string; c: number }[]; cpu?: number; ramUsedMb?: number; ramTotalMb?: number; ports: { name: string; up: boolean; mbps?: number }[] }
const fin = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
export function srtHealth(o: any): SrtHealth | null {
  if (!o || typeof o !== 'object' || typeof o.sample_sequence !== 'number') return null;
  const t = o.temperature_mc ?? {};
  const mb = (v: unknown) => { const x = fin(v); return x === undefined ? undefined : Math.round(x / 1048576); };
  return {
    temps: ([['cpu', 'المعالج'], ['modem', 'المودم'], ['ethernet_phy', 'شريحة الشبكة'], ['system', 'النظام']] as const)
      .flatMap(([key, label]) => { const v = fin(t[key]); return v && v < 150_000 ? [{ key, label, c: Math.round(v / 100) / 10 }] : []; }),
    cpu: fin(o.cpu_percent), ramUsedMb: mb(o.ram_used_bytes), ramTotalMb: mb(o.ram_total_bytes),
    ports: (Array.isArray(o.ports) ? o.ports : []).filter((p: any) => p?.name).slice(0, 8).map((p: any) => ({ name: String(p.name).slice(0, 12), up: p.carrier === 1, mbps: fin(p.speed_mbps) })),
  };
}
/** rf-neighbors.json: لقطة أقدم من ٥٥ ثانية تنرمي (نفس الصفحة) */
export function srtNasNeighbors(o: any, nowMs: number): SrtNeighbor[] {
  if (o?.ok !== true || !Array.isArray(o.cells) || typeof o.capturedAt !== 'number' || Math.abs(nowMs - o.capturedAt * 1000) > 55_000) return [];
  const int = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  return o.cells.filter((c: any) => c?.rat === 'LTE' && /^(intra|inter)$/.test(c.relation) && int(c.channel, 65534) && int(c.pci, 503))
    .map((c: any) => ({ tech: 'LTE' as const, channel: c.channel, pci: c.pci, rsrp: num(c.rsrp), rsrq: num(c.rsrq), rssi: num(c.rssi) }));
}
