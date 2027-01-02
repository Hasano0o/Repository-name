import type { NetStandard } from './huawei/netStandard';
export type { NetStandard } from './huawei/netStandard';
import type { LockSnapshot } from './lockSnapshot';
import type { ModInfo } from './mods';
export type { LockSnapshot } from './lockSnapshot';
export type Capability =
  'signal' | 'devices' | 'reboot' | 'bandLock' | 'sms' | 'usage'
  | 'block' | 'traffic' | 'cells';

export interface DslStatus { line: import('./ztlua/parse').DslLine; wifiWarn: string[] }
export interface Uplink {
  /** Ethernet · …  (AccessType) */
  access: string;
  connected: boolean;
  /** عنوان الجهاز اللي قبله في الشبكة المحلية (192.168.225.1) — من DNS/البوابة الخاصة */
  upstream?: string;
  /** آي بي الـ WAN (في Bridge = آي بي الشركة) */
  wanIp?: string;
  /** حالة خط النت نفسه لو الراوتر يعطيها (زيكسل EX) — تطلع بطاقة «خط الإنترنت» */
  line?: LineInfo;
}
/** خط النت الداخل للراوتر: نوع المنفذ وسرعة الكيبل ومدة الاتصال — مو قوة ضوء */
export interface LineInfo {
  kind: 'eth' | 'sfp' | 'pon' | 'dsl' | 'usb';
  /** كيبل منفذ WAN راكب؟ */
  cable?: boolean;
  /** سرعة منفذ WAN بالميقا (100 / 1000) */
  mbps?: number;
  half?: boolean;
  upSecs?: number;
  ppp?: boolean;
}

export interface Signal {
  network?: string; band?: string; cellId?: string; pci?: string; earfcn?: string;
  /** رقم المنطقة (Tracking Area) — مع Cell ID يعرّف البرج في قواعد الأبراج (OpenCelliD) */
  tac?: string;
  dlBandwidth?: string; ulBandwidth?: string;
  rsrp?: number; rsrq?: number; sinr?: number; rssi?: number;
  nrBand?: string; nrPci?: string; nrArfcn?: string; nrDlBandwidth?: string;
  nrRsrp?: number; nrRsrq?: number; nrSinr?: number;
  /** قوة تغطية 5G المتاحة (0–5) حتى لو الوصلة خاملة */
  nrAvailable?: number;
  /** الراوتر يقول 5G نشط (NSA/SA) حسب CurrentNetworkTypeEx — حتى لو nrRsrp فاضي */
  nrActiveFromStatus?: boolean;
  /** صحة الوصلة: CQI (0–15) وسرعة الترميز MCS وقوة الإرسال وعدد المسارات */
  cqi?: number; dlMcs?: number; ulMcs?: number; txPower?: number; dlStreams?: number;
  nrCqi?: number; nrDlMcs?: number; nrUlMcs?: number; nrTxPower?: number; nrRank?: number;
  /** رقم موقع البرج الفعلي */
  enodebId?: string;
  /** عدد النواقل المدموجة (CA) حين يكشفها الجهاز بعرض النطاقات بدل خلايا منفصلة */
  caCount?: number;
  /** مجموع عرض النطاق المدموج بالـ MHz */
  caBandwidthMhz?: number;
}

export interface NetworkInfo {
  operator?: string; connected?: boolean; mode?: string;
  /** رمز الشبكة الحالية MCC+MNC (42004 زين السعودية · 41902 زين الكويت) لو الراوتر يعطيه */
  plmn?: string;
  /** true = الراوتر يدعم 5G، false = 4G فقط (مؤكد)، undefined = ما نعرف */
  supports5g?: boolean;
  /**
   * حالة الشريحة لو فيها مشكلة (٦ ديسمبر — عضو ZTE SmarTone: الصفحة قالت «No SIM» والتطبيق قال «الأبراج طايحة — رجّع الإشارة»):
   * absent = ما فيه شريحة/ما انقرت · pin/puk = تنتظر رمز · nck = الجهاز مقفول على شبكة (يبي كود فك). undefined = سليمة/ما نعرف.
   */
  sim?: 'absent' | 'pin' | 'puk' | 'nck';
}
/** قراءة حرارة وحدة: key ثابت للتخزين، label للعرض */
export interface DeviceTemp { key: string; label: string; c: number }
/** بطارية الراوتر (راوترات الجيب/البطارية) — percent ٠–١٠٠ · charging = قاعد يشحن الحين */
export interface BatteryInfo { percent: number; charging?: boolean; plugged?: boolean; tempC?: number }
export interface Traffic {
  downBytesPerSec: number; upBytesPerSec: number; connectedSecs: number;
  /** تنزيل/رفع هالاتصال (من آخر ما اتصل الراوتر) — لو الراوتر يعطيه */
  sessionDownBytes?: number; sessionUpBytes?: number;
}
/** راديو واي فاي واحد (2.4 أو 5) وقناته الحالية — '0' = تلقائي */
export interface WifiRadio {
  band: '2.4' | '5';
  channel: string;
  /** القنوات المسموحة لو الراوتر يعطينا قائمة */
  allowed?: string[];
  /** نقدر نغيّرها من التطبيق؟ */
  writable: boolean;
}

/** ضبط الواي فاي المتقدم لنطاق: القناة والعرض وقوة الإرسال (هواوي HG8145X6-10 — ٢٠ ديسمبر ٢٠٢٦) */
export interface WifiTuning {
  band: '2.4' | '5';
  channel: string; auto: boolean; width: string; power: number;
  channels: string[]; widths: { v: string; label: string }[]; powers: number[];
}

/** إعدادات «مركز التحكم» — كل حقل موجود بس لو الراوتر يدعمه */
export interface RouterExtras {
  /** cone = مفتوح (أفضل للألعاب)، symmetric = مقيّد */
  nat?: 'cone' | 'symmetric';
  upnp?: boolean;
  dmz?: { on: boolean; ip: string };
  /** أنوار الراوتر شغّالة؟ (تشغيل/إطفاء بدون جدول — FiberHome) */
  led?: boolean;
  /** إطفاء أنوار الراوتر بالليل — الوقت HH:MM */
  ledNight?: { on: boolean; start: string; end: string };
  /** إعادة تشغيل تلقائية — from/to بالدقائق من منتصف الليل */
  autoReboot?: { on: boolean; everyDays: number; from: number; to: number };
  /** منافذ فتحتها الألعاب/الأجهزة عبر UPnP */
  upnpMaps?: { app: string; ip: string; port: string; proto: string }[];
  /** شبكة الضيوف — offHours: 0 = بدون إطفاء، 4 ساعات، 24 = يوم */
  guest?: { on: boolean; name: string; open: boolean; offHours: number; remainSecs?: number; noTimer?: boolean };
  /** تشغيل/إطفاء كل شبكة واي فاي */
  bands?: { band: '2.4' | '5'; on: boolean }[];
  /** نعرض حالة الشبكات بس — ما نعرف أمر تشغيلها على هالراوتر (TP-Link Archer AX) */
  bandsReadOnly?: boolean;
  /** مدة تشغيل الراوتر كما يرجعها (مثل 3:12:05 أو 2 يوم) */
  uptime?: string;
  /** أوقات النت للأجهزة — الجهاز يشتغل عليه النت بس داخل الوقت. days: ٧ خانات تبدأ بالاثنين */
  timeRules?: TimeRule[];
  timeRuleMax?: number;
  /** حجب المواقع — macs فاضية = على كل الأجهزة */
  urlBlocks?: { url: string; macs: string[] }[];
  /** الحجب ينضبط لجهاز لحاله (هواوي) — غيره على كل الأجهزة */
  urlBlockPerDevice?: boolean;
  /** أكثر عدد مواقع تسمح به صفحة الراوتر — undefined = ما نعرف */
  urlBlockMax?: number;
  /** فلتر المواقع أو جدار الحماية طافي في الراوتر ← الحجب ما يشتغل (قراءة بس) */
  urlFilterOff?: boolean;
  /** نقدر نشغّله من التطبيق (enableUrlFilter) */
  urlFilterCanOn?: boolean;
  /** الفلتر على «المسموح بس» — ما نعرض القائمة ولا نكتب */
  urlFilterWhite?: boolean;
  /** صفحته ما تقبل «-» في اسم الموقع (D-Link) */
  urlBlockNoDash?: boolean;
  /** يرجّع الاتصال لحاله لو طاحت الخدمة (No Service) */
  autoRecover?: boolean;
  /** الواي فاي ينام بعد كذا دقيقة بدون أجهزة — -1 = دايماً شغّال (راوترات البطارية) */
  wifiSleep?: number;
  /** شبكات الواي فاي الأساسية (بدون الضيوف) — للتعديل على الاسم وكلمة المرور */
  wifiNets?: { index: string; band: '2.4' | '5'; name: string; secured: boolean }[];
  /** ZTE TopFlow: يشتغل من الكهرباء مباشرة بدون ما يشحن البطارية (يحمي البطارية لو الراوتر دايم على الشاحن) */
  directPower?: boolean;
  /** ZTE TopFlow: مراقبة الاتصال — لو فشل الـ ping كذا مرة ورا بعض الراوتر يعيد تشغيل نفسه */
  netWatch?: { on: boolean; url: string; times: number; gapSec: number };
  /** صحة الجهاز: البطارية والحرارة (°م) — throttle = الراوتر قاعد يخفّف قوته بسبب الحرارة */
  health?: { battery?: number; charging?: boolean; tempC?: number; throttle?: boolean };
  /** منافذ مفتوحة يدوي لجهاز — undefined = الراوتر ما يدعمها من التطبيق */
  ports?: PortRule[];
  portMax?: number;
  /** الراوتر ما عنده آي بي عام ← المنفذ ما ينوصل له من برّا البيت */
  behindNat?: boolean;
  /** أجهزة لها آي بي ثابت */
  fixedIps?: FixedIp[];
  fixedMax?: number;
  /** الراوتر يحدّث نظامه لحاله */
  autoUpdate?: boolean;
}
export interface PortRule { name: string; on: boolean; ip: string; from: number; to: number; lanFrom?: number; proto: 'both' | 'tcp' | 'udp' }
export interface FixedIp { mac: string; ip: string; name: string }

export interface TimeRule { id: string; mac: string; on: boolean; days: string; start: string; end: string; raw?: string }

/** كيف الجهاز داخل على الراوتر — من الراوتر نفسه، مو تخمين */
export type WifiKind = '2.4' | '5' | '6' | 'wired';
export interface ConnectedDevice {
  mac: string; ip?: string; name?: string; blocked?: boolean;
  wifi?: WifiKind;
  /** الاسم اللي الجهاز يعرّف فيه نفسه — لما name يكون اسم مكتوب في الراوتر */
  hostName?: string;
}
/** حد سرعة جهاز بالكيلوبت — 0 = بدون حد */
export interface SpeedLimit { downKbps: number; upKbps: number }
export interface Usage {
  downloadBytes: number; uploadBytes: number;
  /** مدة الاتصال هالشهر بالثواني — لو الراوتر يعطيها */
  monthSecs?: number;
}
export interface NetworkModeOption { value: string; label: string; }
export interface DeviceUsage { mac: string; name?: string; ip?: string; down: number; up: number; total: number }
export interface DeviceUsageReport {
  enabled: boolean; list: DeviceUsage[]; canEnable: boolean;
  /** الأرقام بايت مؤكدة وتراكمية ← نحسب منها اليوم/الأسبوع/الشهر */
  exact?: boolean;
}

export interface ModemSignal {
  key: string; label: string;
  /** المودم مطفي من الراوتر (وضع الطيران حقه) */
  off?: boolean;
  network?: string; band?: number; earfcn?: number; pci?: number; cellId?: string;
  rsrp?: number; rsrq?: number; sinr?: number; rssi?: number;
}

/** قراءة الفايبر الضوئية (هواوي ONT) */
export interface OpticReading {
  rx?: number; tx?: number; tempC?: number; voltageMv?: number; biasMa?: number; linkOk: boolean;
  /** الراوتر نفسه يقول إن النت داخل له من كيبل إيثرنت ← ما فيه قراءة ضوء أصلاً */
  viaEthernet?: boolean;
}

export interface DeviceDetails {
  model?: string; imei?: string; software?: string; hardware?: string;
  wanIp?: string; dns?: string; operator?: string; simStatus?: string;
}

export interface CellTower {
  kind: 'serving' | 'secondary' | 'neighbor';
  tech: 'LTE' | 'NR';
  arfcn?: string;
  band?: number;
  pci?: string;
  cellId?: string;
  rsrp?: number;
  rsrq?: number;
  sinr?: number;
  rssi?: number;
}

export interface DataPlan {
  startDay: number;
  limitBytes: number;
  monthThreshold: number;
}
export interface CellLockTarget {
  tech: 'LTE' | 'NR';
  band?: number;
  arfcn?: string;
  pci: string;
}
export interface ActiveLock {
  bands: number[];
  nrBands: number[];
  pci?: string;
}
export interface CellLockState {
  pci?: string;
  band?: number;
  arfcn?: string;
  tech?: 'LTE' | 'NR';
}
export interface BandConfig {
  supported: number[];
  locked: number[];
  nrSupported: number[];
  nrLocked: number[];
  mode: string;
  modes: NetworkModeOption[];
  /**
   * false = الراوتر فيه 5G بس ما يقبل تثبيت تردد 5G معيّن (مثل H158: بدون lock-freq) —
   * nrSupported يكون فاضي (ما فيه شي تختاره) والشاشات توضّح إن 5G يبقى تلقائي.
   * undefined = يقبل (أو الراوتر 4G بس).
   */
  nrLockable?: boolean;
  /** الراوتر بدون تثبيت ترددات أبداً بس عنده «ثبّت على الخلية الحالية» في المزايا التجريبية (SRT875) */
  cellHold?: boolean;
  /** true = تثبيت ترددات 4G يحوّل الراوتر لـ «4G فقط» (هواوي H158 بدون lock-freq) — ما ينفع دمج 4G مثبّت + 5G */
  lteLockKills5g?: boolean;
  /**
   * ترددات 5G المؤكد إن الراوتر يقبل قفلها (إعداد المصنع + المكتوب حالياً).
   * nrSupported ممكن يكون قائمة عرض أوسع — المُحسّن والتجارب التلقائية تاخذ من هذي لو موجودة.
   */
  nrPreferred?: number[];
  /**
   * الراوتر يدعم دور لكل تردد: «أساسي + ثانوي» أو «ثانوي بس» (هواوي lock-freq).
   * locked/nrLocked = كل الترددات المسموحة، و lteScell/nrScell = اللي منها ثانوي بس.
   */
  bandRoles?: boolean;
  lteScell?: number[];
  nrScell?: number[];
  /** نوع القفل الحالي لكل تقنية (للعرض) */
  lockKinds?: { lte: 'none' | 'band' | 'channel' | 'cell'; nr: 'none' | 'band' | 'channel' | 'cell' };
}

/** ترددات «ثانوي بس» (لازم تكون ضمن الترددات المسموحة) — للراوترات اللي bandRoles عندها true */
export interface BandRoles {
  lteScell?: number[];
  nrScell?: number[];
}
export interface SmsMessage { index: string; phone: string; content: string; date: string; unread: boolean; }

/** ملف اتصال APN */
export interface ApnProfile {
  index: string;
  name: string;
  apn: string;
  username?: string;
  authMode?: string;
  ipType?: string;
  current: boolean;
  readOnly?: boolean;
}

/** ناقل نشط — أساسي (PCC) أو إضافي مدموج (SCC) */
export interface Carrier {
  tech: 'LTE' | 'NR';
  band: number;
  role: 'PCC' | 'SCC';
  arfcn?: string;
  pci?: string;
  bandwidth?: number;
  rsrp?: number;
  rsrq?: number;
  sinr?: number;
}

/** ميزة تجريبية من كود صفحة الراوتر (شاشة «مزايا تجريبية») */
export interface LabField {
  key: string;
  label: string;
  /** password: ما تتعبّى من الراوتر أبداً · switch: "1"/"0" */
  type: 'text' | 'password' | 'choice' | 'switch';
  value: string;
  options?: { value: string; label: string }[];
  hint?: string;
}
export interface LabItem {
  id: string;
  /** القسم (للتجميع في الشاشة) */
  group: string;
  title: string;
  desc?: string;
  /** toggle = تشغيل/إطفاء (value "1"/"0") · choice = خيارات · action = زر · info = قراءة بس · form = خانات (تنرسل JSON) */
  kind: 'toggle' | 'choice' | 'action' | 'info' | 'form';
  fields?: LabField[];
  /** نص الزر (action / form) — الافتراضي «شغّل» / «احفظ» */
  btn?: string;
  value?: string;
  options?: { value: string; label: string }[];
  rows?: { label: string; value: string }[];
  /** نص تأكيد قبل التنفيذ (أوامر تقطع النت شوي) */
  confirm?: string;
  /** اسم الأمر في الراوتر — يطلع في تقرير الخطأ */
  cmd?: string;
}

/** قراءة منافذ الأنتنا لتقنية وحدة (RX0…RX3) — نفس شكل AntennaSet في utils/antennaPorts */
export interface AntennaSetInfo {
  tech: 'LTE' | 'NR';
  band?: number;
  ports: { idx: number; rsrp?: number; rsrq?: number; sinr?: number }[];
}

/** إعداد DNS للشبكة المحلية */
export interface DnsConfig {
  manual: boolean; primary?: string; secondary?: string;
  /** التغيير يقطع النت شوي (ZTE: الـ DNS داخل ملف الاتصال) */
  cutsNet?: boolean;
}

/* ============================================================
 * SignalSnapshot — واجهة موحّدة للإشارة عبر كل الدرايفرات
 * ============================================================ */

export interface SignalSnapshotLte {
  pci?: string;
  cellId?: string;
  earfcn?: string;
  band?: number;
  bandwidth?: number;
  rsrp?: number;
  rsrq?: number;
  sinr?: number;
  rssi?: number;
  cqi?: number;
  dlMcs?: number;
  ulMcs?: number;
  txPower?: number;
  dlStreams?: number;
  enodebId?: string;
}
export interface SignalSnapshotNr {
  pci?: string;
  arfcn?: string;
  band?: number;
  bandwidth?: number;
  rsrp?: number;
  rsrq?: number;
  sinr?: number;
  cqi?: number;
  dlMcs?: number;
  txPower?: number;
  rank?: number;
  /** قوة تغطية 5G المتاحة (0–5) */
  available?: number;
}
export interface SignalSnapshotHealth {
  /** 0–100 */
  score?: number;
  quality?: 'ممتاز' | 'جيد' | 'متوسط' | 'ضعيف';
  cqi?: number;
  dlMcs?: number;
  ulMcs?: number;
}
export interface SignalSnapshotSource {
  driverId: string;
  driverName: string;
  tech?: string;
  at: number;
}
export interface SignalSnapshot {
  lte?: SignalSnapshotLte;
  nr?: SignalSnapshotNr;
  ca?: Carrier[];
  neighbors?: CellTower[];
  health?: SignalSnapshotHealth;
  source: SignalSnapshotSource;
}

export type DevModeState = 'open' | 'password' | 'locked' | 'off' | 'blocked' | 'lteonly';
export interface RouterDriver {
  /** انطردنا ← إعادة الدخول الجاية لازم تكون حقيقية (بدون الوثوق بحالة «داخل»، ورموز/كوكي جديدة) */
  markStale?(): void;
  /**
   * صفحات الراوتر اللي ما تنفتح إلا بعد الدخول (GET بس) — «أرسل تشخيص» يسحبها والتطبيق داخل ويرسلها zip (AUTH).
   * فاضي/غير موجود = ما فيه شي نحتاجه. (FiberHome الجديد: main.html — ٣١ أكتوبر)
   */
  afterLoginPages?(): string[];
  /** ترويسات الجلسة (كوكي يدوي) للجامع لما الدرايفر ما يستخدم جرة النظام — هواوي ONT */
  authHeaders?(): Record<string, string>;
  /** يسحب صفحة بعد الدخول بجلسة الدرايفر (ويجددها لو انتهت) — الجامع يستخدمها بدل fetch حقه */
  fetchAuthPage?(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }>;
  /**
   * يدخل قبل سحب صفحات بعد الدخول (FULL / AUTH) — للراوترات اللي ما تدخل إلا وقت الكتابة (ZTE zwrt):
   * سيرفر الصفحة يعطي كوكي الجلسة مع web_login، وبدونه صفحات /tmpl/auth و /js/auth ترد 404/405.
   */
  prepareAfterLogin?(): Promise<void>;
  /** عندنا ملفات صفحة هالراوتر كاملة (ما نحتاج «أرسل ملفات راوترك») — FiberHome */
  pageFilesKnown?(): boolean;
  readonly id: string;
  readonly name: string;
  readonly capabilities: Capability[];
  detect(host: string): Promise<boolean>;
  /**
   * lastTry: المستخدم ضغط «جرّب» بنفسه بعد ما عرف إن باقي محاولة وحدة — نسمح بمحاولة وحدة أخيرة
   * (لو غلطت الراوتر يقفل الدخول دقايق وبعدها العدّاد يرجع). المهام الخلفية ما تمرّرها أبداً.
   * fresh: المستخدم كتب كلمة مرور بنفسه (إضافة/تعديل راوتر) — لازم نتحقق منها فعلاً.
   * بدونها: لو الجوال داخل الراوتر أصلاً (جلسة قديمة)، الدخول «ينجح» بأي كلمة وتنحفظ الغلط.
   */
  login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void>;
  /** كلمة صفحة المطوّر لو تختلف عن كلمة الراوتر (هواوي) — تنحط قبل login */
  setDevPassword?(password: string): void;
  /** هواوي: يدخل صفحة المطوّر ويقول هل تثبيت الترددات مفتوح — شاشة «خيارات المطوّر» */
  developerMode?(): Promise<{ state: DevModeState }>;
  logout(): Promise<void>;
  getSignal?(): Promise<Signal>;
  getSnapshot?(): Promise<SignalSnapshot>;
  getNetworkInfo?(): Promise<NetworkInfo>;
  /** تجوال محلي/دولي (قراءة بس) — flag من الراوتر + IMSI (أول ٥) + رمز الشبكة الحالية؛ decideRoaming يحكم */
  getRoaming?(): Promise<{ flag?: boolean; scope?: 'national' | 'international'; home?: string; serving?: string }>;
  getDeviceDetails?(): Promise<DeviceDetails>;
  getCells?(): Promise<CellTower[]>;
  isConnected?(): Promise<boolean>;
  getTraffic?(): Promise<Traffic>;
  /** حرارة القطع داخل الراوتر (°C) — فاضية لو الراوتر ما يعطيها */
  getTemps?(): Promise<DeviceTemp[]>;
  /** البطارية — null لو الراوتر ما فيه بطارية أو ما يعطيها */
  getBattery?(): Promise<BatteryInfo | null>;
  /**
   * المودمات الإضافية (راوتر بأكثر من شريحة، مثل ZTE MU5252: شريحة 5G + شريحتين 4G يدمجهم) — قراءة بس.
   * الشريحة الأساسية تبقى في getSignal؛ هنا الباقي. التحكم (ترددات/أبراج) للأساسية بس.
   */
  getModems?(): Promise<ModemSignal[]>;
  /**
   * استهلاك كل جهاز من عدّاد الراوتر نفسه (ZTE goform: userflowInfo) — null = راوترك ما فيه عدّاد.
   * الوحدة من الراوتر غير مؤكدة ← الواجهة تعرض الترتيب والنسبة بس.
   */
  getDeviceUsage?(): Promise<DeviceUsageReport | null>;
  /** تشغيل عدّاد الاستهلاك في الراوتر (مطفي افتراضياً عند بعضهم) */
  enableDeviceUsage?(): Promise<void>;
  /** تشغيل/إطفاء مودم إضافي (key من getModems) — يتأكد بالقراءة بعده */
  setModemPower?(key: string, on: boolean): Promise<void>;
  getDevices?(): Promise<ConnectedDevice[]>;
  /** الراوتر هذا يقبل تغيير اسم الجهاز فيه؟ (قراءة بس) */
  canRenameDevice?(): Promise<boolean>;
  /** يكتب اسم الجهاز في الراوتر نفسه ويتأكد إنه انحفظ */
  renameDevice?(mac: string, name: string): Promise<void>;
  /** الإشارة الضوئية للفايبر (Rx/Tx dBm) — null لو الجهاز على كابل إيثرنت أو الصفحة ما ردت */
  getOptic?(): Promise<OpticReading | null>;
  /** راوتر واي فاي بدون شريحة (هواوي BE3): النت جاي بكيبل من جهاز ثاني (أنتينا/راوتر شريحة) — عنوانه المحلي لو انعرف */
  getUplink?(): Promise<Uplink | null>;
  /** مودم DSL/VDSL (ZTE H188A): حالة الخط + تنبيهات الواي فاي — قراءة بس */
  getDsl?(): Promise<DslStatus | null>;
  getBlockedDevices?(): Promise<ConnectedDevice[]>;
  blockDevice?(mac: string, block: boolean, name?: string): Promise<void>;
  /** بعد الحظر: الأجهزة اللي لسا متصلة وليش (فلتر الراوتر ما يوصلها) */
  blockCheck?(macs: string[]): Promise<{ mac: string; why: string }[]>;
  /** حد سرعة الجهاز من الراوتر نفسه — null = الراوتر أو الجهاز ما يدعمه (TP-Link الواجهة الجديدة) */
  getSpeedLimit?(mac: string): Promise<SpeedLimit | null>;
  /** صفر للاثنين = يشيل الحد */
  setSpeedLimit?(mac: string, l: SpeedLimit): Promise<void>;
  getUsage?(): Promise<Usage>;
  reboot?(): Promise<void>;
  /** يقطع اتصال البيانات ويرجّعه (آي بي جديد من الشركة) بدون إعادة تشغيل */
  reconnectData?(opts?: { holdSecs?: number }): Promise<void>;
  /** فصل كامل عن البرج ورجوع (مثل وضع الطيران) — الشركة تعطي آي بي جديد مثل إعادة التشغيل بس أسرع */
  reattach?(holdSecs?: number): Promise<void>;
  /** يطلّع الراوتر من وضع الطيران / وضع شبكة مؤقت لو علق بعد reattach — آمن ينادى في أي وقت */
  wakeRadio?(): Promise<void>;
  /** فحص المكان من الراوتر نفسه (ZTE «الموقع المقترح»): يبدأ القياس */
  placeCheckStart?(): Promise<void>;
  /** حالة الفحص: step من ٠ لـ ٤ (٤ = خلص) — quality من ١ (ضعيفة) لـ ٤ (مثالية) لما يخلص */
  placeCheckStatus?(): Promise<{ step: number; quality?: number }>;
  placeCheckCancel?(): Promise<void>;
  getBandConfig?(): Promise<BandConfig>;
  /** roles: اختياري — أي تردد فيه يصير «ثانوي بس» (الراوترات اللي ما تدعمه تتجاهله) */
  /**
   * bands = 'keep': ما نلمس قسم 4G أبد (قفل برج/قناة/ترددات يبقى مثل ما هو) — لما نغيّر 5G بس.
   * nrBands = undefined: ما نلمس 5G.
   */
  setBand?(bands: number[] | 'keep', nrBands?: number[], roles?: BandRoles): Promise<void>;
  lockCell?(target: CellLockTarget): Promise<void>;
  /**
   * لو موجود: التثبيت على برج خطر على هذا النوع (مثلاً ZTE يطيح بدون خدمة/واي فاي لين ضبط المصنع)
   * — الشاشات تخفي «ثبّت على برج» و«فحص بنق الأبراج» وتعرض هذا السبب. فك التثبيت يبقى متاح.
   */
  cellLockRisk?: string;
  /** ليش ما فيه تثبيت برج على هالراوتر — بعد ما سأله الدرايفر فعلاً ورفض (زين SRT858M) */
  cellLockNote?: string;
  /**
   * قفل قناة: التردد + رقم القناة بدون رقم برج — الراوتر يختار أفضل برج على هالقناة.
   * (هواوي lock-freq: lock_mode 1)
   */
  lockChannel?(target: { tech: 'LTE' | 'NR'; band?: number; arfcn: string }): Promise<void>;
  /**
   * «وضع الشبكة» الدقيق (هواوي WebUI 4.0): SA / NSA / SA+NSA / 4G / 4G FDD / 4G TDD.
   * يرجع null لو الراوتر ما يدعمه.
   */
  getNetStandard?(): Promise<NetStandard | null>;
  setNetStandard?(s: NetStandard): Promise<void>;
  /** بدون tech = يفك كل التثبيتات. مع tech = يفك تثبيت 4G أو 5G بس */
  unlockCell?(tech?: 'LTE' | 'NR'): Promise<void>;
  getCellLock?(): Promise<CellLockState | null>;
  /** كل التثبيتات الحالية (بعض الراوترات تثبّت 4G و 5G مع بعض) */
  getCellLocks?(): Promise<CellLockState[]>;
  getActiveLock?(): Promise<ActiveLock | null>;
  /**
   * إعدادات الراوتر الأصلية (ترددات، وضع الشبكة) — ترجع null لو الراوتر حالياً مقفول على شي
   * (ما نبي نحفظ وضع مقفول كأنه الأصلي). تنحفظ مرة وحدة لكل راوتر.
   */
  readBaseline?(): Promise<Record<string, string> | null>;
  /** يعطي الدرايفر الإعدادات الأصلية المحفوظة — «فك التثبيت» يرجع لها بدل قائمة تخمينية */
  useBaseline?(b: Record<string, string> | null): void;
  /**
   * الراوتر استلم آخر أمر ترددات وما رد (واي فايه انقطع): الدرايفر ما يحكم لحاله — safeApply ينتظر الجوال يرجع وبعدها يناديها.
   * ترمي خطأ عليه mismatch لو القفل ما انحفظ (غيره = ما قدرنا نقرأ). deferVerify: safeApply يشغّلها وقت التطبيق بس (غيره يبقى يتأكد داخل الأمر).
   */
  verifyLastWrite?(): Promise<void>;
  deferVerify?: boolean;
  /**
   * إنقاذ: يفك كل الأقفال (أبراج، ترددات، وضع الشبكة) ويرجع الإعدادات الأصلية ويعيد التشغيل.
   * كل خطوة مستقلة — لو وحدة فشلت يكمل الباقي. ما يلمس الواي فاي ولا كلمة المرور.
   */
  restoreAll?(baseline: Record<string, string> | null): Promise<void>;
  /**
   * لقطة إعدادات القفل الحالية (ترددات/أبراج/قنوات/وضع الشبكة) — قراءة فقط.
   * ترمي لو ما قدرت تقرأ كل شي: التجربة توقف قبل أي كتابة. (هواوي و ZTE)
   */
  readLockState?(): Promise<LockSnapshot>;
  /**
   * يرجّع اللقطة كما كانت، وبعدها يقرأ ويقارن. لو بقى فرق يرمي خطأ فيه mismatch
   * (قائمة اللي ما رجع) بدل ما يدّعي النجاح.
   */
  restoreLockState?(snap: LockSnapshot): Promise<void>;
  getDataPlan?(): Promise<DataPlan>;
  setDataPlan?(plan: DataPlan): Promise<void>;
  setNetworkMode?(mode: string): Promise<void>;
  listSms?(box?: 'inbox' | 'sent'): Promise<SmsMessage[]>;
  markSmsRead?(index: string): Promise<void>;
  deleteSms?(index: string): Promise<void>;
  sendSms?(phone: string, text: string): Promise<void>;
  getApnProfiles?(): Promise<ApnProfile[]>;
  setApn?(p: { index: string; name: string; apn: string; username?: string; password?: string; authMode?: string }): Promise<void>;
  selectApn?(index: string): Promise<void>;
  /** كود فك قفل الشبكة (NCK) — من صفحة الراوتر نفسها (ZTE: UNLOCK_NETWORK). left = المحاولات الباقية لو الراوتر يعطيها */
  getNckLeft?(): Promise<number | undefined>;
  unlockNetwork?(code: string): Promise<{ ok: boolean; left?: number }>;
  getDns?(): Promise<DnsConfig>;
  setDns?(cfg: DnsConfig): Promise<void>;
  getCarriers?(): Promise<Carrier[]>;
  /** ثانويات جهّزها البرج بس مطفية الحين (تصحى وقت التحميل) — من آخر getCarriers، بدون طلب. للعرض بس */
  idleCarriers?(): Carrier[];
  /**
   * قراءة كل منفذ أنتنا (MIMO: RX0…RX3) — حسن ٢٨ نوفمبر. تطلع بطاقة «منافذ الأنتنا» في صفحة الراوتر
   * بس لو فيه منفذين أو أكثر. لا تنضاف لدرايفر إلا من أوامر صفحته الحقيقية (ملفات الأعضاء).
   */
  getAntennas?(): Promise<AntennaSetInfo[]>;
  /**
   * هل كيبل الأنتنا الخارجية موصول في كل منفذ (هواوي device/antenna_type: antennaNinsertstatus — من كود صفحة الراوتر).
   * null = الراوتر ما يعطيها.
   */
  getAntennaPlugs?(): Promise<{ idx: number; plugged: boolean; external?: boolean }[] | null>;
  /** ردود الدمج الخام (قراءة بس) — لفحص صيغة قراءة كل ثانوي مرة وحدة (ZTE lte_multi_ca_scell_sig_info) */
  getCaRaw?(): Promise<Record<string, string>>;
  /**
   * «مزايا تجريبية» (٢٨ نوفمبر — قرار حسن: كل الميزات المكتشفة من كود صفحات الراوترات، حتى بدون تجربة ميدانية).
   * كل درايفر يعرض اللي لقيناه في صفحته؛ الشاشة عامة (app/labs/[id].tsx) وأي فشل يوصل الرسيفر باسم الأمر ورد الراوتر.
   */
  getLabs?(): Promise<LabItem[]>;
  /** الراوتر معدّل؟ ووش فيه من برامج تفيدنا (drivers/mods.ts) — قراءة بس. null = عادي */
  getMods?(): Promise<ModInfo | null>;
  /**
   * ينفّذ ميزة تجريبية — value للخيارات/التشغيل ("1"/"0") · prefer = الصيغة اللي نجحت عند الأعضاء (من الرسيفر).
   * يرجّع رسالة، أو {msg, variant} لو الميزة لها صيغ بديلة (الصيغة اللي نجحت تنرسل للرسيفر).
   */
  runLab?(id: string, value?: string, prefer?: string): Promise<string | void | { msg?: string; variant?: string; url?: string; savePassword?: string }>;
  /**
   * دخول برمز من شاشة الجهاز (أداة MONDO على Inseego 8800L — ٢١ نوفمبر): needed() = true ← صفحة الراوتر تعرض خانة الرمز.
   * submit يرمي برسالة واضحة لو الرمز غلط/انتهى.
   */
  codePair?: { title: string; hint: string; needed(): Promise<boolean>; submit(code: string): Promise<void> };
  /** قنوات الواي فاي */
  getWifiRadios?(): Promise<WifiRadio[]>;
  /** القناة + العرض + القوة لكل نطاق (اختياري — لحد الحين هواوي HG8145X6-10) */
  getWifiTuning?(): Promise<WifiTuning[]>;
  setWifiWidth?(band: '2.4' | '5', width: string): Promise<void>;
  setWifiPower?(band: '2.4' | '5', percent: number): Promise<void>;
  /** الجهاز نفسه ما فيه واي فاي (أنتينا خارجية) — شاشة القناة تعرض هالجملة بدل «ما قدرنا نقرأ» */
  noWifi?: string;
  /** getLabs هنا = إعدادات صفحة الراوتر كاملة (مو تجارب متفرقة) — اسم الشاشة يتغيّر */
  labsAreSettings?: boolean;
  /** إعدادات الجهاز مدعومة كاملة — صفحة الراوتر ما تعرض كرت «ساعدنا نفتح لك تغيير الإعدادات» (WIS ٤ ديسمبر) */
  settingsKnown?: boolean;
  /** اتجاه الراوتر بالدرجات من بوصلته الداخلية (زيكسل FWA505 الخارجي — oid=azimuth). accuracy 0–3 */
  getAzimuth?(): Promise<{ deg: number; accuracy: number; compensated?: number; lockDeg?: number } | null>;
  setWifiChannel?(band: '2.4' | '5', channel: string): Promise<void>;
  /** أقصى عدد أجهزة لكل شبكة واي فاي (Green Packet: MaxUsers — 2.4 حدها ١٢ بالفيرموير، 5 حدها ١٠٠) */
  getMaxUsers?(): Promise<{ band: '2.4' | '5'; value: number; max: number; on: boolean }[]>;
  setMaxUsers?(band: '2.4' | '5', n: number): Promise<void>;
  /** نص خام للدعم لو الراوتر ما قبل التغيير */
  wifiDebug?(): Promise<string>;
  /**
   * فحص eSIM (قراءة بس — ١٧ نوفمبر، اقتراح عضو «أضف شريحة بالباركود»): هل الراوتر فيه شريحة إلكترونية؟
   * enabled: من مفاتيح الصفحة (هواوي: esim_enable في global/module-switch) · raw: ردود القراءة كما هي (للسيرفر)
   */
  getEsimRaw?(): Promise<{ enabled: boolean | null; raw: Record<string, string> }>;
  /**
   * كود صفحة من واجهة الراوتر بجلستنا (قراءة بس — ٢٧ نوفمبر): هواوي Vue تحمّل صفحاتها «js/<اسم>-<اسم>-vue.js»
   * بعد الدخول بس، فما تنسحب في «مو مدعوم؟». نرسلها للرسيفر عشان نشوف أوامر الصفحة بالضبط (البنق، الأجهزة…).
   */
  getPageChunk?(name: string): Promise<string>;
  /** مركز التحكم */
  getExtras?(): Promise<RouterExtras>;
  setNat?(t: 'cone' | 'symmetric'): Promise<void>;
  setUpnp?(on: boolean): Promise<void>;
  setDmz?(on: boolean, ip: string, mac?: string): Promise<void>;
  addPort?(r: PortRule): Promise<void>;
  /** on = undefined ← حذف */
  editPort?(r: PortRule, on?: boolean): Promise<void>;
  /** ip = null ← شيل التثبيت */
  setFixedIp?(h: { mac: string; ip: string | null; name?: string }): Promise<void>;
  setAutoUpdate?(on: boolean): Promise<void>;
  setLedNight?(on: boolean, start: string, end: string): Promise<void>;
  setLed?(on: boolean): Promise<void>;
  setAutoReboot?(on: boolean): Promise<void>;
  setGuest?(on: boolean, offHours: number): Promise<void>;
  setBandOn?(band: '2.4' | '5', on: boolean): Promise<void>;
  addTimeRule?(r: { mac: string; name: string; days: string; start: string; end: string }): Promise<void>;
  updateTimeRule?(r: TimeRule, action: 'update' | 'delete', on?: boolean): Promise<void>;
  setUrlBlocks?(list: { url: string; macs: string[] }[]): Promise<void>;
  /** يشغّل فلتر المواقع (وجدار الحماية لو لازم) */
  enableUrlFilter?(): Promise<void>;
  /** يغيّر اسم كل شبكة (حسب index) وكلمة المرور (لو انعطت) — الجوال بينفصل بعدها */
  setWifiNames?(names: { index: string; name: string }[], password?: string): Promise<void>;
  /** ضبط المصنع: كل الإعدادات والواي فاي وكلمة الدخول ترجع لللي على الملصق */
  factoryReset?(): Promise<void>;
  setAutoRecover?(on: boolean): Promise<void>;
  setDirectPower?(on: boolean): Promise<void>;
  setNetWatch?(on: boolean): Promise<void>;
  setWifiSleep?(mins: number): Promise<void>;
  /** موديل الراوتر بالضبط (بدون كلمة مرور) — التطبيق يضبط نفسه عليه */
  identify?(): Promise<ModelProfile | null>;
  /** هواوي: الأنتنا الداخلية/الخارجية */
  getAntenna?(): Promise<AntennaInfo | null>;
  setAntenna?(mode: number): Promise<void>;
  /** هواوي: كود USSD من شريحة الراوتر (رصيد الباقة) */
  ussd?(code: string): Promise<string>;
  /** هواوي: بنق من الراوتر نفسه */
  routerPing?(host: string): Promise<RouterPingResult>;
}

/** mode: 0 داخلية · 1 خارجية (المنفذين) · 2 خارجية (منفذ ١) · 3 تلقائي */
export type { ModelProfile } from './models';
import type { ModelProfile } from './models';
/** options: أوضاع الأنتنا لو تختلف عن هواوي (FiberHome: داخلية / خارجية تلقائي / n41 / n78) — الشاشة تعرضها بدل أوضاع هواوي */
export interface AntennaInfo { mode?: number; canSet: boolean; raw: [string, string][]; options?: { v: number; label: string; sub: string }[] }
export interface RouterPingResult { ok: boolean; ms?: number; raw: [string, string][] }
