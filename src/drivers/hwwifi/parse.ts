/**
 * راوترات الواي فاي من هواوي (WiFi BE3 «WUKUN-BE32» · AX3 · WS…) — 192.168.3.1، بدون شريحة ولا فايبر.
 * كل شي من ملفات «مو مدعوم؟» (WiFi BE3، ٤ ديسمبر ٢٠٢٦ — html/index.html + js/main.js):
 *  • الصفحة /html/index.html: <meta name="csrf_param"> + <meta name="csrf_token"> + «var g_userScram = 1».
 *  • كل POST = JSON {csrf:{csrf_param,csrf_token}, data:{…}} على /api/<المسار>، والرد يرجّع csrf جديد (changeCsrf).
 *  • الدخول (g_userScram=1): system/user_login_nonce {username, firstnonce} ← {err:0, salt, iterations, servernonce}
 *    ثم system/user_login_proof {clientproof, finalnonce} ← {err:0, serversignature, rsan, rsae, level}.
 *    الحساب نفسه حق CryptoJS.SCRAM (keySize 8 ← PBKDF2-SHA256 بطول ٣٢) — نفس هواوي الشريحة (challenge_login).
 *  • قراءات بدون تعديل: system/deviceinfo (custinfo.CustDeviceName · SoftwareVersion · UpTime) · system/HostInfo.
 */
import type { ConnectedDevice } from '../types';
import { freqKind } from '../hostName';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';
import { hmac } from '@noble/hashes/hmac';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils';

export interface Csrf { csrf_param: string; csrf_token: string }

/** صفحة الدخول حقت راوترات الواي فاي (مو هواوي الشريحة ولا الفايبر) */
export function isHwWifiPage(html: string): boolean {
  return /name=["']csrf_param["']/.test(html) && /name=["']csrf_token["']/.test(html)
    && /var\s+g_userScram\s*=/.test(html) && /cat_enc\.js/.test(html);
}

export function csrfFromPage(html: string): Csrf | null {
  const p = html.match(/<meta\s+name=["']csrf_param["']\s+content=["']([^"']+)["']/i)?.[1];
  const t = html.match(/<meta\s+name=["']csrf_token["']\s+content=["']([^"']+)["']/i)?.[1];
  return p && t ? { csrf_param: p, csrf_token: t } : null;
}

/** g_userScram = 0 ← الصفحة تدخل بالطريقة القديمة (user_login) — ما شفناها عند أحد، فما ندعمها للحين */
export function pageUsesScram(html: string): boolean {
  return html.match(/var\s+g_userScram\s*=\s*(\d)/)?.[1] !== '0';
}

/** الموديل من رابط ملفات الصفحة (?v=…WUKUN-BE32-20) — قبل الدخول */
export function modelFromPage(html: string): string | undefined {
  return html.match(/\?v=[\d.]+([A-Z][A-Z0-9]+(?:-[A-Z0-9]+)+)["']/)?.[1]?.replace(/-\d+$/, '');
}

/** «JSON» الراوتر — أحياناً فيه تعليق /*…*\/ أو مسافات قبله */
export function parseJson(text: string): any {
  const t = text.replace(/^﻿/, '').trim().replace(/^\/\*[\s\S]*?\*\/\s*/, '');
  try { return JSON.parse(t); } catch { return null; }
}

/** حسبة CryptoJS.SCRAM (main.js login): clientproof = ClientKey ⊕ HMAC(authMsg, StoredKey) */
export function scramProof(password: string, saltHex: string, iterations: number, firstNonce: string, serverNonce: string) {
  const msg = `${firstNonce},${serverNonce},${serverNonce}`;
  const salted = pbkdf2(sha256, utf8ToBytes(password), hexToBytes(saltHex), { c: iterations, dkLen: 32 });
  const clientKey = hmac(sha256, utf8ToBytes('Client Key'), salted);
  const storedKey = sha256(clientKey);
  const signature = hmac(sha256, utf8ToBytes(msg), storedKey);
  const proof = clientKey.map((b, i) => b ^ signature[i]);
  const serverKey = hmac(sha256, utf8ToBytes('Server Key'), salted);
  const serverSig = hmac(sha256, utf8ToBytes(msg), serverKey);
  return { clientProof: bytesToHex(proof), serverSignature: bytesToHex(serverSig) };
}

/** رد الدخول (nonce/proof) — من صفحات AX6 «WS8700» و BE3 (تسجيل ١٣–١٤ ديسمبر) */
export type LoginReply =
  | { kind: 'ok' } | { kind: 'csrf' } | { kind: 'busy' }
  | { kind: 'locked'; minutes: number }
  | { kind: 'password'; left?: number }
  | { kind: 'other'; code: string };

/**
 * كيف تقراه الصفحة نفسها: fail_lock_time = 3 والباقي = 3 − count (count = المحاولات الغلط، مو الباقي) ·
 * waitTime بالدقايق · Duplicate_login / Too_Many_user = زحمة جلسات · err أو errcode = 1 ← تحدّث csrf وتعيد.
 * بس user_pass_err معناها الكلمة غلط.
 */
export function loginReply(j: any): LoginReply {
  if (Number(j?.err) === 0 && !j?.errcode) return { kind: 'ok' };
  const cat = String(j?.errorCategory ?? '');
  const wait = Number(j?.waitTime);
  const count = Number(j?.count);
  if (/duplicate|too_many_user/i.test(cat)) return { kind: 'busy' };
  if (/pass_err/i.test(cat)) return { kind: 'password', left: count >= 1 && count <= 3 ? 3 - count : undefined };
  if (wait > 0 || /three_time|lock/i.test(cat)) return { kind: 'locked', minutes: wait > 0 ? Math.ceil(wait) : 1 };
  if (!cat && count > 0) return { kind: 'password', left: count <= 3 ? 3 - count : undefined };
  if (!cat && (Number(j?.err) === 1 || Number(j?.errcode) === 1)) return { kind: 'csrf' };
  return { kind: 'other', code: cat || String(j?.errcode ?? j?.err ?? '') };
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined);

export interface HwWifiInfo { model?: string; software?: string; hardware?: string; uptimeSecs?: number }
export function deviceInfoOf(j: any): HwWifiInfo | null {
  if (!j || typeof j !== 'object') return null;
  const c = j.custinfo && typeof j.custinfo === 'object' ? j.custinfo : {};
  const model = str(j.FriendlyName) || str(c.CustDeviceName) || str(j.DeviceName) || str(j.ProductClass);
  const up = Number(j.UpTime);
  return { model, software: str(j.SoftwareVersion), hardware: str(j.HardwareVersion), uptimeSecs: Number.isFinite(up) && up > 0 ? up : undefined };
}

/**
 * system/HostInfo — قائمة (main.js: ActualName || HostName || MACAddress). اسم خانة الآي بي ما شفناه في الكود ←
 * نقبل IPAddress/IpAddr/IP، وخانة الاتصال Active (false = جهاز قديم مسجّل) لو موجودة.
 */
export function hostsOf(j: any): ConnectedDevice[] {
  const list: any[] = Array.isArray(j) ? j : Array.isArray(j?.HostInfo) ? j.HostInfo : [];
  const out: ConnectedDevice[] = [];
  for (const h of list) {
    const mac = str(h?.MACAddress);
    if (!mac) continue;
    if (h.Active === false || h.Active === 0 || h.Active === '0' || h.Active === 'false') continue;
    out.push({ mac: mac.toUpperCase(), ip: str(h.IPAddress) || str(h.IpAddr) || str(h.IP), name: str(h.ActualName) || str(h.HostName), ...(freqKind(h.Frequency, h.InterfaceType) ? { wifi: freqKind(h.Frequency, h.InterfaceType) } : {}) });
  }
  return out;
}

/**
 * عدّاد كل جهاز من HostInfo: TxKBytes/RxKBytes (كيلوبايت، نص) — من رد BE3 الحقيقي (AUTH ٥ ديسمبر).
 * المفصولين كمان (عدّادهم باقي). نقاط الـ mesh (IsSlave) تنشال: استهلاك أجهزتها ينحسب مرتين. بدون الخانتين ← null.
 */
export function hostUsageOf(j: any): { mac: string; ip?: string; name?: string; down: number; up: number; total: number }[] | null {
  const list: any[] = Array.isArray(j) ? j : Array.isArray(j?.HostInfo) ? j.HostInfo : [];
  const kb = (v: unknown) => (v === undefined || v === null || v === '' ? NaN : Number(v));
  const out: { mac: string; ip?: string; name?: string; down: number; up: number; total: number }[] = [];
  for (const h of list) {
    const mac = str(h?.MACAddress);
    const rx = kb(h?.RxKBytes), tx = kb(h?.TxKBytes);
    if (!mac || h.IsSlave === true || !(rx >= 0) || !(tx >= 0)) continue;
    const down = rx * 1024, up = tx * 1024;
    out.push({ mac: mac.toUpperCase(), ip: str(h.IPAddress), name: str(h.ActualName) || str(h.HostName), down, up, total: down + up });
  }
  return out.length ? out.sort((a, b) => b.total - a.total) : null;
}

/** آي بي محلي (RFC1918) — 100.64/10 (CGNAT) و 10.x من الشركة ما ينحسب لو جاي من البوابة */
const isPrivate = (ip: string) => /^(192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || /^10\./.test(ip);
/**
 * ntwk/wandetect (٤ ديسمبر، BE3 حسن): {AccessType:"Ethernet", Status:"Connected", ExternalIPAddress:"10.12.x", DefaultGateway:"10.12.x",
 * DNSServers:"192.168.225.1,8.8.8.8"} — الأنتينا بوضع Bridge تعطي آي بي الشركة، فالبوابة مو هي؛ أول DNS محلي = الأنتينا.
 * 192.168.x/172.16 تتقدّم على 10.x (10.x غالباً من الشركة).
 */
export function uplinkOf(j: any): { access: string; connected: boolean; upstream?: string; wanIp?: string } | null {
  if (!j || typeof j !== 'object' || !('AccessType' in j || 'ConnectionStatus' in j)) return null;
  const dns = String(j.DNSServers ?? '').split(/[,\s]+/).filter(Boolean);
  const gw = String(j.DefaultGateway ?? '').trim();
  const wan = String(j.ExternalIPAddress ?? '').trim();
  const cands = [...dns, gw].filter(ip => /^\d+\.\d+\.\d+\.\d+$/.test(ip) && isPrivate(ip) && ip !== wan);
  const strong = cands.find(ip => !/^10\./.test(ip));
  const upstream = strong ?? (gw && /^10\./.test(gw) && /^10\./.test(wan) ? undefined : cands[0]);
  return {
    access: String(j.AccessType ?? ''), connected: /connected|up/i.test(String(j.Status ?? j.ConnectionStatus ?? '')) && !/dis/i.test(String(j.Status ?? '')),
    upstream, wanIp: wan || undefined,
  };
}
