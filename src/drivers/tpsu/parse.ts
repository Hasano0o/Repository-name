/**
 * TP-Link واي فاي بالواجهة الجديدة (js/su/frame1.js + tpEncrypt.new.js): Archer C50 الجديد · C54 · C6 · C24 · C64 · C80 — منطق صافي.
 * كل شي من تسجيلات «سجّل صفحة راوترك» لأعضاء: C64 ‏(router-TPlink--1213-1117) · C80 ‏(…-1218-1049) — modules/main/{main,models}.js و frame2.js (MERProxy).
 *  • كل طلب POST نصي على «/?code=N&asyn=M[&id=<الجلسة>]»، أول سطر بالرد رمز: 00000 نجاح · 00007 يبي دخول (HTTP 401).
 *  • code=2 قراءة بلوكات: الجسم «13|1,0,0#23|1,0,0» والرد «id 13|1,0,0» وتحته «اسم قيمة» أو «اسم رقم قيمة» (القيم مرمّزة %).
 *  • الدخول: code=2 بدون جسم ← 00007 / حالة / محاولات غلط / مفتاح / قاموس. الجلسة = securityEncode(مفتاح، securityEncode(كلمة)، قاموس) ← code=7&id=…
 *    (الحسبة طابقت تسجيل C64 الحقيقي حرف بحرف — ٢٥ ديسمبر ٢٠٢٦).
 *  • التشفير (code=16 «enable» ← 00000): «get» ← ee/nn/seq، وبعد الدخول «set RSA(k=…&i=…)»؛ بعدها sign=RSA(k=…&i=…&s=seq+طول) + data=AES.
 */
import { kindOf, suKind } from '../hostName';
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
    out.push({ mac, ip: r.ip && r.ip !== '0.0.0.0' ? r.ip : undefined, name: r.name?.trim() || undefined, ...kindOf(suKind(r.type)), ...(r.blocked === '1' ? { blocked: true } : {}) });
  }
  return out;
}

/** LINK_STATUS: ‏status 1 = متصل — «النت جاي من» نفس حسبة هواوي واي فاي (أول DNS/بوابة محلية) */
export function suUplink(b?: SuBlock): Uplink | null {
  if (!b || b.f.status === undefined) return null;
  const dns = b.rows.map(r => r.dns).filter(Boolean).join(',');
  return uplinkOf({ AccessType: 'Ethernet', Status: b.f.status === '1' ? 'Connected' : 'Disconnected', ExternalIPAddress: b.f.ip, DefaultGateway: b.f.gateway, DNSServers: dns });
}

/* ═══ الإعدادات (٢٥ ديسمبر — المرحلة ٢) ═══
 * أرقام البلوكات وأسماء الخانات من frame2.js حق الـ C50 نفسه (DataBlock في router-TP-LINK-Archer-C50-1200-1225-0004)،
 * والأوامر من صفحات C80/C64 المسجّلة (hostNwAdv · guestNetworkAdv · basicDevice · accessControl · reboot · dhcpServerAdv · index).
 * الكتابة code=1: الصفحة ترجّع البلوك كامل مثل ما قرته والخانة متغيّرة (MERProxy.write ← toText) — نفس الشي هنا.
 */
export const SB = {
  dhcp: '8|1,0,0', dmz: '18|1,0,0', upnp: '19|1,0,0',
  radio2: '32|1,0,0', radio5: '32|2,0,0', main2: '33|1,1,0', main5: '33|2,1,0', guest2: '33|1,2,0', guest5: '33|2,2,0',
  rebootSche: '51|1,0,0', ledNight: '52|1,0,0', smart: '54|1,0,0', acl: '58|1,0,0', led: '64|1,0,0', black: '73|1,0,0',
  sw: '85|1,0,0', country: '89|1,0,0',
} as const;
/** code= في الرابط */
export const SU_CODE = { INSTR: 0, WRITE: 1, READ: 2, REBOOT: 6, PEER_MAC: 8 } as const;

/** الخانات المفهرسة («اسم رقم قيمة») في البلوكات اللي نكتبها — غيرها قيمته ممكن تبدأ برقم (اسم شبكة «5 home») */
const ARR: Record<string, string[]> = { '8': ['dns'], '33': ['uKeyLength', 'cKeyVal'] };

/** أسطر بلوك واحد كما وصلت: [المفتاح، القيمة الخام] — «dns 0» مفتاح لحاله */
export function suLines(text: string, id: string): [string, string][] {
  const arr = ARR[id.split('|')[0]] ?? [];
  const out: [string, string][] = [];
  let on = false;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const h = /^id (\d+(?:\|\d+,\d+,\d+)?)\s*$/.exec(line);
    if (h) { on = h[1] === id; continue; }
    const m = on ? /^(\w+)(?: (.*))?$/.exec(line) : null;
    if (!m) continue;
    const ix = arr.includes(m[1]) ? /^(\d+)(?: (.*))?$/.exec(m[2] ?? '') : null;
    out.push(ix ? [`${m[1]} ${ix[1]}`, ix[2] ?? ''] : [m[1], m[2] ?? '']);
  }
  return out;
}
/** قيم البلوك مفكوكة — null = الراوتر ما رجّع هالبلوك */
export function suVals(text: string, id: string): Record<string, string> | null {
  const l = suLines(text, id);
  return l.length ? Object.fromEntries(l.map(([k, v]) => [k, dec(v)])) : null;
}
/**
 * نص الكتابة: البلوك كامل بنفس ترتيبه والخانات المطلوبة متغيّرة.
 * خانة ما رجّعها الراوتر (أو مكررة) ← خطأ، ما نخترع خانات. الترميز مثل الصفحة: decodeURI ثم encodeURIComponent.
 */
export function suPatch(text: string, id: string, set: Record<string, string>): string {
  const l = suLines(text, id);
  for (const k of Object.keys(set)) if (l.filter(x => x[0] === k).length !== 1) throw new Error('راوترك ما فيه هالإعداد — صفحته ما ترجّعه.');
  return `id ${id}\r\n` + l.map(([k, v]) => `${k} ${encodeURIComponent(k in set ? set[k] : decodeURI(v))}\r\n`).join('');
}

const colon = (m: string) => m.replace(/-/g, ':').toUpperCase();
export const sameMac = (a = '', b = '') => !!a && colon(a.trim()) === colon(b.trim());
const goodMac = (m = '') => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(colon(m)) && colon(m) !== '00:00:00:00:00:00';

/** القائمة السوداء (73): devName/mac */
export function suBlacklist(b?: SuBlock): { mac: string; name?: string }[] {
  return (b?.rows ?? []).filter(r => goodMac(r.mac)).map(r => ({ mac: r.mac, name: r.devName?.trim() || undefined }));
}

/** أسطر أوامر code=0 (نص الصفحة حرف بحرف) */
export const suCmd = {
  aclOn: 'advanced bm -enable',
  block: (mac: string, name: string) => `advanced bm -add list:black name:${encodeURIComponent(name)} mac:${mac}`,
  /** connectedClientsProxy.updateName */
  rename: (mac: string, name: string) => `main staMgt -add mac:${mac} name:${encodeURIComponent(name)}`,
  unblock: (mac: string) => `advanced bm rule -del list:black mac:${mac}`,
  /** الحدود بالبت (كيلو × ١٠٢٤) — صفر = بدون حد */
  limit: (mac: string, name: string, up: number, down: number, on: boolean) =>
    `main staMgt -add mac:${mac} name:${encodeURIComponent(name)} upload:${up} download:${down} slEnable:${on ? 1 : 0}`,
  channels: (b: '2.4' | '5') => `wlan channelList ${b === '5' ? '5g' : '2g'}`,
};

/** رد channelList: «0 1 2 3 …» */
export const suChannels = (t: string) => {
  const l = String(t ?? '').trim().split(/\s+/);
  return l.length > 1 && l.every(x => /^\d{1,3}$/.test(x)) ? l : [];
};
/** قائمة قنوات البلد (89) لما الراوتر يسمح بتغيير البلد (multiCountryCodeSwitch=1) */
export function suCountryChannels(b: SuBlock | undefined, country: string, band: '2.4' | '5'): string[] {
  const r = country ? b?.rows.find(x => x.countryName === country) : undefined;
  return suChannels(String((band === '5' ? r?.channelList5G : r?.channelList2G) ?? '').replace(/,/g, ' '));
}

/** مجموع سرعة الأجهزة المتصلة (up/down بالبت في الثانية — convertSpeedVal في الصفحة) */
export function suRate(b?: SuBlock): { down: number; up: number } {
  let down = 0, up = 0;
  for (const r of b?.rows ?? []) if (r.online === '1' && goodMac(r.mac)) { down += Number(r.down) || 0; up += Number(r.up) || 0; }
  return { down, up };
}
/** SecurityType: ‏1 مفتوحة · 2-5 بكلمة · 6-7 RADIUS */
export const SU_SEC = { NONE: 1, WPA2: 2 } as const;
