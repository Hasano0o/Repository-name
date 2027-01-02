/**
 * TP-Link Archer بواجهة /webpages/ + /cgi-bin/luci/;stok=…/ (AX10 · AX23 · BE3600 · C6 v5 …) — ٣٠ ديسمبر ٢٠٢٦.
 * المصدر: كود صفحات أعضاء (archive/router-tp-link-Be3600-1126-1604.zip — update-store-*.js: encryptRequest · CertificationService · Encryptor)
 * وتسجيل دخول حقيقي لـ C6 v5 (archive/router-TP-Link-1--1218-2226.zip). صيغة الهاش (admin + الكلمة) وأسماء خانات القراءة من مكتبة مفتوحة تشتغل على العائلة.
 * الصفحة تختار طريقة الإرسال حسب «شهادة» الراوتر (device_config.certification):
 *   https أو بدون شهادة GDPR ← plain: فورم عادي (كلمة المرور نفسها RSA دايماً)
 *   EU CE RED · Brazil ANATEL ← gdpr: AES + هاش SHA256، توقيع الدخول RSA والباقي HMAC-SHA256
 *   SG CLS L1 STAGE2 ← sg: نفس gdpr + توقيع الدخول RSA-OAEP + الهاش يتغير كل طلب (SHA256 للبيانات)
 *   ما فيه device_config (الفيرموير القديم) ← classic: AES + هاش MD5 + توقيع RSA لكل طلب
 * بدون react-native — ينختبر في node.
 */
import { hmac } from '@noble/hashes/hmac';
import { sha1 } from '@noble/hashes/legacy';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import type { ConnectedDevice, RouterExtras, Uplink, WifiRadio } from '../types';
import { TpKeys, tpAesDecrypt, tpAesEncrypt, tpHash, tpRsaPad } from '../tplink/crypto';

export type AxMode = 'plain' | 'classic' | 'gdpr' | 'sg';
export interface AxCrypt { mode: AxMode; keys: TpKeys; n: string; e: string; seq: number; hash: string }

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());

/** «/» = تحويل لـ /webpages/ أو صفحة البداية الجديدة (ui-type=svr) */
export const axIsPage = (html: string) => /URL=\/webpages\/(index|login)\.html/i.test(html ?? '') || /<meta name="ui-type" content="svr"/i.test(html ?? '');
/** <meta name="version" content="AX23v2_1.13.0_…"> ← AX23 */
export function axPageModel(html: string): string | undefined {
  return /<meta name="version" content="([A-Z]{1,4}\d+[A-Z]*?)v\d/i.exec(html ?? '')?.[1];
}
export const axName = (m: string) => (/tp-?link/i.test(m) ? m : `TP-Link ${/^(archer|deco|mercusys)/i.test(m) ? m : 'Archer ' + m}`);

export function axMode(cfg: any, https: boolean): AxMode {
  if (https) return 'plain';
  const c = cfg?.data?.certification;
  if (!Array.isArray(c)) return 'classic';
  return c.includes('SG CLS L1 STAGE2') ? 'sg' : c.includes('EU CE RED') || c.includes('Brazil ANATEL') ? 'gdpr' : 'plain';
}
/** الراوتر ما فهم الطلب ← الصيغ الباقية بالترتيب (مو على كلمة غلط) */
export const axFallback = (m: AxMode): AxMode[] => (m === 'plain' ? ['classic', 'sg'] : m === 'classic' ? ['sg'] : m === 'gdpr' ? ['sg', 'plain'] : ['gdpr', 'plain']);

export const axHash = (mode: AxMode, pw: string) => (mode === 'classic' ? tpHash('admin', pw) : bytesToHex(sha256(utf8ToBytes('admin' + pw))));

function modPow(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n; b %= m;
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; }
  return r;
}
const mgf1 = (seed: Uint8Array, len: number) => {
  const out = new Uint8Array(len);
  for (let i = 0, at = 0; at < len; i++) {
    const c = new Uint8Array(seed.length + 4); c.set(seed); c[seed.length + 3] = i;
    const h = sha1(c); out.set(h.subarray(0, Math.min(20, len - at)), at); at += 20;
  }
  return out;
};
/** RSA-OAEP (SHA1) — النص أطول من سعة المفتاح يتقطع مثل NodeRSA في الصفحة */
export function axOaep(text: string, nHex: string, eHex: string, rand = Math.random): string {
  const k = nHex.length / 2, max = k - 42, n = BigInt('0x' + nHex), e = BigInt('0x' + eHex);
  const lHash = sha1(new Uint8Array(0)), msg = utf8ToBytes(text);
  let out = '';
  for (let i = 0; i < msg.length; i += max) {
    const m = msg.subarray(i, i + max), db = new Uint8Array(k - 21), seed = new Uint8Array(20);
    db.set(lHash); db[db.length - m.length - 1] = 1; db.set(m, db.length - m.length);
    for (let j = 0; j < 20; j++) seed[j] = Math.floor(rand() * 256);
    const dm = mgf1(seed, db.length); db.forEach((x, j) => { db[j] = x ^ dm[j]; });
    const sm = mgf1(db, 20); seed.forEach((x, j) => { seed[j] = x ^ sm[j]; });
    out += modPow(BigInt('0x00' + bytesToHex(seed) + bytesToHex(db)), e, n).toString(16).padStart(k * 2, '0');
  }
  return out;
}

const chunks = (t: string) => t.match(/[^]{1,53}/g) ?? [];
/** جسم الطلب بنفس صيغة الصفحة */
export function axBody(x: AxCrypt, plain: string, login = false): string {
  if (x.mode === 'plain') return plain;
  const data = tpAesEncrypt(plain, x.keys), k = `k=${x.keys.key}&i=${x.keys.iv}`;
  if (x.mode === 'sg' && !login) x.hash = bytesToHex(sha256(utf8ToBytes(data)));
  const t = `${login ? k + '&' : ''}h=${x.hash}&s=${x.seq + data.length}`;
  const sign = !login && x.mode !== 'classic' ? chunks(t).map(c => bytesToHex(hmac(sha256, utf8ToBytes(k), utf8ToBytes(c)))).join('')
    : login && x.mode === 'sg' ? chunks(t).map(c => axOaep(c, x.n, x.e)).join('') : chunks(t).map(c => tpRsaPad(c, x.n, x.e, x.n.length * 4)).join('');
  return `sign=${sign}&data=${encodeURIComponent(data)}`;
}
/** الرد مشفّر {data:"base64"} أو عادي — null = ما قدرنا نفهمه */
export function axOpen(x: AxCrypt, j: any): any | null {
  if (!j || typeof j !== 'object') return null;
  if (x.mode === 'plain' || typeof j.data !== 'string' || !j.data) return j;
  try { return JSON.parse(tpAesDecrypt(j.data, x.keys)); } catch { return null; }
}

/** رد الدخول: ok · سبب واضح من الراوتر · undefined = ما فهم الصيغة */
export function axLogin(d: any): { stok?: string; code?: string; left?: number } | undefined {
  if (d?.success && s(d.data?.stok)) return { stok: s(d.data.stok) };
  const code = s(d?.errorcode ?? d?.errorCode ?? d?.data?.errorcode), n = d?.data?.attemptsAllowed;
  const left = n === undefined || n === null || s(n) === '' ? undefined : Number(n);
  return left !== undefined || /login failed|password|conflict|exceed|attempt|-5002/i.test(code) ? { code, left } : undefined;
}

const mac = (v: unknown) => s(v).replace(/-/g, ':').toUpperCase();
const ip = (v: unknown) => (/^(\d{1,3}\.){3}\d{1,3}$/.test(s(v)) && s(v) !== '0.0.0.0' ? s(v) : undefined);
/** wire_type: wired · 2.4G · 5G · 5G_2 · 6G — غيرها (MLO، iot) بدون علامة */
export const axKind = (v: unknown): ConnectedDevice['wifi'] => {
  const t = s(v).toLowerCase();
  return t === 'wired' ? 'wired' : /^2\.4g/.test(t) ? '2.4' : /^5g/.test(t) ? '5' : /^6g/.test(t) ? '6' : undefined;
};
export function axDevices(o: any): ConnectedDevice[] {
  const out = new Map<string, ConnectedDevice>();
  for (const [key, wired] of [['access_devices_wired', true], ['access_devices_wireless_host', false], ['access_devices_wireless_guest', false]] as const) {
    for (const d of Array.isArray(o?.[key]) ? o[key] : []) {
      const m = mac(d?.macaddr);
      if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(m) || out.has(m)) continue;
      const wifi = axKind(d.wire_type) ?? (wired ? 'wired' as const : undefined), name = s(d.hostname);
      out.set(m, { mac: m, ip: ip(d.ipaddr), name: name && !/^(unknown|--)$/i.test(name) ? name : undefined, ...(wifi ? { wifi } : {}) });
    }
  }
  return [...out.values()];
}
const isPrivate = (v: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v);
export function axUplink(o: any): Uplink | null {
  // نقطة وصول (AP) ما عندها خانات WAN — ما نقول «مفصول»
  if (!o || typeof o !== 'object' || o.wan_ipv4_ipaddr === undefined) return null;
  const wanIp = ip(o.wan_ipv4_ipaddr), gw = ip(o.wan_ipv4_gateway);
  return { access: 'Ethernet', connected: !!wanIp, wanIp, upstream: gw && isPrivate(gw) ? gw : undefined };
}

/* ═══ الإعدادات (٣ يناير ٢٠٢٧ — AX12) ═══
 * الأوامر من كود صفحة AX1500 نفسها (archive/router-tp-link-1500-1210-1342.zip): index-Bykc6wyv.js (UPnP) · index-COuR3DHn.js (الأنوار)،
 * ونفسها في BE3600. الباقي (الواي فاي · الضيوف · الحظر · المنافذ · إعادة التشغيل) ملفات أوامره ما وصلتنا ← قراءة بس. */
export const AX = { upnp: 'admin/upnp?form=enable', upnpMaps: 'admin/upnp?form=service', led: 'admin/ledgeneral?form=setting', ledNight: 'admin/ledpm?form=setting' } as const;
const onOff = (v: unknown): boolean | undefined => (v === 'on' ? true : v === 'off' ? false : undefined);
const HM = /^([01]?\d|2[0-3]):[0-5]\d$/;
/** نفس ترميز الصفحة: operation=write&خانة=قيمة */
export const axWrite = (f: Record<string, string>) => ['operation=write', ...Object.entries(f).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)].join('&');

/** خطأ الجلسة (طلّعنا Tether) ≠ صفحة مو موجودة في هالموديل («no such callback») */
export const axAlive = (d: any): boolean => !!d && typeof d === 'object' && (!!d.success || (!!s(d.errorcode) && !/timeout|time out|permission|conflict|not logged|stok|session/i.test(s(d.errorcode))));

/** «disabled_all» = مفتاح الواي فاي الرئيسي للنطاق طافي */
export function axBands(o: any): { band: '2.4' | '5'; on: boolean }[] {
  return ([['2.4', '2g'], ['5', '5g']] as const).flatMap(([band, k]) => {
    const on = onOff(o?.[`wireless_${k}_enable`]);
    return on === undefined ? [] : [{ band, on: on && o[`wireless_${k}_disabled_all`] !== 'on' }];
  });
}
/** '0' = تلقائي */
export function axRadios(o: any): WifiRadio[] {
  return axBands(o).filter(b => b.on).flatMap(({ band }) => {
    const c = s(o[`wireless_${band === '5' ? '5g' : '2g'}_channel`]);
    return c === 'auto' || /^\d{1,3}$/.test(c) ? [{ band, channel: c === 'auto' ? '0' : c, writable: false }] : [];
  });
}
export function axExtras(all: any, r: { upnp?: any; maps?: any; led?: any; night?: any }): RouterExtras {
  const x: RouterExtras = {}, bands = axBands(all);
  if (bands.length) { x.bands = bands; x.bandsReadOnly = true; }
  const upnp = onOff(r.upnp?.enable), led = onOff(r.led?.enable), night = onOff(r.night?.enable);
  if (upnp !== undefined) x.upnp = upnp;
  const maps = (Array.isArray(r.maps) ? r.maps : []).map((m: any) => ({ app: s(m?.name), ip: s(m?.ipaddr), port: s(m?.external_port), proto: s(m?.protocol) })).filter((m: any) => m.port);
  if (upnp && maps.length) x.upnpMaps = maps;
  if (led !== undefined) x.led = led;
  if (night !== undefined && r.night.ledpm_support === 'yes' && HM.test(s(r.night.time_start)) && HM.test(s(r.night.time_end))) {
    x.ledNight = { on: night, start: s(r.night.time_start), end: s(r.night.time_end) };
  }
  return x;
}

/* ═══ السرعة الحية ═══
 * الصفحة نفسها (QoS ← قائمة الأجهزة، BE3600 index-CI65-7Dp.js) تقرأ smart_network?form=game_accelerator بـ operation=loadDevice:
 * لكل جهاز downloadSpeed · uploadSpeed · trafficUsage. الاستهلاك بالبايت (الصفحة تقسمه ١٠٢٤ وتكتب KB)، ووحدة السرعة ما نعرفها
 * (ملف التحويل ما وصلنا) ← نحسب السرعة من فرق الاستهلاك بين قراءتين، ونقسمها تحميل/رفع بنسبة السرعتين — ما تعتمد على الوحدة. */
export interface AxLoad { at: number; down: number; up: number; used: Map<string, number> }
const numOr = (...v: unknown[]) => { for (const x of v) { const n = Number(x); if (x !== undefined && x !== null && x !== '' && Number.isFinite(n) && n >= 0) return n; } return 0; };
/** null = الراوتر ما يعطيها (أو كلها أصفار من أول ما اشتغل) */
export function axLoad(list: any, at: number): AxLoad | null {
  if (!Array.isArray(list) || !list.length) return null;
  const r: AxLoad = { at, down: 0, up: 0, used: new Map() };
  for (const d of list) {
    const m = mac(d?.mac);
    if (!m) continue;
    r.down += numOr(d.downloadSpeed, d.downSpeed); r.up += numOr(d.uploadSpeed, d.upSpeed);
    r.used.set(m, numOr(d.trafficUsage, d.trafficUsed));
  }
  return r.down + r.up > 0 || [...r.used.values()].some(v => v > 0) ? r : null;
}
/** بايت/ثانية بين قراءتين — null = العدّاد ما تحرّك (يمكن الراوتر يحدّثه كل كم ثانية) */
export function axRate(a: AxLoad, b: AxLoad): { down: number; up: number } | null {
  const secs = (b.at - a.at) / 1000;
  let d = 0;
  b.used.forEach((v, m) => { const p = a.used.get(m); if (p !== undefined && v > p) d += v - p; });
  if (secs <= 0 || d <= 0) return null;
  const sp = b.down + b.up > 0 ? b : a, share = sp.down + sp.up > 0 ? sp.down / (sp.down + sp.up) : 1;
  return { down: (d / secs) * share, up: (d / secs) * (1 - share) };
}
