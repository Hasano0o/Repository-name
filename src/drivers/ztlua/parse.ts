/**
 * ZTE الواجهة الجديدة «loginData» — ZXHN H188A V6 (DSL/VDSL، WE و Vodafone مصر) وعائلتها.
 * من ملف «مو مدعوم؟» عضو (٧ ديسمبر ٢٠٢٦، index.html ١٥٣KB) + فيديو صفحته (١٢ ديسمبر):
 *   GET  /?_type=loginData&_tag=login_entry  ← JSON {sess_token, loginErrMsg, lockingTime, promptMsg}
 *   GET  /?_type=loginData&_tag=login_token  ← XML (النص داخله = رمز)
 *   POST /?_type=loginData&_tag=login_entry  form: Password=sha256(الكلمة+الرمز) · Username · _sessionTOKEN · action=login
 *        ← JSON {sess_token, login_need_refresh (نجاح = الصفحة تعيد التحميل), loginErrMsg, lockingTime}
 *   الصفحات بعد الدخول: /?_type=menuView&_tag=<MenuPage>&Menu3Location=0 — وكل صفحة فيها <address><span>رابط بياناتها</span>
 *   (menuData — XML بـ Instance/ParaName/ParaValue). الحفظ POST فيه IF_ACTION + رأس Check=sha256(الجسم) — ما نرسله.
 * بدون react-native — ينختبر في node.
 */
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';

/** صفحة دخول ZTE «loginData» */
export function isZtLuaLogin(t: string): boolean {
  return /_type=loginData&_tag=login_entry/.test(t) && /Frm_Username/.test(t);
}

/** يفك &#90;&#88; … */
function decodeEntities(s: string): string {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
}

/** الموديل من <title> (ZXHN H188A V6.0) */
export function ztLuaModel(t: string): string | null {
  const m = t.match(/<title>\s*([^<]{2,80}?)\s*<\/title>/i);
  if (!m) return null;
  const v = decodeEntities(m[1]).trim().replace(/\s+/g, ' ');
  return /^[A-Z0-9][\w .-]{2,40}$/i.test(v) ? v : null;
}

/** نص رد login_token (XML) — مثل $(xml).text() */
export function ztLuaTokenText(xml: string): string {
  return decodeEntities(xml.replace(/<\?xml[^>]*\?>/g, '').replace(/<[^>]+>/g, '')).trim();
}

export function ztLuaPassword(pwd: string, token: string): string {
  return bytesToHex(sha256(utf8ToBytes(pwd + token)));
}

export function ztLuaBody(user: string, pwd: string, token: string, sess: string): string {
  const f: [string, string][] = [
    ['Password', ztLuaPassword(pwd, token)], ['Username', user], ['_sessionTOKEN', sess], ['action', 'login'],
  ];
  return f.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

export interface ZtLuaLoginReply { sess?: string; ok: boolean; err?: string; lockSec?: number }
/** رد login_entry (GET أو POST) */
export function ztLuaReply(text: string): ZtLuaLoginReply {
  let j: any = null;
  try { j = JSON.parse(text); } catch { return { ok: false }; }
  const lock = Number(j?.lockingTime);
  const err = [j?.loginErrMsg, j?.promptMsg].map(x => (typeof x === 'string' ? x.trim() : '')).filter(Boolean).join(' · ');
  return {
    sess: typeof j?.sess_token === 'string' ? j.sess_token : undefined,
    ok: j?.login_need_refresh === true || j?.login_need_refresh === 1 || j?.login_need_refresh === '1',
    err: err || undefined,
    lockSec: Number.isFinite(lock) && lock > 0 ? lock : undefined,
  };
}

/**
 * حالة الصفحة: «/» نفسها فيها كود الدخول والرئيسية مع بعض، والفرق في `var NowStatus = "\x73…"` (مرمّز hex):
 * showloginPage = مو داخل · showCommonPage = داخل (ملف FULL ١٢ ديسمبر — كنا نحكم بوجود فورم الدخول فدايماً «الجلسة انتهت»).
 */
export function ztLuaNowStatus(html: string): string | null {
  const m = html.match(/var\s+NowStatus\s*=\s*["']([^"']{1,120})["']/);
  if (!m) return null;
  return m[1].replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}
export function ztLuaLoggedIn(html: string): boolean {
  const st = ztLuaNowStatus(html);
  if (st) return st !== 'showloginPage';
  return !isZtLuaLogin(html);
}

/** يجمع الكوكيز من set-cookie (ممكن تكون مدموجة بفاصلة) فوق الموجود */
export function ztLuaMergeCookies(jar: Record<string, string>, setCookie: string): Record<string, string> {
  const out = { ...jar };
  for (const m of setCookie.matchAll(/(?:^|,)\s*([A-Za-z0-9_.-]+)=([^;,]*)/g)) {
    const k = m[1];
    if (/^(path|domain|expires|max-age|samesite|secure|httponly)$/i.test(k)) continue;
    if (m[2] === '' || /^deleted$/i.test(m[2])) delete out[k]; else out[k] = m[2];
  }
  return out;
}
export const ztLuaCookieHeader = (jar: Record<string, string>) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');

/** أوراق شجرة القائمة (`var menuTreeJSON = [...]` — بعد الدخول فيها children) ← أسماء صفحات menuView */
export function ztLuaTreePages(html: string): string[] {
  const m = html.match(/var\s+menuTreeJSON\s*=\s*(\[[\s\S]*?\]);\s*\n/);
  if (!m) return [];
  let tree: any;
  try { tree = JSON.parse(m[1]); } catch { return []; }
  const out: string[] = [];
  const walk = (a: any[]) => {
    for (const n of a ?? []) {
      if (!n || typeof n.id !== 'string') continue;
      if (Array.isArray(n.children) && n.children.length) walk(n.children);
      else if (/^[\w.-]{2,60}$/.test(n.id)) out.push(n.id);
    }
  };
  walk(Array.isArray(tree) ? tree : []);
  return [...new Set(out)];
}

/** أسماء الصفحات من القائمة بعد الدخول (شجرة menuTreeJSON + MenuPage="…") */
export function ztLuaMenuPages(html: string): string[] {
  const out = new Set<string>(ztLuaTreePages(html));
  for (const m of html.matchAll(/MenuPage\s*=\s*["']([\w.-]{2,60})["']/g)) out.add(m[1]);
  for (const m of html.matchAll(/_type=menuView&(?:amp;)?_tag=([\w.-]{2,60})/g)) out.add(m[1]);
  return [...out];
}

/** روابط البيانات داخل صفحة (<address><span>/?_type=menuData&_tag=…</span>) */
export function ztLuaDataUrls(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<address[^>]*>\s*<span[^>]*>\s*([^<\s]{3,200})\s*<\/span>/gi)) {
    const u = decodeEntities(m[1]).replace(/&amp;/g, '&');
    if (/^\/\?_type=/.test(u)) out.add(u);
  }
  return [...out];
}

/** مسار خطر (ما نفتحه حتى بـ GET) */
export const ZL_DANGER = /logout|logoff|restart|reboot|reset|factory|upgrade|IF_ACTION|restore|switchlang|modeswitch|devrestart|backup/i;

// ───────── المرحلة ٢ (FULL ١٢ ديسمبر ٤:١٧ م، فودافون مصر — VDSL2 35b) — قراءة بس ─────────

/** menuData XML ← { OBJ_xxx_ID: [{اسم: قيمة}…] } — أسماء بعض الكائنات تجي ببادئة «OBJ_…_ID.» ونشيلها */
export function ztLuaObjs(xml: string): Record<string, Record<string, string>[]> {
  const out: Record<string, Record<string, string>[]> = {};
  for (const ob of xml.matchAll(/<(OBJ_\w+?_ID)>([\s\S]*?)<\/\1>/g)) {
    const list: Record<string, string>[] = [];
    for (const ins of ob[2].matchAll(/<Instance>([\s\S]*?)<\/Instance>/g)) {
      const rec: Record<string, string> = {};
      for (const p of ins[1].matchAll(/<ParaName>([^<]*)<\/ParaName>\s*<ParaValue>([^<]*)<\/ParaValue>/g)) {
        rec[p[1].replace(/^OBJ_\w+?_ID\./, '')] = decodeEntities(p[2]);
      }
      list.push(rec);
    }
    out[ob[1]] = list;
  }
  return out;
}

/** رد menuData فيه خطأ جلسة (SessionTimeout) */
export const ztLuaExpired = (t: string) => /SessionTimeout|IF_ERRORSTR>\s*SessionTimeout/i.test(t);

export interface DslLine {
  status: string; up: boolean;
  /** VDSL2 · ADSL2+ … */
  type?: string; profile?: string; encap?: string;
  /** kbps */
  downRate?: number; upRate?: number; downMax?: number; upMax?: number;
  /** dB / dBm (القيمة الخام ÷١٠ — نفس صفحة الراوتر) */
  downMargin?: number; upMargin?: number; downAtt?: number; upAtt?: number; downPower?: number; upPower?: number;
  crcDown?: number; crcUp?: number; fecDown?: number; fecUp?: number;
  /** ثواني من آخر مزامنة (Showtime_start) */
  syncSecs?: number; retrains?: number;
}

const num = (v: string | undefined) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : undefined; };
const tenth = (v: string | undefined) => { const n = num(v); return n == null ? undefined : Math.round(n) / 10; };

/** dsl_interface_status_lua.lua ← حالة الخط */
export function ztLuaDsl(xml: string): DslLine | null {
  const r = ztLuaObjs(xml).OBJ_DSLINTERFACE_ID?.[0];
  if (!r || !r.Status) return null;
  return {
    status: r.Status, up: /^up$/i.test(r.Status),
    type: r.Module_type || undefined, profile: r.CurrentProfile || undefined, encap: r.tLinkEncapsulationUsed || undefined,
    downRate: num(r.Downstream_current_rate), upRate: num(r.Upstream_current_rate),
    downMax: num(r.Downstream_max_rate), upMax: num(r.Upstream_max_rate),
    downMargin: tenth(r.Downstream_noise_margin), upMargin: tenth(r.Upstream_noise_margin),
    downAtt: tenth(r.Downstream_attenuation), upAtt: tenth(r.Upstream_attenuation),
    downPower: tenth(r.Downstream_power), upPower: tenth(r.Upstream_power),
    crcDown: num(r.DownCrc_errors), crcUp: num(r.UpCrc_errors),
    fecDown: num(r.Fec_errors), fecUp: num(r.Atuc_fec_errors),
    syncSecs: num(r.Showtime_start), retrains: num(r.Link_retrain),
  };
}

/** حكم الخط من هامش الضوضاء والتوهين (أرقام DSL المعروفة) */
export function dslVerdict(l: DslLine): { level: 'good' | 'ok' | 'poor' | 'down'; text: string } {
  if (!l.up) return { level: 'down', text: 'الخط مفصول — ما فيه مزامنة مع السنترال' };
  const m = l.downMargin;
  if (m != null && m < 6) return { level: 'poor', text: 'هامش الضوضاء قليل — الخط يفصل ويرجع. شيك التوصيلات والفلتر (السبليتر)' };
  if (l.downAtt != null && l.downAtt > 45) return { level: 'poor', text: 'التوهين عالي — السنترال بعيد أو السلك طويل/تالف' };
  if (m != null && m < 10) return { level: 'ok', text: 'الخط مقبول — الهامش على الحد' };
  return { level: 'good', text: 'الخط ممتاز وثابت' };
}

/** الأجهزة: dhcp4s_dhcphostinfo_m (اسم/آي بي/ماك/المنفذ) + accessdev_ssiddev (RSSI لأجهزة الواي فاي) */
export function ztLuaDevices(hostXml: string, ssidXml = ''): { mac: string; ip?: string; name?: string; port?: string; rssi?: number }[] {
  const wifi = new Map<string, number>();
  for (const w of ztLuaObjs(ssidXml).OBJ_WLANAD_ID ?? []) {
    const r = num(w.RSSI);
    if (w.ADMACAddress && r != null) wifi.set(w.ADMACAddress.toLowerCase(), r);
  }
  const out: { mac: string; ip?: string; name?: string; port?: string; rssi?: number }[] = [];
  const seen = new Set<string>();
  for (const h of ztLuaObjs(hostXml).OBJ_DHCPHOSTINFO_ID ?? []) {
    const mac = (h.MACAddr || '').toLowerCase();
    if (!mac || seen.has(mac)) continue;
    seen.add(mac);
    out.push({ mac, ip: h.IPAddr || undefined, name: h.HostName || undefined, port: h.PhyPortName || undefined, rssi: wifi.get(mac) });
  }
  return out;
}

export interface ZtLuaRadio { band: '2.4' | '5'; standard: string; channel?: number; auto: boolean; width?: string }
/** wlan_basicadconf_lua ← إعداد كل نطاق */
export function ztLuaRadios(xml: string): ZtLuaRadio[] {
  return (ztLuaObjs(xml).OBJ_WLANSETTING_ID ?? []).map(r => ({
    band: /^5/.test(r.Band || '') ? '5' as const : '2.4' as const,
    standard: (r.Standard || '').toLowerCase(), channel: num(r.Channel),
    auto: r.AutoChannelEnabled === '1', width: r.BandWidth || undefined,
  }));
}

/**
 * تنبيهات الواي فاي من الإعداد: راوتر العضو كان 2.4 على «b» بس (أقصى 11 ميقا) و5 على «a» بس (54) —
 * الأجهزة متصلة 11b/11a فعلاً (accessdev_ssiddev). التغيير من صفحة الراوتر (الحفظ فيه Check + تشفير — ما نرسله).
 */
export function ztLuaWifiWarnings(radios: ZtLuaRadio[]): string[] {
  const out: string[] = [];
  for (const r of radios) {
    const s = r.standard.replace(/[^a-z,]/g, '');
    if (r.band === '2.4' && s && !/n|ax/.test(s)) out.push(`واي فاي 2.4GHz على وضع 802.11${s} بس — أقصى سرعة ${/g/.test(s) ? 54 : 11} ميقا. خله b/g/n من صفحة الراوتر`);
    if (r.band === '5' && s && !/n|ac|ax/.test(s)) out.push('واي فاي 5GHz على وضع 802.11a بس — أقصى سرعة 54 ميقا. خله a/n/ac من صفحة الراوتر');
  }
  return out;
}

export const ZL_DSL = '/?_type=menuData&_tag=dsl_interface_status_lua.lua';
export const ZL_HOSTS = '/?_type=menuData&_tag=dhcp4s_dhcphostinfo_m.lua';
export const ZL_SSIDDEV = '/?_type=menuData&_tag=accessdev_ssiddev_lua.lua';
export const ZL_WLAN = '/?_type=menuData&_tag=wlan_basicadconf_lua.lua';

/**
 * الراوتر ما يعطي menuData إلا لو صفحتها (menuView) انفتحت قبلها بنفس الجلسة — غيره SessionTimeout حتى بعد دخول جديد بلحظة
 * (ملفات H288A ١٦–١٩ ديسمبر: «حالة الخط: ما فيه رد»، ونفس الرابط رد في الجمع لأن صفحته انطلبت قبله).
 */
export const ZL_VIEW: Record<string, string> = {
  [ZL_DSL]: 'dslWanStatus', [ZL_HOSTS]: 'lanMgrIpv4', [ZL_SSIDDEV]: 'localNetStatus', [ZL_WLAN]: 'wlanBasic',
};
export const ztLuaView = (tag: string) => `/?_type=menuView&_tag=${tag}&Menu3Location=0`;

// ───────── قناة الواي فاي (H288A — كود wlanBasic و dataPost من ملف ١٩ ديسمبر) ─────────

/** رمز الحفظ: آخر `_sessionTmpToken = "\x31…"` في الصفحة */
export function ztLuaPageToken(html: string): string | null {
  const all = [...html.matchAll(/_sessionTmpToken\s*=\s*"((?:\\x[0-9a-fA-F]{2}|[\w-]){4,400})"/g)];
  if (!all.length) return null;
  return all[all.length - 1][1].replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/** الحفظ برأس Check = sha256(الجسم) مباشرة. فيرمويرات ثانية تشفّره (postCheckData) — ما نكتب عليها */
export function ztLuaPlainCheck(home: string): boolean {
  return /selfHeader\["Check"\]\s*=\s*sha256\(\s*PostDataTmp\s*\)/.test(home) && !/postCheckData/.test(home);
}

/** خانات نموذج «WLAN Global Configuration» بترتيب الصفحة (InitialPostData: كل input/select ما عليه PostIgnore). null = شكل ما نعرفه */
export function ztLuaWlanFields(html: string): string[] | null {
  const at = html.search(/<div[^>]*id="template_WlanBasicAdConf"/);
  if (at < 0) return null;
  const end = html.indexOf('buttongroup', at);
  if (end < 0) return null;
  const out: string[] = [];
  for (const m of html.slice(at, end).matchAll(/<(input|select)\b[^>]*>/gi)) {
    const t = m[0];
    const id = t.match(/\bid="([^"]+)"/)?.[1];
    if (!id || /\bclass="[^"]*\bPostIgnore\b/.test(t)) continue;
    // راديو/مربع/تشفير: قيمتها مو مباشرة من الـXML — ما نخمّن
    if (/\bencode=/.test(t) || (m[1].toLowerCase() === 'input' && !/type="(hidden|text)"/i.test(t))) return null;
    out.push(id);
  }
  return out.length ? out : null;
}

/** ParaChangeByStandard في الصفحة: [BasicDataRates, OpDataRates, 11nMode, GreenField] */
const R_B = '1,2,5.5,11', R_BG = '1,2,5.5,11,6,9,12,18,24,36,48,54', R_G = '1,2,5.5,11,6,9,12,18,24', R_A = '6,9,12,18,24,36,48,54';
const BY_STD: Record<string, [string, string, string, string]> = {
  b: ['1,2', R_B, '0', '0'], g: [R_G, R_BG, '0', '0'], 'b,g': [R_B, R_BG, '0', '0'], '2.4n': [R_B, R_BG, '1', '1'], '5n': [R_A, R_A, '1', '1'],
  'g,n': [R_G, R_BG, '1', '0'], 'b,g,n': [R_B, R_BG, '1', '0'], a: [R_A, R_A, '0', '0'], 'a,n': [R_A, R_A, '1', '0'], 'a,n,ac': [R_A, R_A, '1', '0'],
};

const wlanInst = (xml: string, band: '2.4' | '5') => (ztLuaObjs(xml).OBJ_WLANSETTING_ID ?? []).find(r => r.Band === `${band}GHz`);

/** القنوات المسموحة للبلد والنطاق والعرض الحالي (g_fulfilChannelOption) */
export function ztLuaChannels(xml: string, band: '2.4' | '5'): string[] {
  const r = wlanInst(xml, band);
  if (!r) return [];
  const width = /n/.test(r.Standard ?? '') ? r.BandWidth : '20MHz';
  const c = (ztLuaObjs(xml).OBJ_CHANNEL_ID ?? []).find(x => x.Band === r.Band && x.CountryCode === r.CountryCode && x.BandWidth === width);
  return (c?.ChannelList ?? '').split(',').map(x => x.trim()).filter(x => /^\d{1,3}$/.test(x));
}

/**
 * جسم الحفظ لتغيير القناة بس ('0' = تلقائي) — نفس الصفحة: hiddenValueChangeByCustom ثم InitialPostData.
 * null = فيه خانة أو وضع ما نعرف قيمته ← ما نرسل شي.
 */
export function ztLuaChannelBody(xml: string, fields: string[], band: '2.4' | '5', channel: string, token: string): string | null {
  const cur = wlanInst(xml, band);
  if (!cur || !token) return null;
  const auto = channel === '0';
  if (!auto && !ztLuaChannels(xml, band).includes(channel)) return null;
  const v: Record<string, string> = { ...cur };
  const rates = BY_STD[cur.Standard === 'n' ? (band === '5' ? '5n' : '2.4n') : cur.Standard];
  if (!rates) return null;
  [v.BasicDataRates, v.OpDataRates, v['11nMode'], v.GreenField] = rates;
  v.AutoChannelEnabled = auto ? '1' : '0';
  v.Channel = auto ? 'NULL' : channel;
  const hasN = /n/.test(cur.Standard);
  const side = hasN && band === '2.4' && !auto && (cur.BandWidth === '40MHz' || cur.BandWidth === 'Auto');
  if (side) {
    // g_fulfilSideBandOption: الأطراف لها جهة وحدة، والوسط يبقى على اختياره
    const n = Number(channel), us = cur.CountryCode === 'CAI' || cur.CountryCode === 'USI';
    if (n <= 4) v.SideBand = 'AboveControlChannel';
    else if (n >= (us ? 8 : 10)) v.SideBand = 'BelowControlChannel';
  }
  const skip = new Set([...(side ? [] : ['SideBand']), ...(hasN ? [] : ['BandWidth'])]);
  const need = ['_InstID', 'AutoChannelEnabled', 'Band', 'Channel', 'SideBand', 'Standard', 'BandWidth'];
  if (need.some(k => !fields.includes(k))) return null;
  const out = ['IF_ACTION=Apply'];
  for (const k of fields) {
    if (skip.has(k)) continue;
    if (v[k] === undefined) return null;
    out.push(`${k}=${encodeURIComponent(v[k])}`);
  }
  return `${out.join('&')}&_sessionTOKEN=${token}`;
}

export const ztLuaCheck = (body: string) => bytesToHex(sha256(utf8ToBytes(body)));

/** نتيجة الحفظ (IF_ERRORSTR) */
export function ztLuaSaved(xml: string): { ok: boolean; err: string } {
  const s = decodeEntities(xml.match(/<IF_ERRORSTR>([^<]*)<\/IF_ERRORSTR>/)?.[1] ?? '').trim();
  return { ok: s === 'SUCC', err: s };
}
