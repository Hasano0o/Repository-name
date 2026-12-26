/**
 * سلام HomeFi Max — الفيرموير الجديد (١٢ ديسمبر ٢٠٢٦، تسجيل «سجّل صفحة راوترك» من عضو، الموديل في الملصق JX512، 192.168.100.1).
 * الواجهة القديمة (/schd/ + /rest/1.0/) راحت؛ «/» باقية نفس الصفحة الصغيرة بس كل /rest/ يرجّع صفحة الدخول.
 *
 * من الصفحات المسجّلة (pub/login.htm · index.htm · js/subpage.js · js/define.js):
 *  • الدخول: نموذج POST /action/login «username» + «password» = JSEncrypt (RSA PKCS#1 v1.5) للكلمة بمفتاح #pubkey في الصفحة
 *    (input_password ينقفل قبل الإرسال فما ينرسل).
 *  • القراءة: GET /_request.xml?cmd=OAM_MIDWARE_NODE_GET&node=N_8_27;N_8_35;…;&token=<كوكي token>
 *    ← <data><N_8_27><![CDATA[-72]]></N_8_27>…</data>
 *    القوائم: cmd=OAM_MIDWARE_LIST_FULL&list=19 (الخلايا الثانوية SCC) ← <list><L_0>…</L_0>…</list>
 *  • التوكن: gettk() = getCookie('token') — يتغيّر مع كل رد. وفي index.htm: <input id="token" name="token" value="…">.
 *  • قبل الدخول: /pub/<اسم عشوائي>.htm?cmd=OAM_MIDWARE_NODE_GET بدون توكن (RSSI والشرطات بس).
 *  • أرقام الخانات من define.js: MODULE_LTE = '8_' (N_8_<رقم>)، LIST_SCC = '19' وحقوله L_<رقم>.
 * منطق صافي بدون شبكة — tests/atelOam.test.ts.
 */
import type { Signal, Carrier } from '../types';

/** صفحة الدخول الجديدة: نموذج /action/login + مفتاح RSA (JSEncrypt) */
export function isOamLoginPage(html: string): boolean {
  return /action=["']\/action\/login["']/i.test(html) && /BEGIN PUBLIC KEY/.test(html);
}

/** المفتاح العام من <textarea id="pubkey"> */
export function oamPubKey(html: string): string | null {
  const m = /-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/.exec(html);
  return m ? m[0] : null;
}

/** رسالة الخطأ اللي تحطها الصفحة بعد دخول فاشل: var errString='…' */
export function oamErrString(html: string): string {
  return /var\s+errString\s*=\s*'([^']*)'/.exec(html)?.[1]?.trim() ?? '';
}

/** التوكن من index.htm (<input id="token" … value="…">) */
export function oamPageToken(html: string): string | null {
  const tag = /<input[^>]*\bid=["']token["'][^>]*>/i.exec(html)?.[0];
  const v = tag && /\bvalue=["']([^"']*)["']/i.exec(tag)?.[1];
  return v && v.length >= 8 ? v : null;
}

/** التوكن من رأس set-cookie (لو الجوال يعطينا إياه) */
export function oamCookieToken(setCookie: string): string | null {
  return /(?:^|[,;\s])token=([^;,\s]+)/.exec(setCookie || '')?.[1] ?? null;
}

/** رد XML صحيح؟ (غيره = صفحة الدخول — الجلسة راحت) */
export function isOamXml(text: string): boolean {
  return /<data[\s>]/.test(text) && !/<html/i.test(text);
}

const val = (s: string) => s.replace(/^<!\[CDATA\[|\]\]>$/g, '').trim();

/** <N_8_27><![CDATA[-72]]></N_8_27> ← {N_8_27: "-72"} */
export function parseOamNodes(xml: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /<(N_\d+_\d+)>([\s\S]*?)<\/\1>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out[m[1]] = val(m[2]);
  return out;
}

/** القوائم: كل <list …>…</list> ← {L_0: …, L_1: …} */
export function parseOamList(xml: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  const re = /<list\b[^>]*>([\s\S]*?)<\/list>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const row: Record<string, string> = {};
    const f = /<(L_\d+)>([\s\S]*?)<\/\1>/g;
    let k: RegExpExecArray | null;
    while ((k = f.exec(m[1]))) row[k[1]] = val(k[2]);
    if (Object.keys(row).length) out.push(row);
  }
  return out;
}

/** أرقام خانات define.js اللي نقراها (MODULE_LTE = N_8_) */
export const OAM = {
  EARFCN: 'N_8_10', MCC: 'N_8_12', MNC: 'N_8_13', CELLID: 'N_8_14', BAND: 'N_8_15', BANDWIDTH: 'N_8_16',
  PCI: 'N_8_21', RSRQ: 'N_8_22', RSRP0: 'N_8_25', RSRP1: 'N_8_26', RSSI: 'N_8_27', TXPOWER: 'N_8_34', SINR: 'N_8_35',
  MODEL: 'N_8_43', MODE: 'N_8_45', MAIN_STATUS: 'N_8_46', OPERATOR: 'N_8_48', BARS: 'N_8_49', FW: 'N_8_50',
  ENBID: 'N_8_73', TAC: 'N_8_80', ROAM: 'N_8_83', NETWORK: 'N_8_99', CQI: 'N_8_97', PLMN: 'N_8_134', ECGI: 'N_8_140',
  NR_CQI: 'N_8_145', SSB_RSRP: 'N_8_153', SSB_SINR: 'N_8_154', NR_BAND: 'N_8_155', NR_BANDWIDTH: 'N_8_157', NRARFCN: 'N_8_158',
  SSB_RSRQ: 'N_8_160', GNBID: 'N_8_162', NR_PCI: 'N_8_165', PREFERMODE: 'N_8_177',
  DL_RATE: 'N_5_58', UL_RATE: 'N_5_61',
} as const;
export const OAM_READ = Object.values(OAM);
/** LIST_SCC = 19 — حقوله */
export const SCC = { EARFCN: 'L_0', BANDWIDTH: 'L_3', PCI: 'L_6', RSRQ: 'L_7', RSRP: 'L_10', RSRP0: 'L_11', RSSI: 'L_13', SINR: 'L_20', ENBID: 'L_22', BAND: 'L_27' } as const;
export const OAM_LIST_SCC = '19';

/** رقم أو undefined: «N/A» · «» · «-» · نص ← undefined؛ «-104 dBm» ← -104 */
export function oNum(v: unknown): number | undefined {
  const s = String(v ?? '').trim();
  if (!s || /^(n\/a|na|none|unknown|--?|null)$/i.test(s)) return undefined;
  const m = /^-?\d+(\.\d+)?/.exec(s);
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : undefined;
}
const oStr = (v: unknown) => { const s = String(v ?? '').trim(); return !s || /^(n\/a|na|none|unknown|--?|null)$/i.test(s) ? undefined : s; };

/** «3» / «B3» / «LTE BAND 3» ← {tech LTE, n 3} · «N41» / «n78» ← {tech NR, n 41} */
export function oamBand(v: unknown, nrHint = false): { tech: 'LTE' | 'NR'; n: number } | null {
  const s = oStr(v);
  if (!s) return null;
  const m = /(\d{1,3})/.exec(s);
  if (!m) return null;
  const nr = /^\s*n/i.test(s) || /\bNR\b/i.test(s) || nrHint;
  return { tech: nr ? 'NR' : 'LTE', n: Number(m[1]) };
}

/** قوة الإشارة للخلية الأساسية: الأقوى بين المنفذين (RSRP0/RSRP1) — صفر = فاضي */
function bestRsrp(...vs: (number | undefined)[]): number | undefined {
  const ok = vs.filter((x): x is number => x !== undefined && x !== 0 && x > -160 && x < -20);
  return ok.length ? Math.max(...ok) : undefined;
}

/** الخلايا: الأساسية (خانات N_8_*) + الثانوية (قائمة 19) + 5G (خانات NR لو مو موجود في القائمة) */
export function oamCarriers(n: Record<string, string>, scc: Record<string, string>[]): Carrier[] {
  const out: Carrier[] = [];
  const pb = oamBand(n[OAM.BAND]);
  if (pb) out.push({
    tech: pb.tech, band: pb.n, role: 'PCC', arfcn: oStr(n[OAM.EARFCN]), pci: oStr(n[OAM.PCI]),
    bandwidth: oNum(n[OAM.BANDWIDTH]), rsrp: bestRsrp(oNum(n[OAM.RSRP0]), oNum(n[OAM.RSRP1])), rsrq: oNum(n[OAM.RSRQ]), sinr: oNum(n[OAM.SINR]),
  });
  for (const r of scc) {
    const b = oamBand(r[SCC.BAND]);
    if (!b) continue;
    out.push({
      tech: b.tech, band: b.n, role: 'SCC', arfcn: oStr(r[SCC.EARFCN]), pci: oStr(r[SCC.PCI]), bandwidth: oNum(r[SCC.BANDWIDTH]),
      rsrp: bestRsrp(oNum(r[SCC.RSRP]), oNum(r[SCC.RSRP0])), rsrq: oNum(r[SCC.RSRQ]), sinr: oNum(r[SCC.SINR]),
    });
  }
  const nb = oamBand(n[OAM.NR_BAND], true);
  if (nb && !out.some(c => c.tech === 'NR' && c.band === nb.n)) {
    const rsrp = bestRsrp(oNum(n[OAM.SSB_RSRP]));
    if (rsrp !== undefined) out.push({ tech: 'NR', band: nb.n, role: 'SCC', arfcn: oStr(n[OAM.NRARFCN]), pci: oStr(n[OAM.NR_PCI]), bandwidth: oNum(n[OAM.NR_BANDWIDTH]), rsrp, rsrq: oNum(n[OAM.SSB_RSRQ]), sinr: oNum(n[OAM.SSB_SINR]) });
  }
  return out;
}

/** الإشارة بلغة التطبيق: 4G الأساسي + الدمج (B3+B1+B20) + 5G (NSA: أول خلية NR) */
export function oamSignal(n: Record<string, string>, scc: Record<string, string>[]): Signal {
  const cs = oamCarriers(n, scc);
  const lte = cs.filter(c => c.tech === 'LTE');
  const nr = cs.filter(c => c.tech === 'NR');
  const s: Signal = {};
  const p = cs.find(c => c.role === 'PCC');
  if (p && p.tech === 'LTE') {
    s.band = lte.map(c => 'B' + c.band).join('+');
    if (p.rsrp !== undefined) s.rsrp = p.rsrp;
    if (p.rsrq !== undefined && p.rsrq !== 0) s.rsrq = p.rsrq;
    if (p.sinr !== undefined && !(p.sinr === 0 && p.rsrp === undefined)) s.sinr = p.sinr;
    if (p.pci) s.pci = p.pci;
    if (p.arfcn) s.earfcn = p.arfcn;
    if (p.bandwidth) s.dlBandwidth = `${p.bandwidth}MHz`;
    if (lte.length > 1) { s.caCount = lte.length; const bw = lte.reduce((a, c) => a + (c.bandwidth ?? 0), 0); if (bw) s.caBandwidthMhz = bw; }
  }
  const rssi = oNum(n[OAM.RSSI]);
  if (rssi !== undefined && rssi !== 0) s.rssi = rssi;
  const cid = oStr(n[OAM.CELLID]);
  if (cid && /^[0-9a-f]+$/i.test(cid)) s.cellId = cid;
  const enb = oStr(n[OAM.ENBID]);
  if (enb && /^\d+$/.test(enb)) s.enodebId = enb;
  const tac = oStr(n[OAM.TAC]);
  if (tac && /^[0-9a-f]+$/i.test(tac)) s.tac = tac;
  const cqi = oNum(n[OAM.CQI]);
  if (cqi !== undefined && cqi > 0 && cqi <= 15) s.cqi = cqi;
  const tx = oNum(n[OAM.TXPOWER]);
  if (tx !== undefined && tx !== 0) s.txPower = tx;
  if (nr.length) {
    const r = nr[0];
    s.nrBand = nr.map(c => 'n' + c.band).join('+');
    if (r.rsrp !== undefined) s.nrRsrp = r.rsrp;
    if (r.rsrq !== undefined && r.rsrq !== 0) s.nrRsrq = r.rsrq;
    if (r.sinr !== undefined) s.nrSinr = r.sinr;
    if (r.pci) s.nrPci = r.pci;
    if (r.arfcn) s.nrArfcn = r.arfcn;
    if (r.bandwidth) s.nrDlBandwidth = `${r.bandwidth}MHz`;
    s.nrActiveFromStatus = true;
    s.network = '5G';
  } else if (p) {
    s.network = '4G';
  }
  return s;
}

/** متصل بالنت؟ MODULE_LTE_MAIN_STATUS («connected» · «connecting» · «disconnected» · «no_service» · «sim_not_ready»…) */
export function oamConnected(n: Record<string, string>): boolean | undefined {
  const s = oStr(n[OAM.MAIN_STATUS]);
  if (!s) return undefined;
  return s.toLowerCase() === 'connected';
}

/** الشبكة من MAIN_STATUS: بدون شريحة/لا خدمة ← نص يفهمه isNoService */
export function oamNoService(n: Record<string, string>): string | undefined {
  const s = (oStr(n[OAM.MAIN_STATUS]) ?? '').toLowerCase();
  if (s === 'no_service') return 'NO_SERVICE';
  return undefined;
}

/** صفحات قراءة بعد الدخول للجامع (FULL) — من pmenu.js؛ أي صفحة تغيّر شي ما تنفتح */
export const OAM_PAGES = ['/index.htm', '/overview-info.asp', '/lte-setting.asp', '/scanmode.asp', '/network-selection.asp', '/js/config.js', '/js/config_vendor.js', '/dev-info.asp', '/wan-setting.asp', '/apn.asp', '/statistics.asp', '/menu.js', '/pmenu.js', '/js/define.js', '/js/subpage.js'];
/**
 * خانات القفل — قراءة بس (٢٦ ديسمبر): نعرف منها شكل القيمة قبل ما نكتب. من define.js:
 * 7 وضع البحث (fullband/lockband في ScanModeList) · 36/38 LOCKBAND · 37/39 LOCKEARFCN · 76/77 LOCKPCI · 40/135/136 المدعومة · 43/44/86 المودم · 177 وضع الشبكة
 */
export const OAM_LOCK_READ = [7, 36, 37, 38, 39, 40, 43, 44, 76, 77, 86, 135, 136, 177].map(n => `N_8_${n}`);
export const OAM_LIST_NEIGHBOR = '17';
export const OAM_DANGER = /logout|reboot|reset|restore|factory|upgrade|update|version-manager|maintenance|backup|ftp-auto|sumbitProc|action\//i;
