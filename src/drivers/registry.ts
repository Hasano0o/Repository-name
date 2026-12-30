import { RouterDriver } from './types';
import { HuaweiDriver } from './huawei';
import { ZteDriver } from './zte';
import { ZteNgDriver } from './zteng';
import { ZyxelDriver } from './zyxel';
import { FiberhomeDriver } from './fiberhome';
import { OppoDriver } from './oppo';
import { GreenPacketDriver } from './greenpacket';
import { NokiaDriver } from './nokia';
import { NokiaFwaDriver } from './nokia/fwa';
import { ZteUfiDriver } from './zteufi';
import { ZteReqprocDriver } from './zteufi/reqproc';
import { ZltTozedDriver } from './zteufi/tozed';
import { LuciDriver } from './luci';
import { StcAxDriver } from './stcax';
import { DlinkDriver } from './dlink';
import { InseegoDriver } from './inseego';
import { NetgearDriver } from './netgear';
import { HuaweiOntDriver } from './hgont';
import { HuaweiWifiDriver } from './hwwifi';
import { ZteOntDriver } from './ztont';
import { ZteLuaDriver } from './ztlua';
import { Fg360Driver } from './fg360';
import { M2aDriver } from './m2a';
import { TplinkDriver } from './tplink';
import { TplinkMrDriver } from './tpmr';
import { TplinkSuDriver } from './tpsu';
import { TplinkDecoDriver } from './deco';
import { TplinkAxDriver } from './tpax';
import { JrdDriver } from './jrd';
import { HuaweiGwDriver } from './hwgw';
import { SrtDriver } from './srt';
import { AuroraDriver } from './aurora';
import { AtelSchdDriver } from './atel';
import { AtelOamDriver } from './atel/oam';
import { ZltDriver } from './zlt';
import { ZltVueDriver } from './zlt/vue';
import { UnknownDriver } from './unknown';
import { MikrotikDriver } from './mikrotik';
import { MiwifiDriver } from './miwifi';
import { DeviceDriver } from './device';
import { DemoDriver } from './demo';

// ═══ OpenWrt ═══
// OpenWrt يمسكه LuciDriver (بشريحة أو بدون — luci/plain.ts). ملف `openwrt/index.ts` stub فقط
// (detect ترجع false دائماً). إبقاؤها في registry يعني طلبي شبكة ميتين
// في كل `detectDriver()` — بطيء بلا فائدة.
// نحتفظ بالملفات للمستقبل، لكن نستثنيها من الـ factories النشطة.
const factories: (() => RouterDriver)[] = [
  // «هذا الجهاز» أول — detect يرجع false فوراً لأي عنوان غير device (بدون شبكة)
  () => new DeviceDriver(),
  // «راوتر تجريبي» — detect يرجع true بس للعنوان demo (بدون شبكة)
  () => new DemoDriver(),
  // لوحة FG360 (AW1000 — 5G CPE، :8088/cgi-bin/api.cgi) — قبل الكل: على المنفذ 80 فيه LuCI تعلق وتضيّع وقت الباقين.
  // يدق على :8088 بس (مهلة 2.5ث) — راوتر ما فيه هالمنفذ يرفض فوراً
  () => new Fg360Driver(),
  // ZLT / SIMCom «war» (X10 · X21 · X28 Pro · VN007+ · X300A، /cgi-bin/http.cgi JSON، دخول sha256(token+كلمة)) — من ملفات «مو مدعوم؟» لـ ٤ أعضاء (٢١ نوفمبر).
  // مبكر (مثل FG360): طلب واحد «/» بمهلة ٣ث يكفي يعرفه. X300A عند عضو علق على «نتعرّف على نوع الراوتر» — كان آخر القائمة
  // وكل درايفر قبله يدق مساراته على راوتر ZLT وينتظر المهلة.
  () => new ZltDriver(),
  // ZLT بالواجهة الجديدة Vue (S200 «inwi» المغرب · C100A) — نفس http.cgi بأوامر UUID. من كود صفحته (ملفين «مو مدعوم؟»، ٢٥ ديسمبر)، لسا ما انجرّب ميداني
  () => new ZltVueDriver(),
  // هواوي واي فاي (WiFi BE3 · AX · WS — 192.168.3.1، بدون شريحة): /html/index.html فيها csrf_param + g_userScram + cat_enc.js.
  // قبل هواوي الشريحة عشان ما يحاول عليه. من ملفات «مو مدعوم؟» (٤ ديسمبر). دخول SCRAM + الجهاز + الأجهزة، لسا ما انجرّب ميداني
  () => new HuaweiWifiDriver(),
  () => new HuaweiDriver(),
  () => new ZteDriver(),
  // ZTE الجيل الجديد (U60 Pro / MU5250 …) — ubus بدل goform. قراءة بس للحين
  () => new ZteNgDriver(),
  // ZTE القديم (راوترات الجيب 4G «UFI» — بدون wa_inner_version، دخول بـ username) — درايفر لحاله عشان ما يلمس MU5001
  () => new ZteUfiDriver(),
  // نفس واجهة ZTE القديمة بس على /reqproc/proc_get · proc_post (Cool4G E815A، 192.168.100.1) — من ملفات «مو مدعوم؟» لعضوين (٤ و١٠ ديسمبر). دخول + إشارة + FULL
  () => new ZteReqprocDriver(),
  // ZLT القديم من Tozed (P11H · M30T، 192.168.0.1) — نفس /reqproc بس يرد على طلبات الصفحة بالحرف. بعد Cool4G عشان ما يلمسه
  () => new ZltTozedDriver(),
  // زيكسل (صفحة Web-Based Configurator الجديدة) — قراءة بس للحين
  () => new ZyxelDriver(),
  // FiberHome 5G CPE (واجهة Vue، /api/tmp/FHAPIS) — من ملفات صفحة حقيقية (٢٦ أكتوبر)، لسا ما انجرّب ميداني
  () => new FiberhomeDriver(),
  // OPPO 5G CPE (T1a — زين، /api/... مشفّر AES-CTR + RSA) — من ملفات صفحة حقيقية (٢٦ أكتوبر)، لسا ما انجرّب ميداني
  () => new OppoDriver(),
  // Green Packet 5G CPE (E5-250MK — زين، /web/v1 JSON) — من ملفات صفحة حقيقية (٢٦ أكتوبر)، لسا ما انجرّب ميداني
  () => new GreenPacketDriver(),
  // Nokia FastMile 5G Gateway (3.1 — Angular /web_whw/، *_web_app.cgi) — من ملفات صفحة حقيقية (٢٧ و٣١ أكتوبر)، لسا ما انجرّب ميداني
  () => new NokiaDriver(),
  // Nokia FastMile 6.1 (Angular جديد بدون main-es2015، دخول بـ salt، ubus service_function) — درايفر لحاله، من ملفات صفحة عضو (٣١ أكتوبر)
  () => new NokiaFwaDriver(),
  // STC 5G AX3600 (OpenWrt + واجهة Vue، JSON على svcrunner) — قبل LuCI القديم. من ملفات صفحة عضو (١٤ نوفمبر)، لسا ما انجرّب ميداني
  () => new StcAxDriver(),
  // سلام HomeFi Max الخارجي (Asiatelco JW515، 192.168.100.1، واجهة /schd/ + REST /rest/1.0/، دخول sha1) — من ملفات «مو مدعوم؟» (٢٠ نوفمبر). دخول + قراءة + FULL
  // سلام HomeFi Max بالفيرموير الجديد (/action/login + RSA، _request.xml OAM) — تسجيل «سجّل صفحة راوترك» ١٢ ديسمبر. قبل /schd/ لأن «/» نفسها
  () => new AtelOamDriver(),
  () => new AtelSchdDriver(),
  // OpenWrt / LuCI القديم (5G CPE Pro 7 — ١ نوفمبر): الدخول + ملفات FULL، والإشارة بعد ما نشوف صفحاتها
  () => new LuciDriver(),
  // D-Link DWR-2000M / DWR-3000M (React «cpe-webui»، JSON على /acfun/، دخول HMAC-MD5) — من ملفات صفحة ٣ أعضاء (٣١ أكتوبر). قراءة بس للحين
  () => new DlinkDriver(),
  // Inseego MiFi 8000 / 8800L (Verizon Jetpack) و M2000 — /srv/status بدون دخول، الدخول sha1. قراءة بس للحين (٧ نوفمبر)
  () => new InseegoDriver(),
  // Netgear Nighthawk (MR1100 «M1» · MR2100 · M5 — /api/model.json + فورم /Forms/config بـ secToken) — من ملفات أعضاء (٣١ أكتوبر، نوفمبر)، ١٢ ديسمبر.
  // التعرّف من «/» (NetgearStrings.js) بطلب واحد. إشارة/دمج/أجهزة/حظر/رسائل/آي بي جديد + باقات الترددات واختيار الشبكة (تجريبي). لسا ما انجرّب ميداني
  () => new NetgearDriver(),
  // هواوي فايبر (ONT: DG8245V · HG8245 · LG8245X6) — /login.cgi بكلمة base64. الدخول + FULL بس للحين (٧ نوفمبر)
  () => new HuaweiOntDriver(),
  // ZTE فايبر F660 (١٥ نوفمبر): صفحة Frm_Username — ما تتلخبط مع ZTE الشريحة (goform/ubus)
  () => new ZteOntDriver(),
  // ZTE الواجهة الجديدة «loginData» (ZXHN H188A V6 — مودم DSL من WE/فودافون مصر، ١٢ ديسمبر): دخول sha256(كلمة+رمز) + FULL بس
  () => new ZteLuaDriver(),
  // جيب M2A-77 (٨ نوفمبر): بصمته ipaddr.js بمنفذ الأوامر — قبل Unknown
  () => new M2aDriver(),
  // TP-Link 4G/5G نسخة GDPR (Archer NX200 — ١٥ نوفمبر): http «ترحيب» والواجهة https، /cgi/getGDPRParm + AES/RSA. الدخول + قراءة أولية + FULL
  // TP-Link 4G القديمة (TL-MR100 — ٢١ نوفمبر): oid_str.js + encrypt.js بدون gdprProxy، دخول /cgi/login?data&sign والأوامر بالصيغة القديمة — قبل NX200
  () => new TplinkMrDriver(),
  () => new TplinkDriver(),
  // TP-Link واي فاي بالواجهة الجديدة (Archer C50 الجديد/C54/C6/C24/C64/C80 — تسجيلات أعضاء، ٢٥ ديسمبر). دخول + أجهزة، بدون كتابة
  () => new TplinkSuDriver(),
  // TP-Link Deco (BE65 · X50-5G — ملفات ٣ أعضاء، ٢٦ ديسمبر): /webpages/ + luci مشفّر. دخول + قراءة، لسا ما انجرّب ميداني
  () => new TplinkDecoDriver(),
  // TP-Link Archer AX / BE / C6 الجديد (٣٠ ديسمبر): نفس الواجهة برد {success,data}. دخول + قراءة، لسا ما انجرّب ميداني
  () => new TplinkAxDriver(),
  // عائلة فيرموير JRD/webapi (HH10E وغيره — واجهة Vue، /jrd/webapi JSON-RPC، دخول scramble authType2) — من ملفات صفحة عضو (١٦ نوفمبر). دخول + قراءة، لسا ما انجرّب ميداني
  () => new JrdDriver(),
  // هواوي البوابة القديمة E5172 (V200R001 — /index/login.cgi بكلمة RSA ثابتة) — من ملفات «مو مدعوم؟» (١٧ نوفمبر). دخول + الحالة + FULL
  () => new HuaweiGwDriver(),
  // زين SRT858M (واجهة «5G Device»: goform/action JSON + تشفير MG اختياري، دخول hmac-md5) — من ملفات «مو مدعوم؟» (١٧ نوفمبر). دخول + الحالة + FULL
  () => new SrtDriver(),
  // STC 5G CPE «Aurora C082 Pro» (5G Enterprise — ubus عبر /api.cgi، دخول hex_md5(rand+كلمة)) — من ملف «مو مدعوم؟» عضو (٢ نوفمبر، البناء ٦ ديسمبر).
  // الإشارة/الدمج/الأجهزة/الاستهلاك/الترددات/الواي فاي/الرسائل من كود صفحته — لسا ما انجرّب ميداني
  () => new AuroraDriver(),
  // جيب 4G بإطار ASR نفسه (SAM 4G، ملف «مو مدعوم؟» ٧ ديسمبر) — دخول (md5(rand+كلمة صغيرة)) + الشبكة، بدون كتابة
  () => new AuroraDriver('asr'),
  // شاومي / ريدمي بالنظام الأصلي (MiWiFi) — دخول من ملف عضو (Mi Router 4C، ٨ ديسمبر)، وباقي الأوامر من مشاريع مفتوحة. لسا ما انجرّب ميداني (٢٨ ديسمبر)
  () => new MiwifiDriver(),
  // MikroTik RouterOS 7 — REST API من التوثيق الرسمي. طلب واحد «/». لسا ما انجرّب ميداني (٢٨ ديسمبر)
  () => new MikrotikDriver(),
  () => new UnknownDriver(),
];

/**
 * مهلة لكل درايفر — بعض الراوترات (ZLT X300A عند عضو ٢١ نوفمبر) ما ترد على مسارات غريبة وتخلي الاتصال معلّق،
 * و«نتعرّف على نوع الراوتر» يدور بدون نهاية. بعد المهلة ننتقل للي بعده (والطلب المعلّق ينقطع بمهلته الخاصة).
 */
export const DETECT_TIMEOUT_MS = 10_000;

export async function detectDriver(host: string): Promise<RouterDriver | null> {
  for (const make of factories) {
    const d = make();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<boolean>(res => { timer = setTimeout(() => res(false), DETECT_TIMEOUT_MS); });
      if (await Promise.race([d.detect(host).catch(() => false), timeout])) return d;
    } catch {
      // لا نوقف — نجرب التالي
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return null;
}

/** الدرايفرات الحقيقية في هالنسخة (بدون «هذا الجهاز» والتجريبي والاحتياطي) — «برمج لي جهازي» يرسلها للرسيفر */
export function driverIds(): string[] {
  return factories.map(make => make().id).filter(id => id !== 'unknown' && id !== 'device' && id !== 'demo');
}

export function driverById(id: string): RouterDriver | null {
  for (const make of factories) {
    const d = make();
    if (d.id === id) return d;
  }
  return null;
}
