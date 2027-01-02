/**
 * زين SRT858M — باقي صفحات الراوتر الأصلية (٢٦ ديسمبر، ملف AUTH 1206-0057): shortmessage · statistics · profilemanagement ·
 * wlansettings · guestwifi · wlanmacfilter · dmzsettings · antenna · diagnosis · wifiadvanced (وقت النوم) · home (السرعة).
 * الأوامر والحقول حرفياً من كود الصفحة. ملف صافي — tests/srtDriver.test.ts.
 */
import type { ApnProfile, RouterPingResult, SmsMessage, Traffic, Usage } from '../types';
import { noChange } from '../noChange';

type D = Record<string, any>;
const s = (v: unknown) => String(v ?? '');
const n = (v: unknown) => { const x = Number(v); return v !== '' && v != null && Number.isFinite(x) && x >= 0 ? x : undefined; };

// ── الرسائل (smsbox: 0 مسودة · 1 وارد · 2 صادر · 3 شريحة) ──
const p2 = (x: number) => String(x).padStart(2, '0');
export function srtSmsDate(sec: unknown): string {
  const t = n(sec);
  if (!t) return '';
  const d = new Date(t * 1000);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}
export function srtSms(list: any, box: 1 | 2): SmsMessage[] {
  return (Array.isArray(list) ? list : []).filter(m => m && m.index !== undefined).map(m => ({
    index: `${box}:${m.index}`, phone: s(m.phone), content: s(m.content), date: srtSmsDate(m.datetime), unread: box === 1 && Number(m.isread) === 0,
  }));
}
export function srtSmsRef(index: string): { box: number; index: number } | null {
  const m = index.match(/^([0-3]):(\d+)$/);
  return m ? { box: Number(m[1]), index: Number(m[2]) } : null;
}
/** codetype: 0 = UCS2 (عربي وأي حرف مو ASCII) · 1 = 7bit */
export function srtSmsBody(phone: string, text: string) {
  const to = phone.replace(/[\s-]/g, ''), content = text.trim();
  if (!/^\+?\d{3,20}$/.test(to)) throw noChange('رقم المستلم مو صحيح — ما انرسل شي.');
  if (!content) throw noChange('اكتب نص الرسالة — ما انرسل شي.');
  return { recipients: to, content, codetype: /^[\x20-\x5f\x61-\x7e\r\n]*$/.test(content) ? 1 : 0, index: 0 };
}

// ── الاستهلاك والسرعة ──
export const SRT_USAGE_KEYS = ['ntp_current_time', 'statistics_data_used', ...Array.from({ length: 31 }, (_, i) => `statistics_days_ago_${i}`)];
/** getStatisticsMonthDay: مجموع أيام الشهر لين اليوم — الراوتر يعطي المجموع بس (بدون تفصيل تحميل/رفع) */
export function srtUsage(d: D): Usage | null {
  const day = Number(s(d.ntp_current_time).split(' ')[0].split('-')[2]);
  if (!(day >= 1 && day <= 31) || n(d.statistics_days_ago_0) === undefined) return null;
  let sum = 0;
  for (let i = 0; i < day; i++) sum += n(d[`statistics_days_ago_${i}`]) ?? 0;
  return { downloadBytes: sum, uploadBytes: 0 };
}
export const SRT_TRAFFIC_KEYS = ['statistics_tx_bytes_rate', 'statistics_rx_bytes_rate', 'device_uptime', 'rt_internet_mode', 'rt_wwan_conn_info', 'rt_eth_conn_info'];
export function srtTraffic(d: D): Traffic | null {
  const down = n(d.statistics_rx_bytes_rate), up = n(d.statistics_tx_bytes_rate);
  if (down === undefined && up === undefined) return null;
  const c = s(s(d.rt_internet_mode) === 'ethernet' ? d.rt_eth_conn_info : d.rt_wwan_conn_info).split(',');
  const secs = c[0] === 'connected' ? (n(d.device_uptime) ?? NaN) - Number(c[1]) : NaN;
  return { downBytesPerSec: down ?? 0, upBytesPerSec: up ?? 0, connectedSecs: secs > 0 ? Math.round(secs) : 0 };
}
export function srtUptime(v: unknown): string | undefined {
  const t = n(v);
  if (!t) return undefined;
  const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60);
  return [d ? `${d} يوم` : '', h ? `${h} س` : '', `${m} د`].filter(Boolean).join(' ');
}

// ── APN: dialup_profile_<i> = «الاسم,apn,المستخدم,الكلمة,none|pap|chap|pap_chap,ipv4|ipv6|ipv4v6,preset|auto|manual» ──
export const SRT_APN_MAX = 45;
export const SRT_APN_KEYS = ['dialup_profile_default', ...Array.from({ length: SRT_APN_MAX }, (_, i) => `dialup_profile_${i + 1}`)];
const AUTH: Record<string, string> = { none: '0', pap: '1', chap: '2', pap_chap: '3' };
const unesc = (x = '') => x.replace(/&#39;/g, ',').replace(/&amp;/g, '&');
export function srtApns(d: D): ApnProfile[] {
  const out: ApnProfile[] = [];
  for (let i = 1; i <= SRT_APN_MAX; i++) {
    const f = s(d[`dialup_profile_${i}`]).split(',');
    if (f.length < 6) continue;
    out.push({
      index: String(i), name: unesc(f[0]), apn: unesc(f[1]), username: unesc(f[2]), authMode: AUTH[f[4]] ?? '0', ipType: f[5],
      current: Number(d.dialup_profile_default) === i, readOnly: /^(preset|auto)$/.test(f[6] ?? ''),
    });
  }
  return out;
}
/** «تطبيق» في الصفحة على ملف بدون تعديل = يصير هو النشط (نفس حقوله + manual) */
export function srtApnSelect(d: D, index: string): { index: string; dialup_profile: string } | null {
  const f = s(d[`dialup_profile_${index}`]).split(',');
  return f.length < 6 ? null : { index, dialup_profile: [...f.slice(0, 6), 'manual'].join(',') };
}
const APN_BAD = /[^ !#$()*\-\/.0-9=@A-Z\[\]^_`a-z{}|~]/;
export function srtApnBody(d: D, p: { index: string; name: string; apn: string; username?: string; password?: string; authMode?: string }): { path: string; body: D; name: string } {
  const list = srtApns(d), cur = list.find(x => x.index === p.index);
  const f = s(d[`dialup_profile_${p.index}`]).split(',');
  if (!cur) throw noChange('ما لقينا ملف الاتصال هذا في الراوتر — ما غيّرنا شي.');
  const apn = p.apn.trim(), user = (p.username ?? '').trim();
  if (!apn || apn.length > 31 || APN_BAD.test(apn) || apn.includes(' ')) throw noChange('اسم APN فيه حرف ما يقبله الراوتر أو أطول من ٣١ حرف — ما غيّرنا شي.');
  if (APN_BAD.test(user) || user.length > 31) throw noChange('اسم المستخدم فيه حرف ما يقبله الراوتر — ما غيّرنا شي.');
  if (p.password && (APN_BAD.test(p.password) || p.password[0] === ' ' || p.password.length > 31)) throw noChange('كلمة APN فيها حرف ما يقبله الراوتر — ما غيّرنا شي.');
  const pass = p.password || (user && user === cur.username ? f[3] : '');
  const auth = Object.keys(AUTH).find(k => AUTH[k] === p.authMode) ?? f[4];
  if (!cur.readOnly) { // الصفحة ما تغيّر اسم ملف موجود
    return { path: '/action/dialup_set_profile', body: { index: p.index, dialup_profile: [f[0], apn, user, pass, auth, f[5], 'manual'].join(',') }, name: cur.name };
  }
  // ملف الشركة نفسه الصفحة ما تعدّله — نضيف ملف جديد
  if (list.length >= SRT_APN_MAX) throw noChange('ملفات الاتصال في الراوتر ممتلئة — احذف واحد من صفحته أول. ما غيّرنا شي.');
  let name = p.name.trim().slice(0, 28);
  if (!name || APN_BAD.test(name) || name === cur.name) name = apn.slice(0, 28);
  for (let i = 2, b = name; list.some(x => x.name === name); i++) name = `${b}-${i}`;
  return { path: '/action/dialup_add_profile', body: { dialup_profile: [name, apn, user, pass, auth, f[5], 'manual'].join(',') }, name };
}

// ── الواي فاي ──
export interface SrtNet { i: number; band: '2.4' | '5'; guest: boolean; on: boolean; ssid: string; security: string; psk: string; hidden: string; max: string }
export const SRT_NET_KEYS = (total: number) => {
  const k = ['wifi_bandsteer_enable_state', 'wifi_ezmesh_enable_state', 'wifi_nfc_enable_state', 'wifi_nfc_choose_wifi_index'];
  for (let i = 0; i < total; i++) k.push(`wifi_state_${i}`, `wifi_ssid_${i}`, `wifi_security_${i}`, `xmg_wifi_psk_${i}`, `wifi_broadcast_ssid_${i}`, `wifi_freq_${i}`, `wifi_mode_${i}`, `wifi_guest_flag_${i}`, `wifi_max_client_${i}`);
  return k;
};
export function srtNets(d: D, total: number): SrtNet[] {
  const out: SrtNet[] = [];
  for (let i = 0; i < total; i++) {
    const fr = s(d[`wifi_freq_${i}`]);
    const band = fr === '2.4g' ? '2.4' as const : fr === '5g' || fr === '5g_ex' ? '5' as const : null;
    if (!band || d[`wifi_mode_${i}`] === 'sta') continue;
    out.push({ i, band, guest: d[`wifi_guest_flag_${i}`] === 'true', on: d[`wifi_state_${i}`] === 'ap_enable', ssid: s(d[`wifi_ssid_${i}`]),
      security: s(d[`wifi_security_${i}`]), psk: s(d[`wifi_psk_${i}`]), hidden: s(d[`wifi_broadcast_ssid_${i}`]), max: s(d[`wifi_max_client_${i}`]) });
  }
  return out;
}
export const srtOpen = (x: SrtNet) => ['open', 'shared', 'wpa3_owe'].includes(x.security);
export const srtSteer = (d: D) => d.wifi_bandsteer_enable_state === 'bandsteer_enable';
/** الشبكات اللي تعرضها صفحته: الدمج بين النطاقين شغّال ← 2.4 بس (تنطبق على الثنتين) */
export const srtMain = (d: D, l: SrtNet[]) => (['2.4', '5'] as const).map(b => l.find(x => !x.guest && x.band === b))
  .filter((x): x is SrtNet => !!x && !(srtSteer(d) && x.band === '5'));
const WIFI_BAD = /[^ !#$()*?<>+'.&%\-\/0-9=@A-Z\[\]^_a-z{}|~]/;
/** نفس quickguide.js: أكثر من شبكة في نفس الأمر — اسم وكلمة بس */
export function srtNamesBody(d: D, l: SrtNet[], names: { index: string; name: string }[], password?: string): Record<string, string> {
  const main = srtMain(d, l), body: Record<string, string> = {};
  if (password !== undefined && (password.length < 8 || password.length > 63 || password[0] === ' ' || WIFI_BAD.test(password))) {
    throw noChange('كلمة الواي فاي لازم تكون من ٨ إلى ٦٣ حرف إنجليزي أو رقم أو رمز — ما غيّرنا شي.');
  }
  for (const x of names) {
    const net = main.find(m => String(m.i) === x.index), v = x.name.trim();
    if (!net) throw noChange('ما لقينا هالشبكة في الراوتر — ما غيّرنا شي.');
    if (!v || v.length > 32 || WIFI_BAD.test(v)) throw noChange('اسم الشبكة لازم يكون إنجليزي من ١ إلى ٣٢ حرف — الراوتر ما يقبل العربي. ما غيّرنا شي.');
    if (l.some(g => g.guest && g.ssid === v)) throw noChange('الاسم نفسه مستخدم لشبكة الضيوف — اختر اسم ثاني. ما غيّرنا شي.');
    body[`wifi_ssid_${net.i}`] = v;
  }
  if (password) {
    if (l.some(g => g.guest && g.psk === password)) throw noChange('الكلمة نفسها مستخدمة لشبكة الضيوف — اختر كلمة ثانية. ما غيّرنا شي.');
    const sec = main.filter(m => !srtOpen(m));
    if (!sec.length) throw noChange('شبكتك مفتوحة بدون حماية — فعّل الحماية من صفحة الراوتر أول. ما غيّرنا شي.');
    for (const m of sec) body[`wifi_psk_${m.i}`] = password;
  }
  return body;
}
/** saveWlanAdvanceInfo: كل حقول الشبكة كما هي + الحالة الجديدة */
export function srtStateBody(x: SrtNet, on: boolean): Record<string, string> {
  if (!x.ssid || !x.security || (!srtOpen(x) && !x.psk)) throw noChange('ما قدرنا نقرأ إعدادات الشبكة كاملة من الراوتر — ما غيّرنا شي.');
  return {
    [`wifi_state_${x.i}`]: on ? 'ap_enable' : 'ap_disable', [`wifi_ssid_${x.i}`]: x.ssid, [`wifi_security_${x.i}`]: x.security, [`wifi_psk_${x.i}`]: x.psk,
    ...(x.guest ? {} : { [`wifi_broadcast_ssid_${x.i}`]: x.hidden, [`wifi_max_client_${x.i}`]: x.max }),
  };
}

// ── حظر الأجهزة (واي فاي): wifi_set_macfilter_params ──
export const SRT_MAC_KEYS = ['wifi_macfilter_mode', 'wifi_macfilter_deny_list', 'wifi_macfilter_max_num'];
export const srtDeny = (d: D) => s(d.wifi_macfilter_deny_list).toUpperCase().split(';').map(x => x.trim()).filter(Boolean);
export function srtBlockBody(d: D, mac: string, block: boolean): Record<string, string> | null {
  const m = mac.trim().toUpperCase().replace(/-/g, ':');
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(m)) throw noChange('عنوان الجهاز مو صحيح — ما غيّرنا شي.');
  const mode = s(d.wifi_macfilter_mode), list = srtDeny(d);
  if (!/^(acl_disable|deny|accept)$/.test(mode)) throw noChange('ما قدرنا نقرأ قائمة الحظر من الراوتر — ما غيّرنا شي.');
  if (mode === 'accept') throw noChange('راوترك على «القائمة البيضاء» (بس أجهزة محددة تدخل) — غيّرها من صفحة الراوتر أول. ما غيّرنا شي.');
  // القائمة موجودة بس الفلتر طافي: ما نشغّل حظر قديم على أجهزة ما اختارها — نبدأ بهالجهاز بس
  const cur = mode === 'deny' ? list : [];
  if (cur.includes(m) === block) return null;
  if (block && cur.length >= (Number(d.wifi_macfilter_max_num) || 32)) throw noChange('قائمة الحظر في الراوتر ممتلئة — فك جهاز أول. ما غيّرنا شي.');
  return { wifi_macfilter_mode: 'deny', wifi_macfilter_deny_list: (block ? [...cur, m] : cur.filter(x => x !== m)).join(';') };
}

// ── DMZ (نفس فحوصات dmzsettings.js) ──
export function srtDmzBody(d: D, on: boolean, ip: string): Record<string, string> {
  if (!on) return { rt_dmz_switch: 'disable', rt_dmz_ip: s(d.rt_dmz_ip) };
  const num = (x: string) => (/^(\d{1,3}\.){3}\d{1,3}$/.test(x) && x.split('.').every(o => Number(o) <= 255) ? x.split('.').reduce((a, o) => a * 256 + Number(o), 0) >>> 0 : NaN);
  const a = num(ip.trim()), g = num(s(d.rt_dhcp_v4_gw)), m = num(s(d.rt_dhcp_v4_mask));
  if ([a, g, m].some(Number.isNaN) || ((a & m) >>> 0) !== ((g & m) >>> 0) || a === g || ((a & ~m) >>> 0) === 0 || ((a & ~m) >>> 0) === (~m >>> 0)) {
    throw noChange('عنوان الجهاز مو من شبكة راوترك — ما غيّرنا شي.');
  }
  return { rt_dmz_switch: 'enable', rt_dmz_ip: ip.trim() };
}

/** exec_diag_ping ← نص البنق العادي */
/** حد الاستهلاك — saveData في statistics.js (ملف عضو 0102-0127): نفس الخانات والحدود. الصفحة ترسل mgmt_switch on دايماً */
export const SRT_LIMIT_KEYS = ['statistics_mgmt_switch', 'statistics_limit_source', 'statistics_limit_unit_source', 'statistics_threshold_percent', 'statistics_overtake_action', 'statistics_notify_switch',
  'statistics_auto_clean_switch', 'statistics_auto_clean_mode', 'statistics_auto_clean_day'];
export function srtLimitBody(f: Record<string, string>): Record<string, string | number> {
  const lim = s(f.limit).trim(), pct = s(f.pct).trim(), day = s(f.day).trim();
  const bad = (m: string) => noChange(`${m} — ما غيّرنا شي.`);
  if (!/^[1-9]\d{0,5}$/.test(lim) || !['MB', 'GB', 'TB'].includes(f.unit) || (f.unit === 'TB' && Number(lim) > 999)) throw bad('حجم الباقة مو صحيح');
  if (!/^([1-9]\d?|100)$/.test(pct)) throw bad('نسبة التنبيه من 1 إلى 100');
  if (!['0', '2'].includes(f.over) || !['off', '1', '3'].includes(f.reset)) throw bad('الخيار مو موجود في راوترك');
  if (f.reset === '3' && !(/^\d{1,2}$/.test(day) && Number(day) >= 1 && Number(day) <= 28)) throw bad('يوم التصفير من 1 إلى 28');
  const mode = f.reset === 'off' ? s(f.mode) || '3' : f.reset;
  return {
    statistics_mgmt_switch: 'on', statistics_data_limit: lim, statistics_threshold_percent: pct, statistics_data_limit_unit: f.unit,
    statistics_overtake_action: f.over, statistics_notify_switch: f.notify === '1' ? 'on' : 'off',
    statistics_auto_clean_switch: f.reset === 'off' ? 'off' : 'on', statistics_auto_clean_mode: mode, statistics_billing_day: 1,
    ...(mode === '3' ? { statistics_auto_clean_day: day || '1' } : {}),
  };
}
/**
 * DNS الراوتر — dnssetting.js (ملف عضو 0102-0127): router_set_dns بأربع خانات، بدون إعادة تشغيل. فاضي = حق الشركة.
 * الصفحة تطلب IPv6 مع IPv4 ← للمعروفين نحط مقابلهم، ولغيرهم نفضّيه: لو خلينا IPv6 قديم الأجهزة تستخدمه بدل اللي اختاره العضو.
 */
export const SRT_DNS_KEYS = ['rt_wwan_v4_pri_dns', 'rt_wwan_v4_sec_dns', 'rt_wwan_v6_pri_dns', 'rt_wwan_v6_sec_dns'];
const DNS6: Record<string, string> = {
  '1.1.1.1': '2606:4700:4700::1111', '1.0.0.1': '2606:4700:4700::1001', '8.8.8.8': '2001:4860:4860::8888', '8.8.4.4': '2001:4860:4860::8844',
  '9.9.9.9': '2620:fe::fe', '149.112.112.112': '2620:fe::9',
};
const ip4 = (v: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(v) && v.split('.').every(x => Number(x) <= 255) && !/^0\./.test(v);
export function srtDnsBody(c: { manual: boolean; primary?: string; secondary?: string }): Record<string, string> {
  const a = c.manual ? s(c.primary).trim() : '', b = c.manual ? s(c.secondary).trim() : '';
  if (c.manual && (!ip4(a) || (b && !ip4(b)))) throw noChange('عنوان DNS مو صحيح — ما غيّرنا شي.');
  return { rt_wwan_v4_pri_dns: a, rt_wwan_v4_sec_dns: b, rt_wwan_v6_pri_dns: DNS6[a] ?? '', rt_wwan_v6_sec_dns: DNS6[b] ?? '' };
}
export function srtPing(text: unknown): RouterPingResult {
  const t = s(text);
  const avg = t.match(/=\s*[\d.]+\/([\d.]+)\/[\d.]+/)?.[1];
  const times = [...t.matchAll(/time[=<]\s*([\d.]+)/gi)].map(x => Number(x[1]));
  const ms = avg !== undefined ? Number(avg) : times.length ? times.reduce((a, b) => a + b, 0) / times.length : undefined;
  return { ok: ms !== undefined, ...(ms !== undefined ? { ms: Math.round(ms * 10) / 10 } : {}), raw: t.split(/\r?\n/).filter(Boolean).slice(0, 12).map((x, i) => [String(i + 1), x] as [string, string]) };
}
