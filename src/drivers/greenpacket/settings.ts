/**
 * Green Packet — باقي إعدادات صفحة الراوتر (١ يناير ٢٠٢٧، طلب حسن: «كل الميزات الموجودة»).
 * المصدر: كود صفحة D5H-EA20 الحية لعضو (app.js + chunk) — كل مسار وحقل هنا من أوامر الصفحة نفسها (رابطه فوق كل قسم).
 *
 * القاعدة: نقرأ أول، وما نعرض إلا اللي الراوتر رد عليه بنفس الحقول. التغيير = نفس الكائن المقروء بعد تعديل حقله بس،
 * وبعده نقرأ ونتأكد. كلمات المرور ما تطلع للشاشة أبداً (خانة فاضية = ما تتغيّر).
 *
 * ما دخّلناه عمداً: أوامر الـ Shell، رمز PIN، تغيير TR069 (إدارة المشغّل)، رفع ملف الإعدادات، VPN، و Telnet/SSH.
 */
import type { LabField, LabItem } from '../types';
import type { LabResult } from '../labVariants';
import { noChange } from '../noChange';
import { flipValue } from './labs';
import { isIPv4 } from './parse';

export interface GpSetIo {
  get(p: string, timeout?: number): Promise<any>;
  post(p: string, b?: unknown, timeout?: number): Promise<any>;
  del(p: string, b: unknown): Promise<any>;
}
export type GpLabResult = LabResult & { url?: string; savePassword?: string };

const P = {
  stats: '/status/statistics', fw: '/setting/firewall/firewallsetting', alg: '/setting/firewall/alg',
  ipOn: '/setting/firewall/ipfilterconfig', ipList: '/setting/firewall/ipfilterforward',
  portOn: '/setting/firewall/portfilterconfig', portList: '/setting/firewall/portfilterforward',
  maps: '/setting/firewall/upnpforwarding', lan: '/setting/network/lansetting', route: '/setting/network/lanstaticroute',
  ap: '/setting/wifi/wlanapsetting', para: '/setting/wifi/wlanapsettingpara', country: '/setting/wifi/wlancountrycodelist',
  sec: '/setting/wifi/wlanapsecurity', cipher: '/setting/wifi/wlanciphersuite', apSt: '/setting/wifi/wlanapstatus', wps: '/setting/wifi/wps',
  gen: '/setting/system/general/config', tz: '/setting/system/general/timezonelist', ddns: '/setting/system/ddns', ddnsList: '/setting/system/ddnsservicelist',
  iperf: '/setting/system/iperf/config', smsc: '/sms/smssetting', hosts: '/setting/host/hostsinfo', sim: '/setting/network/pinmanagement/simcardinfo',
  tr: '/setting/system/tr069/config', vis: '/startup/webui/visibilityinfo', voip: '/setting/voip/sipserver/status',
  plmn: '/setting/network/plmnconfig', wan: '/setting/network/wansetting', dev: '/setting/deviceinfo',
} as const;

const msgOf = (e: unknown) => String((e as any)?.message ?? e);
const expired = (e: unknown) => /انتهت الجلسة/.test(msgOf(e));
const netFail = (e: unknown) => /تعذر الاتصال|Network request failed|timed? ?out|timeout|abort|ما رد/i.test(msgOf(e));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const isOn = (v: unknown) => v === true || v === 1 || /^(1|true|enable|enabled|on)$/i.test(String(v ?? ''));
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown) => list(v).map(x => String(x)).filter(Boolean);
const opts = (v: string[]) => v.map(x => ({ value: x, label: x }));
const int = (v: unknown, lo: number, hi: number, what: string): number => {
  const s = String(v ?? '').trim();
  const n = Number(s);
  if (!/^\d+$/.test(s) || n < lo || n > hi) throw noChange(`${what}: اكتب رقم من ${lo} إلى ${hi} — ما غيّرنا شي.`);
  return n;
};
const ipOf = (v: unknown, what: string): string => {
  const s = String(v ?? '').trim();
  if (!isIPv4(s)) throw noChange(`${what}: العنوان غير صحيح — ما غيّرنا شي.`);
  return s;
};
/** نفس نوع القيمة الأصلية (الراوتر يفرّق بين 30 و "30") */
const like = (old: unknown, v: string | number): unknown => (typeof old === 'number' ? Number(v) : typeof old === 'string' ? String(v) : v);
/** شرط كلمة المرور من صفحة الراوتر نفسها (sysGeneral) */
export const ADMIN_PASS = /^(?![A-z0-9]+$)(?=.[^%&',;=?$\x22])(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,20}$/;

/** رابط ملف من الراوتر — ما نفتح إلا عنوان الراوتر نفسه */
export function routerUrl(raw: unknown, base: string): string {
  const s = String(raw ?? '').trim();
  const m = s.match(/^https?:\/\/[^/]+(\/.*)$/i);
  const path = m ? m[1] : s.startsWith('/') && !s.startsWith('//') ? s : /^[\w.-]+(\/|$)/.test(s) ? '/' + s : '';
  if (!path) throw new Error('الراوتر ما عطانا رابط الملف');
  return base.replace(/\/+$/, '') + path;
}

const FW: [string, string, string][] = [
  ['SpiFirewallEnable', 'جدار الحماية SPI', 'يفحص الاتصالات الجاية من برّا. خله شغّال.'],
  ['BlockAnonymousInternetRequests', 'تجاهل الطلبات المجهولة', 'الراوتر ما يرد على فحص أو Ping جاي من الإنترنت.'],
  ['FilterIDENT', 'إخفاء منفذ IDENT (113)', 'يقفل منفذ قديم يكشف وجود الراوتر.'],
];
const ALG: [string, string, string][] = [
  ['IPSecPassthrough', 'مرور IPSec', 'لاتصالات VPN من نوع IPSec.'],
  ['L2TPPassthrough', 'مرور L2TP', 'لاتصالات VPN من نوع L2TP.'],
  ['PPTPPassthrough', 'مرور PPTP', 'لاتصالات VPN من نوع PPTP.'],
  ['FTPPassthrough', 'مرور FTP', 'لنقل الملفات عبر FTP.'],
  ['H323Passthrough', 'مرور H323', 'لمكالمات الفيديو القديمة.'],
  ['SIPPassthrough', 'مرور SIP', 'للمكالمات عبر الإنترنت. لو الصوت يقطع أو من طرف واحد جرّب تطفيه.'],
  ['RTSPPassthrough', 'مرور RTSP', 'لبث الكاميرات.'],
];
const G = {
  fw: 'الحماية', alg: 'مرور البروتوكولات (ALG)', filt: 'فلتر العناوين والمنافذ', lan: 'الشبكة الداخلية (DHCP)', wifi: 'الواي فاي المتقدم',
  time: 'الوقت', admin: 'كلمة مرور الراوتر', ddns: 'اسم ثابت لبيتك (DDNS)', test: 'اختبارات من الراوتر', sys: 'النظام والملفات', sms: 'الرسائل',
  net: 'الشبكة الخلوية', info: 'معلومات وإحصائيات',
};
const WIFI_CUT = 'الواي فاي يقطع ثواني ويرجع. كمّل؟';
const SENT_CUT = 'أرسلنا التغيير والاتصال انقطع أثناء التطبيق. ارجع اتصل بالواي فاي وافتح الصفحة تتأكد.';
const MISMATCH = 'الراوتر قبل الأمر بس القراءة بعده مختلفة';

const CACHE_MS = 60_000;
const REST_MS = 10 * 60_000;

export class GpSettings {
  private cache = new Map<string, { at: number; v: any }>();
  private rest = new Map<string, number>();
  private newVer = '';

  constructor(private io: GpSetIo, private base: () => string) {}
  /** الكتابة تمسح المحفوظ لمسارها بس — الباقي ما يحتاج قراءة من جديد */
  private post(p: string, b?: unknown, t?: number) { this.touch(p); return this.io.post(p, b, t); }
  private del(p: string, b: unknown) { this.touch(p); return this.io.del(p, b); }
  private touch(p: string) { this.cache.delete(p); if (p === P.ap || p === P.sec) for (const x of [P.ap, P.sec, P.apSt]) this.cache.delete(x); }

  reset() { this.cache.clear(); this.rest.clear(); this.newVer = ''; }

  /** قراءة للعرض: محفوظة دقيقة (الصفحة تنقرأ بعد كل أمر والراوتر ضعيف)، واللي علّق يرتاح ١٠ دقايق */
  private async show(p: string): Promise<any> {
    const c = this.cache.get(p);
    if (c && Date.now() - c.at < CACHE_MS) return c.v;
    if ((this.rest.get(p) ?? 0) > Date.now()) return null;
    let v: any = null;
    try { v = await this.io.get(p, 6000); } catch (e) {
      if (expired(e)) throw e;
      if (netFail(e)) this.rest.set(p, Date.now() + REST_MS);
    }
    this.cache.set(p, { at: Date.now(), v });
    return v;
  }

  async items(): Promise<LabItem[]> {
    const d: Record<string, any> = {};
    const first = (Object.keys(P) as (keyof typeof P)[]).filter(k => !['ipList', 'portList', 'voip', 'dev'].includes(k));
    let hung = 0;
    const worker = async () => {
      for (let k = first.shift(); k; k = first.shift()) {
        if (hung >= 3) return; // الراوتر كله ما يرد — ما ننتظر مهلة لكل أمر
        const before = this.rest.get(P[k]);
        d[k] = await this.show(P[k]);
        if (this.rest.get(P[k]) !== before) hung++;
      }
    };
    await Promise.all([worker(), worker()]);
    if (hung >= 3) { // مو أمر بعينه — كل الراوتر
      this.rest.clear();
      this.cache.clear();
      if (!Object.values(d).some(Boolean)) throw new Error('الراوتر ما رد — قرّب منه وجرّب مرة ثانية');
    }
    if (isOn(d.ipOn?.ServiceEnable)) d.ipList = await this.show(P.ipList);
    if (isOn(d.portOn?.ServiceEnable)) d.portList = await this.show(P.portList);
    const voip = list(d.vis?.Items).some(x => list(x?.Visibility).some(y => y?.ObjectId === 'voip' && /^(display|show|true|1)$/i.test(String(y?.Display))));
    if (voip) d.voip = await this.show(P.voip);
    return [
      ...this.netItems(d), ...this.wifiItems(d), ...this.lanItems(d), ...this.fwItems(d), ...this.filterItems(d),
      ...this.timeItems(d), ...this.testItems(d), ...this.sysItems(d), ...this.infoItems(d),
    ];
  }

  // ═══ العرض ═══
  private netItems(d: any): LabItem[] {
    const o: LabItem[] = [];
    if (d.plmn?.AllowRoaming !== undefined) o.push({ id: 'gp-roam', group: G.net, kind: 'toggle', title: 'السماح بالتجوال', desc: 'يشبك على شبكة ثانية لو شبكتك ما وصلت. برّا بلدك ممكن تنحسب عليك رسوم.', value: isOn(d.plmn.AllowRoaming) ? '1' : '0', cmd: 'plmnconfig', confirm: 'تغيير التجوال ممكن يقطع النت شوي. كمّل؟' });
    if (d.wan?.MTU !== undefined && d.wan?.ConnectionMode !== undefined) o.push({
      id: 'gp-mtu', group: G.net, kind: 'form', title: 'حجم الحزمة (MTU)', desc: 'لا تغيّره إلا لو مواقع معيّنة ما تفتح عندك.', cmd: 'wansetting', btn: 'احفظ', confirm: 'النت يقطع شوي بعد الحفظ. كمّل؟',
      fields: [{ key: 'mtu', label: 'MTU', type: 'text', value: String(d.wan.MTU), hint: 'من 1280 إلى 1500' }],
    });
    if (d.smsc?.SmsCenterNumber !== undefined) o.push({
      id: 'gp-smsc', group: G.sms, kind: 'form', title: 'رقم مركز الرسائل', desc: 'يجي من الشريحة. غيّره بس لو شركتك عطتك رقم ثاني.', cmd: 'smssetting', btn: 'احفظ', confirm: 'لو الرقم غلط ما ترسل رسائل من الراوتر. كمّل؟',
      fields: [{ key: 'num', label: 'الرقم', type: 'text', value: String(d.smsc.SmsCenterNumber) }],
    });
    return o;
  }

  private wifiItems(d: any): LabItem[] {
    const o: LabItem[] = [];
    const sets = list(d.ap?.Settings).filter(s => s?.Band);
    const para = list(d.para?.Items);
    for (const s of sets) {
      const b = String(s.Band), name = b.startsWith('5') ? '5G' : '2.4G';
      const pp = para.find(x => String(x?.Band) === b);
      const modes = strs(pp?.Modes), widths = strs(pp?.ChannelBandwidths);
      if (modes.length && s.Mode !== undefined) o.push({ id: `gp-wmode:${b}`, group: G.wifi, kind: 'choice', title: `وضع ${name}`, desc: 'الأحدث أسرع. لو جهاز قديم ما يشبك اختر وضع يجمع القديم والجديد.', value: String(s.Mode), options: opts(modes), cmd: 'wlanapsetting.Mode', confirm: WIFI_CUT });
      if (widths.length && s.ChannelBandwidth !== undefined) o.push({ id: `gp-wbw:${b}`, group: G.wifi, kind: 'choice', title: `عرض قناة ${name}`, desc: 'العرض الأكبر أسرع وأنت قريب، والأصغر أثبت لو حولك شبكات كثيرة.', value: String(s.ChannelBandwidth), options: opts(widths), cmd: 'wlanapsetting.ChannelBandwidth', confirm: WIFI_CUT });
      // E5 قوته بالنسبة (100) — المدى 10~20 من صفحة D5H بس
      if (Number(s.TxPower) >= 10 && Number(s.TxPower) <= 20) o.push({ id: `gp-wpow:${b}`, group: G.wifi, kind: 'form', title: `قوة إرسال ${name}`, desc: 'الرقم الأعلى مدى أبعد.', cmd: 'wlanapsetting.TxPower', btn: 'احفظ', confirm: WIFI_CUT, fields: [{ key: 'p', label: 'القوة', type: 'text', value: String(s.TxPower), hint: 'من 10 إلى 20' }] });
    }
    const cc = strs(d.country?.Items);
    if (cc.length && sets[0]?.CountryCode !== undefined) o.push({ id: 'gp-country', group: G.wifi, kind: 'form', title: 'بلد الواي فاي', desc: 'يحدد القنوات المسموحة. خله على بلدك.', cmd: 'wlanapsetting.CountryCode', btn: 'احفظ', confirm: WIFI_CUT, fields: [{ key: 'c', label: 'البلد', type: 'choice', value: String(sets[0].CountryCode), options: opts(cc) }] });
    const sec = list(d.sec?.Items);
    if (sec.length > 1 && d.sec?.IsSingleSsid !== undefined) o.push({ id: 'gp-single', group: G.wifi, kind: 'toggle', title: 'دمج 2.4G و 5G باسم واحد', desc: 'شبكة وحدة وجوالك يختار الأسرع. لو شغّلته الشبكتين تاخذ اسم وكلمة 2.4G.', value: isOn(d.sec.IsSingleSsid) ? '1' : '0', cmd: 'wlanapsecurity.IsSingleSsid', confirm: WIFI_CUT });
    for (const x of isOn(d.sec?.IsSingleSsid) ? sec.slice(0, 1) : sec) {
      const modes = this.secModes(d.cipher);
      if (!modes.length || x?.SecurityMode === undefined) continue;
      o.push({ id: `gp-sec:${x.Band}`, group: G.wifi, kind: 'choice', title: isOn(d.sec?.IsSingleSsid) ? 'تشفير الواي فاي' : `تشفير ${String(x.Band).startsWith('5') ? '5G' : '2.4G'}`, desc: 'WPA3 أقوى بس بعض الأجهزة القديمة ما تدعمه.', value: String(x.SecurityMode), options: opts(modes), cmd: 'wlanapsecurity.SecurityMode', confirm: WIFI_CUT });
    }
    if (d.wps?.WpsEnable !== undefined) o.push({ id: 'gp-wps', group: G.wifi, kind: 'toggle', title: 'ربط بالزر (WPS)', desc: 'يشبك الأجهزة بدون كلمة مرور. الأأمن تطفيه لو ما تستخدمه.', value: isOn(d.wps.WpsEnable) ? '1' : '0', cmd: 'wps' });
    const st = list(d.apSt?.WifiApInfo).filter(x => x?.Ssid);
    if (st.length) o.push({ id: 'gp-wst', group: G.wifi, kind: 'info', title: 'حالة الواي فاي الحين', rows: st.flatMap(x => [{ label: String(x.Ssid), value: [x.Mode, x.ChannelBandwidth, x.Channel && `CH ${x.Channel}`].filter(Boolean).join(' · ') }, { label: 'السرعة / التشفير', value: [x.Rates, x.Security].filter(Boolean).join(' · ') || '—' }]) });
    return o;
  }
  /** WPA بكلمة مرور بس — المفتوح و WEP ما نعرضها، والمؤسسات تحتاج سيرفر */
  private secModes(cipher: any): string[] {
    return list(cipher?.Items).map(x => String(x?.SecurityMode ?? '')).filter(m => /WPA/i.test(m) && !/enterprise|radius|eap|802/i.test(m));
  }

  private lanItems(d: any): LabItem[] {
    const o: LabItem[] = [], l = d.lan;
    if (l?.LocalIpAddress && l?.LanStartIpAddress !== undefined && !Array.isArray(l.LocalIpAddress)) o.push({
      id: 'gp-lan', group: G.lan, kind: 'form', title: 'عنوان الراوتر وتوزيع العناوين', desc: 'لو غيّرت عنوان الراوتر لازم تعدّله في التطبيق بعدها.', cmd: 'lansetting', btn: 'احفظ',
      confirm: 'كل الأجهزة تنفصل شوي. ولو غيّرت عنوان الراوتر ما يفتح إلا على العنوان الجديد. كمّل؟',
      fields: [
        { key: 'ip', label: 'عنوان الراوتر', type: 'text', value: String(l.LocalIpAddress) },
        { key: 'dhcp', label: 'توزيع العناوين تلقائي (DHCP)', type: 'switch', value: isOn(l.DhcpServerStatus) ? '1' : '0', hint: 'لو طفّيته الأجهزة الجديدة ما تشبك إلا بعنوان يدوي' },
        { key: 'from', label: 'يبدأ من', type: 'text', value: String(l.LanStartIpAddress) },
        { key: 'to', label: 'ينتهي عند', type: 'text', value: String(l.LanEndIpAddress ?? '') },
        { key: 'lease', label: 'مدة حجز العنوان بالثواني', type: 'text', value: String(l.LanLeasetime ?? ''), hint: 'من 3600 إلى 86400' },
      ],
    });
    if (Array.isArray(d.route?.StaticRoutes)) {
      const rs = d.route.StaticRoutes as any[];
      for (const r of rs) o.push({ id: `gp-rtdel:${r.IndexId}`, group: G.lan, kind: 'action', btn: 'احذف', title: `مسار ${r.DestinationIp}`, desc: `${r.RouteSubnetMask} ← ${r.Gateway}`, cmd: 'lanstaticroute.delete', confirm: 'نحذف هالمسار؟' });
      if (rs.length < 16) o.push({
        id: 'gp-rtadd', group: G.lan, kind: 'form', title: 'إضافة مسار ثابت', desc: 'لو عندك راوتر ثاني في البيت وشبكته مختلفة.', cmd: 'lanstaticroute', btn: 'أضف',
        fields: [{ key: 'ip', label: 'الشبكة المطلوبة', type: 'text', value: '' }, { key: 'mask', label: 'القناع', type: 'text', value: '255.255.255.0' }, { key: 'gw', label: 'البوابة', type: 'text', value: '' }],
      });
    }
    const off = list(d.hosts?.OfflineItems);
    if (off.length) o.push({ id: 'gp-offdel', group: G.lan, kind: 'action', btn: 'نظّف', title: 'تنظيف الأجهزة غير المتصلة', desc: 'يمسح الأجهزة المفصولة من قائمة الراوتر. ترجع لحالها لو اتصلت.', rows: [{ label: 'العدد', value: String(off.length) }], cmd: 'hostsinfo.delete', confirm: 'نمسح الأجهزة المفصولة من القائمة؟' });
    return o;
  }

  private fwItems(d: any): LabItem[] {
    const o: LabItem[] = [];
    for (const [k, title, desc] of FW) if (d.fw?.[k] !== undefined) o.push({ id: `gp-fw:${k}`, group: G.fw, kind: 'toggle', title, desc, value: isOn(d.fw[k]) ? '1' : '0', cmd: `firewallsetting.${k}` });
    for (const [k, title, desc] of ALG) if (d.alg?.[k] !== undefined) o.push({ id: `gp-alg:${k}`, group: G.alg, kind: 'toggle', title, desc, value: isOn(d.alg[k]) ? '1' : '0', cmd: `alg.${k}` });
    const maps = list(d.maps?.UPnPForwardings);
    if (maps.length) o.push({ id: 'gp-mapdel', group: G.fw, kind: 'action', btn: 'احذف', title: 'حذف منافذ UPnP المفتوحة', desc: 'المنافذ اللي فتحتها الألعاب والبرامج. ترجع لحالها لو احتاجتها.', rows: [{ label: 'العدد', value: String(maps.length) }], cmd: 'upnpforwarding.delete', confirm: 'لو أحد يلعب الحين ممكن ينفصل. كمّل؟' });
    return o;
  }

  private filterItems(d: any): LabItem[] {
    const o: LabItem[] = [];
    if (d.ipOn?.ServiceEnable !== undefined) {
      const on = isOn(d.ipOn.ServiceEnable), rs = list(d.ipList?.Forwardings);
      o.push({ id: 'gp-ipf', group: G.filt, kind: 'toggle', title: 'فلتر العناوين (IP)', desc: 'يقيّد وصول العناوين اللي تضيفها للإنترنت.', value: on ? '1' : '0', cmd: 'ipfilterconfig' });
      if (on) {
        for (const r of rs) o.push({ id: `gp-ipfdel:${r.IndexId}`, group: G.filt, kind: 'action', btn: 'احذف', title: String(r.IpAddress), cmd: 'ipfilterforward.delete' });
        if (d.ipList && rs.length < 10) o.push({ id: 'gp-ipfadd', group: G.filt, kind: 'form', btn: 'أضف', title: 'إضافة عنوان للفلتر', cmd: 'ipfilterforward', confirm: 'تأكد إنه مو عنوان جوالك. كمّل؟', fields: [{ key: 'ip', label: 'العنوان', type: 'text', value: '' }] });
      }
    }
    if (d.portOn?.ServiceEnable !== undefined) {
      const on = isOn(d.portOn.ServiceEnable), rs = list(d.portList?.Forwardings);
      o.push({ id: 'gp-ptf', group: G.filt, kind: 'toggle', title: 'فلتر المنافذ', desc: 'يقيّد الخدمات اللي تستخدم المنافذ اللي تضيفها.', value: on ? '1' : '0', cmd: 'portfilterconfig' });
      if (on) {
        for (const r of rs) o.push({ id: `gp-ptfdel:${r.IndexId}`, group: G.filt, kind: 'action', btn: 'احذف', title: `${r.PortStart} - ${r.PortEnd}`, cmd: 'portfilterforward.delete' });
        if (d.portList && rs.length < 10) o.push({ id: 'gp-ptfadd', group: G.filt, kind: 'form', btn: 'أضف', title: 'إضافة منافذ للفلتر', cmd: 'portfilterforward', confirm: 'لا تضيف 80 أو 443 أو 53: المواقع توقف عند الكل. كمّل؟', fields: [{ key: 'a', label: 'من منفذ', type: 'text', value: '' }, { key: 'b', label: 'إلى منفذ', type: 'text', value: '' }] });
      }
    }
    return o;
  }

  private timeItems(d: any): LabItem[] {
    const o: LabItem[] = [], g = d.gen, tz = strs(d.tz?.Items);
    if (g?.NtpEnable !== undefined) {
      const f: LabField[] = [{ key: 'ntp', label: 'الوقت من الإنترنت', type: 'switch', value: isOn(g.NtpEnable) ? '1' : '0' }];
      if (tz.length) f.push({ key: 'tz', label: 'المنطقة الزمنية', type: 'choice', value: String(g.TimeZone ?? ''), options: opts(tz) });
      if (g.EnableSummerTime !== undefined) f.push({ key: 'dst', label: 'التوقيت الصيفي', type: 'switch', value: isOn(g.EnableSummerTime) ? '1' : '0' });
      f.push({ key: 'srv', label: 'سيرفر الوقت', type: 'text', value: String(g.NtpServer ?? '') });
      o.push({ id: 'gp-time', group: G.time, kind: 'form', title: 'وقت الراوتر', btn: 'احفظ', cmd: 'general/config', fields: f });
      o.push({ id: 'gp-clock', group: G.time, kind: 'action', title: 'خذ الوقت من الجوال', desc: 'لو وقت الرسائل في الراوتر غلط.', cmd: 'uselocalhosttime' });
      o.push({
        id: 'gp-pass', group: G.admin, kind: 'form', title: 'تغيير كلمة مرور الدخول', desc: 'كلمة دخول صفحة الراوتر، مو الواي فاي. نحفظ الجديدة في التطبيق بعد ما تتغيّر.', btn: 'غيّرها', cmd: 'user/passwd', confirm: 'احفظ الكلمة الجديدة عندك. لو نسيتها ما يرجع الدخول إلا بضبط المصنع. كمّل؟',
        fields: [{ key: 'old', label: 'الكلمة الحالية', type: 'password', value: '' }, { key: 'nw', label: 'الكلمة الجديدة', type: 'password', value: '', hint: 'من 8 إلى 20: حرف كبير وصغير ورقم ورمز مثل @ أو #' }, { key: 'again', label: 'أعد الجديدة', type: 'password', value: '' }],
      });
    }
    const sv = strs(d.ddnsList?.Items);
    if (d.ddns?.Service !== undefined && sv.length) {
      const all = sv.includes('Disable') ? sv : ['Disable', ...sv];
      o.push({
        id: 'gp-ddns', group: G.ddns, kind: 'form', title: 'DDNS', desc: 'اسم يتبع عنوان بيتك. يحتاج حساب عند الخدمة، وما يفيد لو شركتك ما تعطيك عنوان عام.', btn: 'احفظ', cmd: 'ddns',
        fields: [{ key: 'svc', label: 'الخدمة', type: 'choice', value: String(d.ddns.Service || 'Disable'), options: all.map(x => ({ value: x, label: x === 'Disable' ? 'طافي' : x })) },
          { key: 'host', label: 'اسم المضيف', type: 'text', value: String(d.ddns.HostName ?? '') }, { key: 'user', label: 'اسم المستخدم', type: 'text', value: String(d.ddns.UserName ?? '') },
          { key: 'pass', label: 'كلمة المرور', type: 'password', value: '', hint: 'اتركها فاضية لو ما تبي تغيّرها' }],
        rows: d.ddns.Status ? [{ label: 'الحالة', value: String(d.ddns.Status) }] : undefined,
      });
    }
    return o;
  }

  private testItems(d: any): LabItem[] {
    const o: LabItem[] = [];
    // الصفحة تعرض Ping دايماً (ما له قراءة) — نعرضه لو صفحة النظام ردت
    if (d.gen) o.push({ id: 'gp-ping', group: G.test, kind: 'form', title: 'قياس Ping من الراوتر', desc: 'يقيس من الراوتر نفسه بدون الواي فاي، فتعرف المشكلة من البرج أو من الواي فاي.', btn: 'قِس', cmd: 'ping', fields: [{ key: 'to', label: 'الموقع أو العنوان', type: 'text', value: '8.8.8.8' }] });
    const p = d.iperf;
    if (p?.ServerPort !== undefined) o.push({
      id: 'gp-iperf', group: G.test, kind: 'form', title: 'قياس السرعة (iperf)', desc: 'للفني: يحتاج سيرفر iperf عندك.', btn: 'ابدأ', cmd: 'iperf/config', confirm: 'القياس يستهلك من باقتك. كمّل؟',
      fields: [
        { key: 'ip', label: 'عنوان السيرفر', type: 'text', value: String(p.ServerAddress ?? '') }, { key: 'port', label: 'منفذ السيرفر', type: 'text', value: String(p.ServerPort) },
        { key: 'mport', label: 'منفذ الإدارة', type: 'text', value: String(p.ManagementPort ?? '') }, { key: 'sec', label: 'المدة بالثواني', type: 'text', value: String(p.MeasurementTime || 10) },
        { key: 'proto', label: 'النوع', type: 'choice', value: p.ProtocolType === 'UDP' ? 'UDP' : 'TCP', options: opts(['TCP', 'UDP']) },
        { key: 'win', label: 'حجم النافذة (TCP)', type: 'text', value: String(p.WindowSize ?? '') }, { key: 'n', label: 'عدد الاتصالات (TCP)', type: 'text', value: String(p.TcpClientNumber || 1) },
        { key: 'len', label: 'طول البيانات (UDP)', type: 'text', value: String(p.DataLength ?? '') }, { key: 'bw', label: 'السرعة المطلوبة (UDP)', type: 'text', value: String(p.UdpBandwidth ?? '') },
      ],
    });
    return o;
  }

  private sysItems(d: any): LabItem[] {
    const o: LabItem[] = [];
    if (!d.gen) return o;
    o.push({ id: 'gp-ota', group: G.sys, kind: 'action', btn: 'افحص', title: 'فحص تحديث الراوتر', desc: 'يسأل الشركة عن نسخة أحدث. الفحص ما يغيّر شي.', cmd: 'checkforupdate' });
    if (this.newVer) o.push({ id: 'gp-upgrade', group: G.sys, kind: 'action', btn: 'حدّث', title: 'تثبيت التحديث', desc: this.newVer, cmd: 'startupgrade', confirm: 'الراوتر يعيد التشغيل والنت يقطع كم دقيقة. لا تفصل الكهرباء أبداً، وبعض التحديثات تقفل مزايا. كمّل؟' });
    o.push({ id: 'gp-backup', group: G.sys, kind: 'action', btn: 'نزّل', title: 'نسخة احتياطية من الإعدادات', desc: 'ملف فيه كل إعدادات راوترك وكلمات المرور. لا ترسله لأحد.', cmd: 'backupconfig' });
    o.push({ id: 'gp-log', group: G.sys, kind: 'action', btn: 'نزّل', title: 'سجل النظام', desc: 'ملف أحداث الراوتر — ينفع الفني.', cmd: 'syslog/download' });
    return o;
  }

  private infoItems(d: any): LabItem[] {
    const o: LabItem[] = [];
    const ports = list(d.stats?.Throughput).filter(x => x?.Port);
    if (ports.length) o.push({ id: 'gp-traffic', group: G.info, kind: 'info', title: 'استهلاك كل منفذ', desc: 'من عدّاد الراوتر منذ آخر تشغيل.', rows: ports.slice(0, 10).map(x => ({ label: String(x.Port), value: `↓ ${x.Received?.TotalTraffic ?? '—'} · ↑ ${x.Sent?.TotalTraffic ?? '—'}` })) });
    const apn = list(d.stats?.ApnList).filter(x => x?.ApnName);
    if (apn.length) o.push({ id: 'gp-apns', group: G.info, kind: 'info', title: 'الاتصال الشغّال', rows: apn.slice(0, 4).flatMap(x => [{ label: String(x.ApnName), value: String(x.IpAddress || x.Ipv6Address || '—') }, { label: 'DNS', value: String(x.Dns || x.Ipv6Dns || '—') }]) });
    if (d.sim?.SIMCardState !== undefined) o.push({ id: 'gp-sim', group: G.info, kind: 'info', title: 'الشريحة', rows: [{ label: 'الحالة', value: String(d.sim.SIMCardState) }, ...(d.sim.PINCheckEnabled !== undefined ? [{ label: 'قفل PIN', value: isOn(d.sim.PINCheckEnabled) ? 'شغّال' : 'طافي' }] : []), ...(d.sim.RetriesPIN !== undefined ? [{ label: 'محاولات PIN الباقية', value: String(d.sim.RetriesPIN) }] : [])] });
    const reg = d.voip?.RegisterStatus;
    if (reg !== undefined && reg !== '') o.push({ id: 'gp-voip', group: G.info, kind: 'info', title: 'الهاتف الأرضي (VoIP)', rows: [{ label: 'التسجيل', value: String(reg) }] });
    if (d.tr?.ACSURL !== undefined) o.push({ id: 'gp-tr069', group: G.info, kind: 'info', title: 'إدارة المشغّل عن بعد (TR069)', desc: 'منها الشركة تحدّث راوترك. للعرض بس.', rows: [{ label: 'السيرفر', value: String(d.tr.ACSURL || '—').replace(/\/\/[^/@]*@/, '//') }, { label: 'اتصال دوري', value: isOn(d.tr.PeriodicInformEnable) ? 'شغّال' : 'طافي' }] });
    return o;
  }

  // ═══ التنفيذ ═══
  async run(id: string, value?: string): Promise<GpLabResult> {
    const [key, arg = ''] = [id.split(':')[0], id.slice(id.indexOf(':') + 1)];
    const on = value === '1';
    let form: Record<string, string> = {};
    if (value?.startsWith('{')) { try { form = JSON.parse(value); } catch { throw noChange('البيانات ناقصة — ما غيّرنا شي.'); } }
    try {
      switch (key) {
        case 'gp-fw': return await this.flip(P.fw, FW.some(x => x[0] === arg) ? arg : '', on);
        case 'gp-alg': return await this.flip(P.alg, ALG.some(x => x[0] === arg) ? arg : '', on);
        case 'gp-ipf': return await this.flip(P.ipOn, 'ServiceEnable', on);
        case 'gp-ptf': return await this.flip(P.portOn, 'ServiceEnable', on);
        case 'gp-roam': return await this.flip(P.plmn, 'AllowRoaming', on);
        case 'gp-ipfadd': { const ip = ipOf(form.ip, 'العنوان'); return await this.add(P.ipList, 'Forwardings', { IpAddress: ip }, 10); }
        case 'gp-ptfadd': {
          const a = int(form.a, 1, 65535, 'من منفذ'), b = int(form.b || form.a, 1, 65535, 'إلى منفذ');
          if (b < a) throw noChange('منفذ النهاية أصغر من البداية — ما غيّرنا شي.');
          return await this.add(P.portList, 'Forwardings', { PortStart: a, PortEnd: b }, 10);
        }
        case 'gp-rtadd': {
          const r = { DestinationIp: ipOf(form.ip, 'الشبكة المطلوبة'), RouteSubnetMask: ipOf(form.mask, 'القناع'), Gateway: ipOf(form.gw, 'البوابة') };
          return await this.add(P.route, 'StaticRoutes', r, 16);
        }
        case 'gp-ipfdel': return await this.remove(P.ipList, 'Forwardings', arg, ['IpAddress']);
        case 'gp-ptfdel': return await this.remove(P.portList, 'Forwardings', arg, ['PortStart', 'PortEnd']);
        case 'gp-rtdel': return await this.remove(P.route, 'StaticRoutes', arg, ['DestinationIp', 'RouteSubnetMask', 'Gateway']);
        case 'gp-mapdel': return await this.clearMaps();
        case 'gp-offdel': return await this.clearOffline();
        case 'gp-lan': return await this.setLan(form);
        case 'gp-mtu': return await this.setMtu(form);
        case 'gp-wmode': return await this.setAp(arg, 'Mode', value ?? '');
        case 'gp-wbw': return await this.setAp(arg, 'ChannelBandwidth', value ?? '');
        case 'gp-wpow': return await this.setAp(arg, 'TxPower', String(int(form.p, 10, 20, 'القوة')));
        case 'gp-country': return await this.setCountry(form.c ?? '');
        case 'gp-single': return await this.setSecurity({ single: on });
        case 'gp-sec': return await this.setSecurity({ band: arg, mode: value ?? '' });
        case 'gp-wps': return await this.setWps(on);
        case 'gp-time': return await this.setTime(form);
        case 'gp-clock': return await this.syncClock();
        case 'gp-pass': return await this.setPass(form);
        case 'gp-ddns': return await this.setDdns(form);
        case 'gp-ping': return await this.ping(form);
        case 'gp-iperf': return await this.iperf(form);
        case 'gp-smsc': return await this.setSmsc(form);
        case 'gp-ota': return await this.checkOta();
        case 'gp-upgrade': return await this.upgrade();
        case 'gp-backup': return { msg: 'انفتح الملف في المتصفح', url: routerUrl((await this.post('/setting/system/maintenance/backupconfig', undefined, 30000))?.ConfigUrl, this.base()) };
        case 'gp-log': return { msg: 'انفتح الملف في المتصفح', url: routerUrl((await this.post('/setting/system/syslog/download', undefined, 30000))?.SyslogUrl, this.base()) };
      }
      throw new Error('ميزة غير معروفة: ' + id);
    } catch (e) { this.cache.clear(); throw e; }
  }

  /** يرسل ويتأكد. cut = التغيير نفسه يقطع الواي فاي ← ضياع الاتصال مو فشل */
  private async save(p: string, body: unknown, check: (after: any) => boolean, o: { cut?: string; wait?: number } = {}): Promise<GpLabResult> {
    try {
      await this.post(p, body, o.cut ? 20000 : undefined);
      await sleep(o.wait ?? 1200);
      if (!check(await this.io.get(p))) throw new Error(`${p}: ${MISMATCH}`);
    } catch (e) {
      if (o.cut && netFail(e) && !expired(e)) return { msg: o.cut };
      throw e;
    }
    return { msg: 'تم' };
  }
  private async obj(p: string, key: string): Promise<any> {
    const c = await this.io.get(p);
    if (!c || typeof c !== 'object' || c[key] === undefined) throw noChange(`${p}: الراوتر ما عطانا الإعداد الحالي — ما غيّرنا شي.`);
    return c;
  }
  private async flip(p: string, key: string, on: boolean): Promise<GpLabResult> {
    const c = await this.obj(p, key);
    if (isOn(c[key]) === on) return { msg: 'تم' };
    return this.save(p, { ...c, [key]: flipValue(c[key], on) }, a => isOn(a?.[key]) === on, { cut: p === P.plmn ? SENT_CUT : undefined });
  }
  /** الصفحة ترسل القائمة كاملة والصف الجديد OperateType=insert */
  private async add(p: string, key: string, row: Record<string, unknown>, max: number): Promise<GpLabResult> {
    const cur = await this.obj(p, key), rs = list(cur[key]);
    const same = (x: any) => Object.keys(row).every(k => String(x?.[k]) === String(row[k]));
    if (rs.some(same)) return { msg: 'موجود من قبل' };
    if (rs.length >= max) throw noChange('القائمة ممتلئة في راوترك — احذف واحد أول.');
    return this.save(p, { [key]: [...rs, { IndexId: '', ...row, OperateType: 'insert' }] }, a => list(a?.[key]).some(same));
  }
  private async remove(p: string, key: string, idx: string, cols: string[]): Promise<GpLabResult> {
    const r = list((await this.obj(p, key))[key]).find(x => String(x?.IndexId) === idx);
    if (!r) return { msg: 'محذوف من قبل' };
    await this.del(p, { [key]: [{ IndexId: r.IndexId, ...Object.fromEntries(cols.map(c => [c, r[c]])), OperateType: 'delete' }] });
    await sleep(1000);
    const left = list((await this.io.get(p))?.[key]);
    // IndexId ممكن يترقّم من جديد بعد الحذف ← نقارن المحتوى
    if (left.some(x => cols.every(c => String(x?.[c]) === String(r[c])))) throw new Error(`${p}: ${MISMATCH}`);
    return { msg: 'انحذف' };
  }
  private async clearMaps(): Promise<GpLabResult> {
    const rs = list((await this.obj(P.maps, 'UPnPForwardings')).UPnPForwardings);
    if (rs.length) await this.del(P.maps, { UPnPForwardings: rs.map(x => ({ ...x, OperateType: 'delete' })) });
    return { msg: 'انحذفت' };
  }
  private async clearOffline(): Promise<GpLabResult> {
    const rs = list((await this.io.get(P.hosts))?.OfflineItems);
    if (!rs.length) return { msg: 'القائمة نظيفة' };
    await this.del(P.hosts, { Items: rs });
    await sleep(1000);
    if (list((await this.io.get(P.hosts))?.OfflineItems).length >= rs.length) throw new Error(`${P.hosts}: ${MISMATCH}`);
    return { msg: 'تم' };
  }

  private async setLan(f: Record<string, string>): Promise<GpLabResult> {
    const c = await this.obj(P.lan, 'LocalIpAddress');
    const ip = ipOf(f.ip, 'عنوان الراوتر'), from = ipOf(f.from, 'يبدأ من'), to = ipOf(f.to, 'ينتهي عند');
    const lease = int(f.lease, 3600, 86400, 'مدة حجز العنوان');
    const o = ip.split('.').map(Number), pre = (x: string) => x.split('.').slice(0, 3).join('.'), last = (x: string) => Number(x.split('.')[3]);
    if (o.slice(0, 2).join('.') !== String(c.LocalIpAddress).split('.').slice(0, 2).join('.')) throw noChange('أول رقمين من عنوان الراوتر ما يتغيّرون في صفحته — ما غيّرنا شي.');
    if (o[2] > 254 || o[3] < 1 || o[3] > 254) throw noChange('عنوان الراوتر: العنوان غير صحيح — ما غيّرنا شي.');
    if (pre(from) !== pre(ip) || pre(to) !== pre(ip)) throw noChange('بداية ونهاية التوزيع لازم يبدون بنفس أرقام عنوان الراوتر — ما غيّرنا شي.');
    if (last(from) < 2 || last(to) > 254 || last(to) < last(from)) throw noChange('بداية ونهاية التوزيع من 2 إلى 254 والنهاية أكبر — ما غيّرنا شي.');
    if (o[3] >= last(from) && o[3] <= last(to)) throw noChange('عنوان الراوتر داخل مدى التوزيع — غيّر البداية. ما غيّرنا شي.');
    const dhcp = f.dhcp === '1' ? 'Enable' : 'Disable';
    const moved = ip !== String(c.LocalIpAddress);
    return this.save(P.lan, {
      LocalIpAddress: ip, SubnetMask: c.SubnetMask, DhcpServerStatus: dhcp, LanStartIpAddress: from, LanEndIpAddress: to, LanLeasetime: like(c.LanLeasetime, lease),
    }, a => a?.LocalIpAddress === ip && a?.LanStartIpAddress === from && a?.LanEndIpAddress === to && isOn(a?.DhcpServerStatus) === (dhcp === 'Enable'),
    { wait: 3000, cut: moved ? `أرسلنا التغيير. غيّر عنوان الراوتر في التطبيق إلى ${ip}` : SENT_CUT });
  }
  /** newWanSetting: الصفحة ترسل "Router/NAT" و NAT=Enable و BridgeMode فاضي في وضع الراوتر */
  private async setMtu(f: Record<string, string>): Promise<GpLabResult> {
    const mtu = int(f.mtu, 1280, 1500, 'MTU');
    const c = await this.obj(P.wan, 'MTU');
    if (!/router/i.test(String(c.ConnectionMode)) || !isOn(c.NAT)) throw noChange('راوترك على وضع الجسر — غيّر MTU من صفحته. ما غيّرنا شي.');
    if (String(c.MTU) === String(mtu)) return { msg: 'تم' };
    return this.save(P.wan, {
      ConnectionMode: 'Router/NAT', NAT: 'Enable', BridgeMode: '', MGMTAndDataInterface: c.MGMTAndDataInterface, DeviceName: c.DeviceName, HostName: c.HostName, DomainName: c.DomainName, MTU: String(mtu), IPType: c.IPType,
    }, a => String(a?.MTU) === String(mtu), { wait: 3000, cut: SENT_CUT });
  }

  // ── الواي فاي ──
  private apRow(s: any, patch: Record<string, unknown>) {
    return {
      WlanStatus: s.WlanStatus === 'Enable' ? 'Enable' : '', Ssid: s.Ssid, CountryCode: s.CountryCode, Mode: s.Mode, ChannelBandwidth: s.ChannelBandwidth,
      ChannelMode: s.ChannelMode, Channel: s.Channel, TxPower: s.TxPower, MaxUsers: s.MaxUsers, Band: s.Band, IndexId: s.IndexId, ...patch,
    };
  }
  private async setAp(band: string, key: 'Mode' | 'ChannelBandwidth' | 'TxPower' | 'CountryCode', v: string): Promise<GpLabResult> {
    const find = (a: any) => list(a?.Settings).find(x => String(x?.Band) === band);
    const s = find(await this.io.get(P.ap));
    if (!s || s[key] === undefined) throw noChange('ما لقينا هالشبكة في راوترك — ما غيّرنا شي.');
    if (key === 'Mode' || key === 'ChannelBandwidth') {
      const pp = list((await this.io.get(P.para))?.Items).find(x => String(x?.Band) === band);
      if (!strs(key === 'Mode' ? pp?.Modes : pp?.ChannelBandwidths).includes(v)) throw noChange('الخيار مو في قائمة راوترك — ما غيّرنا شي.');
    }
    if (String(s[key]) === v) return { msg: 'تم' };
    return this.save(P.ap, { Settings: [this.apRow(s, { [key]: like(s[key], v) })] }, a => String(find(a)?.[key]) === v, { wait: 3000, cut: SENT_CUT });
  }
  private async setCountry(c: string): Promise<GpLabResult> {
    if (!strs((await this.io.get(P.country))?.Items).includes(c)) throw noChange('الخيار مو في قائمة راوترك — ما غيّرنا شي.');
    const bands = list((await this.io.get(P.ap))?.Settings).map(x => String(x?.Band));
    let r: GpLabResult = { msg: 'تم' };
    for (const b of bands) { r = await this.setAp(b, 'CountryCode', c); if (r.msg === SENT_CUT) return r; }
    return r;
  }
  private async setSecurity(o: { single?: boolean; band?: string; mode?: string }): Promise<GpLabResult> {
    const c = await this.obj(P.sec, 'Items');
    const items = list(c.Items).map(x => ({ ...x }));
    if (!items.length) throw noChange('ما لقينا هالشبكة في راوترك — ما غيّرنا شي.');
    const wasSingle = isOn(c.IsSingleSsid);
    let flag = c.IsSingleSsid;
    if (o.single !== undefined) {
      if (wasSingle === o.single) return { msg: 'تم' };
      flag = flipValue(c.IsSingleSsid, o.single);
    } else {
      const x = items.find(y => String(y.Band) === o.band);
      if (!x) throw noChange('ما لقينا هالشبكة في راوترك — ما غيّرنا شي.');
      if (String(x.SecurityMode) === o.mode) return { msg: 'تم' };
      const suite = (await this.io.get(P.cipher));
      const row = list(suite?.Items).find(y => String(y?.SecurityMode) === o.mode);
      if (!row || !this.secModes(suite).includes(String(o.mode))) throw noChange('الخيار مو في قائمة راوترك — ما غيّرنا شي.');
      if (String(x.PSKKey ?? '').length < 8) throw noChange('شبكتك بدون كلمة مرور — حط لها كلمة من مركز التحكم أول. ما غيّرنا شي.');
      const ciphers = strs(row.CipherMethods);
      x.SecurityMode = o.mode;
      if (ciphers.length && !ciphers.includes(String(x.WPACipher))) x.WPACipher = ciphers[0];
    }
    // مثل الصفحة: باسم واحد كل الشبكات تاخذ إعدادات الأولى
    if (isOn(flag)) for (const x of items.slice(1)) for (const k of ['Ssid', 'SecurityMode', 'WPACipher', 'PSKKey']) x[k] = items[0][k];
    return this.save(P.sec, { IsSingleSsid: flag, Items: items }, a => (o.single !== undefined ? isOn(a?.IsSingleSsid) === o.single : String(list(a?.Items).find(y => String(y?.Band) === o.band)?.SecurityMode) === o.mode), { wait: 3000, cut: SENT_CUT });
  }
  private async setWps(on: boolean): Promise<GpLabResult> {
    const c = await this.obj(P.wps, 'WpsEnable');
    if (isOn(c.WpsEnable) === on) return { msg: 'تم' };
    const mode = String(c.WpsMode || 'PBC');
    return this.save(P.wps, { WpsEnable: on ? 'Enable' : 'Disable', WpsMode: mode, ApPIN: mode === 'PBC' ? '' : c.ApPIN ?? '' }, a => isOn(a?.WpsEnable) === on, { cut: SENT_CUT });
  }

  // ── الوقت والحساب ──
  private async setTime(f: Record<string, string>): Promise<GpLabResult> {
    const c = await this.obj(P.gen, 'NtpEnable');
    const srv = String(f.srv ?? '').trim();
    if (f.ntp === '1' && !/^[\w.-]{3,64}$/.test(srv)) throw noChange('اكتب سيرفر الوقت مثل time.google.com — ما غيّرنا شي.');
    const body = {
      NtpEnable: flipValue(c.NtpEnable, f.ntp === '1'), TimeZone: f.tz || c.TimeZone, EnableSummerTime: f.dst === undefined ? c.EnableSummerTime : flipValue(c.EnableSummerTime, f.dst === '1'),
      NtpServer: srv, RefreshInternal: c.RefreshInternal, AutoRefreshEnable: c.AutoRefreshEnable,
    };
    return this.save(P.gen, body, a => isOn(a?.NtpEnable) === (f.ntp === '1') && String(a?.TimeZone) === String(body.TimeZone));
  }
  private async syncClock(): Promise<GpLabResult> {
    const a = new Date();
    await this.post('/setting/system/general/uselocalhosttime', { UseLocalHostTime: `${a.getFullYear()}-${a.getMonth() + 1}-${a.getDate()} ${a.getHours()}:${a.getMinutes()}:${a.getSeconds()}` });
    return { msg: 'أرسلنا وقت جوالك للراوتر' };
  }
  private async setPass(f: Record<string, string>): Promise<GpLabResult> {
    if (!f.old) throw noChange('اكتب الكلمة الحالية — ما غيّرنا شي.');
    if (f.nw !== f.again) throw noChange('الكلمتين الجديدة مو نفس بعض — ما غيّرنا شي.');
    if (!ADMIN_PASS.test(f.nw ?? '')) throw noChange('راوترك يطلب من 8 إلى 20: حرف كبير وصغير ورقم ورمز مثل @ أو # — ما غيّرنا شي.');
    await this.post('/user/passwd', { OldPassword: f.old, NewPassword: f.nw });
    return { msg: 'تغيّرت كلمة مرور الراوتر وحفظناها في التطبيق', savePassword: f.nw };
  }
  private async setDdns(f: Record<string, string>): Promise<GpLabResult> {
    const c = await this.obj(P.ddns, 'Service');
    const svc = f.svc || 'Disable';
    const ok = (a: any) => String(a?.Service || 'Disable') === svc;
    if (svc === 'Disable') return this.save(P.ddns, { Service: 'Disable', UserName: '', Password: '', HostName: '', Status: '', InternetIpAddress: '' }, ok);
    if (!strs((await this.io.get(P.ddnsList))?.Items).includes(svc)) throw noChange('الخيار مو في قائمة راوترك — ما غيّرنا شي.');
    if (!f.host?.trim() || !f.user?.trim()) throw noChange('اكتب اسم المضيف واسم المستخدم — ما غيّرنا شي.');
    const base = String(c.Service) === svc ? c : (await this.io.get(`/setting/system/ddnsservicedata?Service=${encodeURIComponent(svc)}`)) ?? {};
    const pass = f.pass || base.Password;
    if (!pass) throw noChange('اكتب كلمة مرور الخدمة — ما غيّرنا شي.');
    return this.save(P.ddns, { ...base, Service: svc, UserName: f.user.trim(), Password: pass, HostName: f.host.trim(), Status: base.Status ?? '', InternetIpAddress: base.InternetIpAddress ?? '' }, a => ok(a) && String(a?.HostName) === f.host.trim());
  }
  private async setSmsc(f: Record<string, string>): Promise<GpLabResult> {
    const n = String(f.num ?? '').replace(/[\s-]/g, '');
    if (!/^\+?\d{5,20}$/.test(n)) throw noChange('رقم المركز غير صحيح — ما غيّرنا شي.');
    const c = await this.obj(P.smsc, 'SmsCenterNumber');
    if (String(c.SmsCenterNumber) === n) return { msg: 'تم' };
    return this.save(P.smsc, { ...c, SmsCenterNumber: n }, a => String(a?.SmsCenterNumber) === n);
  }

  // ── الاختبارات ──
  private async ping(f: Record<string, string>): Promise<GpLabResult> {
    const to = String(f.to ?? '').trim();
    // الراوتر يمررها لأمر ping — أسماء وعناوين بس
    if (!/^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/.test(to)) throw noChange('اكتب موقع أو عنوان صحيح مثل 8.8.8.8');
    const r = await this.post('/setting/system/ping', { IpProtocol: 'ipv4', PingAddress: to, PingResult: '' }, 45000);
    const t = String(r?.PingResult ?? '').trim();
    if (!t) throw new Error('ping: الراوتر ما رجّع نتيجة');
    return { msg: t.split(/\r?\n/).filter(Boolean).slice(-6).join('\n').slice(0, 600) };
  }
  private async iperf(f: Record<string, string>): Promise<GpLabResult> {
    const c = await this.obj(P.iperf, 'ServerPort'), udp = f.proto === 'UDP';
    const sec = int(f.sec, 1, 60, 'المدة');
    const text = (v: unknown, what: string) => { const s = String(v ?? '').trim(); if (!/^[\w.]{1,16}$/.test(s)) throw noChange(`${what}: القيمة ناقصة — ما بدأنا.`); return s; };
    const r = await this.post(P.iperf, {
      ...c, ServerAddress: ipOf(f.ip, 'عنوان السيرفر'), ServerPort: int(f.port, 1024, 65535, 'منفذ السيرفر'), ManagementPort: int(f.mport, 1024, 65535, 'منفذ الإدارة'), MeasurementTime: sec,
      ProtocolType: udp ? 'UDP' : 'TCP', WindowSize: udp ? 0 : int(f.win, 1, 100_000_000, 'حجم النافذة'), TcpClientNumber: udp ? 0 : int(f.n, 1, 10, 'عدد الاتصالات'),
      DataLength: udp ? text(f.len, 'طول البيانات') : '', UdpBandwidth: udp ? text(f.bw, 'السرعة المطلوبة') : '',
    }, sec * 2000 + 30000);
    const row = (a: unknown, b: unknown) => `${a || '—'} · ${b || '—'}`;
    return { msg: `تنزيل: ${row(r?.DownlinkSpeed, r?.DownlinkLatency)}\nرفع: ${row(r?.UplinkSpeed, r?.UplinkLatency)}` };
  }

  // ── التحديث ──
  private async checkOta(): Promise<GpLabResult> {
    const r = await this.io.get('/update/otaupgrade/checkforupdate?OperateType=1', 30000);
    this.newVer = Number(r?.NewVersionStatus) === 2 ? String(r?.NewVersionString || '?') : '';
    return { msg: this.newVer ? `فيه نسخة أحدث: ${this.newVer}` : 'ما فيه نسخة أحدث' };
  }
  private async upgrade(): Promise<GpLabResult> {
    if (!this.newVer) throw noChange('افحص التحديث أول — ما غيّرنا شي.');
    try { await this.post('/update/httpupgrade/startupgrade', undefined, 20000); } catch (e) { if (!netFail(e) || expired(e)) throw e; }
    this.newVer = '';
    return { msg: 'بدأ التحديث. انتظر لين الراوتر يعيد التشغيل لحاله ولا تفصل الكهرباء.' };
  }
}
