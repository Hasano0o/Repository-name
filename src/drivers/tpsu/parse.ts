/**
 * TP-Link واي فاي بالواجهة الجديدة (js/su/frame1.js + tpEncrypt.new.js): Archer C50 الجديد · C54 · C6 · C24 · C64 · C80 — منطق صافي.
 * كل شي من تسجيلات «سجّل صفحة راوترك» لأعضاء: C64 ‏(router-TPlink--1213-1117) · C80 ‏(…-1218-1049) — modules/main/{main,models}.js و frame2.js (MERProxy).
 *  • كل طلب POST نصي على «/?code=N&asyn=M[&id=<الجلسة>]»، أول سطر بالرد رمز: 00000 نجاح · 00007 يبي دخول (HTTP 401).
 *  • code=2 قراءة بلوكات: الجسم «13|1,0,0#23|1,0,0» والرد «id 13|1,0,0» وتحته «اسم قيمة» أو «اسم رقم قيمة» (القيم مرمّزة %).
 *  • الدخول: code=2 بدون جسم ← 00007 / حالة / محاولات غلط / مفتاح / قاموس. الجلسة = securityEncode(مفتاح، securityEncode(كلمة)، قاموس) ← code=7&id=…
 *    (الحسبة طابقت تسجيل C64 الحقيقي حرف بحرف — ٢٥ ديسمبر ٢٠٢٦).
 *  • التشفير (code=16 «enable» ← 00000): «get» ← ee/nn/seq، وبعد الدخول «set RSA(k=…&i=…)»؛ بعدها sign=RSA(k=…&i=…&s=seq+طول) + data=AES.
 */
import { isTpNewUi } from '../../utils/tplinkWifi';
import { uplinkOf } from '../hwwifi/parse';
import type { ConnectedDevice, Uplink } from '../types';

export const suIsPage = isTpNewUi;

/** الثابتين من tpEncrypt.new.js ($.su.encrypt) */
const K0 = 'RDpbLfCPsJZ7fiv';
const D0 = 'yLwVl0zKqws7LgKPRQ84Mdt708T1qQ3Ha7xv3H7NyU84p21BriUWBU43odz3iP4rBL3cD02KZciXTysVXiV8ngg6vL48rPJyAUw0HurW20xqxv9aYb4M9wK1Ae0wlro510qXeU07kV57fQMc8L6aLgMLwygtc0F10a0Dg70TOoouyFhdysuRMO51yY5ZlOZZLEal1h0t9YQW0Ko7oBwmCAHoic4HYbUyVeU3sfQ1xtXcPcf1aT303wAQhv66qzW';
export function suEncode(a: string, b = K0, dict = D0): string {
  let out = '';
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = i < a.length ? a.charCodeAt(i) : 187, y = i < b.length ? b.charCodeAt(i) : 187;
    out += dict.charAt((x ^ y) % dict.length);
  }
  return out;
}
/** رمز الجلسة (id) من الكلمة ومفتاح الراوتر */
export const suSessionId = (password: string, a: SuAuth) => suEncode(a.key, suEncode(password), a.dict);

/** السطر الأول رمز (00000) والباقي بيانات — مثل errorAndDataSplit. null = مو رد من هالعائلة (أو ما انفك تشفيره) */
export function suSplit(text: string): { code: number; data: string } | null {
  const m = /^(\d{1,5})(?:\r\n|\n|\r|$)/.exec(text ?? '');
  return m ? { code: Number(m[1]), data: text.slice(m[0].length) } : null;
}

/** حالات code=7: ‏0 ممتلئ · 1 مقفول · 2 انتهت · 3 كلمة غلط · 4 عادي · 5 بدون كلمة/غير صالح · 6 غير مسموح */
export interface SuAuth { state: number; wrong: number; key: string; dict: string }
export function suAuth(data: string): SuAuth | null {
  const l = String(data ?? '').split(/\r?\n/);
  if (l.length < 4 || !/^\d+$/.test(l[0]) || !l[2] || !l[3]) return null;
  return { state: Number(l[0]), wrong: Number(l[1]) || 0, key: l[2], dict: l[3] };
}
/** الصفحة تقفل بعد ١٠ محاولات غلط لساعتين (lgObj: cnt 10 · max 7200) */
export const SU_TRIES = 10;

/** code=16 «get»: ee / nn / seq */
export function suRsa(data: string): { ee: string; nn: string; seq: number } | null {
  const [ee, nn, seq] = String(data ?? '').split(/\r?\n/);
  return /^[0-9a-f]+$/i.test(ee ?? '') && /^[0-9a-f]{64,}$/i.test(nn ?? '') && /^\d+$/.test(seq ?? '') ? { ee, nn, seq: Number(seq) } : null;
}

export interface SuBlock { f: Record<string, string>; rows: Record<string, string>[] }
const dec = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };
/** «id 13|1,0,0» + أسطر — المفتاح «13|1,0,0» */
export function suBlocks(text: string): Record<string, SuBlock> {
  const out: Record<string, SuBlock> = {};
  let cur: SuBlock | null = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const id = /^id (\d+(?:\|\d+,\d+,\d+)?)\s*$/.exec(line);
    if (id) { cur = out[id[1]] = { f: {}, rows: [] }; continue; }
    if (!cur) continue;
    const row = /^(\w+) (\d+) (.*)$/.exec(line);
    if (row) { const i = Number(row[2]); if (i < 1024) (cur.rows[i] ??= {})[row[1]] = dec(row[3]); continue; }
    const kv = /^(\w+) (.*)$/.exec(line);
    if (kv) cur.f[kv[1]] = dec(kv[2]);
  }
  for (const b of Object.values(out)) b.rows = b.rows.filter(Boolean);
  return out;
}

export const SU = { device: '0|1,0,0', clients: '13|1,0,0', wan: '23|1,0,0' } as const;

export function suDevice(b?: SuBlock): { model?: string; software?: string; hardware?: string } | null {
  if (!b) return null;
  const t = (k: string) => b.f[k]?.trim() || undefined;
  return { model: t('modelName'), software: t('softVer'), hardware: t('hardVer') };
}

/** STARTTABLE: المتصلين بس (online=1) — القائمة تنتهي عند أول MAC صفري مثل الصفحة */
export function suClients(b?: SuBlock): ConnectedDevice[] {
  const out: ConnectedDevice[] = [];
  for (const r of b?.rows ?? []) {
    const mac = (r.mac ?? '').replace(/-/g, ':').toUpperCase();
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac) || mac === '00:00:00:00:00:00') break;
    if (r.online !== '1') continue;
    out.push({ mac, ip: r.ip && r.ip !== '0.0.0.0' ? r.ip : undefined, name: r.name?.trim() || undefined, ...(r.blocked === '1' ? { blocked: true } : {}) });
  }
  return out;
}

/** LINK_STATUS: ‏status 1 = متصل — «النت جاي من» نفس حسبة هواوي واي فاي (أول DNS/بوابة محلية) */
export function suUplink(b?: SuBlock): Uplink | null {
  if (!b || b.f.status === undefined) return null;
  const dns = b.rows.map(r => r.dns).filter(Boolean).join(',');
  return uplinkOf({ AccessType: 'Ethernet', Status: b.f.status === '1' ? 'Connected' : 'Disconnected', ExternalIPAddress: b.f.ip, DefaultGateway: b.f.gateway, DNSServers: dns });
}
