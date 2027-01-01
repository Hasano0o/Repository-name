/**
 * TP-Link 4G القديمة (TL-MR100 «300Mbps Wireless N 4G LTE Router» وأخواتها MR6400/MR200) — منطق صافي بدون شبكة.
 * من ملف «مو مدعوم؟» عضو (٢٠ نوفمبر ٢٠٢٦، 192.168.1.1): index.html + lib.js + encrypt.js + tpEncrypt.js + oid_str.js.
 *
 * يختلف عن Archer NX200 (درايفر tplink-gdpr): ما فيه gdprProxy.js، والأوامر بالصيغة القديمة (مو JSON):
 *   "1&1\r\n[LTE_NET_STATUS#2,1,0,0,0,0#0,0,0,0,0,0]0,0\r\n[WAN_LTE_LINK_CFG#2,1,0,0,0,0#0,0,0,0,0,0]1,0\r\n"
 *   الرد: "[2,1,0,0,0,0]0\r\nrfInfoRsrp=-95\r\n…[error]0"
 */
import type { Signal } from '../types';

/** صفحة الدخول القديمة: oid_str.js + encrypt.js + lib.js، بدون gdprProxy/proxy.js (هذيك NX200) */
export function mrIsLoginPage(t: string): boolean {
  return /oid_str\.js/.test(t) && /encrypt\.js/.test(t) && /\blib\.js/.test(t) && !/(gdprProxy|\/proxy)\.js/.test(t);
}

/** INCLUDE_LOGIN_GDPR_ENCRYPT من كود الصفحة — null = ما لقيناه */
export function mrGdprFlag(t: string): boolean | null {
  const m = /INCLUDE_LOGIN_GDPR_ENCRYPT\s*[=:]\s*(!0|!1|true|false|\d)/.exec(t);
  if (!m) return null;
  return m[1] === '!0' || m[1] === 'true' || (/^\d$/.test(m[1]) && m[1] !== '0');
}

/**
 * صيغة دخول ثانية (Archer C50 v6 وأخواته — ١١ ديسمبر ٢٠٢٦، ملف add-error عضو): PCSubWin في صفحة الدخول ترسل
 *   $.act(ACT_CGI,"/cgi/login",null,null,{username,password}) ثم $.exe(null,false,1)
 * ← نفس صيغة الأوامر مشفّرة على POST /cgi_gdpr (توقيع «دخول» فيه key/iv) — مو /cgi/login?data=… (يرد 500 عندهم).
 */
export function mrLoginViaGdpr(t: string): boolean {
  return /\$\.act\(\s*ACT_CGI\s*,\s*["']\/cgi\/login["']/.test(t);
}
/** خانة اسم المستخدم في صفحة الدخول (C50 فيها، MR100 كلمة بس) */
export function mrHasUserField(t: string): boolean {
  return /id=["']userName["']/.test(t);
}
/**
 * التوقيع بحشو PKCS1؟ من tpEncrypt.js: ‏rsaEncrypt(plaintText,…,512,1) = بحشو (C20/C55/WR840N/WR845N) · 512,0 = بدون (C50 v6/MR100).
 * نرسل غلط ← الراوتر يرد 500 فاضي (الآيفون: cannot parse response). null = ما لقيناه.
 */
export function mrPadFlag(tpEncrypt: string): boolean | null {
  const m = /rsaEncrypt\([^)]*,\s*512\s*,\s*([01])\s*\)/.exec(tpEncrypt ?? '');
  return m ? m[1] === '1' : null;
}
/** الصفحة تدخل باسم admin دايماً (خانة الاسم مخفية) — INCLUDE_FORBIDDEN_OLD_PWD=1 في oid_str.js والصفحة تستخدمه */
export function mrAdminOnly(page: string, oidStr: string): boolean {
  return /INCLUDE_FORBIDDEN_OLD_PWD/.test(page) && /INCLUDE_FORBIDDEN_OLD_PWD\s*=\s*[1-9]/.test(oidStr);
}
/** oid_str.js فيه أوامر الشريحة؟ (C50 = راوتر واي فاي بدون LTE_NET_STATUS) — null = ما قدرنا نقرأه */
export function mrHasLte(oidStr: string): boolean | null {
  if (!/var\s+[A-Z0-9_]+\s*=/.test(oidStr)) return null;
  return /\bLTE_NET_STATUS\b/.test(oidStr);
}

/** أنواع الأوامر في lib.js */
export const ACT = { GET: 1, SET: 2, ADD: 3, DEL: 4, GL: 5, GS: 6, OP: 7, CGI: 8 } as const;
export interface MrAct { type: number; oid: string; stack?: string; pstack?: string; attrs?: string[] }

/** جسم الطلب بالصيغة القديمة (مثل $.exe في lib.js) */
export function mrReq(acts: MrAct[]): string {
  const types = acts.map(a => String(a.type)).join('&');
  const blocks = acts.map((a, i) => {
    const at = a.attrs ?? [];
    return `[${a.oid}#${a.stack ?? '0,0,0,0,0,0'}#${a.pstack ?? '0,0,0,0,0,0'}]${i},${at.length}\r\n${at.length ? at.join('\r\n') + '\r\n' : ''}`;
  }).join('');
  return `${types}\r\n${blocks}`;
}

export interface MrBlock { stack: string; idx: number; f: Record<string, string> }
/** الرد: كتل «[stack]رقم» وتحتها key=value · «[error]N» آخر شي */
export function mrParse(text: string): { blocks: MrBlock[]; error: number | null } {
  const blocks: MrBlock[] = [];
  let error: number | null = null;
  let cur: MrBlock | null = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const e = /^\[error\](-?\d+)/.exec(line);
    if (e) { error = Number(e[1]); cur = null; continue; }
    const h = /^\[([\d,]+)\](\d+)\s*$/.exec(line);
    if (h) { cur = { stack: h[1], idx: Number(h[2]), f: {} }; blocks.push(cur); continue; }
    const kv = /^([A-Za-z_][\w.]*)=(.*)$/.exec(line);
    if (kv && cur) cur.f[kv[1]] = kv[2];
  }
  return { blocks, error };
}

/** رد الدخول: «$.ret=0;» (ممكن مشفّر) — null = ما فيه */
export function mrRet(t: string): number | null {
  const m = /\$\.ret\s*=\s*(-?\d+)/.exec(t ?? '');
  return m ? Number(m[1]) : null;
}
export const MR_ERR_PWD = 71233;

/** TokenID من الصفحة بعد الدخول: var token="…" */
export function mrToken(t: string): string | null {
  return /\bvar\s+token\s*=\s*"([^"]+)"/.exec(t ?? '')?.[1] ?? null;
}

const numOf = (v: unknown): number | undefined => {
  const s = String(v ?? '').trim();
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return undefined;
  return Number(s);
};

/**
 * الإشارة من LTE_NET_STATUS (+ WAN_LTE_LINK_CFG): أسماء الحقول ما شفناها للحين (صفحة الحالة بعد الدخول) —
 * نطابق بالاسم بدون حساسية (rfInfoRsrp · rsrp · …). القيم الصفر/الفاضية = ما فيه قراءة.
 * SNR في نسخ TP-Link بوحدة ٠٫١ dB (NX200) ← لو أكبر من ٤٠ نقسمه على ١٠.
 */
export function mrSignal(fields: Record<string, string>): Signal {
  const pick = (re: RegExp) => { for (const [k, v] of Object.entries(fields)) if (re.test(k)) { const n = numOf(v); if (n !== undefined) return n; } return undefined; };
  const s: Signal = {};
  const rsrp = pick(/rsrp$/i), rsrq = pick(/rsrq$/i), rssi = pick(/rssi$/i);
  let sinr = pick(/(snr|sinr)$/i);
  if (rsrp !== undefined && rsrp < 0) s.rsrp = rsrp;
  if (rsrq !== undefined && rsrq < 0) s.rsrq = rsrq;
  if (rssi !== undefined && rssi < 0) s.rssi = rssi;
  if (sinr !== undefined && s.rsrp !== undefined) { if (Math.abs(sinr) > 40) sinr = sinr / 10; s.sinr = Math.round(sinr * 10) / 10; }
  const band = pick(/band$/i);
  if (band !== undefined && band > 0 && band < 300) s.band = 'B' + band;
  const ch = pick(/(channel|earfcn)$/i);
  if (ch !== undefined && ch > 0) s.earfcn = String(ch);
  const pci = pick(/pci$/i);
  if (pci !== undefined && pci >= 0 && pci < 1008) s.pci = String(pci);
  const cid = Object.entries(fields).find(([k]) => /cell_?id$/i.test(k))?.[1];
  if (cid && cid !== '0') s.cellId = cid;
  if (s.rsrp !== undefined) s.network = '4G';
  return s;
}

/** اسم الشركة من أي حقل يشبهه (ispName · operatorName · networkName · spn) */
export function mrOperator(fields: Record<string, string>): string | undefined {
  for (const [k, v] of Object.entries(fields)) {
    if (/(isp|operator|network|spn|plmn)_?name$/i.test(k) || /^(isp|spn|operator)$/i.test(k)) {
      const t = String(v ?? '').trim();
      if (t && !/^\d+$/.test(t)) return t;
    }
  }
  return undefined;
}

/** أوامر القراءة اللي يسحبها FULL (كلها ACT_GET بدون حقول = كل الحقول) */
export const MR_READ_OIDS: { oid: string; stacks: string[] }[] = [
  { oid: 'LTE_NET_STATUS', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0', '0,0,0,0,0,0'] },
  { oid: 'WAN_LTE_LINK_CFG', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0'] },
  { oid: 'WAN_LTE_INTF_CFG', stacks: ['2,0,0,0,0,0', '1,0,0,0,0,0'] },
  { oid: 'LTE_BANDINFO', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0', '0,0,0,0,0,0'] },
  { oid: 'LTE_BAND_SEL', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0', '0,0,0,0,0,0'] },
  { oid: 'LTE_SEARCH_BAND', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0', '0,0,0,0,0,0'] },
  { oid: 'LTE_CELL_LOCK', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0', '0,0,0,0,0,0'] },
  { oid: 'LTE_NET_SEL', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0'] },
  { oid: 'LTE_WAN_CFG', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0'] },
  { oid: 'LTE_PROF_STAT', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0'] },
  { oid: 'LTE_PLMN_LOCK', stacks: ['2,1,0,0,0,0', '1,0,0,0,0,0'] },
  { oid: 'LTE_SMS_CONFIG', stacks: ['2,1,0,0,0,0'] },
  { oid: 'IGD_DEV_INFO', stacks: ['0,0,0,0,0,0'] },
  // advanceLte.htm (MR6400 ٥ ديسمبر): الصفحة تلقى stack الـ LTE من WAN_COMMON_INTF_CFG (WANAccessType=LTE) — مو ثابت
  { oid: 'WAN_COMMON_INTF_CFG', stacks: ['1,0,0,0,0,0', '2,0,0,0,0,0', '3,0,0,0,0,0'] },
];

/**
 * forbidTime في الصفحة = كم ثانية **مرّت** على القفل، مو الباقي: C20/C55 «count = 7200 - forbidTime» · MR6400 «600-forbidTime».
 * (كنا نعرضه كأنه الباقي ← العدّاد يزيد: عضو C50 شاف ٢١ دقيقة وبعد ساعة ٧٥.) ما لقينا المدة ← ساعتين.
 */
export function mrLockLeft(page: string, elapsed: number): number {
  const all = Number(/\b(\d{3,5})\s*-\s*forbidTime/.exec(page)?.[1] ?? 7200);
  return Math.max(0, all - elapsed);
}
/** كم غلطة قبل القفل — من الصفحة: C20/C55 «authTimes >= 10» · MR6400 «authTimes>=6» */
export function mrMaxTries(page: string): number {
  return Number(/\bauthTimes\s*>=\s*(\d{1,2})\b/.exec(page)?.[1] ?? 10);
}
