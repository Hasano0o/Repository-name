/**
 * زين 5G Indoor CPE SRT858M (واجهة «5G Device» — jQuery + layui، أوامر goform/action بـ JSON) — منطق بدون شبكة.
 * من ملفات «مو مدعوم؟» لعدة أعضاء (٣١ أكتوبر – ١٥ نوفمبر ٢٠٢٦): index.html · common/login.html · js/{login,tools,encryption,md5,common,home}.js
 *  • الدخول (login.js): كل خانة (username · password) = hex_hmac_md5("0123456789", القيمة) ← POST /goform/login JSON.
 *    retcode 0 نجاح · 203 قفل · 202 (str_login_signal) · غيره + remain_times = محاولات باقية (0 ← قفل مؤقت get_login_limit).
 *  • التشفير (tools.js): لو config.xml فيه encrypt=1 — الجسم password_encode بمفتاح X-MG-Private («سر x وقت») من /goform/sync،
 *    والرد password_decode. وإلا JSON عادي.
 *  • القراءة: POST /action/get_mgdb_params {"keys":[…]} ← {retcode, data:{…}} (بعد الدخول) · /goform/get_login_info ← loginStatus 1.
 */
import { kindOf } from '../hostName';
import type { WifiKind } from '../types';
import { hmac } from '@noble/hashes/hmac';
import { md5 } from '@noble/hashes/legacy';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';

export const SRT_LOGIN_KEY = '0123456789';

/** صفحة الراوتر (index.html: encryption.js + languagemanage.js + settings.html#status) */
export function isSrtPage(html: string): boolean {
  return srtVariant(html) !== null;
}

/**
 * نفس عائلة الواجهة بنسختين (٣٠ نوفمبر):
 * - 'srt'  زين SRT858M: «/» فيها settings.html#status
 * - 'soyea' SOYEAlink Mobile WiFi (ملف «مو مدعوم؟» ٨ نوفمبر، 192.168.8.1): «/» تستدعي pageRedirect() من home.js
 *   (common.js يحوّل لـ settings.html#status). encryption.js و md5.js نفس ملفات SRT بالحجم، وlogin.js نفسه:
 *   /goform/login بـ hex_hmac_md5("0123456789") · retcode 203 قفل · remain_times · get_mgdb_params (mnet_*).
 */
export function srtVariant(html: string): 'srt' | 'soyea' | null {
  if (!/\/js\/encryption\.js/.test(html) || !/languagemanage\.js/.test(html)) return null;
  if (/settings\.html#status/.test(html)) return 'srt';
  if (/\/js\/home\.js/.test(html) && /pageRedirect\(\)/.test(html)) return 'soyea';
  return null;
}

/** hex_hmac_md5 حق md5.js (الكلمات ASCII عادة — UTF-8 للاحتياط) */
export function hmacMd5Hex(key: string, data: string): string {
  return bytesToHex(hmac(md5, utf8ToBytes(key), utf8ToBytes(data)));
}

export function srtLoginBody(user: string, pw: string): string {
  return JSON.stringify({ username: hmacMd5Hex(SRT_LOGIN_KEY, user), password: hmacMd5Hex(SRT_LOGIN_KEY, pw) });
}

/** config.xml: <encrypt>1</encrypt> ← الطلبات مشفّرة */
export function srtEncryptOn(xml: string): boolean {
  const m = xml.match(/<encrypt>\s*(\d+)\s*<\/encrypt>/i);
  return !!m && m[1] !== '0';
}

export interface MgKey { secret: string; ts: string; start: number }
/** ترويسة X-MG-Private «<سر>x<وقت hex>» (updatePrikey) */
export function parseMgKey(h: string | null | undefined, nowSec: number): MgKey | null {
  if (!h) return null;
  const [secret, ts] = String(h).split('x');
  if (!secret || ts === undefined) return null;
  return { secret, ts, start: nowSec };
}

// ── Base64 بنفس encryption.js (utf8 يدوي) ──
const CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
function u8enc(e: string): string {
  let t = '';
  for (let n = 0; n < e.length; n++) {
    const r = e.charCodeAt(n);
    if (r < 128) t += String.fromCharCode(r);
    else if (r < 2048) t += String.fromCharCode((r >> 6) | 192) + String.fromCharCode((r & 63) | 128);
    else t += String.fromCharCode((r >> 12) | 224) + String.fromCharCode(((r >> 6) & 63) | 128) + String.fromCharCode((r & 63) | 128);
  }
  return t;
}
function u8dec(e: string): string {
  let t = '', n = 0;
  while (n < e.length) {
    const r = e.charCodeAt(n);
    if (r < 128) { t += String.fromCharCode(r); n++; }
    else if (r > 191 && r < 224) { const c2 = e.charCodeAt(n + 1); t += String.fromCharCode(((r & 31) << 6) | (c2 & 63)); n += 2; }
    else { const c2 = e.charCodeAt(n + 1), c3 = e.charCodeAt(n + 2); t += String.fromCharCode(((r & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63)); n += 3; }
  }
  return t;
}
function b64enc(s: string): string {
  const e = u8enc(s);
  let t = '', f = 0;
  while (f < e.length) {
    const n = e.charCodeAt(f++), r = e.charCodeAt(f++), i = e.charCodeAt(f++);
    const s1 = n >> 2, o = ((n & 3) << 4) | (r >> 4);
    let u = ((r & 15) << 2) | (i >> 6), a = i & 63;
    if (isNaN(r)) u = a = 64; else if (isNaN(i)) a = 64;
    t += CH.charAt(s1) + CH.charAt(o) + CH.charAt(u) + CH.charAt(a);
  }
  return t;
}
function b64dec(e0: string): string {
  const e = e0.replace(/[^A-Za-z0-9+/=]/g, '');
  let t = '', f = 0;
  while (f < e.length) {
    const s = CH.indexOf(e.charAt(f++)), o = CH.indexOf(e.charAt(f++)), u = CH.indexOf(e.charAt(f++)), a = CH.indexOf(e.charAt(f++));
    t += String.fromCharCode((s << 2) | (o >> 4));
    if (u != 64) t += String.fromCharCode(((o & 15) << 4) | (u >> 2));
    if (a != 64) t += String.fromCharCode(((u & 3) << 6) | a);
  }
  return u8dec(t);
}
const swapAt = (s: string, n: number, c: string) => s.substr(0, n) + c + s.substr(n + 1, s.length - 1 - n);
const CS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** password_encode حق encryption.js — حرف بحرف (نفس أرقام JS: parseInt + >>) */
export function mgEncode(data: string, k: MgKey, nowSec: number): string {
  const timeStamp = (parseInt('0x' + k.ts, 16) + (nowSec - k.start)).toString(16);
  let s = b64enc(timeStamp + ':' + data);
  const p16 = parseInt('0x' + k.secret, 16);
  const first = CS[s.length % CS.length];
  let tmp = '';
  for (let i = 0; i < 4; i++) tmp += CS[((p16 >> (i * 8)) & 0xff) % CS.length];
  s = tmp + s;
  for (let i = 0; i < 4; i++) {
    const num = ((p16 >> (i * 8)) & 0xff) % s.length;
    const chr = s.substr(num, 1), tot = s.substr(i % s.length, 1);
    s = swapAt(swapAt(s, num, tot), i % s.length, chr);
  }
  return first + s;
}

/** password_decode */
export function mgDecode(str: string, secret: string): string {
  const p16 = parseInt('0x' + secret, 16);
  let s = str.slice(1);
  for (let i = 3; i >= 0; i--) {
    const num = ((p16 >> (i * 8)) & 0xff) % s.length;
    const chr = s.substr(num, 1), tot = s.substr(i % s.length, 1);
    s = swapAt(swapAt(s, num, tot), i % s.length, chr);
  }
  return b64dec(s.slice(4));
}

/** mnet_sysmode ← اسم الشبكة (common.js: lte · nsa · nr5g · «no service») */
export function srtNetwork(sysmode?: string): string | undefined {
  const m = String(sysmode ?? '').toLowerCase();
  if (m === 'nr5g') return '5G';
  if (m === 'nsa') return '5G NSA';
  if (m === 'lte') return '4G';
  if (m === 'wcdma' || m === 'td-scdma') return '3G';
  return undefined;
}

/** حقول صفحة «RF Parameters» (js/rfparamters.js — ملف AUTH ٢٢ نوفمبر) */
export const SRT_RF_KEYS = ['mnet_rsrp', 'mnet_rssi', 'mnet_rsrq', 'mnet_sinr', 'mnet_snr', 'mnet_wnw_dlch', 'mnet_wnw_pci', 'mnet_wnw_band',
  'mnet_wnw_pspci', 'mnet_wnw_psband', 'mnet_endc_rsrp', 'mnet_endc_snr', 'mnet_endc_rsrq', 'mnet_wnw_cellid', 'mnet_wnw_tac', 'mnet_wnw_psdlch'];

/**
 * تحويل الأرقام الخام مثل الصفحة بالضبط (القيمة الفاضية/٠ = ما فيه قراءة):
 *  SA (nr5g): RSRP = x−157 · RSRQ = (x−1)/2−43 · SNR = (x−1)/2−23
 *  غيره (LTE/NSA):  RSRP = x−141 · RSRQ = (x−40)/2 · SNR = (2x−202)/10
 *  RSSI = x−111 · ENDC (5G في NSA): RSRP = x−157 · RSRQ = (x−1)/2−43 · SNR = (x−1)/2−23
 *  mnet_sinr تنعرض كما هي (dB).
 */
export function srtSignal(d: Record<string, any>, sysmode?: string): import('../types').Signal {
  const n = (k: string) => { const v = Number(d[k]); return d[k] === '' || d[k] == null || !Number.isFinite(v) || v === 0 ? undefined : v; };
  const r1 = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 10) / 10);
  const s = (k: string) => { const v = d[k]; return v === '' || v == null || String(v) === '0' ? undefined : String(v); };
  const mode = String(sysmode ?? '').toLowerCase();
  const sig: import('../types').Signal = { network: srtNetwork(sysmode) };
  const rawSinr = n('mnet_sinr');
  if (mode === 'nr5g') {
    const rsrp = n('mnet_rsrp'), rsrq = n('mnet_rsrq'), snr = n('mnet_snr');
    sig.nrRsrp = r1(rsrp !== undefined ? rsrp - 157 : undefined);
    sig.nrRsrq = r1(rsrq !== undefined ? (rsrq - 1) / 2 - 43 : undefined);
    sig.nrSinr = rawSinr ?? r1(snr !== undefined ? (snr - 1) / 2 - 23 : undefined);
    sig.nrBand = s('mnet_wnw_band') ? 'n' + s('mnet_wnw_band') : undefined;
    sig.nrPci = s('mnet_wnw_pci'); sig.nrArfcn = s('mnet_wnw_dlch');
    sig.cellId = s('mnet_wnw_cellid'); sig.tac = s('mnet_wnw_tac');
    return sig;
  }
  const rsrp = n('mnet_rsrp'), rsrq = n('mnet_rsrq'), snr = n('mnet_snr'), rssi = n('mnet_rssi');
  sig.rsrp = r1(rsrp !== undefined ? rsrp - 141 : undefined);
  sig.rsrq = r1(rsrq !== undefined ? (rsrq - 40) / 2 : undefined);
  sig.sinr = rawSinr ?? r1(snr !== undefined ? (snr * 2 - 202) / 10 : undefined);
  sig.rssi = r1(rssi !== undefined ? rssi - 111 : undefined);
  sig.band = s('mnet_wnw_band') ? 'B' + s('mnet_wnw_band') : undefined;
  sig.pci = s('mnet_wnw_pci'); sig.earfcn = s('mnet_wnw_dlch');
  sig.cellId = s('mnet_wnw_cellid'); sig.tac = s('mnet_wnw_tac');
  if (mode === 'nsa') {
    const er = n('mnet_endc_rsrp'), eq = n('mnet_endc_rsrq'), es = n('mnet_endc_snr');
    sig.nrRsrp = r1(er !== undefined ? er - 157 : undefined);
    sig.nrRsrq = r1(eq !== undefined ? (eq - 1) / 2 - 43 : undefined);
    sig.nrSinr = r1(es !== undefined ? (es - 1) / 2 - 23 : undefined);
    sig.nrBand = s('mnet_wnw_psband') ? 'n' + s('mnet_wnw_psband') : undefined;
    sig.nrPci = s('mnet_wnw_pspci'); sig.nrArfcn = s('mnet_wnw_psdlch');
  }
  return sig;
}

// ── قناة الواي فاي (wifiadvanced.js — SRT858M FULL ٢ ديسمبر؛ SOYEAlink نفس common.js: device_*_ap_num + قائمة wifiadvanced) ──
export interface SrtWifi { band: '2.4' | '5'; idx: number; name: string; channel: string; work: string; allowed: string[]; mode: string; bw: string }

/** عدد الشبكات من common.js (نقرأ المجموع الخام — مفاتيح زيادة ما تضر بالقراءة) */
export function srtWifiTotal(d: Record<string, any>): number {
  const n = (v: unknown) => { const x = parseInt(String(v ?? ''), 10); return Number.isFinite(x) && x > 0 ? x : 0; };
  return Math.min(8, n(d.device_2g_ap_num) + n(d.device_5g_ap_num));
}
export function srtWifiKeys(total: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < total; i++) out.push(`wifi_band_${i}`, `wifi_bandwidth_${i}`, `wifi_channel_${i}`, `wifi_80211_mode_${i}`, `wifi_channel_list_${i}`, `wifi_work_channel_${i}`, `wifi_mode_${i}`);
  return out;
}
/** نفس getWifiAdvancedInfo: أول شبكة مو «sta» لكل نطاق (5g أو 5g_ex · 2.4g)؛ قائمة 5G بدون 144 */
export function srtWifiRadios(d: Record<string, any>, total: number): SrtWifi[] {
  const out: SrtWifi[] = [];
  for (const want of ['2.4', '5'] as const) {
    for (let i = 0; i < total; i++) {
      if (String(d[`wifi_mode_${i}`] ?? '') === 'sta') continue;
      const name = String(d[`wifi_band_${i}`] ?? '');
      const ok = want === '5' ? name === '5g' || name === '5g_ex' : name === '2.4g';
      if (!ok) continue;
      let allowed = String(d[`wifi_channel_list_${i}`] ?? '').split(',').map(x => x.trim()).filter(x => /^\d+$/.test(x));
      if (want === '5') allowed = allowed.filter(x => x !== '144');
      out.push({
        band: want, idx: i, name, channel: String(d[`wifi_channel_${i}`] ?? '').trim(), work: String(d[`wifi_work_channel_${i}`] ?? '').trim(),
        allowed, mode: String(d[`wifi_80211_mode_${i}`] ?? ''), bw: String(d[`wifi_bandwidth_${i}`] ?? ''),
      });
      break;
    }
  }
  return out;
}
/** عرض القناة المسموح لـ 5G حسب القناة (changeCannel + sort5GChannel في wifiadvanced.js) — نخلي الحالي لو مسموح */
export function srtWifiWidth(r: SrtWifi, ch: string): string {
  if (r.band !== '5') return r.bw;
  const c = parseInt(ch, 10);
  let allowed: string[];
  if (c === 165 || c === 140) allowed = ['20M'];
  else if ((c === 132 || c === 136) && (r.mode === 'ax' || r.mode === 'ac')) allowed = ['20M', '40M'];
  else if (c > 128 && r.mode === 'ax') allowed = ['auto', '20M', '40M', '80M'];
  else allowed = r.mode === 'a' ? ['20M'] : r.mode === 'n' ? ['20M', '40M'] : r.mode === 'ac' ? ['auto', '20M', '40M', '80M'] : ['auto', '20M', '40M', '80M', '160M', '240M'];
  const s160 = [0, 36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128];
  const s240 = [0, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144];
  if (!s160.includes(c)) allowed = allowed.filter(w => w !== '160M');
  if (!s240.includes(c)) allowed = allowed.filter(w => w !== '240M');
  if (c === 132 || c === 136) allowed = allowed.filter(w => w !== '80M');
  if (allowed.includes(r.bw)) return r.bw;
  return ['auto', '160M', '80M', '40M', '20M'].find(w => allowed.includes(w)) ?? '20M';
}
/** جسم /action/wifi_set_advanced_params بنفس saveWifiAdvanced: الوضع والعرض كما هم + القناة */
export function srtWifiSetBody(r: SrtWifi, ch: string): Record<string, string | number> {
  return {
    wifi_advanced_index: r.name, wifi_band: String(r.idx),
    [`wifi_80211_mode_${r.idx}`]: r.mode, [`wifi_bandwidth_${r.idx}`]: srtWifiWidth(r, ch), [`wifi_channel_${r.idx}`]: ch,
  };
}

/**
 * rt_wwan_conn_info (home.js parseData): «status,وقت,mac,ip,mask,gateway,dns1,dns2,ipv6,ipv6dns1,ipv6dns2» — مفصولة بفواصل.
 * غير connected = ما فيه آي بي.
 */
export function srtWan(s: unknown): { connected: boolean; ip?: string; gateway?: string; dns: string[]; ipv6?: string } {
  const a = String(s ?? '').split(',').map(x => x.trim());
  const connected = a[0] === 'connected';
  const v = (i: number) => (connected && a[i] && a[i] !== '0.0.0.0' ? a[i] : undefined);
  return { connected, ip: v(3), gateway: v(5), dns: [v(6), v(7)].filter((x): x is string => !!x), ipv6: v(8) };
}

/** home.js showClients بنفس ترتيبه: ap_index 3 = ٥ · type eth = كيبل · wifi: ap_index 2/4 = ٥ وإلا ٢.٤ (بدون رقم ← ما نخمّن) */
export function srtKind(h: any): WifiKind | undefined {
  const i = String(h?.rt_hosts_wifi_ap_index ?? ''), t = String(h?.rt_hosts_type ?? '');
  return i === '3' ? '5' : t === 'eth' ? 'wired' : t === 'wifi' ? (i === '2' || i === '4' ? '5' : i ? '2.4' : undefined) : undefined;
}
/** router_get_hosts_info (home.js initClients/showClients): data.rt_hosts_list[] */
export function srtHosts(data: any, denyList?: string): import('../types').ConnectedDevice[] {
  const list: any[] = Array.isArray(data?.rt_hosts_list) ? data.rt_hosts_list : [];
  const deny = new Set(String(denyList ?? '').toUpperCase().split(';').map(x => x.trim()).filter(Boolean));
  return list
    .filter(h => h && String(h.rt_hosts_mac ?? '').trim())
    .map(h => {
      const mac = String(h.rt_hosts_mac).trim().toUpperCase();
      const name = String(h.rt_hosts_hostname ?? '').trim();
      const ip = String(h.rt_hosts_ip ?? '').trim();
      return { mac, ...(ip ? { ip } : {}), ...(name ? { name } : {}), ...kindOf(srtKind(h)), ...(deny.has(mac) ? { blocked: true } : {}) };
    });
}

// ── الترددات ووضع الشبكة والدمج (bandlock.js · networksetting.js · rfparamters.js — AUTH عضو ٥ ديسمبر) ──

const bnum = (t: string): number | undefined => { const m = String(t).match(/(\d+)/); const n = m ? Number(m[1]) : NaN; return n > 0 && n < 1000 ? n : undefined; };
const toks = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
/** «lte:1,3;nsa:41,78;nr5g:41,78» ← {lte:[…], nsa:[…], nr5g:[…]} بالتوكن الأصلي (ما نعرف هل «3» أو «B3» — نرجّع نفس اللي قرأناه) */
function segs(s: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const seg of String(s ?? '').split(';')) {
    const m = seg.trim().match(/^([a-z0-9]+):(.*)$/i);
    if (m) out[m[1].toLowerCase()] = toks(m[2]);
  }
  return out;
}

export interface SrtBands {
  /** القائمة اللي تعرضها الصفحة لكل تقنية حسب وضع الشبكة (فاضية = القسم مخفي في الصفحة) */
  lte: string[]; nr: string[];
  /** القسم ظاهر في الصفحة (غيره نرسل «normal» مثل savebandData) */
  show4: boolean; show5: boolean;
  type4: string; type5: string;
  lock4: string[]; lock5: string[];
}

/**
 * getnetworklistSelect + initBandList في bandlock.js:
 * 4G = قسم lte · 5G = قسم nr5g (وفي وضع nsa قسم nsa) · وضع sa يخفي 4G · «4g only/4g pref» يخفي 5G · «3g only» يخفي الاثنين.
 */
export function srtBands(d: Record<string, any>): SrtBands {
  const list = segs(d.mnet_band_lock_list), info = segs(d.mnet_band_lock_info);
  const mode = String(d.mnet_acqorder ?? '').toLowerCase();
  let lte = list.lte ?? [];
  let nr = (mode === 'nsa' ? list.nsa ?? list.nr5g : list.nr5g ?? list.nsa) ?? [];
  if (mode === 'sa' || mode === '3g only') lte = [];
  if (mode === '4g only' || mode === '4g pref' || mode === '3g only') nr = [];
  const [type4 = '', type5 = ''] = String(d.mnet_band_lock_type ?? '').split(',').map(x => x.trim().toLowerCase());
  return {
    lte, nr, show4: lte.length > 0, show5: nr.length > 0, type4, type5,
    lock4: type4 === 'lock' ? info.lte ?? [] : [],
    lock5: type5 === 'lock' ? info.nr5g ?? info.nsa ?? [] : [],
  };
}
/** الفيرموير نفسه بدون تثبيت ترددات (SRT875 8.0.16: القائمة والمثبّت فاضيين بكل الأوضاع، وما فيه bandlock.html) — مو قسم مخفي بسبب الوضع */
export const srtNoBandLock = (d: Record<string, any>): boolean =>
  !!d.mnet_acqorder && !String(d.mnet_band_lock_list ?? '').trim() && !String(d.mnet_band_lock_info ?? '').trim();
/** الموديل من نسخة الهاردوير/السوفتوير («SRT875_MB_V1.00») — SRT858 يرجع undefined (اسمه المعروف SRT858M) */
export function srtModel(...vers: unknown[]): string | undefined {
  const m = vers.map(v => String(v ?? '').match(/^SRT\d{3}[A-Z]?(?=_|$)/i)?.[0].toUpperCase()).find(Boolean);
  return m && !m.startsWith('SRT858') ? m : undefined;
}
export const srtNums = (t: string[]) => [...new Set(t.map(bnum).filter((x): x is number => !!x))].sort((a, b) => a - b);

/**
 * جسم mnet_set_band_lock_switch مثل savebandData: النوع «lock/unlock» (أو «normal» للقسم المخفي) و
 * «lte:…;nr5g:…» بنفس توكنات القائمة. want = أرقام الترددات (فاضي = فك).
 */
export function srtBandBody(b: SrtBands, want4: number[], want5: number[]): { mnet_band_lock_type: string; mnet_band_lock_info: string } {
  const pick = (list: string[], want: number[]) => list.filter(t => want.includes(bnum(t) ?? -1));
  const l = b.show4 ? pick(b.lte, want4) : [];
  const n = b.show5 ? pick(b.nr, want5) : [];
  const t4 = !b.show4 ? 'normal' : l.length ? 'lock' : 'unlock';
  const t5 = !b.show5 ? 'normal' : n.length ? 'lock' : 'unlock';
  const info = [l.length ? 'lte:' + l.join(',') : '', n.length ? 'nr5g:' + n.join(',') : ''].filter(Boolean).join(';');
  return { mnet_band_lock_type: `${t4},${t5}`, mnet_band_lock_info: info };
}

export interface SrtMode { code: string; label: string; value: string }
/** mnet_acqorder_list (networksetting.js initNetworkList) ← أكواد التطبيق ('00' تلقائي · '03' 4G · '08' SA · 'nsa') */
export function srtModes(listStr: unknown): SrtMode[] {
  const vals = toks(String(listStr ?? '')).map(v => v.toLowerCase());
  const used = new Set<string>();
  const LABEL: Record<string, string> = {
    'auto': 'تلقائي', 'sa nsa': 'تلقائي (5G SA/NSA)', '4g only': '4G فقط', '5g only': '5G فقط', 'sa': '5G SA فقط', 'nsa': '5G NSA فقط',
    '4g pref': '4G أولاً', '5g pref': '5G أولاً', '5g 4g': '5G + 4G', '3g only': '3G فقط', '2g only': '2G فقط', '3g pref': '3G أولاً', '2g pref': '2G أولاً',
  };
  return vals.map(v => {
    let code = v === 'auto' ? '00' : v === 'sa nsa' && !vals.includes('auto') ? '00' : v === '4g only' ? '03'
      : v === 'sa' ? '08' : v === '5g only' && !vals.includes('sa') ? '08' : v === 'nsa' ? 'nsa' : 'srt:' + v;
    if (used.has(code)) code = 'srt:' + v;
    used.add(code);
    return { code, label: LABEL[v] ?? v, value: v };
  });
}

/**
 * الدمج: الأساسي من rf (mnet_wnw_band — LTE إلا في SA) + 5G في NSA (mnet_wnw_psband) + mnet_get_ca_list
 * (mnet_ca_type 1 = n · غيره B · mnet_ca_bandwidth÷5 ميغا، 6 = 1.4) — مثل rfparamters.js.
 */
export function srtCarriers(rf: Record<string, any>, sysmode: unknown, caList: any): import('../types').Carrier[] {
  const mode = String(sysmode ?? '').toLowerCase();
  const sig = srtSignal(rf, mode);
  const out: import('../types').Carrier[] = [];
  const pb = bnum(String(rf.mnet_wnw_band ?? ''));
  if (pb) {
    if (mode === 'nr5g') out.push({ tech: 'NR', band: pb, role: 'PCC', arfcn: sig.nrArfcn, pci: sig.nrPci, rsrp: sig.nrRsrp, rsrq: sig.nrRsrq, sinr: sig.nrSinr });
    else out.push({ tech: 'LTE', band: pb, role: 'PCC', arfcn: sig.earfcn, pci: sig.pci, rsrp: sig.rsrp, rsrq: sig.rsrq, sinr: sig.sinr });
  }
  const nb = mode === 'nsa' ? bnum(String(rf.mnet_wnw_psband ?? '')) : undefined;
  if (nb) out.push({ tech: 'NR', band: nb, role: 'SCC', arfcn: sig.nrArfcn, pci: sig.nrPci, rsrp: sig.nrRsrp, rsrq: sig.nrRsrq, sinr: sig.nrSinr });
  const list: any[] = Array.isArray(caList) ? caList : [];
  const seen = new Set(out.map(c => c.tech + c.band));
  for (const c of list) {
    const band = bnum(String(c?.mnet_ca_band ?? ''));
    if (!band) continue;
    const tech = Number(c?.mnet_ca_type) === 1 ? 'NR' as const : 'LTE' as const;
    if (seen.has(tech + band)) { seen.delete(tech + band); continue; } // نفس الأساسي/5G اللي فوق — مرة وحدة
    const bw = Number(c?.mnet_ca_bandwidth);
    out.push({ tech, band, role: 'SCC', ...(bw > 0 ? { bandwidth: bw === 6 ? 1.4 : bw / 5 } : {}) });
  }
  return out;
}
