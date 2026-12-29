/**
 * هواوي فايبر HG8145X6-10 (STC2 / HiLinkRoll=1) — أوامر التغيير، الدفعة الأولى (٢٠ ديسمبر ٢٠٢٦).
 * كل أمر وحقوله منقولة من كود صفحة الراوتر نفسه (ملف AUTH 20 ديسمبر 07:36 على الرسيفر):
 *  • إعادة التشغيل  reset.asp        ← set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard
 *  • الأنوار         ledcfg.asp       ← set.cgi?x=InternetGatewayDevice.X_HW_SSMPPDT.Deviceinfo  (x.X_HW_LedSwitch: 0 شغّال · 1 مطفي · 2 مطفي بجدول)
 *  • اسم الواي فاي وكلمته  WlanBasic.asp ← set.cgi?c1=WLANConfigAction&w=…WifiCoverSetWlanBasic&y=<SSID>&k=<SSID>.PreSharedKey.1&c2=WLANConfigAction
 *  • تشغيل النطاق    WlanBasic.asp (wlEnbl) ← set.cgi?x=…AMP.SetWifiCoverEnable&y=<Radio>  (x.Enable · x.RadioInst · y.Enable)
 *  • القناة والعرض والقوة  WlanAdvance.asp ← set.cgi?[c1=…&]x=<SSID>.X_HW_AdvanceConf&v=<SSID>.X_HW_AttachConf&y=<SSID>&r=<Radio>[&c2=…]
 *  • حظر الأجهزة     wlanmacfilter.asp ← add.cgi / del.cgi على InternetGatewayDevice.X_HW_Security.WLANMacFilter + x.WlanMacFilterRight
 * ملف صافي بدون react-native (عليه اختبارات). الرمز x.X_HW_Token يضيفه الدرايفر.
 */
import { ctorArgs } from './parse';

/** ‏HG8245X6-8Ne (Mobily Fiber، ٢٥ ديسمبر): قارنّا صفحاته بـ HG8145X6-10 (AUTH ‏1225-1323) — نفس روابط set.cgi والخانات وترتيب stWlan/stWlanWifi */
export const isX6Model = (m: string) => /^HG8(145X6-10|245X6-8Ne)/i.test((m || '').trim());
/** صفحة الأنوار ledcfg.asp ما وصلت من HG8245X6-8Ne ← ما نفتحها له */
export const hasX6Led = (m: string) => /^HG8145X6-10|^HG8245Q$/i.test((m || '').trim());
/** الراوتر يرجّع كلمة الواي فاي نجوم (wifiPasswordMask) ← ما نقدر نقارنها بعد التغيير */
export const pskMasked = (psk?: string) => /^\*+$/.test(psk ?? '');
/** أوامر الواي فاي عندنا لمسار WifiCover بس (HiLinkRoll=1). طافي ← الصفحة ترسل رابط ثاني */
export const wifiCoverOff = (html: string) => /var\s+HiLinkRoll\s*=\s*'0'/.test(html) || /var\s+HilinkStart\s*=\s*'0'/.test(html);

export const CFG_ACTION = 'InternetGatewayDevice.X_HW_DEBUG.WLANConfigAction';
const COVER_SET = 'InternetGatewayDevice.X_HW_DEBUG.AMP.WifiCoverSetWlanBasic';
const COVER_ENABLE = 'InternetGatewayDevice.X_HW_DEBUG.AMP.SetWifiCoverEnable';
const SECURITY = 'InternetGatewayDevice.X_HW_Security';
const MACFILTER = SECURITY + '.WLANMacFilter';

export const PAGES = {
  reset: '/html/ssmp/reset/reset.asp',
  led: '/html/ssmp/ledcfg/ledcfg.asp',
  basic: '/html/amp/wlanbasic/WlanBasic.asp',
  radio: '/html/amp/common/wlan_list.asp',
  adv: '/html/amp/wlanadv/wlanadvance_api.asp',
  advForm: '/html/amp/wlanadv/WlanAdvance.asp',
  mac: '/html/bbsp/wlanmacfilter/wlanmacfilter.asp',
  token: '/html/ssmp/common/GetRandToken.asp',
};

export type Band = '2.4' | '5';
/** طلب جاهز: المسار + الحقول (بدون الرمز) */
export interface X6Req { path: string; fields: [string, string | number][] }

/** WLANConfiguration.1–4 = 2.4G · 5–8 = 5G (ath0 / ath4 في الصفحة) */
export const bandOfInst = (inst: number): Band => (inst >= 5 ? '5' : '2.4');
export const instOf = (domain: string) => parseInt(domain.match(/WLANConfiguration\.(\d+)/)?.[1] ?? '0', 10);
/** الراوتر يكتب الأسماء بايتات UTF-8 بـ \xNN (ctorArgs يفكها حرف لكل بايت) ← نرجعها نص. لو ما كانت UTF-8 صالحة نخليها كما هي */
export function fixUtf8(s: string): string {
  if (!/[\x80-\xff]/.test(s) || /[^\x00-\xff]/.test(s)) return s;
  try { return decodeURIComponent(s.replace(/[\x80-\xff]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))); } catch { return s; }
}
const num = (v?: string) => { const x = parseInt(String(v ?? ''), 10); return Number.isFinite(x) ? x : undefined; };

export function encodeBody(fields: [string, string | number][], token: string): string {
  return [...fields, ['x.X_HW_Token', token] as [string, string]].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
}

/** رمز الصفحة (حقل hwonttoken المخفي) — وإلا من GetRandToken.asp (نص 64 حرف) */
export function pageToken(html: string): string | undefined {
  const tag = html.match(/<input[^>]*id=["']hwonttoken["'][^>]*>/i)?.[0];
  const v = tag?.match(/value=["']([0-9a-zA-Z]{16,128})["']/)?.[1];
  return v;
}
export function tokenFromRand(text: string): string | undefined {
  const t = text.replace(/^﻿/, '').trim();
  return /^[0-9a-zA-Z]{16,128}$/.test(t) ? t : undefined;
}

// ───────────────────────── قراءة الواي فاي ─────────────────────────

export interface WlanRow {
  inst: number; band: Band; domain: string; ssid: string; enabled: boolean; hidden: boolean;
  beacon: string; /** وضع التشفير الحالي (يرجع كما هو مع كلمة المرور) */ enc: string; encDomainField: string;
  radio: string; psk?: string;
}

/** stWlan(domain,name,enable,ssid,wlHide,…) + stPreSharedKey(domain,psk) من WlanBasic.asp */
export function parseWlanBasic(html: string): WlanRow[] {
  const psks = new Map<number, string>();
  for (const a of ctorArgs(html, 'stPreSharedKey')) { const i = instOf(a[0] ?? ''); if (i && /PreSharedKey\.1$/.test(a[0])) psks.set(i, a[1] ?? ''); }
  const rows: WlanRow[] = [];
  for (const a of ctorArgs(html, 'stWlan')) {
    const inst = instOf(a[0] ?? '');
    if (!inst || a.length < 24 || /X_HW_AttachConf|PreSharedKey/.test(a[0])) continue;
    rows.push({
      inst, band: bandOfInst(inst), domain: a[0], ssid: fixUtf8(a[3] ?? ''), enabled: a[2] === '1', hidden: a[4] === '0',
      beacon: a[7] ?? '', enc: '', encDomainField: '', radio: a[23] ?? '', psk: psks.get(inst) === undefined ? undefined : fixUtf8(psks.get(inst)!),
    });
    const r = rows[rows.length - 1];
    // وضع التشفير الحالي: BeaconType ← حقل التشفير المقابل (WlanBasic: addParameter2)
    const encBy: Record<string, number> = { WPA: 12, '11i': 14, WPAand11i: 16, WPA3: 16, 'WPA2/WPA3': 16 };
    r.enc = a[encBy[r.beacon] ?? 16] ?? '';
  }
  // نكرر بنفس ترتيب الصفحة، وكل رقم مرة وحدة
  const seen = new Set<number>();
  return rows.filter(r => (seen.has(r.inst) ? false : (seen.add(r.inst), true)));
}

/**
 * حالة النطاق نفسه: stRadio(domain, band, Enable) من wlan_list.asp — هذي اللي يغيّرها زر Enable WLAN ويقراها.
 * stWlan.enable = الشبكة، وتبقى 1 حتى والنطاق طافي (عضو HG8245Q ٢٩ ديسمبر: انطفى وقلنا له «ما تغيّر شي»).
 */
export function parseRadios(html: string): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const a of ctorArgs(html, 'stRadio')) if (/WiFi\.Radio\.\d+$/.test(a[0] ?? '') && /^[01]$/.test(a[2] ?? '')) out.set(a[0], a[2] === '1');
  return out;
}
export const radioOf = (r: WlanRow) => r.radio || `InternetGatewayDevice.LANDevice.1.WiFi.Radio.${r.band === '5' ? 2 : 1}`;

/** الشبكات الأساسية فقط (١ و٥) — بدون الضيوف */
export const mainNets = (rows: WlanRow[]) => rows.filter(r => r.inst === 1 || r.inst === 5);

export interface AdvRow {
  inst: number; band: Band; domain: string; ssid: string; enabled: boolean; mode: string;
  channel: string; power: number; country: string; auto: boolean; width: string; possible: string[];
}
/** stWlanWifi (٣٣ معامل) في wlanadvance_api.asp: [5]=الوضع [6]=القناة [7]=القوة [8]=الدولة [9]=تلقائي [10]=العرض [22]=القنوات الممكنة */
export function parseAdvance(html: string): AdvRow[] {
  const out: AdvRow[] = [];
  for (const a of ctorArgs(html, 'stWlanWifi')) {
    const inst = instOf(a[0] ?? '');
    if (!inst || a.length < 23) continue;
    out.push({
      inst, band: bandOfInst(inst), domain: a[0], ssid: fixUtf8(a[3] ?? ''), enabled: a[2] === '1', mode: a[5] ?? '',
      channel: a[6] ?? '', power: num(a[7]) ?? 100, country: a[8] ?? '', auto: a[9] === '1', width: a[10] ?? '',
      possible: (a[22] ?? '').split(',').map(s => s.trim()).filter(Boolean),
    });
  }
  const seen = new Set<number>();
  return out.filter(r => (seen.has(r.inst) ? false : (seen.add(r.inst), true)));
}

/** القنوات الافتراضية لو الصفحة ما عطت قائمة (السعودية: 2.4 = ١–١٣ · 5 = ما تحتاج DFS) */
export const DEFAULT_CHANNELS: Record<Band, string[]> = {
  '2.4': Array.from({ length: 13 }, (_, i) => String(i + 1)),
  '5': ['36', '40', '44', '48', '149', '153', '157', '161'],
};
export const POWERS = [100, 80, 60, 40, 20];
/** أكواد X_HW_HT20 في الصفحة: 0 تلقائي ٢٠/٤٠ · 1 ٢٠ · 2 ٤٠ · 3 تلقائي ٢٠/٤٠/٨٠ · 4 تلقائي حتى ١٦٠ · 6 ٨٠ */
export const WIDTH_LABEL: Record<string, string> = {
  '0': 'تلقائي 20/40', '1': '20 ميجا', '2': '40 ميجا', '3': 'تلقائي 20/40/80', '4': 'تلقائي حتى 160', '6': '80 ميجا',
};
export const widthChoices = (band: Band, current: string): string[] => {
  const base = band === '5' ? ['0', '1', '2', '3'] : ['0', '1'];
  return base.includes(current) || !WIDTH_LABEL[current] ? base : [...base, current];
};

// ───────────────────────── الأوامر ─────────────────────────

export const rebootReq = (): X6Req => ({
  path: `/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reset/reset.asp`, fields: [],
});

/** ledcfg.asp: 0 شغّال · 1 مطفي (Forbid) · 2 مطفي بجدول (ForbidDelay) */
export const ledReq = (on: boolean): X6Req => ({
  path: `/set.cgi?x=InternetGatewayDevice.X_HW_SSMPPDT.Deviceinfo&RequestFile=html/ssmp/ledcfg/ledcfg.asp`,
  fields: [['x.X_HW_LedSwitch', on ? 0 : 1]],
});
/** حالة الأنوار من الصفحة: var EnableLedSwitch = '0' */
export function ledState(html: string): 'on' | 'off' | 'night' | undefined {
  const v = html.match(/var\s+EnableLedSwitch\s*=\s*['"](\d)['"]/)?.[1];
  return v === '0' ? 'on' : v === '1' ? 'off' : v === '2' ? 'night' : undefined;
}

const ssidTail = (inst: number) => [['c1.ActionType', 0], ['c2.ActionType', 1], ['c2.SSIDList', String(inst)]] as [string, string | number][];

/**
 * اسم الشبكة و/أو كلمتها — نفس رابط WlanBasic (فرع HiLinkRoll≠0).
 * كلمة المرور تنرسل مع نمط التشفير الحالي نفسه (ما نغيّره) — وضع PSK بس.
 */
export function wlanReq(row: WlanRow, opts: { ssid?: string; password?: string }): X6Req {
  const f: [string, string | number][] = [];
  let path = `/set.cgi?c1=${CFG_ACTION}&w=${COVER_SET}&y=${row.domain}`;
  if (opts.ssid !== undefined) f.push(['y.SSID', opts.ssid]);
  if (opts.password !== undefined) {
    path += `&k=${row.domain}.PreSharedKey.1`;
    const t = row.beacon;
    if (t === 'WPAand11i') f.push(['y.BeaconType', 'WPAand11i'], ['y.X_HW_WPAand11iAuthenticationMode', 'PSKAuthentication'], ['y.X_HW_WPAand11iEncryptionModes', row.enc]);
    else if (t === '11i') f.push(['y.BeaconType', '11i'], ['y.IEEE11iAuthenticationMode', 'PSKAuthentication'], ['y.IEEE11iEncryptionModes', row.enc]);
    else if (t === 'WPA') f.push(['y.BeaconType', 'WPA'], ['y.WPAAuthenticationMode', 'PSKAuthentication'], ['y.WPAEncryptionModes', row.enc]);
    else if (t === 'WPA3') f.push(['y.BeaconType', 'WPA3'], ['y.X_HW_WPAand11iAuthenticationMode', 'SAEAuthentication'], ['y.X_HW_WPAand11iEncryptionModes', row.enc]);
    else if (t === 'WPA2/WPA3') f.push(['y.BeaconType', 'WPA2/WPA3'], ['y.X_HW_WPAand11iAuthenticationMode', 'PSKandSAEAuthentication'], ['y.X_HW_WPAand11iEncryptionModes', row.enc]);
    else throw new Error('تشفير هالشبكة مو WPA بكلمة مرور — ما غيّرنا شي');
    f.push(['k.PreSharedKey', opts.password]);
  }
  path += `&c2=${CFG_ACTION}&RequestFile=html/amp/wlanbasic/WlanBasic.asp`;
  return { path, fields: [...f, ...ssidTail(row.inst)] };
}

/** تشغيل/إطفاء نطاق: x.Enable · x.RadioInst (١ = 2.4 · ٢ = 5) · y.Enable على Radio.N */
export function bandReq(row: WlanRow, on: boolean): X6Req {
  const radio = radioOf(row);
  const n = parseInt(radio.match(/Radio\.(\d+)/)?.[1] ?? (row.band === '5' ? '2' : '1'), 10);
  return {
    path: `/set.cgi?x=${COVER_ENABLE}&y=${radio}&RequestFile=html/amp/wlanbasic/WlanBasic.asp`,
    fields: [['x.Enable', on ? 1 : 0], ['x.RadioInst', n], ['y.Enable', on ? 1 : 0]],
  };
}

export interface AdvChange { channel?: string; auto?: boolean; width?: string; power?: number }
/** WlanAdvance: القناة (تلقائي = Channel 0 + AutoChannelEnable 1) · العرض y.X_HW_HT20 · القوة y.TransmitPower */
export function advReq(row: AdvRow, ch: AdvChange): X6Req {
  const f: [string, string | number][] = [];
  const channelChanged = ch.auto !== undefined || ch.channel !== undefined;
  if (ch.auto) f.push(['y.Channel', 0], ['y.AutoChannelEnable', 1]);
  else if (ch.channel !== undefined) f.push(['y.Channel', ch.channel], ['y.AutoChannelEnable', 0]);
  if (ch.width !== undefined) f.push(['y.X_HW_HT20', ch.width]);
  if (ch.power !== undefined) f.push(['y.TransmitPower', ch.power]);
  if (!f.length) throw new Error('ما فيه تغيير');
  const radio = `InternetGatewayDevice.LANDevice.1.WiFi.Radio.${row.band === '5' ? 2 : 1}`;
  let path = '/set.cgi?';
  if (channelChanged) path += `c1=${CFG_ACTION}&`;
  path += `x=${row.domain}.X_HW_AdvanceConf&v=${row.domain}.X_HW_AttachConf&y=${row.domain}&r=${radio}`;
  const tail: [string, string | number][] = [];
  if (channelChanged) { path += `&c2=${CFG_ACTION}`; tail.push(['c1.ActionType', 0], ['c2.ActionType', 1], ['c2.SSIDList', String(row.inst)]); }
  path += '&RequestFile=html/amp/wlanadv/WlanAdvance.asp';
  return { path, fields: [...f, ...tail] };
}

// ───────────────────────── حظر الأجهزة (قائمة سوداء) ─────────────────────────

export interface MacRule { domain: string; ssid: string; name: string; mac: string }
export interface MacState { enabled: boolean; blacklist: boolean; rules: MacRule[]; ssids: string[] }

/** wlanmacfilter.asp: var enableFilter · var Mode (٠ قائمة سوداء · ١ بيضاء) · stMacFilter(domain,SSIDName,DeviceName,MAC) */
export function parseMacFilter(html: string): MacState {
  const v = (n: string) => html.match(new RegExp(`var\\s+${n}\\s*=\\s*['"](\\d?)['"]`))?.[1];
  const rules = ctorArgs(html, 'stMacFilter')
    // HG8245Q: القاعدة بدون اسم جهاز (domain, SSIDName, MAC)
    .map(a => (validMac(a[2] ?? '') && a[3] === undefined ? [a[0], a[1], '', a[2]] : a))
    .filter(a => /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(a[3] ?? '') && /WLANMacFilter\.\d+$/i.test(a[0] ?? ''))
    .map(a => ({ domain: a[0], ssid: a[1], name: a[2] ?? '', mac: a[3].toUpperCase() }));
  const ssids = ctorArgs(html, 'stSsidBandInfo').map(a => instOf(a[0] ?? '')).filter(Boolean).map(i => `SSID-${i}`);
  return { enabled: v('enableFilter') === '1', blacklist: v('Mode') !== '1', rules, ssids };
}

/** userdetdevinfo.asp ‏OnApply: الاسم (UserDevAlias) ونوع الجهاز مثل ما هو. الشركة تخفي الخانة بـ IsDevTypeFlag='0' (HG8145X6-10 عند حسن) ← نفتحها بس لو '1' */
export const NAME_PAGE = '/html/bbsp/userdevinfo/userdetdevinfo.asp';
export const nameShown = (html: string): boolean => /var\s+IsDevTypeFlag\s*=\s*['"]?1['"]?\s*;/.test(html);
export const aliasReq = (domain: string, name: string, type: string): X6Req => ({
  path: `/set.cgi?x=${domain}&RequestFile=html/bbsp/userdevinfo/userdetdevinfo.asp`,
  fields: [['x.UserDevAlias', name], ['x.UserSpecifiedDeviceType', type]],
});
export const macEnableReq = (on: boolean): X6Req => ({
  path: `/set.cgi?x=${SECURITY}&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp`,
  fields: [['x.WlanMacFilterRight', on ? 1 : 0]],
});
export const macAddReq = (ssid: string, mac: string, name?: string): X6Req => ({
  path: `/add.cgi?x=${MACFILTER}&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp`,
  fields: [['x.SourceMACAddress', mac.toUpperCase()], ['x.SSIDName', ssid], ...(name === undefined ? [] : [['x.DeviceName', name]] as [string, string][]), ['x.Enable', 1]],
});
export const macDelReq = (domains: string[]): X6Req => ({
  path: `/del.cgi?x=${MACFILTER}&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp`,
  fields: domains.map(d => [d, ''] as [string, string]),
});

export const validMac = (m: string) => /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i.test((m || '').trim());
export const normMac = (m: string) => m.trim().replace(/-/g, ':').toUpperCase();

/** الاسم ≤ ٣٢ بايت UTF-8 وبدون مسافة أول/آخر (الصفحة تسوي ltrim) · الكلمة ٨–٦٣ حرف ظاهر */
export function checkSsid(s: string): string {
  const t = s ?? '';
  if (!t.trim()) throw new Error('اكتب اسم للشبكة');
  if (t !== t.trim()) throw new Error('الاسم ما يبدأ ولا ينتهي بمسافة');
  const bytes = encodeURIComponent(t).replace(/%[0-9A-F]{2}/g, 'x').length;
  if (bytes > 32) throw new Error('اسم الشبكة أطول من ٣٢ حرف (بالعربي أقل)');
  if (/["'\\<>&%]/.test(t)) throw new Error('الاسم فيه رموز ما يقبلها الراوتر (" \' \\ < > & %)');
  return t;
}
export function checkPassword(p: string): string {
  if (!/^[\x21-\x7e ]{8,63}$/.test(p ?? '') || p !== p.trim()) throw new Error('كلمة الواي فاي لازم ٨ إلى ٦٣ حرف إنجليزي/أرقام/رموز، بدون مسافة بالأول أو الآخر');
  if (/["'\\<>&%]/.test(p)) throw new Error('الكلمة فيها رموز ما يقبلها الراوتر (" \' \\ < > & %)');
  return p;
}
