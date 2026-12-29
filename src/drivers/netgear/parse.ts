/**
 * Netgear Nighthawk (MR1100 «M1» · MR2100 · M5) — منطق صافي بدون react-native (tests/netgearDriver.test.ts).
 * كل الأسماء من كود صفحة الراوتر نفسه (static/js/script.js في ملف FULL ٣١ أكتوبر + MR2100/M5 نوفمبر):
 *  • القراءة كلها من GET /api/model.json?internalapi=1 (JSON متداخل: wwan · wwanadv · general · power · router · sms · wifi · session)
 *  • أي كتابة = POST form على /Forms/config (أو مسار خاص) + err_redirect=/error.json + ok_redirect=/success.json + token=session.secToken
 */
import { wiredOnly } from '../hostName';
import type { Signal, Carrier, ConnectedDevice, SmsMessage, Usage, CellTower } from '../types';

/** «/» حقت الراوتر: ملف نصوص نتقير + فورم الدخول على /Forms/config */
export function isNetgearPage(html: string): boolean {
  if (!html) return false;
  return /NetgearStrings\.js/i.test(html) && /\/Forms\/config/.test(html) && /session\.password|session_password/.test(html);
}

/** رد model.json حقيقي (فيه session و general) */
export function isModelJson(j: any): boolean {
  return !!(j && typeof j === 'object' && !Array.isArray(j) && j.session && typeof j.session === 'object' && (j.general || j.wwan));
}

export function pick(o: any, path: string): any {
  let cur = o;
  for (const k of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[k];
  }
  return cur;
}

export function num(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : undefined;
}
export function str(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim();
  return s && !/^(unknown|none|n\/a|-+)$/i.test(s) ? s : undefined;
}
/** «B3» · «LTE B3» · «LTE Band 3» · 3 ← 3 */
export function bandNum(v: unknown): number | undefined {
  const m = String(v ?? '').match(/(\d{1,3})/);
  const n = m ? parseInt(m[1], 10) : NaN;
  return n > 0 && n < 300 ? n : undefined;
}
/** قيم الإشارة: الراوتر يرجّع 0 أو قيم مستحيلة لما ما فيه قراءة */
function rsrpOf(v: unknown) { const n = num(v); return n !== undefined && n < 0 && n > -160 ? n : undefined; }
function rsrqOf(v: unknown) { const n = num(v); return n !== undefined && n < 0 && n > -45 ? n : undefined; }
function sinrOf(v: unknown, rsrp?: number) {
  const n = num(v);
  if (n === undefined || n < -25 || n > 50) return undefined;
  // صفر مع إشارة قوية = خانة فاضية (نفس اللي شفناه في راوترات ثانية)
  if (n === 0 && rsrp !== undefined && rsrp > -100) return undefined;
  return n;
}

/** currentPSserviceType/currentNWserviceType ← 4G/5G (أسماء الحالات من script.js) */
export function techOf(j: any): string | undefined {
  const t = String(pick(j, 'wwan.currentPSserviceType') ?? pick(j, 'wwan.currentNWserviceType') ?? '').toUpperCase();
  if (!t || t === 'NONE') return undefined;
  if (/^5G/.test(t)) return '5G';
  if (/LTE|4G/.test(t)) return '4G';
  if (/HS|UMTS|WCDMA|3G/.test(t)) return '3G';
  if (/GSM|EDGE|GPRS|2G/.test(t)) return '2G';
  return t;
}

/** M5/M6 (MR5xxx · MR6xxx · M5100) فيها 5G. M2 (MR2100) 4G بس — الفورم الحقيقي ما فيه أي حقل 5G (ملف ١٦ ديسمبر) */
export function is5gModel(model: unknown): boolean { return /(^|[^A-Z0-9])(MR|M)[56]\d*/i.test(String(model ?? '')); }

/**
 * M5: صفحته تعرض 5G من wwan.diagInfo[0] (script.js: np) — nr5gsigRsrp «-85 dBm» · nr5gsigRsrq · nr5gsigSnr، و-32768 = فاضي.
 * نكمّل منها signalStrength لو خاناته فاضية.
 */
function withDiagInfo(j: any): any {
  const ss = pick(j, 'wwan.signalStrength') ?? {};
  const d = pick(j, 'wwan.diagInfo.0');
  if (!d || typeof d !== 'object') return ss;
  const on = (v: unknown) => !/^(false|0|no|invalid)$/i.test(String(v ?? ''));
  const g = (v: unknown) => { const n = num(v); return n === undefined || n <= -32768 ? undefined : n; };
  const out = { ...ss };
  if (rsrpOf(out.rsrp) === undefined && on(d.ltesigValid)) Object.assign(out, { rsrp: g(d.ltesigRsrp), rsrq: g(d.ltesigRsrq), sinr: g(d.ltesigSnr), rssi: g(d.ltesigRssi) ?? out.rssi });
  if (rsrpOf(out.nr5gRsrp) === undefined && on(d.nr5gsigValid)) Object.assign(out, { nr5gRsrp: g(d.nr5gsigRsrp), nr5gRsrq: g(d.nr5gsigRsrq), nr5gSinr: g(d.nr5gsigSnr) });
  return out;
}

export function connectedOf(j: any): boolean {
  return /^connected$/i.test(String(pick(j, 'wwan.connection') ?? ''));
}

/** قائمة نواقل (wwan.lteBandInfo / nr5gBandInfo): الأول PCC والباقي SCC — {band, channel, phyCid, dlBandwidth, sccId, sccState, …} */
function bandList(v: unknown): any[] { return Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []; }
/** dlBandwidth: «20» · «20MHz» · «BW_20» · 100 (يعني ٢٠ بوحدة ٠٫٢؟ ما شفنا) ← MHz لو معقول */
export function mhzOf(v: unknown): number | undefined {
  const m = String(v ?? '').match(/(\d+(?:\.\d+)?)/);
  const n = m ? parseFloat(m[1]) : NaN;
  if (!(n > 0)) return undefined;
  return n <= 400 ? n : undefined;
}
/** حالة الثانوي من sccState — «Deactivated/Inactive/Configured» ما ينحسب شغال */
function sccActive(s: unknown): boolean {
  const t = String(s ?? '').toLowerCase();
  if (!t) return true;
  return !/deact|inactive|idle|configured|release|disable|^0$|false/.test(t);
}

export function carriersFrom(j: any): Carrier[] {
  const out: Carrier[] = [];
  const add = (list: any[], tech: 'LTE' | 'NR') => list.forEach((c, i) => {
    const band = bandNum(c.band);
    if (!band) return;
    if (i > 0 && !sccActive(c.sccState)) return;
    out.push({
      tech, band, role: i === 0 ? 'PCC' : 'SCC',
      arfcn: str(c.channel), pci: str(c.phyCid), bandwidth: mhzOf(c.dlBandwidth),
    });
  });
  add(bandList(pick(j, 'wwan.lteBandInfo')), 'LTE');
  // 5G في NSA: أول واحد هو المرساة 5G — نحسبه PCC حق 5G (الشاشة تعرض الأساسيين فوق مع بعض)
  add(bandList(pick(j, 'wwan.nr5gBandInfo')), 'NR');
  return out;
}

export function signalFrom(j: any): Signal {
  const s: Signal = {};
  const ss = withDiagInfo(j);
  const adv = pick(j, 'wwanadv') ?? {};
  const tech = techOf(j);
  if (tech) s.network = tech;
  const lte = bandList(pick(j, 'wwan.lteBandInfo'));
  const nr = bandList(pick(j, 'wwan.nr5gBandInfo'));

  const rsrp = rsrpOf(ss.rsrp);
  if (rsrp !== undefined) {
    s.rsrp = rsrp;
    const q = rsrqOf(ss.rsrq); if (q !== undefined) s.rsrq = q;
    const n = sinrOf(ss.sinr, rsrp); if (n !== undefined) s.sinr = n;
  }
  const rssi = num(ss.rssi);
  if (rssi !== undefined && rssi < 0 && rssi > -130) s.rssi = rssi;

  const b = bandNum(adv.curBand) ?? bandNum(lte[0]?.band);
  // curBand ممكن يكون «5G n78» في SA — نحطه في 5G بدال 4G
  const curIsNr = /n\s*\d|5G|NR/i.test(String(adv.curBand ?? ''));
  if (b && !curIsNr) s.band = 'B' + b;
  const ch = str(adv.chanId) ?? str(lte[0]?.channel);
  if (ch && !curIsNr) s.earfcn = ch;
  const pci = str(lte[0]?.phyCid);
  if (pci) s.pci = pci;
  const cid = str(adv.cellId);
  if (cid) {
    s.cellId = cid;
    const n = /^\d+$/.test(cid) ? parseInt(cid, 10) : parseInt(cid, 16);
    if (n > 255) s.enodebId = String(Math.floor(n / 256));
  }
  const tac = str(adv.LAC);
  if (tac) s.tac = tac;
  const bw = mhzOf(lte[0]?.dlBandwidth);
  if (bw) s.dlBandwidth = String(bw);

  // 5G (MR2100/M5): nr5gRsrp/nr5gRsrq/nr5gSinr + nr5gBandInfo
  const nrRsrp = rsrpOf(ss.nr5gRsrp);
  if (nrRsrp !== undefined) {
    s.nrRsrp = nrRsrp;
    const q = rsrqOf(ss.nr5gRsrq); if (q !== undefined) s.nrRsrq = q;
    const n = sinrOf(ss.nr5gSinr, nrRsrp); if (n !== undefined) s.nrSinr = n;
  }
  const nb = bandNum(nr[0]?.band) ?? (curIsNr ? bandNum(adv.curBand) : undefined);
  if (nb && (nrRsrp !== undefined || nr.length || curIsNr)) s.nrBand = 'n' + nb;
  if (nr[0]) {
    const p = str(nr[0].phyCid); if (p) s.nrPci = p;
    const a = str(nr[0].channel); if (a) s.nrArfcn = a;
    const w = mhzOf(nr[0].dlBandwidth); if (w) s.nrDlBandwidth = String(w);
  }
  if (tech === '5G') s.nrActiveFromStatus = true;

  const ca = carriersFrom(j);
  if (ca.length > 1) {
    s.caCount = ca.length;
    const sum = ca.reduce((n, c) => n + (c.bandwidth ?? 0), 0);
    if (sum) s.caBandwidthMhz = sum;
  } else {
    const scc = num(pick(j, 'wwan.ca.SCCcount'));
    if (scc && scc > 0) s.caCount = scc + 1;
  }
  return s;
}

export function cellsFrom(s: Signal): CellTower[] {
  const out: CellTower[] = [];
  if (s.rsrp !== undefined) out.push({ kind: 'serving', tech: 'LTE', band: bandNum(s.band), arfcn: s.earfcn, pci: s.pci, cellId: s.cellId, rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr, rssi: s.rssi });
  if (s.nrRsrp !== undefined) out.push({ kind: 'serving', tech: 'NR', band: bandNum(s.nrBand), arfcn: s.nrArfcn, pci: s.nrPci, rsrp: s.nrRsrp, rsrq: s.nrRsrq, sinr: s.nrSinr });
  return out;
}

/** الاستهلاك: عدّاد دورة الفاتورة لو موجود، غيره عدّاد الجلسة (rx/tx) */
export function usageFrom(j: any): Usage | null {
  const rx = num(pick(j, 'wwan.dataTransferred.rx') ?? pick(j, 'wwan.dataTransferredRx'));
  const tx = num(pick(j, 'wwan.dataTransferred.tx') ?? pick(j, 'wwan.dataTransferredTx'));
  if (rx !== undefined || tx !== undefined) return { downloadBytes: rx ?? 0, uploadBytes: tx ?? 0 };
  const total = num(pick(j, 'wwan.dataUsage.generic.dataTransferred'));
  if (total !== undefined) return { downloadBytes: total, uploadBytes: 0 };
  return null;
}

/** router.clientList ← {name, IP/ipv4, MAC/mac, source: PrimaryAP/GuestAP/Ethernet/USB} — الاسم «*» أو فاضي = مجهول */
export function devicesFrom(j: any, blocked: { MAC?: string }[] = []): ConnectedDevice[] {
  const list = pick(j, 'router.clientList');
  const bl = new Set(blocked.map(b => String(b.MAC ?? '').toUpperCase()).filter(Boolean));
  const out: ConnectedDevice[] = [];
  if (Array.isArray(list)) for (const c of list) {
    const mac = String(c?.MAC ?? c?.mac ?? '').toUpperCase();
    if (!mac) continue;
    const name = str(c?.name);
    out.push({ mac, ip: str(c?.ipv4 ?? c?.IP), name: name && name !== '*' ? name : undefined, blocked: bl.has(mac) || undefined, ...wiredOnly(c?.source) });
  }
  return out;
}

/** wifi.accessBlackList ← {id, name, MAC} */
export function blackListFrom(j: any): { id: string; name?: string; MAC: string }[] {
  const l = pick(j, 'wifi.accessBlackList');
  return Array.isArray(l) ? l.filter(x => x && x.MAC).map(x => ({ id: String(x.id), name: str(x.name), MAC: String(x.MAC).toUpperCase() })) : [];
}

/** sms.msgs ← {id, rxTime, text, sender, read} */
export function smsFrom(j: any): SmsMessage[] {
  const l = pick(j, 'sms.msgs');
  if (!Array.isArray(l)) return [];
  return l.filter(m => m && m.id !== undefined).map(m => ({
    index: String(m.id), phone: String(m.sender ?? ''), content: String(m.text ?? ''),
    date: smsDate(m.rxTime), unread: !(m.read === true || m.read === 'true' || m.read === 1),
  }));
}

/** rxTime بالثواني (نص) ← «2026-12-12 20:53» بتوقيت الجوال؛ غيره كما هو */
export function smsDate(v: unknown): string {
  const s = String(v ?? '');
  if (!/^\d{9,11}$/.test(s)) return s;
  const d = new Date(parseInt(s, 10) * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** شبكات الواي فاي من model.json: wifi (الأساسية) · wifi.guest (الثانية — 5GHz لو Dual). النطاق من mode (…AC/ANAC = 5) */
export function wifiNetsFrom(j: any): { index: string; band: '2.4' | '5'; name: string; secured: boolean }[] {
  const out: { index: string; band: '2.4' | '5'; name: string; secured: boolean }[] = [];
  const on = (v: unknown) => v === true || v === 'true' || v === 1;
  const w = pick(j, 'wifi');
  const band = (mode: unknown): '2.4' | '5' => (/AN?AC|_A[NC]|AX6|5G/i.test(String(mode ?? '')) ? '5' : '2.4');
  if (w && str(w.SSID) && on(w.enabled ?? true)) out.push({ index: 'primary', band: band(w.mode), name: String(w.SSID), secured: !/none|open/i.test(String(w.encryption ?? '')) });
  const g = w?.guest;
  if (g && str(g.SSID) && on(g.enabled)) out.push({ index: 'secondary', band: band(g.mode), name: String(g.SSID), secured: !/none|open/i.test(String(g.encryption ?? '')) });
  return out;
}

/** حقول الحفظ بأسماء الجهاز — نفس دالة j() في script.js: wifi.SSID/passPhrase + wifi.guest.SSID/passPhrase (نفس الكلمة للثنتين) */
export function wifiFields(names: { index: string; name: string }[], password?: string): Record<string, string> {
  const key: Record<string, string> = { primary: 'wifi', secondary: 'wifi.guest' };
  const f: Record<string, string> = {};
  for (const n of names) if (key[n.index] && n.name.trim()) f[`${key[n.index]}.SSID`] = n.name.trim().slice(0, 32);
  if (password) { f['wifi.passPhrase'] = password; if (names.some(n => n.index === 'secondary')) f['wifi.guest.passPhrase'] = password; }
  return f;
}

/** general.upTime بالثواني ← «2 يوم 3:05» / «3:05:10» */
export function uptimeText(sec: number): string {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return d ? `${d} يوم ${h}:${p(m)}` : `${h}:${p(m)}:${p(s)}`;
}

/** «نطاق WiFi» (wifi.txPower) — الخيارات من index.html */
export const TX_POWER: [string, string][] = [['Short', 'قصير'], ['Medium', 'متوسط'], ['Long', 'طويل']];

/** wwan.bandRegions ← [{index, name, current}] — باقات ترددات جاهزة من الفيرموير */
export function bandRegionsFrom(j: any): { index: string; name: string; current: boolean }[] {
  const l = pick(j, 'wwan.bandRegion') ?? pick(j, 'wwan.bandRegions');
  if (!Array.isArray(l)) return [];
  return l.filter(x => x && (x.index !== undefined || x.name)).map((x, i) => ({
    index: String(x.index ?? i), name: String(x.name ?? x.index ?? i),
    current: x.current === 1 || x.current === true || x.current === '1' || x.current === 'true',
  }));
}

/** wwan.netScanRead ← [{name, PLMN, RAT, current, home, forbidden}] — المكرر (نفس PLMN و RAT) ينضم مثل الصفحة */
export function netScanFrom(j: any): { value: string; label: string; current: boolean; forbidden: boolean }[] {
  const l = pick(j, 'wwan.netScanRead');
  if (!Array.isArray(l)) return [];
  const seen = new Map<string, { value: string; label: string; current: boolean; forbidden: boolean; name: string; rat: string; home: boolean }>();
  for (const n of l) {
    if (!n || !n.PLMN) continue;
    const key = `${n.PLMN},${n.RAT ?? ''}`;
    const prev = seen.get(key);
    const cur = !!(n.current === true || n.current === 1 || n.current === 'true');
    const home = !!(n.home === true || n.home === 1 || n.home === 'true');
    const forb = !!(n.forbidden === true || n.forbidden === 1 || n.forbidden === 'true');
    if (prev) { prev.current ||= cur; prev.home ||= home; prev.forbidden ||= forb; continue; }
    seen.set(key, { value: key, label: '', current: cur, forbidden: forb, name: String(n.name || n.PLMN), rat: String(n.RAT ?? ''), home });
  }
  return [...seen.values()].map(x => ({
    value: x.value, current: x.current, forbidden: x.forbidden,
    label: x.name + (x.rat ? ` · ${x.rat}` : '') + (x.current ? ' (الحالية)' : x.home ? ' (شبكتك)' : '') + (x.forbidden ? ' (ممنوعة)' : ''),
  }));
}

/** جسم أي كتابة — نفس Zf() في script.js: الحقول ثم err_redirect/ok_redirect/token */
export function formBody(fields: Record<string, string | number | boolean>, token: string): string {
  const parts = Object.entries(fields).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
  parts.push('err_redirect=' + encodeURIComponent('/error.json'), 'ok_redirect=' + encodeURIComponent('/success.json'), 'token=' + encodeURIComponent(token));
  return parts.join('&');
}

/** الرد بعد التحويل: /error.json (أو نص فيه error/fail) = رفض */
export function formFailed(status: number, url: string, text: string): boolean {
  if (status >= 400) return true;
  if (/\/error\.json/i.test(url)) return true;
  const t = (text || '').slice(0, 400);
  if (/^\s*\{/.test(t)) {
    try { const o = JSON.parse(t); if (o && (o.success === false || o.error || o.errorCode)) return true; } catch {}
  }
  return false;
}

/** model.json للجامع/التقارير: نخفي الكلمات والمعرّفات (IMEI/ICCID/MSISDN/MAC/الجلسة/كلمات الواي فاي) */
const SECRET_KEY = /pass|phrase|token|secret|imei|imsi|iccid|msisdn|mdn|serial|fsn|svn|mac|sessionid|^pin$|puk|key$/i;
export function scrubModel(text: string): string {
  let j: any;
  try { j = JSON.parse(text); } catch { return text.replace(/([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}/g, '«MAC»').replace(/\b\d{14,20}\b/g, '«رقم»'); }
  const walk = (v: any): any => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o: any = {};
      for (const [k, x] of Object.entries(v)) {
        if (SECRET_KEY.test(k) && (typeof x === 'string' || typeof x === 'number') && String(x) !== '') o[k] = '«محذوف»';
        else if (/SSID$/i.test(k) && typeof x === 'string' && x) o[k] = '«اسم»';
        else if (k === 'sender' || k === 'receiver' || k === 'text') o[k] = '«محذوف»';
        else o[k] = walk(x);
      }
      return o;
    }
    if (typeof v === 'string') return v.replace(/([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}/g, '«MAC»').replace(/\b\d{14,20}\b/g, '«رقم»');
    return v;
  };
  return JSON.stringify(walk(j), null, 1);
}
