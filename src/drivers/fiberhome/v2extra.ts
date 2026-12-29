/**
 * FiberHome — الفيرموير الجديد (LG6851F، /fh_api/): تحويل ردود الراوتر لأشكال التطبيق.
 * كل دالة هنا من صفحة الراوتر نفسها (ملف AUTH من عضو، ٣١ أكتوبر — /src/content/pages/*.js):
 *   carrierAggregation.js · device.js · trafficStat.js · smsInbox.js · configManage.js · ipv4Settings.js · antennaSet.js · simInfo.js
 * بدون react-native — تنختبر في Node.
 */
import { kindOf } from '../hostName';
import type { WifiKind } from '../types';
import type { Carrier, ConnectedDevice, SmsMessage, ApnProfile, DnsConfig, AntennaInfo } from '../types';

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v: unknown): number | undefined => {
  const m = str(v).match(/-?\d+(\.\d+)?/);
  if (!m) return undefined;
  const n = parseFloat(m[0]);
  return Number.isFinite(n) ? n : undefined;
};
export const listOf = (r: any): any[] => (Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : []);

/* ═══ الدمج (carrierAggregation.js) ═══
 * PCC = الأساسي (4G في NSA) · PCC2 = أساسي الـ 5G (في NSA يجي مع الـ4G) · SCC×4 = الثانويات (State "activated").
 * الصفحة تعرض النص كما هو؛ نطلّع التقنية من Type/Band (NR/5G/n78) والرقم من Band.
 */
export interface FhCellRaw { Type?: string; State?: string; Band?: string; Pci?: string; Arfcn?: string; DlBandWidth?: string; RSRP?: string; RSRQ?: string; SINR?: string }
const techOf = (c: FhCellRaw): 'LTE' | 'NR' => (/\bNR\b|5G|^n\d|NR5G/i.test(`${str(c.Type)} ${str(c.Band)}`) ? 'NR' : 'LTE');
const bandOf = (c: FhCellRaw) => { const m = str(c.Band).match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : undefined; };
/** عرض القناة بالميقا — الصفحة تعرض النص كما هو ("20MHz" أو "100") — نقبل بين 1.4 و 400 بس */
const bwOf = (v: unknown) => { const n = num(v); return n !== undefined && n >= 1.4 && n <= 400 ? n : undefined; };
const neg = (v: unknown) => { const n = num(v); return n !== undefined && n < 0 && n > -160 ? n : undefined; };

function carrierOf(c: FhCellRaw, role: 'PCC' | 'SCC'): Carrier | null {
  const band = bandOf(c);
  if (!band) return null;
  return {
    tech: techOf(c), band, role,
    arfcn: str(c.Arfcn) || undefined, pci: str(c.Pci) || undefined,
    bandwidth: bwOf(c.DlBandWidth), rsrp: neg(c.RSRP), rsrq: neg(c.RSRQ), sinr: num(c.SINR),
  };
}

/** ١٢ ديسمبر (عضو LG6851F: EzCtrl والفايبرهوم يعرضون B1 + B20 + B3 + n41 وحنا B1 + n41 بس).
 * الرد الحقيقي (تقارير الأعضاء ١٢ ديسمبر): Type «LTE SCC 1» · State «actived» / «deactivated» · Band رقم بس («20»)،
 * و x_SCCInfo_Nums = عدد الشغّالة — مو ترتيبها: «nums=1 | SCC1 deactivated B1 · SCC2 actived B20».
 * قبل كنا ناخذ أول `nums` بالترتيب فيطلع B1 المطفي وينشال B20. الحين: الشغّال (State يبدأ بـ activ) من الأربع كلها،
 * و`nums` سقف بس. لو الراوتر ما يعطي State (فاضي) ← اللي مو deactivated أول `nums`. */
export function carriersFromCA(pcc: FhCellRaw | null, pcc2: FhCellRaw | null, scc: FhCellRaw[], nums?: number): Carrier[] {
  const out: Carrier[] = [];
  const active = (c: FhCellRaw | null) => !!c && /PCC/i.test(str(c.Type));
  if (active(pcc)) { const x = carrierOf(pcc!, 'PCC'); if (x) out.push(x); }
  // أساسي الـ5G في NSA: الأساسي عندنا هو الـ4G، فالـ5G ينعرض ثانوي (مثل باقي الدرايفرات)
  if (active(pcc2)) { const x = carrierOf(pcc2!, out.length ? 'SCC' : 'PCC'); if (x) out.push(x); }
  const cap = nums !== undefined && Number.isFinite(nums) && nums >= 0 ? nums : Infinity;
  const on = scc.filter(c => /^\s*activ/i.test(str(c.State)));
  const list = on.length ? on : scc.filter(c => !str(c.State).trim());
  const seen = new Set(out.map(c => `${c.tech}${c.band}${c.arfcn ?? ''}`));
  let n = 0;
  for (const c of list) {
    // «actived» صريحة من الراوتر ← ما يقصّها العدد (إلا صفر)؛ العدد سقف للي بدون State بس
    if (n >= cap && (!on.length || cap === 0)) break;
    const x = carrierOf(c, out.length ? 'SCC' : 'PCC');
    if (!x) continue;
    const k = `${x.tech}${x.band}${x.arfcn ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k); out.push(x); n++;
  }
  return out;
}

/** ١٩ ديسمبر (حسن: «الدمج مايظهر حتى في 5G» — المنافس يعرض B20 + B1 + n41): الثانويات اللي جهّزها البرج بس «deactivated»
 * الحين (تصحى وقت التحميل). صفحة الراوتر تعرضها (أول x_SCCInfo_Nums)؛ حنا نرجّعها لحالها عشان تنعرض «نايمة» وما تنحسب دمج شغّال.
 * nums=0 ← الصفوف بقايا قديمة (تقرير ١٩ ديسمبر: نفس الصفوف والعدد يروح ٠/١/٣) ← ولا شي. */
export function idleFromCA(active: Carrier[], scc: FhCellRaw[], nums?: number): Carrier[] {
  const known = nums !== undefined && Number.isFinite(nums) && nums >= 0;
  const on = scc.filter(c => /^\s*activ/i.test(str(c.State))).length;
  let left = known ? Math.max(0, nums! - on) : Infinity;
  const out: Carrier[] = [];
  for (const c of scc) {
    if (left <= 0) break;
    if (!/^\s*deactiv/i.test(str(c.State))) continue;
    const x = carrierOf(c, 'SCC');
    if (!x) continue;
    left--;
    const same = [...active, ...out].some(a => a.tech === x.tech && a.band === x.band && (!a.arfcn || !x.arfcn || a.arfcn === x.arfcn));
    if (!same) out.push(x);
  }
  return out;
}

/* ═══ الأجهزة (device.js + global_var.js hostObj) ═══
 * InternetAccess: الصفحة «مسموح» لو < 2 · الحظر = "2" · الاسم DevName (اللي سمّاه المستخدم) وإلا HostName.
 */
export interface FhHost { child_node_idx?: string; HostName?: string; DevName?: string; MACAddress?: string; IPAddress?: string; Active?: string; InternetAccess?: string; Layer2Interface?: string }
const macOf = (v: unknown) => str(v).toUpperCase();
const ipv4 = (v: unknown) => (/^\d{1,3}(\.\d{1,3}){3}$/.test(str(v)) && str(v) !== '0.0.0.0' ? str(v) : undefined);
const real = (v: unknown) => (/^(null|unknown)$/i.test(str(v)) ? '' : str(v));
const nameOf = (h: FhHost) => real(h.DevName) || str(h.HostName) || undefined;
/** device.js getConnectionType: LANEthernet = كيبل · WLANConfiguration.<n> أقل من MainSSIDIndex_58G = ٢.٤ */
export function fhKind(l2: unknown, main5: number): WifiKind | undefined {
  const t = str(l2), n = Number(t.replace(/\.$/, '').split('.').pop());
  return /LANEthernetInterfaceConfig/.test(t) ? 'wired' : /WLANConfiguration/.test(t) && n > 0 && main5 > 0 ? (n < main5 ? '2.4' : '5') : undefined;
}
export const hostBlocked = (h: FhHost) => Number(str(h.InternetAccess)) >= 2;
export function devicesFrom(hosts: FhHost[], main5 = 0): ConnectedDevice[] {
  return hosts.filter(h => str(h.Active) === '1' && macOf(h.MACAddress))
    .map(h => ({ mac: macOf(h.MACAddress), ip: ipv4(h.IPAddress), name: nameOf(h), blocked: hostBlocked(h), ...(real(h.DevName) && str(h.HostName) ? { hostName: str(h.HostName) } : {}), ...kindOf(fhKind(h.Layer2Interface, main5)) }));
}
export function blockedFrom(hosts: FhHost[]): ConnectedDevice[] {
  return hosts.filter(h => hostBlocked(h) && macOf(h.MACAddress))
    .map(h => ({ mac: macOf(h.MACAddress), ip: ipv4(h.IPAddress), name: nameOf(h), blocked: true }));
}

/* ═══ الرسائل (smsInbox.js — get_sms_data) ═══
 * الرد: {<مفتاح>: {session_phone, message_itemN: {rcvorsend:"recv"|"send", msg_content, time, childnode, isOpened}}}
 * المعرّف عندنا "recv:<childnode>" / "send:<childnode>" — الحذف يحتاج أي قائمة (x_SMS_recv_msg_obj / x_SMS_send_msg_obj).
 */
export function smsFrom(data: unknown, box: 'inbox' | 'sent' = 'inbox'): SmsMessage[] {
  const want = box === 'sent' ? 'send' : 'recv';
  const out: SmsMessage[] = [];
  if (!data || typeof data !== 'object') return out;
  for (const s of Object.values(data as Record<string, any>)) {
    if (!s || typeof s !== 'object') continue;
    const phone = str(s.session_phone);
    for (const [k, m] of Object.entries(s)) {
      if (!k.includes('message_item') || !m || typeof m !== 'object') continue;
      const mm = m as Record<string, unknown>;
      if (str(mm.rcvorsend) !== want || !str(mm.msg_content) || !str(mm.childnode)) continue;
      out.push({ index: `${want}:${str(mm.childnode)}`, phone, content: str(mm.msg_content), date: str(mm.time), unread: want === 'recv' && str(mm.isOpened) === '0' });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
export function smsRef(index: string): { box: 'recv' | 'send'; idx: string } | null {
  const m = String(index ?? '').match(/^(recv|send):(\d+)$/);
  return m ? { box: m[1] as 'recv' | 'send', idx: m[2] } : null;
}
/** send_msg: GSM_UCS2 لو فيه حرف ≥ 1000 (العربي) — نفس الصفحة */
export const smsSchema = (text: string) => ([...text].some(c => c.charCodeAt(0) >= 1000) ? 'GSM_UCS2' : 'GSM_8BIT');

/* ═══ APN (configManage.js) ═══
 * AuthenticationType: 0 بدون · 1 PAP · 2 CHAP · 3 PAP/CHAP — نفس قيم التطبيق (0/1/2). الملف ١ = الافتراضي (الصفحة تعرضه بدون تعديل).
 * الكلمة ما نقرأها.
 */
export interface FhApn { child_node_idx?: string; ProfileName?: string; Enable?: string; AuthenticationType?: string; APN?: string; UserName?: string }
export function apnsFrom(rows: FhApn[]): ApnProfile[] {
  return rows.filter(r => str(r.child_node_idx)).map(r => ({
    index: str(r.child_node_idx), name: str(r.ProfileName) || str(r.APN), apn: str(r.APN),
    username: str(r.UserName) || undefined, authMode: str(r.AuthenticationType) || '0',
    current: str(r.Enable) === '1', readOnly: str(r.child_node_idx) === '1',
  }));
}

/* ═══ DNS (ipv4Settings.js) ═══
 * DNSConfigType (DNSManualEnable) "1" يدوي · DNSServers "a,b" — والتلقائي = عنوان الراوتر نفسه.
 * الصفحة تعرض النوع بس لبعض المشغّلين (COMMON… و SA_STC) — غيرهم ما نكتب.
 */
export const DNS_OPERATORS = /^(COMMON|COMMON_INTL|COMMON_EUR|COMMON_NA|SA_STC|KEN_SARAFI)$/;
export function dnsFrom(type: unknown, servers: unknown): DnsConfig {
  const manual = str(type) === '1';
  const [a, b] = str(servers).split(',').map(x => x.trim());
  return manual ? { manual: true, primary: a || undefined, secondary: b || undefined } : { manual: false };
}

/* ═══ الأنتنا (antennaSet.js) ═══
 * AntennaOutterSwitch 0 داخلية / 1 خارجية · AntennaOutterType (LG6851F بس): 0 تلقائي · 1 N41 · 2 N78/N77
 * الوضع عندنا رقم واحد: 0 داخلية · 10 خارجية تلقائي · 11 خارجية N41 · 12 خارجية N78/N77
 */
export const FH_ANTENNA_OPTIONS = [
  { v: 0, label: 'داخلية', sub: 'بدون أنتنا خارجية' },
  { v: 10, label: 'خارجية', sub: 'تلقائي' },
  { v: 11, label: 'خارجية', sub: 'n41 بس' },
  { v: 12, label: 'خارجية', sub: 'n78/n77 بس' },
];
export function antennaFrom(sw: unknown, type: unknown, withType: boolean): AntennaInfo {
  const s = str(sw), t = str(type);
  const mode = s === '0' ? 0 : s === '1' ? (withType && /^[0-2]$/.test(t) ? 10 + Number(t) : 10) : undefined;
  return {
    mode, canSet: s === '0' || s === '1',
    raw: [['AntennaOutterSwitch', s], ...(withType ? [['AntennaOutterType', t] as [string, string]] : [])],
    options: withType ? FH_ANTENNA_OPTIONS : FH_ANTENNA_OPTIONS.slice(0, 2),
  };
}
export function antennaValues(mode: number, withType: boolean): { sw: string; type?: string } | null {
  if (mode === 0) return { sw: '0' };
  if (mode === 10) return withType ? { sw: '1', type: '0' } : { sw: '1' };
  if (withType && (mode === 11 || mode === 12)) return { sw: '1', type: String(mode - 10) };
  return null;
}

/**
 * حارس أوامر AT لصفحة المطوّر في LG6851F ($post set_at_command).
 * المرحلة ١: قراءة تعريف المودم فقط. الكتابة (الترددات/الخلية) تنضاف بعد ما نعرف المودم.
 * حظر صارم: أي أمر يكتب/يغيّر IMEI أو السيريال أو ذاكرة NV أو ضبط المصنع ممنوع نهائياً (نظامياً).
 * يرجّع الأمر منظّفاً، أو يرمي خطأ بالعربي لو مرفوض.
 */
export function fhAtGuard(cmd: string): string {
  const c = String(cmd ?? '').trim();
  if (!/^AT/i.test(c)) throw new Error('أمر AT لازم يبدأ بـ AT.');
  if (c.length > 128) throw new Error('أمر AT أطول من ١٢٨ حرف.');
  // كتابة/تغيير هوية الجهاز أو ذاكرته — ممنوعة في Bandly
  if (/EGMR|\bIMEI\b|\+CGSN\s*=|\^NV|\^?SN\s*=|FACTORY|ERASE|FORMAT/i.test(c)) {
    throw new Error('هذا الأمر ممنوع في Bandly (يمس هوية الجهاز).');
  }
  return c;
}

/**
 * قفل القناة الأساسية PCC (صفحة المطوّر pccLock.js في LG6851F): يتحقق من القيم مثل الصفحة نفسها.
 * التقنية "1"=4G LTE · "2"=5G NR · ARFCN رقم 0..875000 (مطلوب) · PCI رقم 0..2000 (اختياري).
 * يرجّع القيم جاهزة للإرسال، أو يرمي خطأ بالعربي.
 */
export function fhPccValues(
  tech: string | undefined,
  arfcn: string | number | undefined,
  pci: string | number | undefined,
): { tech: '1' | '2'; arfcn: string; pci: string } {
  const t = String(tech ?? '2');
  if (t !== '1' && t !== '2') throw new Error('التقنية لازم 4G أو 5G.');
  const a = Math.trunc(Number(arfcn));
  if (!Number.isFinite(a) || a < 0 || a > 875000) throw new Error('ARFCN لازم رقم بين ٠ و ٨٧٥٠٠٠.');
  let p = '';
  if (pci !== undefined && String(pci).trim() !== '') {
    const pn = Math.trunc(Number(pci));
    if (!Number.isFinite(pn) || pn < 0 || pn > 2000) throw new Error('PCI لازم رقم بين ٠ و ٢٠٠٠.');
    p = String(pn);
  }
  return { tech: t as '1' | '2', arfcn: String(a), pci: p };
}
