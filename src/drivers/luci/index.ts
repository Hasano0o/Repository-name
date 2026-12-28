import {
  RouterDriver, Capability, SignalSnapshot, DeviceDetails, Signal, NetworkInfo, BandConfig, CellTower,
  CellLockTarget, CellLockState, ActiveLock, DeviceUsageReport, ConnectedDevice, Traffic, LabItem, Carrier, DeviceTemp, AntennaSetInfo,
} from '../types';
import { LockSnapshot, restoreMismatch } from '../lockSnapshot';
import { noChange } from '../noChange';
import { CbiForm, CbiState, parseCbiForm, cbiState, cbiApply, cbiPairs, cbiDiff, multipart } from './cbi';
import { pro7BandLists, lockedBands, pro7NetField, pro7Modes, pro7ModeByLabel, pro7CellFields, nrScs, Pro7List } from './pro7lock';
import { http } from '../http';
import { diag } from '../../services/diag';
import { wisCfgPath, wisLeases, wisRate, wisWdg, wisWdgPath, wisPingPath, pingSummary, pageJson, wisLabItems } from './wisLabs';
import { isLanHost } from '../../utils/host';
import { buildSnapshot } from '../../utils/snapshot';
import { pro7Signal, pro7Network, Pro7Status } from './pro7';
import { normMac, pro7Devices, pro7MacRows, pro7DelButton, pro7MacAdd, MacRow } from './pro7mac';
import { isSaltedLuci, saltedLoginBody, luciFormAction } from './cudy';
import { ModInfo, modsFromHtml, modsFromMenu } from '../mods';
import { OwNet, owChannels, owDevices, owExtras, owHasModem, owNets, owRadios, owRules, owRuleValues, owUplink, owWan, owZones } from './plain';
import { qmSection, qmEntries, qmSignal, qmNetwork, qmOperator, qmNeighbours, qmBands, qmLocked, qmLockArg, qmPrefer, qmModes, qmScs, QmBandList, bandixRanking } from './qmodem';
import { M5Json, M5Bands, m5Json, m5IsStatus, m5Signal, m5Network, m5Carriers, m5Neighbours, m5Temps, m5Antennas, m5Bands, m5Locked, m5CellState, m5CellWritable, m5SetAll, m5Mask } from './modem5g';
import { SalamModem, salamSignal, salamNetwork, salamSim, salamMask, isSalamPage, salamWan, SALAM_WAN_IFS, SALAM_PROBE, salamProbeLine, SALAM_LOCK } from './salam';
import { WisInfo, WisConfig, WisCell, isWisPage, wisSignal, wisNetwork, wisIs5g, wisNeighbours, wisLocked, wisBandPath, wisModePath, wisPageBands, wisCellCfg, wisCellPath, wisAtPath, wisAtReadPath, wisAtReply, qengLte, QengLte, WIS_QENG, WIS_QCA, qcaCarriers, wisCarriersFromSignal, WIS_LTE, WIS_NR, WIS_MODES } from './wis';

/**
 * راوترات OpenWrt بواجهة LuCI القديمة (Lua) — أول واحد: «5G CPE Pro 7» (موبايلي، ١ نوفمبر ٢٠٢٦، ثيم bigtmt).
 *
 * من ملفات صفحة العضو:
 *  • "/" = صفحة OpenWrt الافتراضية ← <meta refresh> لـ /cgi-bin/luci
 *  • /cgi-bin/luci بدون جلسة = صفحة الدخول بحالة 403: <form method="post" action="/cgi-bin/luci">
 *    بخانتين luci_username / luci_password (الملصق: admin/admin)
 *  • بعد الدخول: كوكي sysauth، وأحياناً ;stok=… في الرابط (LuCI 15+)
 *
 * الإشارة: admin/status/nr?status=1 (pro7.ts). الكتابة (٢ نوفمبر، من ملف FULL فيه صفحات المودم):
 *   تثبيت الترددات 4G/5G (admin/modem/band) · وضع الشبكة (admin/modem/network) · تثبيت البرج 4G و5G SA (admin/modem/cell).
 *   كلها نماذج CBI — نقرأ النموذج من الصفحة الحية ونرسله مثل المتصفح (cbi.ts)، ونتأكد بالقراءة بعده (pro7lock.ts).
 *   الراوتر اللي ما فيه هالصفحات (LuCI ثاني) ← noChange بدون أي إرسال. لا نرسل أي أمر تخميني.
 */
/** 10 = NoobWRT: ردود 5gmodem (٢٦ ديسمبر) · 9 = سلام: فحص صفحات المودم المخفية (١١ ديسمبر) */
const SW = 'luci-pages-10';

/** دوال الشريحة — تنخفي لو الراوتر OpenWrt بدون مودم (KT · LG · شاومي المعدّلة) */
const CELL_METHODS = ['getSignal', 'getSnapshot', 'getNetworkInfo', 'getCells', 'getBandConfig', 'setBand', 'setNetworkMode', 'getActiveLock', 'getCellLock', 'getCellLocks', 'lockCell', 'unlockCell',
  'readLockState', 'restoreLockState', 'restoreAll', 'getUsage', 'getCarriers', 'getTemps', 'getAntennas', 'getLabs', 'runLab'] as const;
const PLAIN_METHODS = ['getNetworkInfo', 'getDeviceDetails', 'getUplink', 'getTraffic', 'getDevices', 'reboot', 'getExtras', 'setBandOn', 'setWifiNames', 'getWifiRadios', 'setWifiChannel', 'getBlockedDevices', 'blockDevice'] as const;

export class LuciDriver implements RouterDriver {
  readonly id = 'luci';
  name = 'OpenWrt (LuCI)';
  readonly capabilities: Capability[] = ['signal', 'cells', 'bandLock'];
  private host = '';
  /** ;stok=… لو الفيرموير يحطه في الروابط بعد الدخول */
  private stok = '';
  /** ثيم superos (WIS — صحن 5G «Feedhorn»): الإشارة من «<root>?status=1» → lte_info (wis.ts) بدل admin/status/nr */
  private wis = false;
  /** WIS أنتينا خارجية: قائمة صفحتها بدون أي صفحة واي فاي (LTE · SMS · Network · System) */
  noWifi?: string;
  settingsKnown?: boolean;
  /** WIS: مربعات الترددات من صفحة admin/lte/network (كل فيرموير له قائمته) — الافتراضي قائمة FULL ٧ نوفمبر */
  private wisL: number[] = WIS_LTE;
  private wisN: number[] = WIS_NR;
  private wisListsRead = false;
  /** آخر قراءة QENG (مرساة 4G في NSA) — مرة كل ٣٠ث بالكثير، وفشل ← نوقف ٥ دقايق */
  private wisQ: { at: number; v: QengLte | null } | null = null;
  private wisQBusy: Promise<QengLte | null> | null = null;
  /** إعادة التشغيل — تنضاف للنسخة بس لو الراوتر WIS (admin/system/reboot?reboot=1 من صفحة System حقهم) */
  reboot?: () => Promise<void>;
  /** WIS بس (تنضاف في login): الأجهزة (DHCP) · السرعة الحية · «مزايا تجريبية» — من صفحاتهم (wisLabs.ts) */
  getDevices?: () => Promise<ConnectedDevice[]>;
  /** Pro7 بس (تنضاف في login لو صفحة Security في قائمته) */
  getBlockedDevices?: () => Promise<ConnectedDevice[]>;
  blockDevice?: (mac: string, block: boolean, name?: string) => Promise<void>;
  getTraffic?: () => Promise<Traffic>;
  getCarriers?: () => Promise<Carrier[]>;
  getLabs?: () => Promise<LabItem[]>;
  runLab?: (id: string, value?: string) => Promise<string | void>;
  /** NoobWRT بس (تنضاف في login لو سكربت 5gmodem رد) */
  getTemps?: () => Promise<DeviceTemp[]>;
  getAntennas?: () => Promise<AntennaSetInfo[]>;
  /** صفحات Pro7 اللي ردّت 404 على هالراوتر — ما نطلبها كل قراءة */
  private no404 = new Set<string>();
  /** LuCI الحديث (21+): الصفحة فيها "ubuspath" — المودم يتقرأ من ubus بـ sessionid (QModem — eSimIRAQ) */
  private modern = false;
  private sid = '';
  /** قسم QModem: undefined = ما فحصنا · null = ما فيه QModem */
  private qm: string | null | undefined = undefined;

  private base(host = this.host) {
    return 'http://' + host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }
  private root() {
    return this.stok ? `/cgi-bin/luci/;stok=${this.stok}` : '/cgi-bin/luci';
  }
  /** اسم الجهاز من <title> صفحة الدخول (Pro7) */
  private nameFrom(html: string) {
    // بعد الدخول العنوان «Pro7 - System Status» — ناخذ اسم الجهاز بس
    const t = html.match(/<title>\s*([^<]{2,60}?)\s*<\/title>/i)?.[1]?.split(/\s+[-|–]\s+/)[0]?.trim();
    if (t && !/^(LuCI|OpenWrt|Authorization)/i.test(t)) this.name = `${t} (OpenWrt)`;
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    try {
      const r = await http(`${this.base(host)}/cgi-bin/luci`, {}, 4000);
      const t = await r.text();
      // بدون جلسة: صفحة الدخول (403 عادةً، أو 200 في بعض النسخ)
      if (!/name=["']?luci_password/i.test(t)) return false;
      this.nameFrom(t);
      return true;
    } catch {
      return false;
    }
  }

  /** اسم المستخدم المعبّى في فورم الدخول (value="root" في Pro7) — '' لو ما فيه */
  static prefilledUser(html: string): string {
    const tag = html.match(/<input[^>]*name=["']?luci_username\b[^>]*>/i)?.[0] ?? '';
    const v = tag.match(/\svalue=["']([^"']{1,32})["']/i)?.[1]?.trim() ?? '';
    return /^[\w.@-]{1,32}$/.test(v) ? v : '';
  }

  /**
   * الأسماء اللي نجرّبها بالترتيب: اللي كتبه العضو ← المعبّى بالصفحة ← root ← admin (بدون تكرار، ٣ بالكثير).
   * سلام OpenWrt (١١ نوفمبر): العضو كتب admin والراوتر ردّ الفورم — OpenWrt الأصلي اسمه root، وصفحتهم فيها اسم معبّى.
   */
  static userCandidates(entered: string, prefilled: string): string[] {
    const out: string[] = [];
    for (const u of [entered.trim(), prefilled, 'root', 'admin']) if (u && !out.includes(u)) out.push(u);
    return out.slice(0, 3);
  }

  async login(host: string, username: string, password: string): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    this.detachPlain();
    this.stok = '';
    this.wis = false;
    this.salamUi = false;
    this.reboot = undefined;
    this.getDevices = this.getTraffic = this.getLabs = this.runLab = this.getCarriers = this.getTemps = this.getAntennas = this.getBlockedDevices = this.blockDevice = undefined;
    this.m5On = undefined; this.m5Last = null;
    this.noWifi = undefined;
    this.settingsKnown = undefined;
    this.wisL = WIS_LTE; this.wisN = WIS_NR; this.wisListsRead = false;
    let pre = '';
    /** صفحة دخول فيها كلمة المرور بس (WIS/superos — أنتينا «ماكس سيقنال»، ٤ ديسمبر): رسالة الفشل ما تذكر اسم المستخدم */
    let passOnly = false;
    try {
      const pg = await http(`${this.base()}/cgi-bin/luci`, {}, 6000);
      const ph = await pg.text();
      pre = LuciDriver.prefilledUser(ph);
      passOnly = /name=["']?luci_password/i.test(ph) && !/name=["']?luci_username/i.test(ph);
    } catch {}
    const users = LuciDriver.userCandidates(username || '', pre);
    for (const user of users) {
      // Cudy (WR1200 · LT700): فورم مملّح — token/salt يتغيّرون كل تحميل، فنقرأ الصفحة قبل كل محاولة (cudy.ts)
      let page = '';
      try { page = await (await http(`${this.base()}/cgi-bin/luci`, {}, 6000)).text(); } catch {}
      const salted = isSaltedLuci(page);
      const body = salted
        ? saltedLoginBody(page, user, password)
        : `luci_username=${encodeURIComponent(user)}&luci_password=${encodeURIComponent(password)}`;
      const action = salted ? luciFormAction(page) : '/cgi-bin/luci';
      // الفورم يرسل لنفس الرابط — نجاح = 302 لصفحة الإدارة (fetch يلحقه) + كوكي sysauth في الجرة
      const r = await http(`${this.base()}${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: `${this.base()}/cgi-bin/luci` },
        body,
      }, 12000);
      const t = await r.text();
      const st = (r.url || '').match(/;stok=([0-9a-f]{8,64})/i)?.[1] ?? t.match(/;stok=([0-9a-f]{8,64})/i)?.[1] ?? '';
      // رجع لنا فورم الدخول نفسه = الاسم/الكلمة غلط (LuCI ما يعطي رمز خطأ، يعيد الصفحة) ← نجرّب الاسم اللي بعده
      if (/name=["']?luci_password/i.test(t) && !st) continue;
      this.stok = st;
      this.nameFrom(t);
      this.modern = /"ubuspath"/.test(t);
      this.home = this.modern ? '' : t;
      this.sid = t.match(/"sessionid"\s*:\s*"([0-9a-f]{16,64})"/i)?.[1] ?? '';
      this.qm = undefined;
      this.salamUi = isSalamPage(t);
      if (this.salamUi) {
        // سلام (Digitech S1): الأجهزة من Lan Status · السرعة من Realtime Graphs — صفحاتهم (AUTH ٩ ديسمبر)
        this.getDevices = () => this.salamDevices();
        this.getTraffic = () => this.salamTraffic();
        this.getLabs = () => this.salamLabs();
        this.runLab = (id, value) => this.salamRunLab(id, value);
      }
      // Pro7: صفحة TTL موجودة في قائمته ← «مزايا تجريبية»
      if (!this.salamUi && !this.modern && !isWisPage(t) && /\/admin\/ttl\/ttl["']/.test(t)) {
        this.getLabs = () => this.ttlLabs();
        this.runLab = (id, value) => this.ttlRunLab(id, value);
      }
      // Pro7: الأجهزة المتصلة + فلتر MAC (pro7mac.ts)
      if (!this.salamUi && !this.modern && !isWisPage(t) && /\/admin\/status\/wifi["']/.test(t) && /\/admin\/system\/security["']/.test(t)) {
        this.getDevices = () => this.pro7Clients();
        this.getBlockedDevices = async () => (await this.macPage()).rows.map(({ mac, name }) => ({ mac, name, blocked: true }));
        this.blockDevice = (mac, block) => this.macBlock(mac, block);
      }
      if (isWisPage(t)) {
        this.wis = true;
        this.reboot = () => this.wisReboot();
        this.getDevices = () => this.wisDevices();
        this.getTraffic = () => this.wisTraffic();
        this.getCarriers = () => this.wisCarriers();
        this.settingsKnown = true;
        this.noWifi = 'هذي أنتينا الشريحة وما فيها واي فاي — الواي فاي من الراوتر اللي وراها. افتح الراوتر هذاك في التطبيق وغيّر قناته من هناك.';
        this.getLabs = () => this.wisLabs();
        this.runLab = (id, value) => this.wisRunLab(id, value);
        if (/wisnetworks/i.test(t) || this.name === 'OpenWrt (LuCI)') this.name = 'WIS 5G CPE (OpenWrt)';
      }
      if (this.modern && await this.m5().catch(() => false)) {
        this.getCarriers = async () => m5Carriers(await this.m5Status());
        this.getTemps = async () => m5Temps(await this.m5Status());
        this.getAntennas = async () => m5Antennas(await this.m5Status());
        this.getDevices = async () => wisLeases(JSON.stringify({ leases: (await this.ubus('luci-rpc', 'getDHCPLeases', { family: 4 }))?.dhcp_leases }));
      } else if (this.modern && !this.wis && !this.salamUi) await this.attachPlain().catch(e => diag(`[luci] فحص بدون شريحة: ${String(e?.message ?? e).slice(0, 80)}`));
      return;
    }
    if (passOnly) {
      const e = new Error(`كلمة المرور غلط. صفحة هالجهاز تطلب كلمة مرور بس (بدون اسم مستخدم) — هي كلمة صفحته هو (افتح http://${host} من المتصفح وجرّبها هناك)، مو كلمة الواي فاي ولا كلمة راوتر ثاني عندك.`);
      (e as any).code = 'PASS_ONLY';
      throw e;
    }
    throw new Error(`اسم المستخدم أو كلمة المرور غلط — جرّبنا (${users.join(' / ')}). جرّب الكلمة اللي على الملصق تحت الراوتر`);
  }

  async logout(): Promise<void> {
    if (!this.host) return;
    try { await http(`${this.base()}${this.root()}/admin/logout`, {}, 5000); } catch {}
  }

  /**
   * صفحات بعد الدخول للجامع (FULL). الجامع ما يلحق روابط القائمة (بدون امتداد) — فنعطيه صفحات المودم بالاسم.
   * من قائمة Pro7 (ملف FULL الأول، ١ نوفمبر): admin/status/{nr,wan,overview,system} · admin/modem/{band,cell,network,connect,apn}
   * كلها عرض (GET بدون قيم) — ما فيها أي أمر.
   */
  afterLoginPages(): string[] {
    const r = this.root();
    return [
      `${r}/`,
      // LuCI الحديث (21+): القائمة JSON — الجامع يلحق منها ملفات الصفحات (luciModernRefs) ومنها صفحة المودم
      `${r}/admin/menu`,
      '/luci-static/resources/view/status/index.js',
      // أسماء خدمات ubus (list — قراءة أسماء بس) عشان نعرف خدمة المودم (qmodem / modem / mmcli …)
      '/_bandly/ubus-list.json',
      // NoobWRT (luci-app-5gmodem): ردود السكربت (قراءة، بدون IMEI/IMSI)
      '/_bandly/m5/status.json', '/_bandly/m5/bands.json',
      // سلام (Digitech S1): رد صفحة Modem Status (بدون IMEI/IMSI)
      '/_bandly/salam/modem.json',
      '/_bandly/salam/probe.txt',
      // ردود QModem الخام (قراءة) — نتأكد من أسماء الخانات. base_info/sim_info فيها IMEI/ICCID ← ما نسحبها
      ...['cell_info', 'network_info', 'get_lockband', 'get_network_prefer', 'get_neighborcell', 'get_mode'].map(m => `/_bandly/qmodem/${m}.json`),
      // superos (WIS): الحالة JSON + صفحات المودم من قائمته (٧ نوفمبر)
      `${r}?status=1`,
      ...['lte', 'lte/network', 'lte/apn', 'lte/at_command', 'lte_sms/lte_inbox', 'network/network', 'system/system', 'status']
        .map(x => `${r}/admin/${x}`),
      ...['status/nr', 'status/wan', 'status/overview', 'status/system', 'status/lan',
        'modem/band', 'modem/cell', 'modem/network', 'modem/connect', 'modem/apn',
        'system/device', 'network/setting', 'sms/inbox'].map(x => `${r}/admin/${x}`),
    ];
  }

  /**
   * الجامع (FULL/AUTH) يسحب بجلستنا. `/_bandly/ubus-list.json` = JSON-RPC «list» على /ubus بـ sessionid الصفحة —
   * يرجّع أسماء الخدمات ودوالها بس (ما ينفّذ شي). LuCI 21+ (eSimIRAQ AW1000 · Telstra) يقرأ المودم من خدمة ubus.
   */
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const get = (url: string, init: RequestInit = {}) =>
      http(url, init, 12000).then(async x => ({ status: x.status, text: await x.text() })).catch(() => ({ status: 0, text: '' }));
    const qm = path.match(/^\/_bandly\/qmodem\/(\w+)\.json$/);
    if (qm) {
      if (!this.modern) return { ok: false, status: 404, text: '', type: '' };
      const sec = await this.qmodem().catch(() => null);
      if (!sec) return { ok: false, status: 404, text: 'ما فيه قسم qmodem', type: 'text/plain' };
      const data = await this.ubus('qmodem', qm[1], { config_section: sec }).catch(() => null);
      return data ? { ok: true, status: 200, text: JSON.stringify(data, null, 1), type: 'application/json' } : { ok: false, status: 500, text: 'ما رد', type: 'text/plain' };
    }
    const m5 = path.match(/^\/_bandly\/m5\/(status|bands)\.json$/);
    if (m5) {
      if (!(await this.m5().catch(() => false))) return { ok: false, status: 404, text: this.modern ? `5gmodem: ${this.m5Why}` : '', type: 'text/plain' };
      const j = m5[1] === 'status' ? m5Mask(await this.m5Status()) : m5Json((await this.m5Exec('bands.sh', ['mgmtjson']))?.stdout);
      return j ? { ok: true, status: 200, text: JSON.stringify(j, null, 1), type: 'application/json' } : { ok: false, status: 500, text: 'ما رد', type: 'text/plain' };
    }
    if (path === '/_bandly/salam/probe.txt') {
      if (!this.salamUi) return { ok: false, status: 404, text: '', type: '' };
      const lines = [`سلام — فحص صفحات مخفية (GET عرض بس) · ${new Date().toISOString()}`];
      for (const p of SALAM_PROBE) {
        const r = await get(`${this.base()}${this.root()}/admin/${p}`);
        lines.push(salamProbeLine(p, r.status, r.text));
      }
      const loc = await this.salamLocator().catch(() => null);
      lines.push(`Locator: ${loc ? `مربع celllock ${cbiState(loc).flags[SALAM_LOCK] ? 'مؤشّر ✓' : 'مو مؤشّر'}` : 'ما قرينا الصفحة'}`);
      return { ok: true, status: 200, text: lines.join('\n'), type: 'text/plain' };
    }
    if (path === '/_bandly/salam/modem.json') {
      const j = await this.salam().catch(() => null);
      return j ? { ok: true, status: 200, text: JSON.stringify(salamMask(j), null, 1), type: 'application/json' } : { ok: false, status: 404, text: '', type: '' };
    }
    if (path === '/_bandly/ubus-list.json') {
      const page = await get(`${this.base()}${this.root()}/admin/status/overview`);
      const sid = page.text.match(/"sessionid"\s*:\s*"([0-9a-f]{16,64})"/i)?.[1];
      if (!sid) return { ok: false, status: page.status || 0, text: 'ما لقينا sessionid (LuCI قديم؟)', type: 'text/plain' };
      const r = await get(`${this.base()}/ubus`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'list', params: [sid, '*'] }),
      });
      return { ok: r.status >= 200 && r.status < 400, status: r.status, text: r.text, type: 'application/json' };
    }
    const r = await get(this.base() + path);
    const type = /\.js(\?|$)/i.test(path) ? 'application/javascript' : /\/admin\/menu$/.test(path) ? 'application/json' : 'text/html';
    return { ok: r.status >= 200 && r.status < 400, status: r.status, text: r.text, type };
  }

  async isConnected(): Promise<boolean> {
    try {
      const r = await http(`${this.base()}${this.root()}/admin`, {}, 5000);
      const t = await r.text();
      return !/name=["']?luci_password/i.test(t);
    } catch {
      return false;
    }
  }

  /**
   * software = رقم «نسخة الصفحات اللي نطلبها» — ملفات FULL تنرسل مرة لكل بصمة (الموديل|software)،
   * فلما نضيف صفحات جديدة للجامع نرفع الرقم ويرجع الكرت مرة وحدة. (2 = صفحات المودم بالاسم، 3 = بعد إصلاح تصادم الأسماء — ١ نوفمبر، 5 = نلحق قائمة LuCI كلها — ٢٠ نوفمبر، 6 = LuCI الحديث: القائمة JSON + صفحات view + أسماء ubus — ٢٩ نوفمبر)
   */
  async getDeviceDetails(): Promise<DeviceDetails> {
    const model = this.name.replace(/ \(OpenWrt\)$/, '');
    const sl = await this.salam().catch(() => null);
    if (sl) {
      const w = salamWan(await http(`${this.base()}${this.root()}/admin/status/wan?status=1`, {}, 12000).then(r => r.text()).catch(() => ''));
      return {
        model, software: SW, hardware: String(sl.ati ?? '').trim() || undefined,
        operator: String(sl.name ?? '').trim() || undefined, simStatus: String(sl.sim ?? '').trim() || undefined,
        wanIp: w.ip, dns: w.dns,
      };
    }
    return { model, software: SW };
  }

  /**
   * Pro7 (ثيم bigtmt): أيقونات الهيدر من XHR.poll(5, '<root>/admin/status/nr_icons') ← JSON
   * {mode: "LTE" | "NR5G-NSA" | "NR5G-SA" | "WCDMA" | "5G", signal: "0"…"5", status, sms_num} — من كود الصفحة نفسها.
   * ما فيه أرقام (RSRP/SINR/تردد/برج) — هذي في admin/status/nr، نضيفها لما توصل صفحتها. ما نخترع أرقام من الشرطات.
   */
  private async icons(): Promise<{ mode?: string; signal?: string; status?: string; sms_num?: string } | null> {
    try {
      if (this.no404.has('icons')) return null;
      const r = await http(`${this.base()}${this.root()}/admin/status/nr_icons`, {}, 8000);
      // الصفحة مو موجودة (LuCI الحديث — eSimIRAQ: 404 كل ٥ ثواني) ← ما نعيد طلبها بهالجلسة
      if (r.status === 404) { this.no404.add('icons'); return null; }
      const t = await r.text();
      if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
      const j = JSON.parse(t);
      return j && typeof j === 'object' ? j : null;
    } catch (e) {
      if (String((e as any)?.message ?? '').includes('انتهت الجلسة')) throw e;
      return null;
    }
  }

  /** سلام (Digitech S1 — ثيم atmaterial_red): admin/status/modem?status=1 ← JSON (salam.ts). null لو ما فيه الصفحة */
  private salamLogged = '';
  private async salam(): Promise<SalamModem | null> {
    try {
      if (this.no404.has('salam')) return null;
      const r = await http(`${this.base()}${this.root()}/admin/status/modem?status=1`, {}, 12000);
      if (r.status === 404) { this.no404.add('salam'); return null; }
      const t = await r.text();
      if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
      const j = JSON.parse(t);
      if (!j || typeof j !== 'object' || !('pwr' in j || 'band' in j || 'mode' in j)) { this.no404.add('salam'); return null; }
      const raw = JSON.stringify(salamMask(j));
      if (raw !== this.salamLogged) { this.salamLogged = raw; diag(`[salam] modem خام: ${raw.slice(0, 300)}`); }
      return j as SalamModem;
    } catch (e) {
      if (String((e as any)?.message ?? '').includes('انتهت الجلسة')) throw e;
      return null;
    }
  }

  /** سلام: Lan Status ← {leases:[{hostname, ipaddr, macaddr, expires}], portlist} — نفس شكل DHCP في WIS */
  private async salamDevices(): Promise<ConnectedDevice[]> {
    const r = await http(`${this.base()}${this.root()}/admin/status/lan?status=1`, {}, 12000);
    const t = await r.text();
    if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
    return wisLeases(t);
  }
  /** سلام: Realtime Graphs → bandwidth_status/<واجهة الشريحة> ([[ts, rx, rxp, tx, txp]…]) + مدة التشغيل من «?status=1» */
  private salamIf = '';
  /** صفحة Locator (CBI) — null لو ما فيها مربع celllock */
  private async salamLocator(): Promise<CbiForm | null> {
    const r = await http(`${this.base()}${this.root()}/admin/network/modem/locator`, {}, 15000);
    const t = await r.text();
    if (/name=["']?luci_password/i.test(t)) throw noChange('انتهت الجلسة مع الراوتر — ما غيّرنا شي. ادخل مرة ثانية.');
    if (r.status === 404) return null;
    const f = parseCbiForm(t);
    return f && f.fields.some(x => x.name === SALAM_LOCK && x.type === 'checkbox') ? f : null;
  }
  private async salamLabs(): Promise<LabItem[]> {
    const f = await this.salamLocator().catch(() => null);
    if (!f) return [{ id: 'salam-lock-info', group: 'الشريحة', kind: 'info', title: 'تثبيت الخلية (Locator)', desc: 'ما لقينا صفحة Locator في راوترك.', cmd: 'admin/network/modem/locator' }];
    return [{
      id: 'salam-celllock', group: 'الشريحة', kind: 'toggle', title: 'ثبّت على الخلية الحالية',
      desc: 'من صفحة Locator في راوترك: يثبّته على الخلية اللي ماسكها الحين (ما تختار خلية ولا تردد). الراوتر يعيد التشغيل بعد كل تغيير — دقيقتين تقريباً.',
      value: cbiState(f).flags[SALAM_LOCK] ? '1' : '0',
      confirm: 'الراوتر بيعيد التشغيل وينقطع النت دقيقتين تقريباً. تكمّل؟',
      cmd: 'admin/network/modem/locator celllock',
    }];
  }
  private async salamRunLab(id: string, value?: string): Promise<string | void> {
    if (id !== 'salam-celllock') throw noChange('ميزة غير معروفة — ما غيّرنا شي.');
    const on = value === '1';
    const f = await this.salamLocator();
    if (!f) throw noChange('ما لقينا صفحة Locator في راوترك — ما غيّرنا شي.');
    if (!!cbiState(f).flags[SALAM_LOCK] === on) return on ? 'مثبّت أصلاً ✓' : 'مو مثبّت أصلاً ✓';
    let pairs: [string, string][];
    try { pairs = cbiPairs(cbiApply(f, { flags: { [SALAM_LOCK]: on } })); } catch (e) {
      throw noChange(`صفحة Locator في راوترك مختلفة عن اللي نعرفه — ما غيّرنا شي. (${(e as any)?.message ?? e})`);
    }
    const page = `${this.root()}/admin/network/modem/locator`;
    const { body, type } = multipart(pairs);
    diag(`[salam] locator ← celllock=${on ? 1 : 0} (${pairs.map(p => p[0]).join(',')})`);
    let t = '';
    try {
      const r = await http(`${this.base()}${/^\//.test(f.action) ? f.action : page}`, {
        method: 'POST', headers: { 'Content-Type': type, Referer: `${this.base()}${page}` }, body,
      }, 20000);
      t = await r.text().catch(() => '');
      diag(`[salam] locator رد ${r.status} · ${t.length}B`);
    } catch (e) {
      // الراوتر يعيد التشغيل — ممكن يقطع قبل الرد
      diag(`[salam] locator ما رد (غالباً يعيد التشغيل): ${(e as any)?.message ?? e}`);
      return 'انرسل ✓ — الراوتر يعيد التشغيل الحين (دقيقتين تقريباً). بعدها افتح صفحة الراوتر وشيك القراءة.';
    }
    if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة وقت الحفظ — ادخل مرة ثانية');
    if (/cbi-section-error|cbi-value-error/.test(t)) throw new Error('الراوتر رفض الحفظ (POST admin/network/modem/locator)');
    return on
      ? 'انرسل ✓ — الراوتر يعيد التشغيل ويثبت على الخلية الحالية (دقيقتين تقريباً). لو صار النت أسوأ طفّ المفتاح.'
      : 'انرسل ✓ — الراوتر يعيد التشغيل ويرجع يختار الخلية تلقائي (دقيقتين تقريباً).';
  }

  /** صفحة سلام (Digitech S1): ما فيها تثبيت ترددات ولا برج — «Model» فيه خيار وحيد Auto(5G/LTE/3G) */
  private salamUi = false;
  private salamNo() {
    return noChange('راوتر سلام هذا ما يسمح بتثبيت الترددات ولا البرج — صفحته نفسها ما فيها هالخيارات (وضع الشبكة فيه «تلقائي» بس). ما غيّرنا شي.');
  }
  private async salamTraffic(): Promise<Traffic> {
    const get = (p: string) => http(`${this.base()}${this.root()}${p}`, {}, 12000).then(r => r.text()).catch(() => '');
    let rate: { down: number; up: number } | null = null;
    for (const ifn of this.salamIf ? [this.salamIf] : SALAM_WAN_IFS) {
      rate = wisRate(await get(`/admin/status/realtime/bandwidth_status/${ifn}`));
      if (rate) { this.salamIf = ifn; break; }
    }
    if (!rate) throw new Error('الراوتر ما رجّع عدّاد السرعة');
    let up = 0;
    try { up = Number(JSON.parse(await get('?status=1'))?.uptime) || 0; } catch {}
    return { downBytesPerSec: rate.down, upBytesPerSec: rate.up, connectedSecs: up };
  }

  /** Pro7: admin/status/nr?status=1 ← JSON بالأرقام (pro7.ts). null لو الراوتر ما عنده هالصفحة (LuCI ثاني) */
  private async status(): Promise<Pro7Status | null> {
    try {
      if (this.no404.has('status')) return null;
      const r = await http(`${this.base()}${this.root()}/admin/status/nr?status=1`, {}, 12000);
      // الصفحة مو موجودة (LuCI الحديث — eSimIRAQ: 404 كل ٥ ثواني) ← ما نعيد طلبها بهالجلسة
      if (r.status === 404) { this.no404.add('status'); return null; }
      const t = await r.text();
      if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
      const j = JSON.parse(t);
      return j && typeof j === 'object' ? j as Pro7Status : null;
    } catch (e) {
      if (String((e as any)?.message ?? '').includes('انتهت الجلسة')) throw e;
      return null;
    }
  }

  /** superos: «<root>?status=1» ← JSON {lte_info, lte_config, …} (نفس XHR.poll في صفحتهم الرئيسية) */
  private async wisStatus(): Promise<{ info: WisInfo | null; cfg: WisConfig | null } | null> {
    try {
      const r = await http(`${this.base()}${this.root()}?status=1`, {}, 12000);
      const t = await r.text();
      if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
      const j: any = JSON.parse(t);
      if (!j || typeof j !== 'object') return null;
      const o = (x: unknown) => (x && typeof x === 'object' ? x as Record<string, unknown> : null);
      return { info: o(j.lte_info), cfg: o(j.lte_config) };
    } catch (e) {
      if (String((e as any)?.message ?? '').includes('انتهت الجلسة')) throw e;
      return null;
    }
  }
  private async wisInfo(): Promise<WisInfo | null> { return (await this.wisStatus())?.info ?? null; }
  /**
   * أمر AT قراءة بنفس صفحة AT Command: lte_dev_at_command ← بعد ثواني lte_dev_read_at_command.
   * الرد مشترك بين الأوامر ← واحد ورا الثاني (wisAtChain) عشان رد QENG ما يختلط برد QCAINFO.
   */
  private wisAtChain: Promise<unknown> = Promise.resolve();
  private wisAt(cmd: string, done: (out: string) => boolean): Promise<string> {
    const run = async () => {
      const ref = { headers: { Referer: `${this.base()}${this.root()}/admin/lte/at_command` } };
      const r = await http(`${this.base()}${wisAtPath(this.root(), cmd)}`, ref, 10000);
      const t = await r.text();
      if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
      let out = '';
      for (const wait of [2000, 3000, 4000]) {
        await sleep(wait);
        const rr = await http(`${this.base()}${wisAtReadPath(this.root())}`, ref, 10000);
        out = wisAtReply(await rr.text());
        if (done(out)) break;
      }
      return out;
    };
    const p = this.wisAtChain.then(run, run);
    this.wisAtChain = p.catch(() => null);
    return p;
  }
  /** AT+QENG="servingcell" (قراءة بس) ← أرقام مرساة 4G */
  private async wisQeng(): Promise<QengLte | null> {
    const now = Date.now();
    if (this.wisQ && now - this.wisQ.at < (this.wisQ.v ? 30_000 : 300_000)) return this.wisQ.v;
    if (this.wisQBusy) return this.wisQBusy;
    this.wisQBusy = (async () => {
      let v: QengLte | null = null;
      try {
        const out = await this.wisAt(WIS_QENG, o => !!qengLte(o) || /\+QENG:/.test(o));
        v = qengLte(out);
        diag(`[wis] QENG: ${v ? v.raw : 'ما فيه سطر LTE'}`);
      } catch (e) {
        if (String((e as any)?.message ?? '').includes('انتهت الجلسة')) { this.wisQBusy = null; throw e; }
        diag(`[wis] QENG فشل: ${(e as any)?.message ?? e}`);
      }
      this.wisQ = { at: Date.now(), v };
      this.wisQBusy = null;
      return v;
    })();
    return this.wisQBusy;
  }
  /**
   * الناقلات المدموجة: AT+QCAINFO (قراءة بس) — الصفحة الرئيسية ما تعرض الثانوي (lte_info فيه الأساسي بس).
   * فشل/فاضي ← من قراءة الإشارة (الأساسي + 5G) عشان شاشات الدمج ما تقول «ما قدرنا نقرأ الأساسي».
   * QCAINFO ما يرد ← نوقف نسأله ١٠ دقايق.
   */
  private wisCaOff = 0;
  private wisCaLogged = '';
  private async wisCarriers(): Promise<Carrier[]> {
    if (Date.now() > this.wisCaOff) {
      try {
        const out = await this.wisAt(WIS_QCA, o => /\+QCAINFO:/.test(o) || /\bOK\b|ERROR/.test(o));
        const list = qcaCarriers(out);
        const raw = out.split(/\r?\n/).filter(l => /\+QCAINFO:/.test(l)).join(' | ');
        if (raw !== this.wisCaLogged) { this.wisCaLogged = raw; diag(`[wis] QCAINFO خام: ${raw || out.slice(0, 160) || 'فاضي'}`); }
        if (list.some(c => c.role === 'PCC')) return list;
        if (!list.length) this.wisCaOff = Date.now() + 600_000;
      } catch (e) {
        if (String((e as any)?.message ?? '').includes('انتهت الجلسة')) throw e;
        diag(`[wis] QCAINFO فشل: ${(e as any)?.message ?? e}`);
        this.wisCaOff = Date.now() + 600_000;
      }
    }
    return wisCarriersFromSignal(await this.getSignal());
  }
  private async wisCfg(): Promise<WisConfig> {
    const c = (await this.wisStatus())?.cfg;
    if (!c) throw noChange('ما قدرنا نقرأ إعدادات المودم من الراوتر — ما غيّرنا شي.');
    if (!this.wisListsRead) {
      const l = wisPageBands(await this.wisNetPage().catch(() => ''));
      if (l) { this.wisL = l.lte; this.wisN = l.nr; }
      this.wisListsRead = true;
    }
    return c;
  }
  /** صفحة admin/lte/network (فيها مربعات الترددات وإعداد تثبيت الخلية) */
  private async wisNetPage(): Promise<string> {
    const r = await http(`${this.base()}${this.root()}/admin/lte/network`, {}, 15000);
    const t = await r.text();
    if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
    return t;
  }
  private async wisCell(): Promise<WisCell | null> {
    return wisCellCfg(await this.wisNetPage());
  }
  /** تثبيت الخلية بنفس lte_cell_lock_apply — بعدها نقرأ الصفحة ونتأكد (الصفحة تعيد التحميل بعد ٣ث) */
  private async wisSendCell(c: { enable: boolean; rat: '4g' | '5g'; arfcn: string; pci: string; scs: string; band: string }): Promise<void> {
    const r = await http(`${this.base()}${wisCellPath(this.root(), c)}`, { headers: { Referer: `${this.base()}${this.root()}/admin/lte/network` } }, 20000);
    const t = await r.text().catch(() => '');
    if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة وقت تثبيت الخلية — ادخل مرة ثانية');
    if (r.status >= 400) throw new Error(`الراوتر رفض تثبيت الخلية (HTTP ${r.status})`);
    for (const wait of [4000, 4000, 4000]) {
      await sleep(wait);
      const k = await this.wisCell().catch(() => null);
      if (!k) continue;
      const on = String(k.enable) === '1';
      if (!c.enable && !on) return;
      if (c.enable && on && String(k.pci) === c.pci && String(k.arfcn) === c.arfcn && String(k.rat).toLowerCase() === c.rat) return;
    }
    throw new Error('الراوتر قبل أمر تثبيت الخلية بس القراءة بعده مختلفة');
  }
  /** صفحة/رد بعد الدخول (GET) — انتهاء الجلسة يرمي */
  private async wisGet(path: string, timeout = 12000): Promise<string> {
    const r = await http(`${this.base()}${this.root()}${path}`, { headers: { Referer: `${this.base()}${this.root()}/admin/status` } }, timeout);
    const t = await r.text();
    if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
    if (r.status >= 400) throw new Error(`الراوتر رد ${r.status} على ${path}`);
    return t;
  }
  private async wisDevices(): Promise<ConnectedDevice[]> {
    return wisLeases(await this.wisGet('/admin/network/dhcplease_status'));
  }
  private async wisTraffic(): Promise<Traffic> {
    const [bw, st] = await Promise.all([
      this.wisGet('/admin/status/bandwidth_status/bridge0').catch(() => ''),
      http(`${this.base()}${this.root()}?status=1`, {}, 12000).then(r => r.text()).catch(() => ''),
    ]);
    const rate = wisRate(bw);
    let up = 0;
    try { up = Number(JSON.parse(st)?.uptime) || 0; } catch {}
    if (!rate) throw new Error('الراوتر ما رجّع عدّاد السرعة');
    return { downBytesPerSec: rate.down, upBytesPerSec: rate.up, connectedSecs: up };
  }
  private async wisLabs(): Promise<LabItem[]> {
    const [st, tools, lanPg, apnPg] = await Promise.all([
      http(`${this.base()}${this.root()}?status=1`, {}, 12000).then(r => r.text()).catch(() => ''),
      this.wisGet('/admin/tools').catch(() => ''),
      this.wisGet('/admin/network/network').catch(() => ''),
      this.wisGet('/admin/lte/apn').catch(() => ''),
    ]);
    let j: any = null;
    try { j = JSON.parse(st); } catch {}
    return wisLabItems({
      cfg: j?.lte_config && typeof j.lte_config === 'object' ? j.lte_config : null, uptime: Number(j?.uptime) || undefined,
      wdg: wisWdg(tools), lan: pageJson(lanPg, '_lan_dhcp_tab'), apn: pageJson(apnPg, '_dial_config_list'),
    });
  }
  private async wisRunLab(id: string, value?: string): Promise<string | void> {
    const cfgSet = async (field: string, v: string | number, what: string) => {
      const c = await this.wisCfg();
      await this.wisSend(wisCfgPath(this.root(), c, { [field]: v }), x => String(x[field] ?? '') === String(v), what);
    };
    if (id === 'wis-data') { await cfgSet('enable', value === '1' ? 1 : 0, 'بيانات الشريحة'); return value === '1' ? 'شغّلنا بيانات الشريحة ✓' : 'طفّينا بيانات الشريحة ✓'; }
    if (id === 'wis-monitor') { await cfgSet('net_monitor', value === '1' ? 1 : 0, 'مراقبة الاتصال'); return 'تم ✓'; }
    if (id === 'wis-nat') {
      if (!['0', '1', '2', '3'].includes(String(value))) throw noChange('خيار NAT غير معروف');
      await cfgSet('nat_type', String(value), 'نوع NAT');
      return 'غيّرنا نوع NAT ✓';
    }
    if (id === 'wis-wdg') {
      const choice = value === '1' || value === '2' ? value : 'off';
      const cur = wisWdg(await this.wisGet('/admin/tools'));
      await this.wisGet(wisWdgPath('', cur, choice), 20000);
      for (const wait of [3000, 4000]) {
        await sleep(wait);
        const now = wisWdg(await this.wisGet('/admin/tools').catch(() => ''));
        if (now && (choice === 'off' ? !now.enabled : now.enabled && now.action === choice)) return choice === 'off' ? 'طفّينا حارس النت ✓' : 'شغّلنا حارس النت ✓';
      }
      throw new Error('الراوتر قبل الأمر (pingwdg_config_save) بس القراءة بعده مختلفة');
    }
    if (id === 'wis-ping') return pingSummary(await this.wisGet(wisPingPath('', '8.8.8.8'), 30000));
    throw noChange('ميزة غير معروفة');
  }
  private async wisReboot(): Promise<void> {
    // نفس زر Reboot في admin/system/system: location.href = <root>/admin/system/reboot?reboot=1
    const r = await http(`${this.base()}${this.root()}/admin/system/reboot?reboot=1`, {}, 15000).catch(() => null);
    if (r && r.status >= 400) throw new Error(`الراوتر رفض إعادة التشغيل (HTTP ${r.status})`);
  }
  /** أمر GET من صفحة admin/lte/network ← ننتظر الحفظ (صفحتهم تعيد التحميل بعد ٣–٥ث) ونتأكد بالقراءة */
  private async wisSend(path: string, check: (c: WisConfig) => boolean, what: string): Promise<void> {
    const r = await http(`${this.base()}${path}`, { headers: { Referer: `${this.base()}${this.root()}/admin/lte/network` } }, 20000);
    const t = await r.text().catch(() => '');
    if (/name=["']?luci_password/i.test(t)) throw new Error(`انتهت الجلسة وقت حفظ ${what} — ادخل مرة ثانية`);
    if (r.status >= 400) throw new Error(`الراوتر رفض ${what} (HTTP ${r.status})`);
    for (const wait of [5000, 5000, 5000]) {
      await sleep(wait);
      const c = (await this.wisStatus().catch(() => null))?.cfg;
      if (c && check(c)) return;
    }
    throw new Error(`الراوتر قبل أمر ${what} بس القراءة بعده مختلفة`);
  }
  private wisBandCfg(c: WisConfig): BandConfig {
    return {
      supported: this.wisL, locked: wisLocked(c.net_band, this.wisL), nrSupported: this.wisN, nrLocked: wisLocked(c.net_5g_band, this.wisN),
      mode: String(c.net_mode ?? ''), modes: WIS_MODES,
    };
  }
  /** الترددات: [] = كل القائمة (صفحتهم ما فيها «تلقائي» — كل المربعات = Any) · keep = نفس الحالي */
  private async wisSetBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    const c = await this.wisCfg();
    const cur = this.wisBandCfg(c);
    const L = this.wisL, N = this.wisN;
    const lte = bands === 'keep' ? (cur.locked.length ? cur.locked : L) : (bands.length ? [...new Set(bands)] : L);
    const nr = nrBands === undefined ? (cur.nrLocked.length ? cur.nrLocked : N) : (nrBands.length ? [...new Set(nrBands)] : N);
    const badL = lte.filter(b => !L.includes(b)), badN = nr.filter(b => !N.includes(b));
    if (badL.length || badN.length) throw noChange(`ترددات مو في قائمة راوترك: ${[...badL.map(b => 'B' + b), ...badN.map(b => 'n' + b)].join(' ')} — ما غيّرنا شي.`);
    const want = { l: wisLocked(lte, L), n: wisLocked(nr, N) };
    if (want.l.join() === cur.locked.join() && want.n.join() === cur.nrLocked.join()) return;
    const sorted = (x: number[]) => [...x].sort((a, b) => a - b);
    await this.wisSend(wisBandPath(this.root(), sorted(lte), sorted(nr)), k => {
      const b = this.wisBandCfg(k);
      return b.locked.join() === want.l.join() && b.nrLocked.join() === want.n.join();
    }, 'الترددات');
  }
  private async wisSetMode(mode: string): Promise<void> {
    if (!WIS_MODES.some(m => m.value === mode)) throw noChange('هالوضع مو موجود في قائمة راوترك — ما غيّرنا شي.');
    const c = await this.wisCfg();
    if (String(c.net_mode) === mode) return;
    await this.wisSend(wisModePath(this.root(), c, mode), k => String(k.net_mode) === mode, 'وضع الشبكة');
  }

  /** الصفحة الرئيسية بعد الدخول (LuCI القديم — القائمة داخلها) */
  private home = '';
  async getMods(): Promise<ModInfo | null> {
    if (!this.modern) return this.home ? modsFromHtml(this.home) : null;
    return modsFromMenu(await (await http(`${this.base()}${this.root()}/admin/menu`, {}, 10000)).text());
  }

  // ═══════════ OpenWrt بدون شريحة (plain.ts) ═══════════
  private plain = false;
  private detachPlain(): void {
    if (!this.plain) return;
    this.plain = false;
    for (const k of [...CELL_METHODS, ...PLAIN_METHODS]) delete (this as any)[k];
    (this as any).capabilities = ['signal', 'cells', 'bandLock'];
  }
  /** مؤكد إن ما فيه مودم بس: لا QModem ولا 5gmodem ولا واجهة شبكة بشريحة. أي شك ← يبقى مثل قبل */
  private async attachPlain(): Promise<void> {
    if (await this.qmodem().catch(() => 'شك')) return;
    const dump = () => this.ubus('network.interface', 'dump');
    if (owHasModem(await dump()) !== false) return;
    const board = await this.ubus('system', 'board').catch(() => null);
    const model = String(board?.model ?? '').trim();
    if (model) this.name = `${model} (OpenWrt)`;
    this.plain = true;
    diag(`[luci] OpenWrt بدون شريحة: ${model || '؟'} · ${board?.release?.version ?? '؟'}`);
    const me = this as any;
    for (const k of CELL_METHODS) me[k] = undefined;
    me.capabilities = ['devices', 'traffic', 'reboot', 'block'];
    const nets = async (): Promise<OwNet[]> => owNets(await this.ubus('luci-rpc', 'getWirelessDevices'));
    me.getUplink = async () => owUplink(await dump());
    me.getNetworkInfo = async () => ({ connected: owUplink(await dump())?.connected });
    me.getDeviceDetails = async (): Promise<DeviceDetails> => {
      const w = owWan(await dump());
      return { model: model || this.name, software: board?.release?.description ?? board?.release?.version, hardware: board?.system, wanIp: w?.['ipv4-address']?.[0]?.address, dns: w?.['dns-server']?.slice(0, 2).join(', ') || undefined };
    };
    let last: { at: number; rx: number; tx: number } | null = null;
    me.getTraffic = async (): Promise<Traffic> => {
      const w = owWan(await dump());
      const read = async () => { const x = (await this.ubus('network.device', 'status', { name: w?.l3_device ?? w?.device }))?.statistics; return { at: Date.now(), rx: Number(x?.rx_bytes) || 0, tx: Number(x?.tx_bytes) || 0 }; };
      if (!last || Date.now() - last.at > 30000) { last = await read(); await new Promise(r => setTimeout(r, 1000)); }
      const a = last, b = await read(), t = Math.max(0.2, (b.at - a.at) / 1000);
      last = b;
      return { downBytesPerSec: Math.max(0, b.rx - a.rx) / t, upBytesPerSec: Math.max(0, b.tx - a.tx) / t, connectedSecs: Number(w?.uptime) || 0 };
    };
    me.getDevices = async (): Promise<ConnectedDevice[]> => {
      const [l, h, n, fw] = await Promise.all([this.ubus('luci-rpc', 'getDHCPLeases', { family: 4 }), this.ubus('luci-rpc', 'getHostHints').catch(() => null), nets().catch(() => []), this.ubus('uci', 'get', { config: 'firewall' }).catch(() => null)]);
      const macs = (await Promise.all(n.filter(x => x.ifname).map(x => this.ubus('iwinfo', 'assoclist', { device: x.ifname }).catch(() => null)))).flatMap(a => (a?.results ?? []).map((x: any) => String(x?.mac ?? '')));
      const off = new Set(owRules(fw).map(x => x.mac));
      return owDevices(l, h, macs).filter(d => !off.has(d.mac));
    };
    me.reboot = async () => { await this.ubus('system', 'reboot').catch(() => null); };   // ممكن يقطع قبل ما يرد
    me.getExtras = async () => { const [n, i] = await Promise.all([nets(), this.ubus('system', 'info').catch(() => null)]); return owExtras(n, Number(i?.uptime) || undefined); };

    const must = async (method: string, p: Record<string, unknown>) => { const r = await this.ubus('uci', method, p); if (!r) throw new Error('الراوتر رفض حفظ الإعداد'); return r; };
    /** مثل «Save & Apply» في LuCI. safe: يرجع لحاله لو ما أكدنا · الواي فاي بدونها لأن الجوال ينفصل وما يقدر يأكد */
    const save = async (config: string, write: () => Promise<void>, safe: boolean) => {
      try { await write(); } catch (e) { await this.ubus('uci', 'revert', { config }).catch(() => null); throw e; }
      if (!safe) { await this.ubus('uci', 'apply', { rollback: false }).catch(() => null); return; }
      await must('apply', { rollback: true, timeout: 60 });
      for (let i = 0; i < 8; i++) { await new Promise(r => setTimeout(r, 1500)); if (await this.ubus('uci', 'confirm').catch(() => null)) return; }
      throw new Error('ما قدرنا نأكد التغيير، فالراوتر يرجّع إعدادك لحاله خلال دقيقة.');
    };
    const set = (section: string, values: Record<string, unknown>) => must('set', { config: 'wireless', section, values }).then(() => {});
    me.setBandOn = async (band: '2.4' | '5', on: boolean) => {
      const n = (await nets()).filter(x => x.band === band);
      if (!n.length) throw noChange('ما لقينا شبكة على هالتردد');
      const main = [...new Map([...n].reverse().map(x => [x.radio, x])).values()];
      await save('wireless', async () => { for (const x of main) { await set(x.radio, { disabled: on ? '0' : '1' }); if (on) await set(x.section, { disabled: '0' }); } }, false);
    };
    me.setWifiNames = async (names: { index: string; name: string }[], password?: string) => {
      const n = await nets(), pick = names.map(x => ({ x, w: n.find(y => y.section === x.index) }));
      if (!pick.length || pick.some(p => !p.w)) throw noChange('ما لقينا الشبكة في الراوتر — ما غيّرنا شي.');
      if (password && pick.some(p => !p.w!.secured)) throw noChange('شبكتك مفتوحة بدون حماية — فعّل الحماية من صفحة الراوتر أول. ما غيّرنا شي.');
      if (password && (password.length < 8 || password.length > 63)) throw noChange('كلمة الواي فاي من ٨ إلى ٦٣ خانة');
      await save('wireless', async () => { for (const p of pick) await set(p.w!.section, { ssid: p.x.name, ...(password ? { key: password } : {}) }); }, false);
    };
    me.getWifiRadios = async () => {
      const n = await nets(), radios = [...new Set(n.map(x => x.radio))];
      const lists = await Promise.all(radios.map(r => this.ubus('iwinfo', 'freqlist', { device: r }).then(owChannels).catch(() => [])));
      return owRadios(n, Object.fromEntries(radios.map((r, i) => [r, lists[i]])));
    };
    me.setWifiChannel = async (band: '2.4' | '5', channel: string) => {
      const r = (await me.getWifiRadios()).find((x: any) => x.band === band), radio = (await nets()).find(x => x.band === band)?.radio;
      if (!radio || !r?.writable || (channel !== '0' && !r.allowed?.includes(channel))) throw noChange('هالقناة مو في قائمة راوترك — ما غيّرنا شي.');
      await save('wireless', () => set(radio, { channel: channel === '0' ? 'auto' : channel }), false);
    };
    const fwGet = () => this.ubus('uci', 'get', { config: 'firewall' });
    if (!owZones(await fwGet().catch(() => null))) return;   // نقطة وصول بدون جدار ← الحظر ما يفيد
    me.getBlockedDevices = async (): Promise<ConnectedDevice[]> => {
      const [fw, h] = await Promise.all([fwGet(), this.ubus('luci-rpc', 'getHostHints').catch(() => null)]);
      return owRules(fw).map(x => ({ mac: x.mac, name: h?.[x.mac]?.name || undefined, blocked: true }));
    };
    me.blockDevice = async (mac: string, block: boolean) => {
      if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) throw noChange('عنوان الجهاز (MAC) غير صحيح');
      const mine = owRules(await fwGet()).filter(x => x.mac === mac.toUpperCase());
      if (block === mine.length > 0) return;
      await save('firewall', async () => {
        if (block) await must('add', { config: 'firewall', type: 'rule', values: owRuleValues(mac) });
        else for (const x of mine) await must('delete', { config: 'firewall', section: x.section });
      }, true);
      if (owRules(await fwGet()).some(x => x.mac === mac.toUpperCase()) !== block) throw new Error('الراوتر قبل الأمر بس القائمة ما تغيّرت');
    };
  }

  /** sessionid الصفحة (LuCI الحديث) — من صفحة بعد الدخول */
  private async ubusSid(fresh = false): Promise<string> {
    if (this.sid && !fresh) return this.sid;
    const r = await http(`${this.base()}${this.root()}/admin/status/overview`, {}, 10000);
    const t = await r.text();
    if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
    this.sid = t.match(/"sessionid"\s*:\s*"([0-9a-f]{16,64})"/i)?.[1] ?? '';
    return this.sid;
  }
  /** ubus call (قراءة) — [0, data] نجاح · 6 = ما فيه صلاحية (الجلسة) */
  private async ubus(obj: string, method: string, params: Record<string, unknown> = {}, timeoutMs = 15000): Promise<any> {
    for (let i = 0; i < 2; i++) {
      const sid = await this.ubusSid(i > 0);
      if (!sid) return null;
      const r = await http(`${this.base()}/ubus`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'call', params: [sid, obj, method, params] }),
      }, timeoutMs);
      let j: any = null;
      try { j = JSON.parse(await r.text()); } catch { return null; }
      const res = j?.result;
      if (Array.isArray(res) && res[0] === 0) return res[1] ?? {};
      // 6 = permission denied / -32002 = جلسة منتهية ← sessionid جديد مرة
      if ((Array.isArray(res) && res[0] === 6) || j?.error?.code === -32002) { this.sid = ''; continue; }
      return null;
    }
    return null;
  }
  /** قسم QModem من uci (نفس getModemList في صفحتهم) — مرة بالجلسة */
  private async qmodem(): Promise<string | null> {
    if (!this.modern) return null;
    if (this.qm !== undefined) return this.qm;
    const v = await this.ubus('uci', 'get', { config: 'qmodem', type: 'modem-device' }).catch(() => null);
    this.qm = qmSection(v?.values);
    return this.qm;
  }
  private async qmRead(...methods: string[]) {
    const sec = await this.qmodem();
    if (!sec) return null;
    const replies = await Promise.all(methods.map(m => this.ubus('qmodem', m, { config_section: sec }).catch(() => null)));
    return qmEntries(...replies);
  }

  // ═══════════ NoobWRT — luci-app-5gmodem (modem5g.ts) ═══════════
  private m5On: boolean | undefined = undefined;
  private m5Why = '';
  private m5Last: { at: number; p: Promise<M5Json> } | null = null;
  /** نفس fs.exec في صفحتهم. null = الراوتر رفض (صلاحية) أو ما فيه السكربت */
  private async m5Exec(script: '5gmodem.sh' | 'bands.sh', args: string[], timeoutMs = 25000): Promise<{ code: number; stdout: string } | null> {
    const r = await this.ubus('file', 'exec', { command: `/usr/share/5gmodem/${script}`, params: args }, timeoutMs);
    return r ? { code: Number(r.code ?? 0), stdout: String(r.stdout ?? '') } : null;
  }
  /** الراوتر فيه الباقة وترد؟ مرة بالدخول — QModem أولى لو موجود (eSimIRAQ فيه الاثنين) */
  private async m5(): Promise<boolean> {
    if (!this.modern) return false;
    if (this.m5On !== undefined) return this.m5On;
    if (await this.qmodem().catch(() => null)) return (this.m5On = false);
    const r = await this.m5Exec('5gmodem.sh', ['cached', '10']);
    const j = m5Json(r?.stdout);
    this.m5On = m5IsStatus(j);
    this.m5Why = r ? (this.m5On ? 'ok' : `كود ${r.code} · ${r.stdout.length}B`) : 'file.exec مرفوض أو ما فيه السكربت';
    diag(`[5gmodem] ${this.m5Why}${j ? ` · ${String(j.modem ?? '')} · ${String(j.mode ?? '')}` : ''}`);
    if (this.m5On && j) {
      this.m5Last = { at: Date.now(), p: Promise.resolve(j) };
      try { void require('../../services/errors').reportStat('m5:ok', `${String(j.modem ?? '؟').slice(0, 40)} · ${String(j.backend ?? '')} · ${String(j.iface_proto ?? '')}`, this.name); } catch {}
    }
    return this.m5On;
  }
  /** قراءة وحدة يتشاركها الكل (الإشارة/الأبراج/الدمج/الحرارة) */
  private m5Status(): Promise<M5Json> {
    if (this.m5Last && Date.now() - this.m5Last.at < 2000) return this.m5Last.p;
    const p = this.m5Exec('5gmodem.sh', ['cached', '10']).then(r => {
      const j = m5Json(r?.stdout);
      if (!m5IsStatus(j)) throw new Error('المودم ما رد على القراءة (5gmodem)');
      return j;
    });
    const me = { at: Date.now(), p };
    this.m5Last = me;
    p.catch(() => { if (this.m5Last === me) this.m5Last = null; });
    return p;
  }
  private async m5BandsNow(): Promise<M5Bands> {
    const b = m5Bands(m5Json((await this.m5Exec('bands.sh', ['mgmtjson']))?.stdout));
    if (!b) throw noChange('ما قدرنا نقرأ ترددات المودم — ما غيّرنا شي.');
    return b;
  }
  /** نكتب بس لو نقدر نقرا ونتأكد بعدها */
  private m5CanWrite(b: M5Bands) {
    if (b.mm) throw noChange('مودمك شغّال على ModemManager — التغيير منه مو مدعوم في التطبيق للحين. غيّر من صفحة الراوتر. ما غيّرنا شي.');
    if (b.readonly) throw noChange('راوترك يعرض الترددات قراءة بس — ما غيّرنا شي.');
    if (b.blind) throw noChange('راوترك ما يقرا الترددات الحالية من المودم، فما نقدر نتأكد من التغيير — غيّر من صفحة الراوتر. ما غيّرنا شي.');
    if (b.takeover) throw noChange('راوترك يحتاج يفصل النت دقيقة ويسلّم المودم لبرنامج ثاني عشان يغيّر — سوّها من صفحة الراوتر. ما غيّرنا شي.');
  }
  private async m5Write(args: string[], timeoutMs = 45000): Promise<M5Json | null> {
    diag(`[5gmodem] bands.sh ${args.join(' ')}`);
    const r = await this.m5Exec('bands.sh', args, timeoutMs);
    if (!r) throw new Error(`bands.sh ${args[0]}: الراوتر رفض أو ما رد`);
    const j = m5Json(r.stdout);
    if (r.code !== 0 || j?.error) throw new Error(`bands.sh ${args[0]}: الراوتر رفض (${String(j?.error ?? r.stdout).trim().slice(0, 80) || 'كود ' + r.code})`);
    this.m5Last = null;
    return j;
  }
  private async m5Verify(what: string, ok: (b: M5Bands) => boolean): Promise<void> {
    for (const wait of [3000, 4000, 6000, 8000]) {
      await sleep(wait);
      const b = await this.m5BandsNow().catch(() => null);
      if (b && ok(b)) return;
    }
    throw new Error(`الراوتر قبل أمر ${what} بس القراءة بعده مختلفة`);
  }
  private async m5SetBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    const b = await this.m5BandsNow();
    this.m5CanWrite(b);
    const lte = bands === 'keep' ? undefined : bands;
    const bad = [...(lte ?? []).filter(x => !b.lte.includes(x)).map(x => 'B' + x), ...(nrBands ?? []).filter(x => !b.nr.includes(x)).map(x => 'n' + x)];
    if (bad.length) throw noChange(`ترددات مو في قائمة راوترك: ${bad.join(' ')} — ما غيّرنا شي.`);
    const same = (sup: number[], on: number[], want?: number[]) => !want || m5Locked(sup, on).join() === m5Locked(sup, [...want].sort((x, y) => x - y)).join();
    // راوتر بدون قائمة لهالتقنية ← ما نرسل قسمها (نفس الصفحة)
    const wl = b.lte.length && !same(b.lte, b.lteOn, lte) ? lte : undefined;
    const wn = b.nr.length && !same(b.nr, b.nrOn, nrBands) ? nrBands : undefined;
    if (!wl && !wn) return;
    let j = await this.m5Write(m5SetAll(wl, wn));
    if (!j?.id) throw new Error('bands.sh setall: رد الراوتر مو معروف');
    // يطبّق بالخلفية: applyresult لين settling/done (مثل _applyWatch)
    const id = String(j.id);
    for (let i = 0; i < 12 && !/^(settling|done)$/.test(String(j?.state)); i++) {
      await sleep(3000);
      const n: M5Json | null = m5Json((await this.m5Exec('bands.sh', ['applyresult']).catch(() => null))?.stdout);
      if (n && (n.state === 'none' || (n.id && String(n.id) !== id))) break;
      if (n?.id) j = n;
    }
    const failed = Array.isArray(j?.failed) ? j!.failed : [];
    if (failed.length) throw new Error(`المودم رفض: ${failed.map((f: any) => `${f?.what ?? ''} ${f?.why ?? ''} ${f?.arg ?? ''}`.trim()).join(' · ')}`);
    await this.m5Verify('الترددات', n => same(n.lte, n.lteOn, wl) && same(n.nr, n.nrOn, wn));
  }
  private async m5SetMode(mode: string): Promise<void> {
    const b = await this.m5BandsNow();
    if (b.mode === mode) return;
    this.m5CanWrite(b);
    if (!b.modes.some(m => m.value === mode)) throw noChange('هالوضع مو موجود في قائمة راوترك — ما غيّرنا شي.');
    await this.m5Write(['setmode', mode]);
    await this.m5Verify('وضع الشبكة', n => n.mode === mode);
  }
  private async m5LockCell(t: CellLockTarget): Promise<void> {
    const pci = String(t.pci ?? '').trim(), arfcn = String(t.arfcn ?? '').trim(), nr = t.tech === 'NR';
    if (!/^\d{1,4}$/.test(pci) || Number(pci) > (nr ? 1007 : 503)) throw noChange('رقم الخلية (PCI) ناقص أو غلط — ما غيّرنا شي.');
    if (!/^\d{1,7}$/.test(arfcn) || !Number(arfcn)) throw noChange('الراوتر ما أعطانا رقم قناة هذي الخلية — ثبّت التردد بدلاً منها.');
    const b = await this.m5BandsNow();
    if (b.mm || !m5CellWritable(nr ? b.cell5 : b.cell)) throw noChange(`راوترك ما يسمح بتثبيت خلية ${nr ? '5G' : '4G'} — ما غيّرنا شي.`);
    if (nr && b.mode5g === 'off') throw noChange('5G مطفي في المودم — شغّله من صفحة الراوتر أول. ما غيّرنا شي.');
    const on = (x: M5Bands) => { const c = m5CellState(nr ? x.cell5 : x.cell, t.tech); return !!c && c.arfcn === arfcn && c.pci === pci; };
    if (on(b)) return;
    await this.m5Write([nr ? 'setcelllock5g' : 'setcelllock', 'cell', arfcn, pci]);
    await this.m5Verify('تثبيت الخلية', on);
  }
  private async m5Unlock(tech?: 'LTE' | 'NR'): Promise<void> {
    const b = await this.m5BandsNow();
    for (const [k, cmd, st] of [['LTE', 'setcelllock', (x: M5Bands) => x.cell], ['NR', 'setcelllock5g', (x: M5Bands) => x.cell5]] as const) {
      if ((tech && tech !== k) || !m5CellState(st(b), k)) continue;
      if (/readonly$/.test(st(b))) throw noChange('التثبيت في راوترك قراءة بس — ما ينفك إلا بأمر AT من صفحته. ما غيّرنا شي.');
      await this.m5Write([cmd, 'off']);
      await this.m5Verify('فك التثبيت', n => !m5CellState(st(n), k));
    }
  }

  async getSignal(): Promise<Signal> {
    if (await this.m5()) return m5Signal(await this.m5Status());
    if (this.modern) {
      const list = await this.qmRead('cell_info');
      if (list && list.length) return qmSignal(list);
    }
    if (this.wis) {
      const li = await this.wisInfo();
      if (li) {
        const sig = wisSignal(li);
        // NSA: lte_info فيه أرقام 5G بس ← أرقام B1 من QENG (نفس التردد — غيره ما نلصقه)
        if (sig.network === '5G NSA' && sig.rsrp === undefined) {
          const q = await this.wisQeng().catch(() => null);
          if (q && (!sig.band || !q.band || q.band === sig.band)) {
            Object.assign(sig, { band: sig.band ?? q.band, rsrp: q.rsrp, rsrq: q.rsrq, sinr: q.sinr, pci: q.pci, earfcn: q.earfcn });
          }
        }
        return sig;
      }
    }
    const j = await this.status();
    if (j) return pro7Signal(j);
    const sl = await this.salam();
    if (sl) return salamSignal(sl);
    // احتياط: نوع الشبكة بس من أيقونات الهيدر
    const st = await this.icons();
    return { network: pro7Network(st?.mode), nrActiveFromStatus: /NR5G|^5G$/i.test(String(st?.mode ?? '')) || undefined };
  }

  async getNetworkInfo(): Promise<NetworkInfo> {
    if (await this.m5()) {
      const j = await this.m5Status();
      const reg = String(j.registration ?? ''), op = String(j.operator_name ?? '').trim();
      return {
        operator: op.length > 1 ? op : undefined, mode: m5Network(j), supports5g: true,
        sim: /not inserted/i.test(reg) ? 'absent' : /PIN required/i.test(reg) && !/personal/i.test(reg) ? 'pin' : /PUK/i.test(reg) ? 'puk' : undefined,
      };
    }
    if (this.modern) {
      const list = await this.qmRead('cell_info', 'network_info', 'sim_info');
      if (list && list.length) return { operator: qmOperator(list), mode: qmNetwork(list), supports5g: true };
    }
    if (this.wis) {
      const li = await this.wisInfo();
      if (li) return { operator: String(li.operator ?? '').trim() || undefined, mode: wisNetwork(li), connected: !!String(li.dial_ip ?? '').match(/\d+\.\d+/), supports5g: true };
    }
    const j = await this.status();
    if (j) {
      const ds = String(j.data_status ?? '').toUpperCase();
      return {
        operator: String(j.name ?? '').trim() || undefined,
        connected: ds === 'CONNECT' ? true : ds === 'DISCONNECT' ? false : undefined,
        mode: pro7Network(j.mode), supports5g: true,
      };
    }
    const sl = await this.salam();
    if (sl) return { operator: String(sl.name ?? '').trim() || undefined, mode: salamNetwork(sl.mode), sim: salamSim(sl.sim), supports5g: true };
    const st = await this.icons();
    return { mode: pro7Network(st?.mode), supports5g: true };
  }

  async getSnapshot(): Promise<SignalSnapshot> {
    const sig = await this.getSignal();
    return buildSnapshot(sig, [], cellsOf(sig), { driverId: this.id, driverName: this.name });
  }

  /** البرج الحالي (4G و 5G) — صفحة Pro7 ما فيها أبراج مجاورة */
  async getCells(): Promise<CellTower[]> {
    const sig = await this.getSignal();
    const out = cellsOf(sig);
    if (await this.m5()) {
      const j = await this.m5Status();
      for (const c of m5Neighbours(j)) if (!out.some(o => o.tech === c.tech && o.pci === c.pci && o.arfcn === c.arfcn)) out.push(c);
      return out;
    }
    if (this.modern) {
      // QModem: المجاورة (أول واحد = الخلية الحالية نفسها — نشيله لو نفس القناة/PCI)
      const sec = await this.qmodem().catch(() => null);
      const nb = sec ? await this.ubus('qmodem', 'get_neighborcell', { config_section: sec }).catch(() => null) : null;
      for (const c of qmNeighbours(nb)) {
        if (out.some(o => o.tech === c.tech && o.pci === c.pci && (!o.arfcn || !c.arfcn || o.arfcn === c.arfcn))) continue;
        out.push({ kind: 'neighbor', tech: c.tech, pci: c.pci, arfcn: c.arfcn, band: c.band, rsrp: c.rsrp, rsrq: c.rsrq });
      }
    }
    if (this.wis) {
      const li = await this.wisInfo().catch(() => null);
      const nr = li ? wisIs5g(li) : false;
      for (const c of li ? wisNeighbours(li) : []) {
        out.push({ kind: 'neighbor', tech: c.nr || (nr && !c.arfcn) ? 'NR' : 'LTE', pci: c.pci, arfcn: c.arfcn, rsrp: c.rsrp, rsrq: c.rsrq });
      }
    }
    return out;
  }

  // ═══════════ الكتابة: نماذج CBI في admin/modem/{band,network,cell} (pro7lock.ts) ═══════════

  private async page(name: PageName): Promise<CbiForm> {
    let t = '';
    try {
      const r = await http(`${this.base()}${this.root()}/${PAGE_AT[name]}`, {}, 15000);
      t = await r.text();
    } catch (e) {
      throw noChange(`ما قدرنا نقرأ صفحة ${PAGE_AR[name]} من الراوتر — ما غيّرنا شي. (${(e as any)?.message ?? e})`);
    }
    if (/name=["']?luci_password/i.test(t)) throw noChange('انتهت الجلسة مع الراوتر — ما غيّرنا شي. ادخل مرة ثانية.');
    let f: CbiForm | null = null;
    try { f = parseCbiForm(t); } catch {}
    if (!f || !f.fields.some(x => x.name.startsWith('cbid.'))) throw noChange(`راوترك ما فيه صفحة ${PAGE_AR[name]} اللي نعرفها — ما غيّرنا شي.`);
    return f;
  }

  /** يرسل النموذج بالتغييرات (لو فيه فرق) وينتظر ويقرأ ويتأكد. يرجّع false لو ما احتاج يرسل */
  private async submit(name: PageName, form: CbiForm, ch: Partial<CbiState>): Promise<boolean> {
    if (!cbiDiff(cbiState(form), ch).length) return false;
    let pairs: [string, string][];
    try { pairs = cbiPairs(cbiApply(form, ch)); } catch (e) {
      throw noChange(`صفحة ${PAGE_AR[name]} في راوترك مختلفة عن اللي نعرفه — ما غيّرنا شي. (${(e as any)?.message ?? e})`);
    }
    const action = /^\//.test(form.action) ? form.action : `${this.root()}/${PAGE_AT[name]}`;
    const { body, type } = multipart(pairs);
    const r = await http(`${this.base()}${action}`, {
      method: 'POST',
      headers: { 'Content-Type': type, Referer: `${this.base()}${this.root()}/${PAGE_AT[name]}` },
      body,
    }, 30000);
    const t = await r.text().catch(() => '');
    if (/name=["']?luci_password/i.test(t)) throw new Error(`انتهت الجلسة وقت حفظ ${PAGE_AR[name]} — ادخل مرة ثانية`);
    if (/cbi-section-error|cbi-value-error/.test(t)) throw new Error(`الراوتر رفض قيم ${PAGE_AR[name]} (POST ${PAGE_AT[name]})`);
    // LuCI يحفظ ويطبّق (uci commit + reload) — نعطيه وقت وبعدين نقرأ الصفحة ونقارن
    let bad: string[] = [];
    for (const wait of [4000, 4000]) {
      await sleep(wait);
      try { bad = cbiDiff(cbiState(await this.page(name)), ch); } catch { bad = ['read']; }
      if (!bad.length) return true;
    }
    throw new Error(`الراوتر قبل أمر ${PAGE_AR[name]} بس القراءة بعده مختلفة (${bad.join(', ')})`);
  }

  // ═══════════ الأجهزة وفلتر MAC (Pro7) — pro7mac.ts ═══════════
  private async pro7Clients(): Promise<ConnectedDevice[]> {
    const get = async (p: string) => {
      const t = await (await http(`${this.base()}${this.root()}/admin/status/${p}?status=1`, {}, 15000)).text();
      if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة');
      return t;
    };
    const soft = (e: any) => { if (String(e?.message ?? '').includes('انتهت الجلسة')) throw e; return ''; };
    const wifi = await get('wifi').catch(soft);
    return pro7Devices(wifi, await get('lan').catch(soft));
  }
  private async macPage(): Promise<{ form: CbiForm; rows: MacRow[] }> {
    let t = '';
    try { t = await (await http(`${this.base()}${this.root()}/${MAC_AT}`, {}, 15000)).text(); } catch (e) {
      throw noChange(`ما قدرنا نقرأ صفحة حظر الأجهزة من الراوتر — ما غيّرنا شي. (${(e as any)?.message ?? e})`);
    }
    if (/name=["']?luci_password/i.test(t)) throw noChange('انتهت الجلسة مع الراوتر — ما غيّرنا شي. ادخل مرة ثانية.');
    let form: CbiForm | null = null;
    try { form = parseCbiForm(t); } catch {}
    if (!form || !pro7MacAdd(form)) throw noChange('صفحة حظر الأجهزة في راوترك مختلفة عن اللي نعرفها — ما غيّرنا شي.');
    return { form, rows: pro7MacRows(t) };
  }
  /** الفلتر لازم «قائمة سوداء» وشغال — في القائمة البيضاء الإضافة تسمح للجهاز بدل ما تحظره. ما نغيّر هالإعدادات: صفحتها فيها NAT والجدار كله */
  private async macReady(): Promise<void> {
    const st = cbiState(await this.page('security'));
    const k = 'cbid.firewall.globals.';
    if (st.vals[k + 'whitelist_enable'] === '1') throw noChange('فلتر الأجهزة في راوترك على «القائمة البيضاء» — ما غيّرنا شي. حوّله إلى Black list من صفحة الراوتر: System Settings ← Security.');
    if (st.vals[k + 'whitelist_enable'] !== '0' || !(k + 'mac_enable' in st.flags)) throw noChange('صفحة حظر الأجهزة في راوترك مختلفة عن اللي نعرفها — ما غيّرنا شي.');
    if (!st.flags[k + 'mac_enable'] || st.flags[k + 'enable'] === false) throw noChange('فلتر الأجهزة مطفي في راوترك — ما غيّرنا شي. شغّل Enable MAC filtering من صفحة الراوتر: System Settings ← Security.');
  }
  private async macPost(form: CbiForm, press: { name: string; value: string }): Promise<void> {
    const { body, type } = multipart(cbiPairs(form, press));
    const r = await http(`${this.base()}${/^\//.test(form.action) ? form.action : `${this.root()}/${MAC_AT}`}`, {
      method: 'POST', headers: { 'Content-Type': type, Referer: `${this.base()}${this.root()}/${MAC_AT}` }, body,
    }, 30000);
    const t = await r.text().catch(() => '');
    diag(`[pro7] فلتر MAC ← ${press.name} · رد ${r.status} · ${t.length}B`);
    if (/name=["']?luci_password/i.test(t)) throw new Error('انتهت الجلسة وقت الحفظ — ادخل مرة ثانية');
    if (/cbi-section-error|cbi-value-error/.test(t)) throw new Error('الراوتر رفض قاعدة الحظر');
  }
  private async macBlock(raw: string, block: boolean): Promise<void> {
    const mac = normMac(raw);
    if (!mac) throw noChange('عنوان الجهاز (MAC) مو صحيح — ما غيّرنا شي.');
    if (block) await this.macReady();
    const left = async () => (await this.macPage()).rows.filter(x => x.mac === mac).length;
    const settle = async (ok: (n: number) => boolean) => {
      for (let i = 0; i < 2; i++) {
        await sleep(4000);
        try { if (ok(await left())) return true; } catch {}
      }
      return false;
    };
    const { form, rows } = await this.macPage();
    const mine = rows.filter(x => x.mac === mac);
    if (block) {
      if (mine.length) return;
      const a = pro7MacAdd(form)!;
      const f = cbiApply(form, { vals: { [a.name]: 'Bandly-' + mac.replace(/:/g, '').slice(-6), [a.mac]: mac.toLowerCase(), ...(a.time ? { [a.time]: '0' } : {}) } });
      await this.macPost(f, a.add);
      if (!await settle(n => n > 0)) throw new Error('أرسلنا الحظر بس ما طلع في قائمة الراوتر — تأكد من صفحة الراوتر');
      return;
    }
    // الصفوف تترقّم من جديد بعد كل حذف ← نقرأ الصفحة قبل كل ضغطة
    let cur = { form, row: mine[0] as MacRow | undefined }, sent = false;
    for (let n = mine.length; n > 0 && cur.row; n--) {
      const del = pro7DelButton(cur.row);
      if (!del) {
        diag(`[pro7] زر الحذف ما عرفناه: ${cur.row.buttons.map(b => b.hint).join(' | ').slice(0, 300) || 'بدون أزرار'}`);
        const msg = 'ما عرفنا زر الحذف في صفحة راوترك. احذف الجهاز منها: System Settings ← Security ← MAC Filtering، وأرسل لنا تشخيص.';
        throw sent ? new Error(msg) : noChange(msg);
      }
      await this.macPost(cur.form, del); sent = true;
      if (!await settle(x => x < n)) throw new Error('أرسلنا فك الحظر بس الجهاز لسا في قائمة الراوتر — تأكد من صفحة الراوتر');
      if (n > 1) { const p = await this.macPage(); cur = { form: p.form, row: p.rows.find(x => x.mac === mac) }; }
    }
  }

  // ═══════════ TTL (Pro7) — نفس نموذج صفحته ═══════════
  private ttlNow(f: CbiForm): { on: boolean; val: string } | null {
    const st = cbiState(f);
    return TTL_ON in st.flags && TTL_VAL in st.vals ? { on: st.flags[TTL_ON], val: st.vals[TTL_VAL] } : null;
  }
  private async ttlLabs(): Promise<LabItem[]> {
    const c = this.ttlNow(await this.page('ttl'));
    if (!c) return [];
    const nums = [...new Set(['64', '65', '128', ...(/^\d{1,3}$/.test(c.val) ? [c.val] : [])])].sort((a, b) => Number(a) - Number(b));
    return [{
      id: 'ttl', group: 'الشبكة', kind: 'choice', title: 'قيمة TTL',
      desc: 'من صفحة TTL في راوترك: يوحّد قيمة TTL لكل الأجهزة اللي وراه. لو ما تعرف وش تختار خلّه «مطفي».',
      value: c.on ? c.val : 'off', options: [{ value: 'off', label: 'مطفي' }, ...nums.map(n => ({ value: n, label: n }))],
      cmd: 'admin/ttl/ttl',
    }];
  }
  private async ttlRunLab(id: string, value?: string): Promise<string | void> {
    if (id !== 'ttl') throw noChange('ميزة غير معروفة — ما غيّرنا شي.');
    const off = value === 'off';
    if (!off && !(/^\d{1,3}$/.test(String(value)) && Number(value) >= 1 && Number(value) <= 255)) throw noChange('قيمة TTL لازم تكون من 1 إلى 255 — ما غيّرنا شي.');
    const f = await this.page('ttl');
    if (!this.ttlNow(f)) throw noChange('صفحة TTL في راوترك مختلفة عن اللي نعرفها — ما غيّرنا شي.');
    // الإطفاء يخلي الرقم المكتوب كما هو
    const sent = await this.submit('ttl', f, off ? { flags: { [TTL_ON]: false } } : { flags: { [TTL_ON]: true }, vals: { [TTL_VAL]: String(value) } });
    return !sent ? 'هو كذا أصلاً ✓' : off ? 'طفّينا TTL ✓' : `صار TTL ${value} ✓`;
  }

  // ═══════════ QModem (LuCI الحديث) — الكتابة من config_advanced.js ═══════════
  private async qmCall(method: string, params?: unknown): Promise<any> {
    const sec = await this.qmodem();
    if (!sec) throw noChange('ما لقينا المودم في راوترك (QModem) — ما غيّرنا شي.');
    const r = await this.ubus('qmodem', method, params === undefined ? { config_section: sec } : { config_section: sec, params });
    if (r === null) throw new Error(`qmodem.${method}: الراوتر رفض أو ما رد`);
    return r;
  }
  private async qmBandsNow(): Promise<Record<string, QmBandList>> {
    const b = qmBands(await this.qmCall('get_lockband'));
    if (!b.LTE && !b.NR && !b.NR_NSA) throw noChange('ما قدرنا نقرأ ترددات المودم — ما غيّرنا شي.');
    return b;
  }
  /** يرسل set_lockband لقسم واحد ويتأكد بالقراءة */
  private async qmSetClass(cls: string, l: QmBandList, want: number[]): Promise<void> {
    const arg = qmLockArg(l, want);
    await this.qmCall('set_lockband', { band_class: cls, lock_band: arg });
    await sleep(1500);
    const after = (await this.qmBandsNow())[cls];
    const got = [...(after?.locked ?? [])].sort((a, b) => a - b).join(',');
    if (got !== arg) throw new Error(`set_lockband ${cls}: الراوتر قبل الأمر بس القراءة بعده مختلفة (${got || 'فاضي'})`);
  }
  private async qmBandConfig(): Promise<BandConfig> {
    const b = await this.qmBandsNow();
    const pref = qmPrefer(await this.qmCall('get_network_prefer').catch(() => null));
    const nrAvail = [...new Set([...(b.NR?.avail ?? []), ...(b.NR_NSA?.avail ?? [])])].sort((x, y) => x - y);
    const nrLocked = qmLocked(b.NR_NSA).length ? qmLocked(b.NR_NSA) : qmLocked(b.NR);
    return {
      supported: b.LTE?.avail ?? [], locked: qmLocked(b.LTE), nrSupported: nrAvail, nrLocked,
      mode: pref.on.join(','), modes: qmModes(pref.keys),
    };
  }

  /** «مين يستهلك أكثر؟» — luci.bandix (OpenWrt الحديث، eSimIRAQ). null = ما فيه bandix */
  async getDeviceUsage(): Promise<DeviceUsageReport | null> {
    if (!this.modern) return null;
    const r = await this.ubus('luci.bandix', 'getTrafficUsageRanking', { network_type: 'wan' }).catch(() => null);
    if (!r) return null;
    return { enabled: true, list: bandixRanking(r), canEnable: false };
  }

  async getBandConfig(): Promise<BandConfig> {
    if (this.salamUi && !this.modern && !this.wis) {
      return { supported: [], locked: [], nrSupported: [], nrLocked: [], nrLockable: false, mode: '0', modes: [{ value: '0', label: 'تلقائي (5G/4G/3G)' }] };
    }
    if (await this.qmodem().catch(() => null)) return this.qmBandConfig();
    if (await this.m5()) {
      const b = await this.m5BandsNow();
      return { supported: b.lte, locked: m5Locked(b.lte, b.lteOn), nrSupported: b.nr, nrLocked: m5Locked(b.nr, b.nrOn), mode: b.mode, modes: b.modes };
    }
    if (this.wis) return this.wisBandCfg(await this.wisCfg());
    const [b, n] = await Promise.all([this.page('band'), this.page('network').catch(() => null)]);
    const l = pro7BandLists(b);
    const nr = [...new Set([...(l.nsa?.opts ?? []), ...(l.sa?.opts ?? [])].map(o => o.band))].sort((x, y) => x - y);
    const nrLocked = l.nsa?.enabled ? lockedBands(l.nsa) : lockedBands(l.sa);
    return {
      supported: (l.lte?.opts ?? []).map(o => o.band), locked: lockedBands(l.lte),
      nrSupported: nr, nrLocked,
      mode: n ? pro7NetField(n)?.value ?? '' : '', modes: n ? pro7Modes(n) : [],
    };
  }

  /**
   * 4G = قسم LTE · 5G = قسما NSA و SA مع بعض (نفس القائمة). [] = نطفي «Enable» (كل الترددات) وما نلمس المربعات.
   * ما نشغّل «Enable» بقائمة فاضية أبداً.
   */
  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    if (this.salamUi && !this.modern && !this.wis) throw this.salamNo();
    if (await this.m5()) return this.m5SetBand(bands, nrBands);
    if (await this.qmodem().catch(() => null)) {
      const b = await this.qmBandsNow();
      if (bands !== 'keep') {
        if (!b.LTE) throw noChange('ما لقينا ترددات 4G في المودم — ما غيّرنا شي.');
        const bad = bands.filter(x => !b.LTE.avail.includes(x));
        if (bad.length) throw noChange(`ترددات 4G هذي مو في قائمة راوترك: ${bad.map(x => 'B' + x).join(' ')} — ما غيّرنا شي.`);
        await this.qmSetClass('LTE', b.LTE, bands);
      }
      if (nrBands !== undefined) {
        // 5G = قسما SA و NSA مع بعض (نفس اللي يسويه Pro7)
        for (const cls of ['NR_NSA', 'NR'] as const) {
          const l = b[cls];
          if (!l) continue;
          const want = nrBands.filter(x => l.avail.includes(x));
          if (nrBands.length && !want.length) continue;
          await this.qmSetClass(cls, l, want);
        }
      }
      return;
    }
    if (this.wis) return this.wisSetBand(bands, nrBands);
    const form = await this.page('band');
    const l = pro7BandLists(form);
    const ch: Partial<CbiState> = { flags: {}, multi: {} };
    const put = (k: Pro7List, want: number[]) => {
      const x = l[k]!;
      if (!want.length) { ch.flags![x.flag] = false; return; }
      ch.flags![x.flag] = true;
      ch.multi![x.list] = x.opts.filter(o => want.includes(o.band)).map(o => o.value);
    };
    if (bands !== 'keep') {
      if (!l.lte) throw noChange('ما لقينا قسم ترددات 4G في صفحة راوترك — ما غيّرنا شي.');
      const want = [...new Set(bands)].filter(b => l.lte!.opts.some(o => o.band === b));
      if (bands.length && want.length !== new Set(bands).size) throw noChange(`ترددات 4G هذي مو في قائمة راوترك: ${bands.filter(b => !want.includes(b)).map(b => 'B' + b).join(' ')} — ما غيّرنا شي.`);
      put('lte', want);
    }
    if (nrBands !== undefined) {
      const lists = (['nsa', 'sa'] as Pro7List[]).filter(k => l[k]);
      if (!lists.length) throw noChange('ما لقينا قسم ترددات 5G في صفحة راوترك — ما غيّرنا شي.');
      const want = [...new Set(nrBands)];
      if (want.length && !lists.every(k => want.every(b => l[k]!.opts.some(o => o.band === b)))) {
        throw noChange(`ترددات 5G هذي مو في قائمة راوترك: ${want.map(b => 'n' + b).join(' ')} — ما غيّرنا شي.`);
      }
      for (const k of lists) put(k, want);
    }
    if (!Object.keys(ch.flags!).length) return;
    await this.submit('band', form, ch);
  }

  /** mode = قيمة الخيار في صفحة الراوتر (0 تلقائي … 6) — من getBandConfig().modes */
  async setNetworkMode(mode: string): Promise<void> {
    if (this.salamUi && !this.modern && !this.wis) { if (mode === '0') return; throw this.salamNo(); }
    if (await this.m5()) return this.m5SetMode(mode);
    if (await this.qmodem().catch(() => null)) {
      const pref = qmPrefer(await this.qmCall('get_network_prefer'));
      const want = mode.split(',').map(x => x.trim()).filter(Boolean);
      if (!want.length || want.some(k => !pref.keys.includes(k))) throw noChange('هالوضع مو موجود في قائمة راوترك — ما غيّرنا شي.');
      await this.qmCall('set_network_prefer', want);
      await sleep(1500);
      const after = qmPrefer(await this.qmCall('get_network_prefer'));
      if ([...after.on].sort().join(',') !== [...want].sort().join(',')) throw new Error(`set_network_prefer: القراءة بعده مختلفة (${after.on.join(',') || 'فاضي'})`);
      return;
    }
    if (this.wis) return this.wisSetMode(mode);
    const form = await this.page('network');
    const f = pro7NetField(form);
    if (!f) throw noChange('ما لقينا «Network Mode» في صفحة راوترك — ما غيّرنا شي.');
    if (!f.options?.some(o => o.value === mode)) throw noChange('هالوضع مو موجود في قائمة راوترك — ما غيّرنا شي.');
    await this.submit('network', form, { vals: { [f.name]: mode } });
  }

  async getCellLocks(): Promise<CellLockState[]> {
    if (this.salamUi && !this.modern && !this.wis) return [];
    if (await this.m5()) {
      const b = await this.m5BandsNow();
      return [m5CellState(b.cell, 'LTE'), m5CellState(b.cell5, 'NR')].filter((x): x is CellLockState => !!x);
    }
    if (await this.qmodem().catch(() => null)) {
      const nb = await this.qmCall('get_neighborcell').catch(() => null);
      const st = nb?.neighborcell?.lockcell_status ?? {};
      const out: CellLockState[] = [];
      for (const tech of ['LTE', 'NR'] as const) {
        const v = String(st[tech] ?? '').trim();
        if (!v || /unlock/i.test(v)) continue;
        out.push({ tech, pci: v.match(/pci\D{0,3}(\d{1,4})/i)?.[1] });
      }
      return out;
    }
    // WIS: «Lock Community» في admin/lte/network (celllock_config_list)
    if (this.wis) {
      const k = await this.wisCell();
      if (!k || String(k.enable) !== '1') return [];
      const b = Number(k.band);
      return [{ tech: String(k.rat).toLowerCase() === '5g' ? 'NR' : 'LTE', pci: k.pci || undefined, arfcn: k.arfcn || undefined, band: b > 0 ? b : undefined }];
    }
    const form = await this.page('cell');
    const st = cbiState(form);
    const c = pro7CellFields(form);
    const out: CellLockState[] = [];
    if (c.lte && st.flags[c.lte.enable]) out.push({ tech: 'LTE', pci: st.vals[c.lte.pci] || undefined, arfcn: st.vals[c.lte.freq] || undefined });
    if (c.sa && st.flags[c.sa.enable]) {
      const b = Number(st.vals[c.sa.band!] ?? '');
      out.push({ tech: 'NR', pci: st.vals[c.sa.pci] || undefined, arfcn: st.vals[c.sa.freq] || undefined, band: b > 0 ? b : undefined });
    }
    return out;
  }
  async getCellLock(): Promise<CellLockState | null> { return (await this.getCellLocks())[0] ?? null; }

  async lockCell(t: CellLockTarget): Promise<void> {
    if (this.salamUi && !this.modern && !this.wis) throw this.salamNo();
    if (await this.m5()) return this.m5LockCell(t);
    if (await this.qmodem().catch(() => null)) {
      const pci = String(t.pci ?? '').trim(), arfcn = String(t.arfcn ?? '').trim();
      if (!/^\d{1,4}$/.test(pci) || Number(pci) > 1007) throw noChange('رقم الخلية (PCI) ناقص أو غلط — ما غيّرنا شي.');
      if (!/^\d{1,7}$/.test(arfcn)) throw noChange('الراوتر ما أعطانا رقم قناة هذي الخلية — ثبّت التردد بدلاً منها.');
      let band = t.band, scs = '';
      if (t.tech === 'NR') {
        if (!band) band = (await this.getCells().catch(() => [])).find(x => x.tech === 'NR' && x.pci === pci)?.band;
        const sc = qmScs(band);
        if (!band || !sc) throw noChange('ما عرفنا تردد خلية 5G هذي (أو إعداد SCS حقها) — ما نثبّت عشان ما تنقطع الخدمة. ما غيّرنا شي.');
        scs = sc;
      }
      await this.qmCall('set_neighborcell', { rat: t.tech === 'NR' ? '1' : '0', pci, arfcn, band: t.tech === 'NR' ? String(band) : '', scs, en_boot_hook: '0' });
      return;
    }
    if (this.wis) {
      // صفحتهم: ARFCN 1–999999 · PCI 1–9999 · 5G يبي Band + SCS (30 لـ n77/78/79، 15 لـ FDD)
      const pci = String(t.pci ?? '').trim(), arfcn = String(t.arfcn ?? '').trim();
      if (!/^\d{1,4}$/.test(pci) || Number(pci) < 1 || Number(pci) > 1007) throw noChange('رقم الخلية (PCI) ناقص أو غلط (صفحة راوترك تقبل من 1) — ما غيّرنا شي.');
      if (!/^\d{1,6}$/.test(arfcn) || Number(arfcn) < 1) throw noChange('الراوتر ما أعطانا رقم قناة هذي الخلية — ثبّت التردد بدلاً منها.');
      const cur = await this.wisCell().catch(() => null);
      if (!cur) throw noChange('ما لقينا «Lock Community» في صفحة راوترك — ما غيّرنا شي.');
      if (t.tech === 'NR') {
        let band = t.band;
        if (!band) band = (await this.getCells().catch(() => [])).find(x => x.tech === 'NR' && x.pci === pci)?.band;
        const scs = nrScs(band);
        if (!band || !scs) throw noChange('ما عرفنا تردد خلية 5G هذي (أو إعداد SCS حقها) — ما نثبّت عشان ما تنقطع الخدمة. ما غيّرنا شي.');
        await this.wisSendCell({ enable: true, rat: '5g', arfcn, pci, scs, band: String(band) });
        return;
      }
      // 4G: خانات SCS/Band مخفية بالصفحة بس تنرسل بقيمها الحالية
      await this.wisSendCell({ enable: true, rat: '4g', arfcn, pci, scs: String(cur.scs ?? '') || '30', band: String(cur.band ?? '') });
      return;
    }
    const pci = String(t.pci ?? '').trim(), arfcn = String(t.arfcn ?? '').trim();
    if (!/^\d{1,4}$/.test(pci) || Number(pci) > 1007) throw noChange('رقم البرج (PCI) ناقص أو غلط — ما غيّرنا شي.');
    if (!/^\d{1,7}$/.test(arfcn)) throw noChange('الراوتر ما أعطانا رقم قناة هذا البرج — ثبّت التردد بدلاً منه.');
    const form = await this.page('cell');
    const c = pro7CellFields(form);
    if (t.tech === 'LTE') {
      if (!c.lte) throw noChange('ما لقينا تثبيت برج 4G في صفحة راوترك — ما غيّرنا شي.');
      await this.submit('cell', form, { flags: { [c.lte.enable]: true }, vals: { [c.lte.freq]: arfcn, [c.lte.pci]: pci } });
      return;
    }
    if (!c.sa) throw noChange('ما لقينا تثبيت برج 5G في صفحة راوترك — ما غيّرنا شي.');
    // القسم اسمه sacelllock ← يشتغل في SA بس. في «4G بس / 3G بس / 5G NSA بس» ما له أثر
    const net = await this.page('network').catch(() => null);
    const mv = net ? pro7NetField(net)?.value : undefined;
    const noSa = net ? ['4G Only', '3G Only', '5G NSA Only'].map(x => pro7ModeByLabel(net, x)).filter(Boolean) : [];
    if (mv !== undefined && noSa.includes(mv)) throw noChange('تثبيت برج 5G في راوترك يشتغل في وضع 5G SA بس، وراوترك الحين على وضع ما فيه SA — غيّر وضع الشبكة أول. ما غيّرنا شي.');
    let band = t.band;
    if (!band) band = (await this.getCells().catch(() => [])).find(x => x.tech === 'NR' && x.pci === pci && x.arfcn === arfcn)?.band;
    if (!band) throw noChange('ما عرفنا تردد برج 5G هذا — ما غيّرنا شي.');
    const scs = nrScs(band);
    if (c.sa.scs && !scs) throw noChange(`ما نعرف إعداد SCS الصح لـ n${band} — ما نثبّت عليه عشان ما تنقطع الخدمة. ما غيّرنا شي.`);
    const vals: Record<string, string> = { [c.sa.freq]: arfcn, [c.sa.pci]: pci };
    if (c.sa.band) vals[c.sa.band] = String(band);
    if (c.sa.scs && scs) vals[c.sa.scs] = scs;
    await this.submit('cell', form, { flags: { [c.sa.enable]: true }, vals });
  }

  /** بدون tech = يفك الاثنين. نطفي «Enable» بس ونخلي الأرقام (مثل صفحة الراوتر) */
  async unlockCell(tech?: 'LTE' | 'NR'): Promise<void> {
    if (this.salamUi && !this.modern && !this.wis) return;
    if (await this.m5()) return this.m5Unlock(tech);
    if (await this.qmodem().catch(() => null)) {
      // نفس زر «Unlock» في الصفحة: rat '0' وكل شي فاضي
      await this.qmCall('set_neighborcell', { rat: '0', pci: '', arfcn: '', band: '', scs: '', en_boot_hook: '0' });
      return;
    }
    if (this.wis) {
      const cur = await this.wisCell().catch(() => null);
      if (!cur || String(cur.enable) !== '1') return;
      const rat = String(cur.rat).toLowerCase() === '5g' ? '5g' : '4g';
      if (tech && (tech === 'NR') !== (rat === '5g')) return;
      // نفس الصفحة: نطفي «Enable» ونرسل باقي الخانات كما هي
      await this.wisSendCell({ enable: false, rat, arfcn: String(cur.arfcn ?? ''), pci: String(cur.pci ?? ''), scs: String(cur.scs ?? '') || '30', band: String(cur.band ?? '') });
      return;
    }
    const form = await this.page('cell');
    const c = pro7CellFields(form);
    const flags: Record<string, boolean> = {};
    if (c.lte && tech !== 'NR') flags[c.lte.enable] = false;
    if (c.sa && tech !== 'LTE') flags[c.sa.enable] = false;
    if (!Object.keys(flags).length) return;
    await this.submit('cell', form, { flags });
  }

  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.getBandConfig();
    const cell = (await this.getCellLocks().catch(() => []))[0];
    if (!c.locked.length && !c.nrLocked.length && !cell) return null;
    return { bands: c.locked, nrBands: c.nrLocked, pci: cell?.pci };
  }

  // ═══ لقطة + إرجاع: كل خانات الصفحات الثلاث كما هي ═══
  async readLockState(): Promise<LockSnapshot> {
    if (this.salamUi && !this.modern && !this.wis) return { driver: this.id, at: Date.now(), summary: 'تلقائي (صفحته ما فيها تثبيت)', data: { salam: true } };
    if (await this.m5()) {
      const b = await this.m5BandsNow();
      const lte = m5Locked(b.lte, b.lteOn), nr = m5Locked(b.nr, b.nrOn);
      const cells = [m5CellState(b.cell, 'LTE'), m5CellState(b.cell5, 'NR')].filter((x): x is CellLockState => !!x);
      const summary = `4G: ${lte.map(x => 'B' + x).join('+') || 'تلقائي'} · 5G: ${nr.map(x => 'n' + x).join('+') || 'تلقائي'}` + (cells.length ? ' · خلية مثبّتة' : '');
      return { driver: this.id, at: Date.now(), summary, data: { m5: true, lte, nr, mode: b.mode, cells } };
    }
    if (await this.qmodem().catch(() => null)) {
      const b = await this.qmBandsNow();
      const pref = qmPrefer(await this.qmCall('get_network_prefer'));
      const raw: Record<string, number[]> = {};
      for (const k of ['LTE', 'NR', 'NR_NSA']) if (b[k]) raw[k] = b[k].locked;
      const cells = await this.getCellLocks().catch(() => []);
      const summary = `4G: ${qmLocked(b.LTE).map(x => 'B' + x).join('+') || 'تلقائي'} · 5G: ${(qmLocked(b.NR_NSA).length ? qmLocked(b.NR_NSA) : qmLocked(b.NR)).map(x => 'n' + x).join('+') || 'تلقائي'} · ${pref.on.join('+') || '—'}`
        + (cells.length ? ' · خلية مثبّتة' : '');
      return { driver: this.id, at: Date.now(), summary, data: { qm: true, bands: raw, prefer: pref.on, cellLocked: cells.length > 0 } };
    }
    if (this.wis) {
      const c = await this.wisCfg();
      const b = this.wisBandCfg(c);
      const cell = await this.wisCell().catch(() => null);
      const on = !!cell && String(cell.enable) === '1';
      const summary = `4G: ${b.locked.map(x => 'B' + x).join('+') || 'تلقائي'} · 5G: ${b.nrLocked.map(x => 'n' + x).join('+') || 'تلقائي'} · ${WIS_MODES.find(m => m.value === b.mode)?.label ?? b.mode}`
        + (on ? ` · خلية ${cell!.pci}` : '');
      return { driver: this.id, at: Date.now(), summary, data: { wis: true, lte: b.locked, nr: b.nrLocked, mode: b.mode, cell: cell ?? undefined } };
    }
    const [b, n, c] = [await this.page('band'), await this.page('network'), await this.page('cell')];
    const data: Pro7LockData = { band: cbiState(b), network: cbiState(n), cell: cbiState(c) };
    const l = pro7BandLists(b);
    const cfg = pro7NetField(n);
    const cells = pro7CellFields(c);
    const lk = [
      cells.lte && data.cell.flags[cells.lte.enable] ? `برج 4G ${data.cell.vals[cells.lte.pci]}` : '',
      cells.sa && data.cell.flags[cells.sa.enable] ? `برج 5G ${data.cell.vals[cells.sa.pci]}` : '',
    ].filter(Boolean).join(' · ');
    const nrL = l.nsa?.enabled ? lockedBands(l.nsa) : lockedBands(l.sa);
    const summary = `4G: ${lockedBands(l.lte).map(x => 'B' + x).join('+') || 'تلقائي'} · 5G: ${nrL.map(x => 'n' + x).join('+') || 'تلقائي'}`
      + (cfg ? ` · ${pro7Modes(n).find(m => m.value === cfg.value)?.label ?? cfg.value}` : '') + (lk ? ' · ' + lk : '');
    return { driver: this.id, at: Date.now(), summary, data };
  }

  async restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    if (this.salamUi && !this.modern && !this.wis || (snap.data as any)?.salam) return;
    const m = snap.data as { m5?: boolean; lte: number[]; nr: number[]; mode: string; cells: CellLockState[] };
    if (m?.m5) {
      const miss: string[] = [];
      for (const tech of ['LTE', 'NR'] as const) {
        try {
          const was = m.cells.find(c => c.tech === tech), now = (await this.getCellLocks()).find(c => c.tech === tech);
          if (was?.pci === now?.pci && was?.arfcn === now?.arfcn) continue;
          if (!was) await this.m5Unlock(tech);
          else if (was.pci) await this.m5LockCell({ tech, pci: was.pci, arfcn: was.arfcn });
          else miss.push('تثبيت القناة'); // «arfcn» بدون PCI: ما في صفحتهم أمر يرجّعه
        } catch { miss.push('تثبيت الخلية'); }
      }
      try { await this.m5SetBand(m.lte, m.nr); } catch { miss.push('الترددات'); }
      if (m.mode) { try { await this.m5SetMode(m.mode); } catch { miss.push('وضع الشبكة'); } }
      if (miss.length) throw restoreMismatch(miss);
      return;
    }
    const q = snap.data as { qm?: boolean; bands?: Record<string, number[]>; prefer?: string[]; cellLocked?: boolean };
    if (q?.qm) {
      const miss: string[] = [];
      // البرج ← الترددات ← وضع الشبكة. لو ما كان فيه برج مثبّت قبل ← نفكه
      if (!q.cellLocked) { try { await this.unlockCell(); } catch { miss.push('تثبيت الخلية'); } }
      try {
        const now = await this.qmBandsNow();
        for (const [cls, list] of Object.entries(q.bands ?? {})) {
          const l = now[cls];
          if (!l) continue;
          const want = list.length ? list : l.avail;
          await this.qmSetClass(cls, l, want);
        }
      } catch { miss.push('الترددات'); }
      if (q.prefer?.length) { try { await this.setNetworkMode(q.prefer.join(',')); } catch { miss.push('وضع الشبكة'); } }
      if (miss.length) throw restoreMismatch(miss);
      return;
    }
    const w = snap.data as { wis?: boolean; lte?: number[]; nr?: number[]; mode?: string; cell?: WisCell };
    if (w?.wis) {
      const miss: string[] = [];
      // الخلية أول (نفس ترتيب الأمان): كانت مثبّتة ← نرجّعها بخاناتها · ما كانت ← نفك
      try {
        const c = w.cell;
        if (c && String(c.enable) === '1' && c.pci && c.arfcn) {
          const now = await this.wisCell().catch(() => null);
          const same = now && String(now.enable) === '1' && String(now.pci) === String(c.pci) && String(now.arfcn) === String(c.arfcn) && String(now.rat) === String(c.rat);
          if (!same) await this.wisSendCell({ enable: true, rat: String(c.rat).toLowerCase() === '5g' ? '5g' : '4g', arfcn: String(c.arfcn), pci: String(c.pci), scs: String(c.scs ?? '') || '30', band: String(c.band ?? '') });
        } else await this.unlockCell();
      } catch { miss.push('تثبيت الخلية'); }
      try { await this.wisSetBand(w.lte ?? [], w.nr ?? []); } catch { miss.push('الترددات'); }
      if (w.mode) { try { await this.wisSetMode(w.mode); } catch { miss.push('وضع الشبكة'); } }
      if (miss.length) throw restoreMismatch(miss);
      return;
    }
    const d = snap.data as Pro7LockData;
    const miss: string[] = [];
    // الترتيب: البرج ← الترددات ← وضع الشبكة (نفس ترتيب الأمان في باقي الدرايفرات)
    for (const [name, label] of [['cell', 'تثبيت البرج'], ['band', 'الترددات'], ['network', 'وضع الشبكة']] as const) {
      try { await this.submit(name, await this.page(name), d[name]); } catch { miss.push(label); }
    }
    if (miss.length) throw restoreMismatch(miss);
  }

  /** إنقاذ: يفك البرج والترددات ويرجّع الوضع «Auto» — كل خطوة لحالها */
  async restoreAll(): Promise<void> {
    if (await this.m5().catch(() => false)) {
      try { await this.m5Unlock(); } catch {}
      try { await this.m5SetBand([], []); } catch {}
      try {
        const auto = (await this.m5BandsNow()).modes.find(x => /auto/i.test(x.label));
        if (auto) await this.m5SetMode(auto.value);
      } catch {}
      return;
    }
    if (await this.qmodem().catch(() => null)) {
      try { await this.unlockCell(); } catch {}
      try { await this.setBand([], []); } catch {}
      try {
        const pref = qmPrefer(await this.qmCall('get_network_prefer'));
        if (pref.keys.length) await this.setNetworkMode(pref.keys.join(','));
      } catch {}
      return;
    }
    if (this.wis) {
      try { await this.unlockCell(); } catch {}
      try { await this.wisSetBand([], []); } catch {}
      try { await this.wisSetMode('Auto'); } catch {}
      return;
    }
    try { await this.unlockCell(); } catch {}
    try { await this.setBand([], []); } catch {}
    try {
      const n = await this.page('network');
      const auto = pro7ModeByLabel(n, 'Auto');
      if (auto !== undefined) await this.setNetworkMode(auto);
    } catch {}
  }
}

interface Pro7LockData { band: CbiState; network: CbiState; cell: CbiState }
const PAGE_AR = { band: 'الترددات', network: 'وضع الشبكة', cell: 'تثبيت البرج', ttl: 'TTL', security: 'الحماية' } as const;
type PageName = keyof typeof PAGE_AR;
const PAGE_AT: Record<PageName, string> = { band: 'admin/modem/band', network: 'admin/modem/network', cell: 'admin/modem/cell', ttl: 'admin/ttl/ttl', security: 'admin/system/security/security_general' };
/** Pro7 «TTL Setting» (AUTH ٢٣ ديسمبر): مربع Enable + TTL Value (صفحتهم تقبل 1–255) */
const MAC_AT = 'admin/system/security/security_mac';
const TTL_ON = 'cbid.ttl.ttl.enabled', TTL_VAL = 'cbid.ttl.ttl.ttl_value';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function cellsOf(s: Signal): CellTower[] {
  const out: CellTower[] = [];
  const n = (x?: string) => { const v = Number(String(x ?? '').replace(/^[Bn]/i, '')); return v > 0 ? v : undefined; };
  if (s.pci || s.earfcn) out.push({ kind: 'serving', tech: 'LTE', pci: s.pci, arfcn: s.earfcn, band: n(s.band), cellId: s.cellId, rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr });
  if (s.nrPci || s.nrArfcn) out.push({ kind: 'serving', tech: 'NR', pci: s.nrPci, arfcn: s.nrArfcn, band: n(s.nrBand), rsrp: s.nrRsrp, rsrq: s.nrRsrq, sinr: s.nrSinr });
  return out;
}
