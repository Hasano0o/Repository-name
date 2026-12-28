/**
 * ملفات الموديلات — التطبيق يعرف موديل الراوتر من أول ثانية (بدون كلمة مرور) ويضبط نفسه عليه:
 * أي طريقة كتابة تشتغل، هل يقبل تثبيت 5G، هل تثبيت البرج آمن.
 * كل ما ضبط موديل جديد مع مستخدم نضيفه هنا — والكل يستفيد.
 * ملف صافي بدون react-native (عليه اختبارات).
 */
export interface ModelProfile {
  /** مفتاح ثابت */
  id: string;
  /** الاسم اللي يشوفه المستخدم */
  label: string;
  brand: 'zte' | 'huawei' | 'zyxel' | 'fiberhome' | 'oppo' | 'greenpacket' | 'nokia' | 'dlink' | 'inseego' | 'ont' | 'openwrt' | 'mifi' | 'tplink' | 'jrd' | 'hwgw' | 'srt' | 'atel' | 'zlt' | 'aurora' | 'netgear' | 'mikrotik' | 'xiaomi';
  tech: '4G' | '5G';
  /** ZTE: طريقة الكتابة — goform (القديمة) أو ubus (أجهزة G5/الجيل الجديد) */
  write?: 'goform' | 'ubus';
  /** يقبل تثبيت ترددات 5G؟ (false = 5G يبقى تلقائي) */
  nrLock?: boolean;
  /** ملاحظة تطلع للمستخدم لو فيه شي يعرفه */
  note?: string;
  /** ZTE: حجب المواقع بنظام ثاني (قائمة مواقع مسموحة + قواعد الأجهزة) — أوامر URL_FILTER_* مو موجودة في صفحته */
  noUrlFilter?: boolean;
  /** ZTE: صفحة الجهاز تخفي «نوم الواي فاي» (WIFI_SLEEP_SUPPORT:!1 في config الموديل) والراوتر يرد failure */
  noWifiSleep?: boolean;
  /** جرّبناه مع مستخدم حقيقي */
  verified?: boolean;
  /**
   * القراءة شغالة بس أوامر الكتابة ما انثبتت (ولا تجربة ناجحة ولا كود صفحة الراوتر).
   * نوقف التغيير قبل ما يرسل أي أمر، برسالة واضحة — لين نضيف الأوامر الصحيحة من دليل.
   */
  writeUnverified?: boolean;
  /** مع writeUnverified: الأوامر اللي ثبتت من كود صفحة الراوتر نفسه — تنرسل، وغيرها يبقى محجوب */
  writeAllow?: string[];
  /** مع writeUnverified: رسالة الأمر المحجوب لو الصفحة نفسها ما فيها الميزة (بدل «نضيفها قريب») */
  blockMsg?: string;
  /** ZTE: مجموعة أوامر ترددات خاصة بالموديل (u30 = LTE_BAND_LOCK/NR_BAND_LOCK بقوائم أرقام) */
  cmdSet?: 'u30';
  /**
   * مقفول على اللي ثبت إنه يشتغل عنده — بدون أي بدائل أو تجارب.
   * أي إصلاح لموديل ثاني ما يمر على هذا الموديل أبداً.
   */
  pinned?: { ad: string; lteMask: 'short' | 'padded'; nrCmd: 'classic' | 'sansa' };
  /** ZTE: خيارات وضع الشبكة اللي يعرضها الجهاز نفسه (شاشته/صفحته) — بدلها نعرض القائمة العامة (فيها 5G SA) */
  netModes?: { value: string; label: string }[];
  /** ZTE: الترددات اللي تعرضها صفحة الجهاز نفسها (FREQUENCY_TYPE_*) — للعرض ولـ«فك التثبيت» لو ما نعرف الأصلية */
  pageBands?: { lte: number[]; nr: number[] };
  /** ZTE: الدخول باسم مستخدم + كلمة (goformId LOGIN_MULTI_USER) — الأمر LOGIN العادي مو موجود ويرد failure */
  multiUser?: boolean;
  /** ZTE: أمر LOGIN العادي بس لازم معه username — بدونه سيرفر الصفحة ينهار (MC7010D) */
  loginUser?: boolean;
  /** ZTE: تثبيت خلية 4G الآمن ينفتح بس لو العضو شغّل التجربة بنفسه (مزايا تجريبية) — لين يثبت ميداني */
  cellTrial?: boolean;
  /** ZTE: خدمات صفحة G5C Ooredoo (zte/g5c.ts) — إيقاف جهاز · لمبات الليل · إعادة تشغيل مجدولة · أوقات */
  g5cPage?: boolean;
}

import { U30_WRITES } from './zte/u30';

const P = (p: ModelProfile) => p;

export const MODELS = {
  mu5001: P({ id: 'mu5001', label: 'ZTE MU5001', brand: 'zte', tech: '5G', write: 'goform', nrLock: true, verified: true,
    // مجرّب على جهاز حسن (STC، BD_STCMU5001V1.0.2B04): توقيع MD5 · القناع القصير · أمر 5G القديم
    pinned: { ad: 'wa+cr', lteMask: 'short', nrCmd: 'classic' },
    // نفس قائمة «Network Selection» في شاشة الجهاز (صور حسن ٢١ نوفمبر): 5G/4G/3G · 5G NSA · 4G/3G · 4G only · 3G only
    // — ما فيها 5G SA (Only_5G) فما نعرضها. 3G only ما نعرضه (الـ 3G شبه متوقف عندنا ويعلق على LIMITED_SERVICE).
    netModes: [
      { value: '00', label: 'تلقائي (5G/4G/3G)' },
      { value: '0803', label: '5G NSA (4G + 5G)' },
      { value: 'WCDMA_AND_LTE', label: '4G/3G' },
      { value: '03', label: '4G فقط' },
    ] }),
  // MC801A Pro (BD_XCBZHKMC801A ProV1.0.0B03 · WEB_XCBZHKG5BV1.0.0B03، زين) — جهاز حسن ٣٠ أكتوبر:
  // صفحة G5 بس كل التغييرات goform (service.js بدون ubus، و /ubus/ = 404). SET_BEARER_PREFERENCE رد success
  // بتوقيع sha:wa+cr = SHA256↑(SHA256↑(wa+cr)+RD). قبل كان مصنّف ubus فكل تغيير يوقف برسالة G5.
  mc801aPro: P({ id: 'mc801a-pro', label: 'ZTE MC801A Pro', brand: 'zte', tech: '5G', write: 'goform', nrLock: true }),
  // MC801A العادي (ملف FULL ٣١ أكتوبر، فيرموير Elisa B06 على stc): goform، AD = md5(md5(wa+cr)+RD)، /ubus/ = 404،
  // قطع/وصل الاتصال اليدوي مرفوض (الصفحة ما تعرضه إلا ببعض أوضاع WAN) ← «آي بي جديد» بإعادة التشغيل
  // نسخة stc (BD_SASTCMC801AV1.0.0B15، ملف FULL ثاني) نفس التوقيع والأوامر · حجب المواقع: ADD_WHITE_SITE/CHILD_MAC_RULE_* بدل URL_FILTER_*
  // ٣١ أكتوبر (٧ ملفات FULL بعد إصلاح التوقيع): الكتابة شغالة على ٥ فيرمويرات — Elisa B06 · SASTC B15/B07 · SASTCOM…A1 B07 · HOLOLNE A1 B10:
  // BAND_SELECT · WAN_PERFORM_NR5G_BAND_LOCK · SET_BEARER_PREFERENCE · setWiFiChipAdvancedInfo كلها success
  mc801a: P({ id: 'mc801a', label: 'ZTE MC801A', brand: 'zte', tech: '5G', write: 'goform', nrLock: true, noUrlFilter: true, noWifiSleep: true, verified: true, cellTrial: true }),
  // تثبيت الخلية (٢٧ ديسمبر): MC801A وMC888 — القفل والفك 1/1 من صفحتهم المخفية hide/network_debug.js. العضو يفتحه بنفسه (cellTrial)
  mc888: P({ id: 'mc888', label: 'ZTE MC888', brand: 'zte', tech: '5G', write: 'goform', nrLock: true, cellTrial: true }),
  mc889: P({ id: 'mc889', label: 'ZTE MC889', brand: 'zte', tech: '5G', write: 'goform', nrLock: true }),
  // U30 Pro (STC، U30Pro_GEN_MEASV1.0.0B07 · cr_version MU5358): صفحته goform القديمة (require.js) — تقرير ٢٥ أكتوبر، @Mjeeduk
  // الكتابة: BAND_SELECT يرد «{}» (ما فيه معالج) بتوقيع صحيح، وsetAccessPointInfo يقول success وما يتغيّر شي (٢٥–٢٦ أكتوبر)
  // ٢٧ أكتوبر: وصل service.js (صفحة UFI mu3351) — الترددات بأوامر ثانية (LTE_BAND_LOCK/NR_BAND_LOCK) وتوقيع SHA256.
  // نسمح بس بالأوامر اللي في كود الصفحة (zte/u30.ts)؛ الواي فاي يبقى محجوب (كلماته مشفّرة AES-GCM في هالفيرموير)
  u30Pro: P({ id: 'u30-pro', label: 'ZTE U30 Pro', brand: 'zte', tech: '5G', write: 'goform', nrLock: true, writeUnverified: true,
    writeAllow: U30_WRITES, cmdSet: 'u30',
    note: 'الترددات ووضع الشبكة وإعادة التشغيل — من كود صفحة الراوتر (لسا ما انجرّبت ميداني). الواي فاي نضيفه قريب' }),
  // U30 Air (صفحة UFI «ufi/u30air» — ملف ٢٩ أكتوبر): نفس service.js حق U30 Pro — LTE_BAND_LOCK lte_band_lock / NR_BAND_LOCK nr_band_lock /
  // CELL_LOCK pci,earfcn,rat · التوقيع SHA256(wa_inner_version + cr_version). كان ينحسب «ZTE» عام ويرسل BAND_SELECT (مو موجود في صفحته).
  // نفس حذر U30 Pro: بس أوامر الصفحة، لين أول تجربة
  u30Air: P({ id: 'u30-air', label: 'ZTE U30 Air', brand: 'zte', tech: '5G', write: 'goform', nrLock: true, writeUnverified: true,
    writeAllow: U30_WRITES, cmdSet: 'u30',
    note: 'الترددات ووضع الشبكة وإعادة التشغيل — من كود صفحة الراوتر (لسا ما انجرّبت ميداني)' }),
  u10sPro: P({ id: 'u10s-pro', label: 'ZTE U10S Pro', brand: 'zte', tech: '4G', write: 'goform', nrLock: false, note: 'راوتر جيب 4G — ما فيه 5G' }),
  // G5C نسخة Ooredoo (BD_ORDTNG5CV1.0.0B07، تونس/الجزائر، 192.168.1.1) — ملف عضو ١٩ ديسمبر + ٣ ملفات قبله:
  // صفحة MC888x بس الدخول LOGIN_MULTI_USER (user + password). الترددات والأوضاع من config/cpe/MC888x/config.js حقه.
  // الكتابة goform من service.js: BAND_SELECT · WAN_PERFORM_NR5G_BAND_LOCK · SET_BEARER_PREFERENCE، وما فيه ubus ولا URL_FILTER.
  // G5C السعودي (SAG5C / ATEEBSAG5C) دخوله LOGIN العادي وشغال — ما يمر من هنا.
  g5cOoredoo: P({ id: 'zte-g5c-ooredoo', label: 'ZTE G5C', brand: 'zte', tech: '5G', write: 'goform', nrLock: true,
    noUrlFilter: true, noWifiSleep: true, multiUser: true, cellTrial: true, g5cPage: true,
    pageBands: { lte: [1, 3, 7, 8, 20, 40, 41, 42], nr: [1, 3, 8, 20, 28, 40, 41, 78] },
    netModes: [
      { value: '00', label: 'تلقائي (5G/4G/3G)' },
      { value: '0803', label: '5G NSA (4G + 5G)' },
      { value: '08', label: '5G فقط (SA)' },
      { value: 'WCDMA_AND_LTE', label: '4G/3G' },
      { value: '03', label: '4G فقط' },
    ] }),
  // MC7010 (أنتينا خارجية 5G، نسخة Three بريطانيا H3G_GB_MC7010DV1.0.0B08، 192.168.254.1) — ملفات عضو ٢٦–٢٧ ديسمبر:
  // LOGIN {username, password}. كنا نرسل بدون username ← الاتصال ينقطع والصفحة ترفض كل شي ثواني (dumps/…1227-1859).
  // service.js: BAND_SELECT · WAN_PERFORM_NR5G_BAND_LOCK · LTE_LOCK_CELL_SET · SET_BEARER_PREFERENCE (بدون واي فاي). AD عادي.
  mc7010: P({ id: 'zte-mc7010', label: 'ZTE MC7010', brand: 'zte', tech: '5G', write: 'goform', nrLock: true, noUrlFilter: true, noWifiSleep: true, loginUser: true }),
  zteG5: P({ id: 'zte-g5', label: 'ZTE (G5)', brand: 'zte', tech: '5G', write: 'ubus', nrLock: true }),
  // VORTEX-3 موديل M49 (Shenzhen WeWins، جيب 4G على 192.168.8.1) — ملف عضو ٢١ نوفمبر (dumps/mwqpc8524zk9yg):
  // صفحة ZTE goform (config.js: MODEL MF295N · DEVICE cpe/MF283U · نسخة النظام V3.Mobile.R…) — الدخول LD + WEB_ATTR_IF_SUPPORT_SHA256 مثل باقي ZTE.
  // service.js ما فيه BAND_SELECT ولا قفل برج ولا SET_BEARER_PREFERENCE ← قراءة بس لين تنجرّب الكتابة ميداني.
  vortexM49: P({ id: 'vortex-m49', label: 'VORTEX-3 (M49)', brand: 'zte', tech: '4G', write: 'goform', nrLock: false, writeUnverified: true,
    note: 'جيب 4G — ما يدعم تثبيت الترددات ولا البرج' }),
  // MF253V (راوتر 4G منزلي — Ooredoo الجزائر، ملف FULL ١٧ نوفمبر + شكوى عضو ٢٩ نوفمبر «ما يدمج ترددات»):
  // كان ينحسب «ZTE» عام (5G) ← التطبيق يعرض ترددات/دمج 5G ويرسل BAND_SELECT و NR5G_BAND_LOCK — كلها result=failure (١٠٠+ مرة).
  // service.js حقه ما فيه أي أمر تثبيت ترددات ولا برج (لا BAND_SELECT ولا LOCK) — الموجود: SET_BEARER_PREFERENCE (وضع الشبكة) ·
  // SCAN/SET_NETWORK · CONNECT/DISCONNECT · REBOOT_DEVICE · الرسائل · UPNP/DMZ · نوم الواي فاي. ولا فيه قراءة دمج (lte_ca_*).
  mf253v: P({ id: 'mf253v', label: 'ZTE MF253V', brand: 'zte', tech: '4G', write: 'goform', nrLock: false, writeUnverified: true,
    writeAllow: ['SET_BEARER_PREFERENCE', 'SCAN_NETWORK', 'SET_NETWORK', 'CONNECT_NETWORK', 'DISCONNECT_NETWORK', 'REBOOT_DEVICE',
      'SEND_SMS', 'DELETE_SMS', 'SET_MSG_READ', 'UPNP_SETTING', 'DMZ_SETTING', 'SET_WIFI_SLEEP_INFO'],
    blockMsg: 'راوترك ZTE MF253V ما يسمح بتثبيت الترددات أو البرج — صفحته نفسها ما فيها هالميزة، فالراوتر يختار التردد والدمج لحاله مع البرج. اللي تقدر تغيّره: وضع الشبكة، اختيار الشبكة، وإعادة التشغيل.',
    note: 'راوتر 4G — ما فيه 5G، وصفحته ما فيها تثبيت ترددات ولا برج' }),
  zte: P({ id: 'zte', label: 'ZTE', brand: 'zte', tech: '5G', write: 'goform' }),
  // MU5250 (zwrt): نفس درايفر U60 Pro بس فيرمويره يرفض gwl_bandlock (مو في ACL «web») — لسا ما تأكد ← كرت FULL يطلع
  mu5250: P({ id: 'mu5250', label: 'ZTE MU5250', brand: 'zte', tech: '5G', write: 'ubus', nrLock: true, note: 'تثبيت 5G يسري على وضع SA بس' }),
  // MU5252 «TOPFLOW» (المدار/ليبيا ٨ نوفمبر): نفس منصة MU5250 — gwl_bandlock يرد [2] (خانات غلط) والكتابة Access denied
  mu5252: P({ id: 'mu5252', label: 'ZTE MU5252', brand: 'zte', tech: '5G', write: 'ubus', nrLock: true, note: 'تثبيت 5G يسري على وضع SA بس' }),
  u60Pro: P({ id: 'u60-pro', label: 'ZTE U60 Pro', brand: 'zte', tech: '5G', write: 'ubus', nrLock: true, verified: true, note: 'تثبيت 5G يسري على وضع SA بس' }),
  zteNg: P({ id: 'zte-ng', label: 'ZTE (الجيل الجديد)', brand: 'zte', tech: '5G', write: 'ubus' }),
  h158: P({ id: 'h158', label: 'Huawei H158-381', brand: 'huawei', tech: '5G', nrLock: false, note: 'يقبل تثبيت 4G بس — 5G يبقى تلقائي' }),
  h168: P({ id: 'h168', label: 'Huawei H168-383 (5G CPE Ultra 6)', brand: 'huawei', tech: '5G' }),
  huawei: P({ id: 'huawei', label: 'Huawei', brand: 'huawei', tech: '5G' }),
} as const;

/** ZTE goform: من wa_inner_version (مثل BD_XCBZHKMC801A ProV1.0.0B03) و web_version (مثل WEB_…G5BV1.0.0B03) */
export function identifyZte(wa?: string, web?: string, hw?: string): ModelProfile {
  const s = `${wa ?? ''} ${hw ?? ''}`;
  if (/MU5001/i.test(s)) return MODELS.mu5001;
  if (/MU5250/i.test(s)) return MODELS.mu5250;
  if (/MU5252|TOPFLOW/i.test(s)) return MODELS.mu5252;
  if (/U60/i.test(s)) return MODELS.u60Pro;
  // MU3351 = منصة صفحة U30 Pro (config.js: DEVICE "ufi/mu3351") — تقرير ٢٧ أكتوبر
  if (/U30\s*Air/i.test(s)) return MODELS.u30Air;
  if (/U30\s*Pro|MU5358|MU3351/i.test(s)) return MODELS.u30Pro;
  if (/U10S\s*Pro/i.test(s)) return MODELS.u10sPro;
  if (/VORTEX|MF295N|V3\.Mobile/i.test(s)) return MODELS.vortexM49;
  if (/MF253V/i.test(s)) return MODELS.mf253v;
  if (/MC7010/i.test(s)) return MODELS.mc7010;
  if (/MC801A\s*Pro/i.test(s)) return MODELS.mc801aPro;
  // قبل فحص G5 العام (web_version يطلع بعد الدخول وفيه G5 ← كان ينحسب ubus)
  if (/_ORD[A-Z]*G5C/i.test(s)) return MODELS.g5cOoredoo;
  // صفحة G5 (WEB_…G5…) = عائلة جديدة: تقرا goform وتكتب ubus
  if (/(^|_)WEB_\w*G5/i.test(web ?? '') || /G5[A-Z]?V\d/i.test(web ?? '')) {
    const m = s.match(/(MC\d{3}[A-Z]?(?:\s*Pro)?)/i);
    return m ? { ...MODELS.zteG5, id: 'zte-g5-' + m[1].toLowerCase().replace(/\s+/g, ''), label: 'ZTE ' + m[1].toUpperCase().replace(/PRO$/i, 'Pro') } : MODELS.zteG5;
  }
  if (/MC801A/i.test(s)) return MODELS.mc801a;
  if (/MC888/i.test(s)) return MODELS.mc888;
  if (/MC889/i.test(s)) return MODELS.mc889;
  const m = s.match(/\b((?:MC|MU|MF|U)\d{2,4}[A-Z]{0,2}(?:\s*Pro)?)/i);
  return m ? { ...MODELS.zte, id: 'zte-' + m[1].toLowerCase().replace(/\s+/g, ''), label: 'ZTE ' + m[1] } : MODELS.zte;
}

/** هواوي: من devicename في device/basic_information أو device/information */
export function identifyHuawei(name?: string): ModelProfile {
  const n = (name ?? '').trim();
  if (/H158/i.test(n)) return MODELS.h158;
  if (/H168/i.test(n)) return MODELS.h168;
  if (n) return { ...MODELS.huawei, id: 'huawei-' + n.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label: 'Huawei ' + n };
  return MODELS.huawei;
}
