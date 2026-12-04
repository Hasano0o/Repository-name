import { Signal, Carrier } from '../types';

/**
 * LuCI بثيم «superos» (WIS Networks — wisnetworks.com): صحن 5G خارجي «5G Feedhorn» (PoE 24V، 192.168.225.1، موديم Quectel).
 * من ملف FULL عضو (٧ نوفمبر ٥:٥٨ م): الصفحة الرئيسية بعد الدخول تسوي
 *   XHR.poll(3, '<root>', { status: 1 }) ← JSON فيه info.lte_info:
 *   rsrp · rsrq · sinr («255» = ما فيه) · band · arfcn · cellid («-1» = ما فيه) · phys_cellid · sys_mode · dial_ip · imei ·
 *   neighb_num + neighbour1..N = «arfcn,pci,…» (زر Lock جنب كل واحد = تثبيت البرج — ما نفتحه بدون صفحته)
 * القائمة: admin/lte/{network,apn,at_command} · admin/lte_sms · admin/network/network · admin/system/system
 * صيغة القيم نفسها ما شفناها (الملف بدون رد الحالة) ← نقرأ الرقم بس، وأي قيمة خارج المعقول تنشال.
 */
export type WisInfo = Record<string, unknown>;

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();
function n(v: unknown, lo: number, hi: number): number | undefined {
  const m = s(v).match(/-?\d+(?:\.\d+)?/);
  if (!m) return undefined;
  const x = Number(m[0]);
  return Number.isFinite(x) && x >= lo && x <= hi ? x : undefined;
}
const okId = (v: unknown) => { const x = s(v); return x && x !== '-1' && x !== '-' && !/^0+$/.test(x) && !/^N\/?A$/i.test(x) ? x : undefined; };

/** صفحة الحالة الرئيسية (بعد الدخول) حق ثيم superos؟ */
export function isWisPage(html: string): boolean {
  return /luci-static\/superos\//.test(html) && /lte_show_div_update/.test(html);
}

/** 5G ولا 4G: من sys_mode («NR5G-SA» / «5G» …)، أو الرقم القناة (NR-ARFCN فوق ١٠٠ ألف)، أو «n78» في الباند */
export function wisIs5g(li: WisInfo): boolean {
  const m = s(li.sys_mode).toUpperCase();
  if (/NR|5G/.test(m)) return true;
  if (/LTE|4G|WCDMA|3G/.test(m)) return false;
  if (/^n\d+/i.test(s(li.band))) return true;
  return (n(li.arfcn, 0, 3_300_000) ?? 0) > 100_000;
}

export function wisNetwork(li: WisInfo): string | undefined {
  const m = s(li.sys_mode).toUpperCase();
  // الحقيقي (FULL ٧ نوفمبر ٦:١٤ م، RG520N-EB): sys_mode «4G/5G» · band «LTE BAND 1/NR5G BAND 78» = NSA
  if (/NSA/.test(m) || (/4G|LTE/.test(m) && /5G|NR/.test(m))) return '5G NSA';
  if (/NR|5G/.test(m) || wisIs5g(li)) return '5G SA';
  if (/LTE|4G/.test(m)) return '4G';
  if (/WCDMA|3G/.test(m)) return '3G';
  return undefined;
}

/** «LTE BAND 1/NR5G BAND 78» ← {lte: 1, nr: 78} · «78» / «n78» / «B3» لحالها */
export function wisBands(v: unknown): { lte?: number; nr?: number } {
  const t = s(v);
  const lte = t.match(/LTE\s*BAND\s*(\d{1,3})/i)?.[1] ?? t.match(/(?:^|[^n\d])B\s*(\d{1,3})\b/i)?.[1];
  const nr = t.match(/NR5?G?\s*BAND\s*(\d{1,3})/i)?.[1] ?? t.match(/\bn(\d{1,3})\b/)?.[1];
  if (lte || nr) return { lte: lte ? Number(lte) : undefined, nr: nr ? Number(nr) : undefined };
  const only = t.match(/\d{1,3}/)?.[0];
  return only ? { lte: Number(only), nr: Number(only) } : {};
}

export function wisSignal(li: WisInfo): Signal {
  const network = wisNetwork(li);
  const bb = wisBands(li.band);
  const sinrRaw = s(li.sinr);
  const sinr = sinrRaw === '255' ? undefined : n(li.sinr, -30, 50);
  // قراءة وحدة بس (rsrp/rsrq/sinr/arfcn/pci) — تنحسب للشبكة اللي قناتها (NR-ARFCN فوق ١٠٠ ألف = 5G)
  const nrMeas = network === '5G SA' || (network === '5G NSA' && (n(li.arfcn, 0, 3_300_000) ?? 0) > 100_000);
  if (nrMeas) {
    // NSA: مرساة 4G (B1) ما لها أرقام هنا — بس ترددها معروف من «LTE BAND 1/NR5G BAND 77» ← نعرضه أساسي 4G
    // (بدون أرقام — ما نلصق أرقام 5G عليه). قبل كان ينشال فيطلع 5G لحاله «تردد واحد» (حسن ٤ ديسمبر).
    return {
      network, band: network === '5G NSA' && bb.lte && bb.lte !== bb.nr ? 'B' + bb.lte : undefined, nrBand: bb.nr ? 'n' + bb.nr : undefined, nrPci: okId(li.phys_cellid), nrArfcn: okId(li.arfcn),
      nrRsrp: n(li.rsrp, -156, -31), nrRsrq: n(li.rsrq, -43, 20), nrSinr: sinr, cellId: okId(li.cellid), nrActiveFromStatus: true,
    };
  }
  return {
    network, band: bb.lte ? 'B' + bb.lte : undefined, pci: okId(li.phys_cellid), earfcn: okId(li.arfcn), cellId: okId(li.cellid),
    rsrp: n(li.rsrp, -150, -30), rsrq: n(li.rsrq, -40, 0), sinr,
  };
}

/**
 * الأبراج المجاورة: neighbourN = «arfcn,pci,rsrp,rsrq,-,rssi» — الحقيقي: «500,283,-61,-10,-,-29».
 * القناة تحت ١٠٠ ألف = 4G.
 */
export function wisNeighbours(li: WisInfo): { arfcn?: string; pci?: string; rsrp?: number; rsrq?: number; nr: boolean }[] {
  const cnt = n(li.neighb_num, 0, 64) ?? 0;
  const out: { arfcn?: string; pci?: string; rsrp?: number; rsrq?: number; nr: boolean }[] = [];
  for (let i = 1; i <= cnt; i++) {
    const p = s(li[`neighbour${i}`]).split(',').map(x => x.trim());
    if (p.length >= 2 && (okId(p[0]) || okId(p[1]))) {
      out.push({ arfcn: okId(p[0]), pci: okId(p[1]), rsrp: n(p[2], -156, -30), rsrq: n(p[3], -43, 20), nr: (n(p[0], 0, 3_300_000) ?? 0) > 100_000 });
    }
  }
  return out;
}

// ═══════════ الكتابة (من كود صفحة admin/lte/network نفسها — FULL ٧ نوفمبر ٦:١٤ م) ═══════════
/**
 * lte_config (في رد <root>?status=1): net_band ["1"] · net_5g_band ["41","77","78"] · net_mode «Auto|5G|4G|3G» ·
 * enable «1» · net_monitor «1» · slot 1 · nat_type «0». «Any» أو فاضي = كل الترددات.
 * الترددات (lock_band_save): GET <root>/admin/lte/band_lock_action/<number=0>/<JSON 4G>/<JSON 5G> — مربعات بقيم الأرقام كنص.
 * الوضع (network_config_save): GET <root>/admin/lte/network_config_save/0/{"net_mode","enable":int,"net_monitor":int,"slot":int,"nat_type"}
 */
export type WisConfig = Record<string, unknown>;
/** المربعات في صفحته (المودم RG520N وأخواته — مو SLM828/SLM750) */
export const WIS_LTE = [1, 3, 5, 7, 8, 20, 28, 32, 38, 40, 41, 42, 43, 71];
export const WIS_NR = [1, 2, 3, 5, 7, 8, 12, 20, 25, 28, 38, 40, 41, 48, 66, 71, 77, 78, 79];
export const WIS_MODES = [
  { value: 'Auto', label: 'تلقائي' }, { value: '5G', label: '5G' }, { value: '4G', label: '4G' }, { value: '3G', label: '3G' },
];

/** قائمة الترددات المثبّتة من الإعداد — [] = تلقائي («Any» / فاضي / كل القائمة) */
export function wisLocked(v: unknown, all: number[]): number[] {
  const arr = Array.isArray(v) ? v : s(v) && s(v) !== 'Any' ? s(v).split(/[,\s]+/) : [];
  const b = [...new Set(arr.map(x => parseInt(String(x), 10)).filter(x => x > 0))].sort((x, y) => x - y);
  return b.length && !all.every(x => b.includes(x)) ? b : [];
}

/** الرابط بنفس ترميز المتصفح لمسار فيه JSON: « → %22 (الأقواس [ ] { } : , تبقى زي ما هي إلا { } ) */
const pathJson = (v: unknown) => JSON.stringify(v).replace(/"/g, '%22').replace(/\{/g, '%7B').replace(/\}/g, '%7D').replace(/ /g, '%20');

export function wisBandPath(root: string, lte: number[], nr: number[]): string {
  return `${root}/admin/lte/band_lock_action/0/${pathJson(lte.map(String))}/${pathJson(nr.map(String))}`;
}

const int = (v: unknown, d: number) => { const x = parseInt(s(v), 10); return Number.isFinite(x) ? x : d; };

/**
 * نفس net_config_apply في الصفحة. فيرموير ديسمبر (AUTH حسن ٣ ديسمبر) زاد «ippt» (Router 0 / Bridge 1 — نص) و
 * «switch_card» (رقم) — لازم ينرسلون بقيمهم الحالية، وإلا ممكن ينقلب الجهاز من Bridge لـ Router.
 * الفيرموير القديم (FULL ٧ نوفمبر) ما فيه هالخانات ← ما نرسلها.
 */
export function wisModePath(root: string, cfg: WisConfig, mode: string): string {
  const body: Record<string, unknown> = { net_mode: mode, enable: int(cfg.enable, 1), net_monitor: int(cfg.net_monitor, 1), slot: int(cfg.slot, 1), nat_type: s(cfg.nat_type) || '0' };
  if (cfg.ippt !== undefined) body.ippt = s(cfg.ippt);
  if (cfg.switch_card !== undefined) body.switch_card = int(cfg.switch_card, 0);
  return `${root}/admin/lte/network_config_save/0/${pathJson(body)}`;
}

// ═══ صفحة admin/lte/network نفسها (AUTH ٣ ديسمبر) ═══

/**
 * مربعات الترددات من band_select_init في الصفحة: «if(i==1||i==3…){ band_input = $('<input name="4g_band"…»
 * — كل فيرموير له قائمته (ديسمبر: 5G = N1·3·5·7·8·20·28·38·40·41·71·75·76·77·78). ما لقيناها ← null.
 */
export function wisPageBands(html: string): { lte: number[]; nr: number[] } | null {
  const out: Record<string, number[]> = {};
  const re = /if\s*\(\s*((?:i\s*==\s*\d+\s*\|\|\s*)*i\s*==\s*\d+)\s*\)\s*\{\s*band_input\s*=\s*\$\(\s*'<input\s+name="(4g|5g)_band"/g;
  for (let m; (m = re.exec(html));) {
    out[m[2]] = [...new Set((m[1].match(/\d+/g) ?? []).map(Number))].sort((a, b) => a - b);
  }
  return out['4g']?.length && out['5g']?.length ? { lte: out['4g'], nr: out['5g'] } : null;
}

/** تثبيت الخلية «Lock Community»: celllock_config_list = JSON.parse('{…"enable":"0"…}') */
export type WisCell = { enable?: string; rat?: string; arfcn?: string; pci?: string; scs?: string; band?: string; lock_type?: string };
export function wisCellCfg(html: string): WisCell | null {
  const m = html.match(/celllock_config_list\s*=\s*JSON\.parse\('(\{[^']*\})'\)/);
  if (!m) return null;
  try { const j = JSON.parse(m[1]); return j && typeof j === 'object' ? j : null; } catch { return null; }
}

/** lte_cell_lock_apply: GET <root>/admin/lte/lte_dev_celllock/0/{enable:int, rat:'4g'|'5g', lock_type:'1', arfcn, pci, scs, band} */
export function wisCellPath(root: string, c: { enable: boolean; rat: '4g' | '5g'; arfcn: string; pci: string; scs: string; band: string }): string {
  const body = { enable: c.enable ? 1 : 0, rat: c.rat, lock_type: '1', arfcn: c.arfcn, pci: c.pci, scs: c.scs, band: c.band };
  return `${root}/admin/lte/lte_dev_celllock/0/${pathJson(body)}`;
}

// ═══════════ أرقام مرساة 4G في NSA — AT+QENG="servingcell" (صفحة AT Command حقتهم، ٤ ديسمبر) ═══════════
/**
 * lte_info فيه قراءة وحدة بس (5G في NSA) ← بطاقة B1 تطلع «ما فيه قراءة». صفحة admin/lte/at_command ترسل
 * GET <root>/admin/lte/lte_dev_at_command?command=… وبعد ٢ث GET <root>/admin/lte/lte_dev_read_at_command ← JSON نص الرد
 * (فاضي ← الصفحة تعيد بعد ١٠ث). الأمر قراءة بس (المودم Quectel RG520N).
 * سطر LTE: «+QENG: "LTE",<duplex>,<MCC>,<MNC>,<cellID hex>,<PCID>,<EARFCN>,<band>,<UL bw>,<DL bw>,<TAC>,<RSRP>,<RSRQ>,<RSSI>,<SINR>,…»
 * (في LTE بس يجي بعد "servingcell","NOCONN" بنفس السطر — ندوّر على "LTE" نفسها).
 */
export const WIS_QENG = 'AT+QENG="servingcell"';
export const wisAtPath = (root: string, cmd: string) => `${root}/admin/lte/lte_dev_at_command?command=${encodeURIComponent(cmd)}`;
export const wisAtReadPath = (root: string) => `${root}/admin/lte/lte_dev_read_at_command`;

export interface QengLte { rsrp?: number; rsrq?: number; sinr?: number; pci?: string; earfcn?: string; band?: string; cellId?: string; raw: string }
export function qengLte(text: string): QengLte | null {
  const line = text.split(/\r?\n/).find(l => /\+QENG:.*"LTE"/.test(l));
  if (!line) return null;
  const f = line.slice(line.indexOf('"LTE"')).split(',').map(x => x.trim().replace(/^"|"$/g, ''));
  // f[0]=LTE f[1]=duplex f[2]=mcc f[3]=mnc f[4]=cellid f[5]=pci f[6]=earfcn f[7]=band … f[11]=rsrp f[12]=rsrq f[13]=rssi f[14]=sinr
  if (f.length < 15) return null;
  const rsrp = n(f[11], -156, -31);
  if (rsrp === undefined) return null;
  // SINR: موديلات Quectel تعطيه بوحدة ١/٥ dB (٠–٢٥٠) أو dB — فوق ٥٠ = الوحدة الأولى
  const sr = Number(f[14]);
  const sinr = !Number.isFinite(sr) || f[14] === '' || f[14] === '-' ? undefined : sr > 50 ? Math.round((sr / 5 - 20) * 10) / 10 : n(f[14], -30, 50);
  const cid = /^[0-9A-Fa-f]+$/.test(f[4]) ? String(parseInt(f[4], 16)) : undefined;
  return {
    rsrp, rsrq: n(f[12], -43, 20), sinr, pci: okId(f[5]), earfcn: okId(f[6]),
    band: /^\d{1,3}$/.test(f[7]) ? 'B' + f[7] : undefined, cellId: cid && cid !== '0' ? cid : undefined, raw: line.trim(),
  };
}

export const WIS_QCA = 'AT+QCAINFO';

/**
 * AT+QCAINFO (قراءة بس) ← الناقلات المدموجة: «+QCAINFO: "PCC"|"SCC",<arfcn>,<bw>,"LTE BAND 1"|"NR5G BAND 77",…»
 * LTE: …,<state>,<pci>,<rsrp>,<rsrq>,<rssi>,<sinr> · NR (NSA): الحقول بعد التردد تختلف بين الفيرمويرات ←
 * RSRP = أول رقم بين ‎-156 و‎-31، والـ PCI = اللي قبله. أي سطر ما نعرف تردده ينشال.
 */
export function qcaCarriers(text: string): Carrier[] {
  const out: Carrier[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/\+QCAINFO:\s*"?(PCC|SCC)"?\s*,(.*)$/i);
    if (!m) continue;
    const f = m[2].split(',').map(x => x.trim().replace(/^"|"$/g, ''));
    const bi = f.findIndex(x => /BAND\s*\d/i.test(x));
    if (bi < 0) continue;
    const nr = /NR/i.test(f[bi]);
    const band = Number(f[bi].match(/BAND\s*(\d{1,3})/i)![1]);
    const c: Carrier = { tech: nr ? 'NR' : 'LTE', band, role: m[1].toUpperCase() === 'PCC' ? 'PCC' : 'SCC', arfcn: okId(f[0]) };
    const rest = f.slice(bi + 1);
    const ri = rest.findIndex(x => n(x, -156, -31) !== undefined && /^-/.test(x));
    if (ri >= 0) {
      c.rsrp = n(rest[ri], -156, -31);
      if (ri >= 1 && /^\d{1,4}$/.test(rest[ri - 1])) c.pci = rest[ri - 1];
      c.rsrq = n(rest[ri + 1], -43, 20);
      if (!nr) {
        const sr = Number(rest[ri + 3]);
        if (rest[ri + 3] !== undefined && rest[ri + 3] !== '' && Number.isFinite(sr)) c.sinr = sr > 50 ? Math.round((sr / 5 - 20) * 10) / 10 : n(rest[ri + 3], -30, 50);
      }
    }
    if (!out.some(x => x.tech === c.tech && x.band === c.band && x.role === c.role && x.arfcn === c.arfcn)) out.push(c);
  }
  return out;
}

/** بدون QCAINFO: من قراءة الإشارة نفسها (الأساسي 4G + 5G في NSA، أو 5G لحاله في SA) */
export function wisCarriersFromSignal(sig: Signal): Carrier[] {
  const out: Carrier[] = [];
  const b = Number(String(sig.band ?? '').replace(/^B/i, ''));
  const nb = Number(String(sig.nrBand ?? '').replace(/^n/i, ''));
  if (b) out.push({ tech: 'LTE', band: b, role: 'PCC', arfcn: sig.earfcn, pci: sig.pci, rsrp: sig.rsrp, rsrq: sig.rsrq, sinr: sig.sinr });
  if (nb) out.push({ tech: 'NR', band: nb, role: b ? 'SCC' : 'PCC', arfcn: sig.nrArfcn, pci: sig.nrPci, rsrp: sig.nrRsrp, rsrq: sig.nrRsrq, sinr: sig.nrSinr });
  return out;
}

/** رد lte_dev_read_at_command: JSON نص (ممكن مرمّز مرتين) */
export function wisAtReply(t: string): string {
  let v: unknown = t;
  for (let i = 0; i < 2 && typeof v === 'string'; i++) {
    try { v = JSON.parse(v as string); } catch { break; }
  }
  return typeof v === 'string' ? v : '';
}
