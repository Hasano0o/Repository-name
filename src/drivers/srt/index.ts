/**
 * زين 5G Indoor CPE SRT858M (WiFi 7) — واجهة «5G Device» (goform/action + JSON، تشفير MG اختياري).
 * الأرقام (٢٨ نوفمبر): RSRP/RSRQ/SINR/RSSI والتردد والبرج و5G في NSA — بتحويل صفحة rfparamters.js نفسها.
 * المرحلة ١ (١٧ نوفمبر ٢٠٢٦، من ملفات «مو مدعوم؟» لعدة أعضاء): التعرّف + الدخول + الحالة (الشركة · الشبكة 4G/5G ·
 * أعمدة الإشارة · الشريحة · الاتصال) + كرت FULL — بدون أي أمر كتابة. الأرقام (RSRP/SINR) والترددات/البرج
 * (صفحاته فيها bandlock · celllock · rfparamters) بعد ما نشوف صفحاتها من FULL.
 * الدخول: admin + الكلمة اللي على الملصق (admin@5GCPE غالباً) — الراوتر يقفل بعد ٥ محاولات غلط.
 */
import { DnsConfig, RouterDriver, RouterExtras, Capability, ConnectedDevice, DeviceDetails, NetworkInfo, Signal, WifiRadio, BandConfig, Carrier, ActiveLock, LabItem, LockSnapshot, CellLockTarget, CellLockState, CellTower, AntennaSetInfo, AntennaInfo, ApnProfile, DeviceTemp, RouterPingResult, SmsMessage, Traffic, Usage } from '../types';
import { noChange } from '../noChange';
import * as urlf from '../urlFilter';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { ModInfo, srtMod } from '../mods';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { srtVariant, srtLoginBody, srtEncryptOn, parseMgKey, mgEncode, mgDecode, srtNetwork, MgKey, srtSignal, SRT_RF_KEYS, SrtWifi, srtWifiTotal, srtWifiKeys, srtWifiRadios, srtWifiSetBody, srtWan, srtHosts, srtBands, srtNums, srtBandBody, srtModes, srtCarriers, srtNoBandLock, srtModel, SrtBands } from './parse';
import * as at from './at';
import * as pg from './pages';
import { bandOfArfcn } from '../../utils/arfcn';

/** صفحات تغيّر شي — الجامع ما يفتحها */
const SRT_DANGER = /reboot|reset|restore|upgrade|logout|backup|factory/i;
/**
 * آخر ترددات كتبناها لكل راوتر (٦ ديسمبر — عضو: «أثبّت 5G وبعد دقيقة أو لما أفتح التطبيق يرجع تلقائي»):
 * لو القراءة بعدين صارت غير اللي كتبناه وما كتبنا شي بينهم ← تقرير srt-band:drift (الراوتر نفسه رجّعها).
 * التطبيق نفسه لو رجّعها (حارس 5G/حارس التثبيت/التجربة) يمر من setBand فيتحدّث هنا، ويرسل auto-revert لحاله.
 */
const LAST_SET_KEY = (host: string) => `bandly.srt.lastBand.${host}`;
type LastSet = { lte: number[]; nr: number[]; at: number };
const BAND_KEYS = ['mnet_band_lock_list', 'mnet_band_lock_type', 'mnet_band_lock_info', 'mnet_acqorder_list', 'mnet_acqorder'];
const READ_KEYS = ['mnet_sig_level', 'mnet_sysmode', 'mnet_operator_name', 'mnet_sim_status', 'dialup_dial_status', 'mnet_roam_status', 'rt_internet_mode'];
/** نوع NAT ووضع 5G — الأوامر من Fruwp/SRT858M-Advanced-Dashboard (MIT)؛ صفحتيها (nat · NR5GConfiguration) مفعّلة في config.xml عند الأعضاء بس كودها ما وصلنا */
const NET_KEYS = ['rt_nattype_switch', 'rt_nattype_type', 'mnet_nr5g_config_mode_list', 'mnet_nr5g_config_mode'];
const NATS = [{ value: 'full_cone_nat', label: 'مفتوح' }, { value: 'port_addr_cone_nat', label: 'متوسط' }, { value: 'symmetric_nat', label: 'مقيّد' }];
const NR_MODES = [{ value: 'auto', label: 'تلقائي' }, { value: 'sa', label: '5G مستقل (SA)' }, { value: 'nsa', label: '5G مع 4G (NSA)' }];
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const srtScsOf = (band?: number) => at.srtScs(band ?? 0);
/** القراءة الحقيقية «game_false» (ملفات عضوين) والصفحة ترسل «true/false» */
const srtGame = (v: unknown) => String(v ?? '').replace(/^game_/, '');

export class SrtDriver implements RouterDriver {
  /** نوع NAT ونظام 5G: عرض بس لين نطابق الأمر مع js/nat.js و js/NR5GConfiguration.js من ملف عضو (قاعدة: لا كتابة إلا من صفحة حقيقية) */
  static netWrite = false;
  readonly id = 'srt';
  name = 'زين SRT858M';
  readonly capabilities: Capability[] = ['signal', 'devices', 'bandLock', 'reboot'];

  private host = '';
  private enc: boolean | null = null;
  private key: MgKey | null = null;
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  private last: Record<string, any> | null = null;
  private variant: 'srt' | 'soyea' = 'srt';

  /**
   * تثبيت خلية محددة + الأبراج المجاورة (٢٦ ديسمبر) — ينحطون بعد الدخول **بس لو المودم رد على AT^CELLLOCK?** (قراءة).
   * مو على الكلاس نفسه عمداً: «الطيّار الآلي» يشوف driverById ← ما يثبّت لحاله على راوتر ما تأكدنا منه.
   */
  lockCell?: (t: CellLockTarget) => Promise<void>;
  unlockCell?: (tech?: 'LTE' | 'NR') => Promise<void>;
  getCellLocks?: () => Promise<CellLockState[]>;
  getAntennas?: () => Promise<AntennaSetInfo[]>;
  /** بس في الواجهة المعدّلة (hololnet_health) */
  getTemps?: () => Promise<DeviceTemp[]>;
  /** ينحطون بعد الدخول لو الراوتر يعرف خانات DNS (٢ يناير) */
  getDns?: () => Promise<DnsConfig>;
  setDns?: (c: DnsConfig) => Promise<void>;
  private atOk: boolean | null = null;
  cellLockNote?: string;
  private modded: boolean | null = null;

  private base(host = this.host) { return 'http://' + host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }

  /** طلب بنفس tools.js: JSON أو x-mgdata مشفّر؛ updateKey = getAjaxJsonData/saveAjaxJsonData (commonAjax ما يحدّث المفتاح) */
  private async call(path: string, body: string | null, updateKey: boolean, timeout = 8000): Promise<any> {
    const enc = !!this.enc;
    const data = body === null ? undefined : enc && this.key ? mgEncode(body, this.key, now()) : body;
    const r = await http(this.base() + path, {
      method: 'POST',
      headers: { 'Content-Type': enc ? 'application/x-mgdata' : 'application/json', 'X-Requested-With': 'XMLHttpRequest', Referer: this.base() + '/' },
      ...(data !== undefined ? { body: data } : {}),
    }, timeout);
    let text = await r.text();
    if (enc) {
      if (updateKey) { const k = parseMgKey(r.headers?.get?.('X-MG-Private'), now()); if (k) this.key = k; }
      if (this.key && text && !/^\s*[{[<]/.test(text)) { try { text = mgDecode(text, this.key.secret); } catch {} }
    }
    try { return JSON.parse(text); } catch {}
    // الرد المفكوك ممكن يبدأ بـ «<وقت hex>:» مثل طلبات الصفحة — نشيله ونجرّب
    const m = text.match(/^[0-9a-f]{1,16}:([\s\S]*)$/i);
    if (m) { try { return JSON.parse(m[1]); } catch {} }
    return { __raw: text.slice(0, 120), __status: r.status };
  }

  private async prepare(): Promise<void> {
    if (this.enc === null) {
      try {
        const r = await http(this.base() + '/config/global/config.xml', { method: 'POST', headers: { 'Content-Type': 'application/xml' } }, 4000);
        this.enc = srtEncryptOn(await r.text());
      } catch { this.enc = false; }
    }
    // getPrikey: المفتاح من /goform/sync (حتى بدون تشفير ما يضر — الصفحة تطلبه قبل الدخول)
    try {
      const r = await http(this.base() + '/goform/sync', { method: 'POST', headers: { 'Content-Type': 'application/x-mgdata' } }, 4000);
      const k = parseMgKey(r.headers?.get?.('X-MG-Private'), now());
      if (k) this.key = k;
      await r.text();
    } catch {}
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const r = await http(this.base() + '/', { method: 'GET' }, 4000);
      const v = srtVariant(await r.text());
      if (!v) return false;
      this.variant = v;
      if (v === 'soyea') this.name = 'SOYEAlink Mobile WiFi';
      return true;
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    if (this.variant === 'soyea') return {
      id: 'srt-soyealink', label: 'SOYEAlink Mobile WiFi', brand: 'srt', tech: '5G',
      writeUnverified: true,
      note: 'نفس واجهة زين SRT858M — الدعم للحين: الدخول والشركة وأرقام الإشارة والتردد والبرج (قراءة بس). التثبيت بعد ما نتأكد من القراءة.',
    };
    return {
      id: 'srt-srt858m', label: 'زين SRT858M (5G)', brand: 'srt', tech: '5G',
      writeUnverified: true,
      note: 'من صفحة الراوتر نفسها: الإشارة 4G و5G والدمج · تثبيت ترددات 4G و5G · وضع الشبكة · آي بي جديد · الأجهزة وحظرها · الرسائل · الاستهلاك · APN · اسم الواي فاي وكلمته والضيوف · DMZ · الأنتنا · إعادة التشغيل · تثبيت خلية محددة لو مودم راوترك يقبلها · مزايا تجريبية (تثبيت الخلية الحالية، تسريع الألعاب). كل أمر نتأكد منه بالقراءة بعده.',
    };
  }

  private async loggedIn(): Promise<boolean> {
    const o = await this.call('/goform/get_login_info', null, true, 6000);
    return o?.retcode === 0 && Number(o?.loginStatus) === 1;
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    await this.doLogin(host, username, password, opts);
    await this.probeHealth();
    await this.probeAt();
    await this.probeDns();
  }
  private async doLogin(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    const user = (username || '').trim() || 'admin';
    const fp = bytesToHex(sha256(utf8ToBytes(`srt:${user}:${password}`)));
    const key = 'srt:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    await this.prepare();
    if (!opts?.fresh) { try { if (await this.loggedIn()) { this.creds = { user, password }; return; } } catch {} }

    let o: any;
    try { o = await this.call('/goform/login', srtLoginBody(user, password), true, 15000); }
    catch (e: any) { throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`); }
    diag(`[srt] login (${user}) → retcode ${o?.retcode ?? '؟'}${o?.remain_times !== undefined ? ` · باقي ${o.remain_times}` : ''} · تشفير ${this.enc ? '✓' : '✗'} · مفتاح ${this.key ? '✓' : '✗'}${o?.__raw !== undefined ? ` · رد مو JSON (${o.__status}): ${o.__raw}` : ''}`);
    if (o?.retcode === 0) {
      let ok = false;
      try { ok = await this.loggedIn(); } catch {}
      diag(`[srt] get_login_info بعد الدخول → ${ok ? 'داخل ✓' : '✗'}`);
      await markBadPassword(key, null);
      this.creds = { user, password };
      return;
    }
    if (String(o?.retcode) === '203') throw new Error('الراوتر قافل الدخول (محاولات غلط كثيرة) — انتظر شوي وجرّب مرة وحدة بالكلمة اللي على الملصق.');
    if (String(o?.retcode) === '202') throw new Error('الراوتر رفض الدخول الحين (202) — غالباً فيه أحد داخل صفحة الراوتر من جهاز ثاني. سكّرها وجرّب.');
    if (typeof o?.remain_times === 'number') {
      await markBadPassword(key, fp);
      if (o.remain_times <= 0) throw new Error('الراوتر قفل الدخول مؤقتاً بعد محاولات غلط — انتظر وجرّب بالكلمة اللي على الملصق.');
      throw new Error(`الراوتر رفض اسم المستخدم أو الكلمة (باقي ${o.remain_times} محاولات). على الملصق: admin والكلمة اللي جنب «Password» (مثل admin@5GCPE).`);
    }
    throw new Error('ما قدرنا ندخل — رد الراوتر مختلف عن اللي نعرفه. اضغط «أرسل الخطأ للمطوّر».');
  }

  async logout(): Promise<void> { /* ما نطلع (الصفحة نفسها تخلي الجلسة لين تنتهي) */ }

  private async read(): Promise<Record<string, any>> {
    const get = () => this.call('/action/get_mgdb_params', JSON.stringify({ keys: READ_KEYS }), false);
    let o = await get().catch(() => null);
    if (!(o?.retcode === 0 && o?.data) && this.creds && Date.now() - this.reloginAt > 120_000) {
      this.reloginAt = Date.now();
      diag(`[srt] القراءة ما ردت (${o?.retcode ?? o?.__status ?? '؟'}) — دخول جديد`);
      // الراوتر رد ورفض القراءة: get_login_info ممكن لسا يقول «داخل» (الكوكيز راحت) ← دخول حقيقي، ما نصدّقه
      await this.login(this.host, this.creds.user, this.creds.password, o ? { fresh: true } : undefined);
      o = await get().catch(() => null);
    }
    if (!(o?.retcode === 0 && o?.data)) throw new Error('ما عندك صلاحية (الجلسة انتهت) — ادخل من جديد');
    if (!this.last) diag(`[srt] الحالة: ${READ_KEYS.map(k => `${k}=${String(o.data[k] ?? '').slice(0, 20)}`).join(' · ')}`);
    this.last = o.data;
    return o.data;
  }

  /**
   * أمر كتابة (٦ ديسمبر — أعضاء: «التثبيت/وضع الشبكة ما يقبل»، والأخطاء «الجلسة انتهت» و408):
   * الراوتر يطرد الجلسة (غالباً جهاز ثاني فيه Bandly أو صفحة الراوتر دخل على نفس الراوتر) — قبل الأمر نتأكد إننا داخلين،
   * ولو رجع 408/بدون retcode ندخل من جديد ونعيده مرة وحدة. بدون حد الدقيقتين حق القراءة: العضو هو اللي ضغط.
   */
  private async write(path: string, body: string | null, timeout = 15000): Promise<any> {
    const relog = async () => {
      if (!this.creds) return false;
      this.reloginAt = Date.now();
      await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
      return true;
    };
    await this.ensure(path);
    let r = await this.call(path, body, true, timeout);
    if (r?.retcode === undefined && (r?.__status === 408 || r?.__status === 401 || r?.__status === 403) && await relog().catch(() => false)) {
      diag(`[srt] ${path}: رجع ${r.__status} — دخلنا من جديد وأعدناه`);
      this.sessionKicks++;
      r = await this.call(path, body, true, timeout);
    }
    return r;
  }
  /** قبل أي أمر/قراءة له: لو الجلسة طايحة ندخل من جديد (بدون حد الدقيقتين) */
  private async ensure(why: string): Promise<void> {
    try {
      if (this.creds && !(await this.loggedIn())) {
        diag(`[srt] ${why}: الجلسة طايحة — دخول جديد`);
        this.reloginAt = Date.now();
        this.sessionKicks++;
        await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
      }
    } catch {}
  }
  /** كم مرة انطردت الجلسة وقت أمر — لو تكرر نقول للعضو يقفل Bandly/صفحة الراوتر في الأجهزة الثانية */
  private sessionKicks = 0;
  private kickHint(): string {
    return this.sessionKicks ? ' — الراوتر يطرد الجلسة: لو Bandly مفتوح في جوال ثاني أو صفحة الراوتر مفتوحة، سكّرها وجرّب.' : '';
  }

  /** الأرقام من نفس طلب صفحة rfparamters.js (قراءة بس) — يرجع الحالة بس لو الطلب ما رد */
  async getSignal(): Promise<Signal> {
    const d = await this.read();
    const rf = await this.call('/action/get_mgdb_params', JSON.stringify({ keys: SRT_RF_KEYS }), false).catch(() => null);
    if (!(rf?.retcode === 0 && rf?.data)) return { network: this.net(d) };
    if (!this.rfLogged) { this.rfLogged = true; diag(`[srt] rf: ${SRT_RF_KEYS.map(k => `${k}=${String(rf.data[k] ?? '').slice(0, 12)}`).join(' · ')}`); }
    return { ...srtSignal(rf.data, d.mnet_sysmode), network: this.net(d) };
  }
  /** «no service» على بيانات الجوال = بلا شبكة (كانت فاضية ← تجربة «5G فقط» تحسبها اتصال). الكيبل/WAN ما ينلمس */
  private net(d: Record<string, any>): string | undefined {
    if (/no.?service|limited/i.test(String(d.mnet_sysmode ?? '')) && String(d.rt_internet_mode ?? '') === 'mobile_data') return 'NO_SERVICE';
    return srtNetwork(d.mnet_sysmode);
  }
  private rfLogged = false;

  async getNetworkInfo(): Promise<NetworkInfo> {
    const d = this.last ?? await this.read();
    const st = String(d.dialup_dial_status ?? '').toLowerCase();
    return {
      operator: d.mnet_operator_name || undefined,
      connected: st === 'connected' ? true : st === 'disconnected' ? false : undefined,
      mode: srtNetwork(d.mnet_sysmode), supports5g: true,
    };
  }

  async isConnected(): Promise<boolean> {
    try { await http(this.base() + '/', { method: 'GET' }, 4000); return true; } catch { return false; }
  }

  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    // ردود المودم الخام (قراءة بس) — نشوف هل الفيرموير الأصلي يقبلها
    const a = path.match(/^\/_bandly\/srt\/at-(\w+)\.json$/);
    if (a) {
      const cmd = ({ lock: 'AT^CELLLOCK?', near: 'at+cellinfo=2', active: 'at+cellinfo=3', serving: 'AT+CELLINFO=1', ports: 'AT^CELLINFO=4', rsrp: 'AT$QCRSRP?', ambr: 'AT^DSAMBR=1', endc: 'AT^LENDC?' } as Record<string, string>)[a[1]];
      if (!cmd) return { ok: false, status: 404, text: '', type: '' };
      await sleep(450);
      const o = await this.call('/action/atfwd_at_cmd_send_req', JSON.stringify({ atcmd: cmd }), true, 6500).catch(e => ({ error: String(e?.message ?? e).slice(0, 80) }));
      return { ok: true, status: 200, text: JSON.stringify(o, null, 1), type: 'application/json' };
    }
    // ردود القراءة الخام (الترددات/الوضع/الدمج) — نتأكد من صيغة التوكنات عند العضو
    const v = path.match(/^\/_bandly\/srt\/(\w+)\.json$/);
    if (v) {
      try {
        const data = v[1] === 'ca' ? await this.call('/action/mnet_get_ca_list', null, true)
          : v[1] === 'bandlock' ? await this.call('/action/get_mgdb_params', JSON.stringify({ keys: [...BAND_KEYS, 'mnet_celllock_switch', 'rt_game_accele_switch', 'dialup_dataswitch'] }), false)
          : v[1] === 'net' ? await this.call('/action/get_mgdb_params', JSON.stringify({ keys: [...NET_KEYS, ...pg.SRT_DNS_KEYS] }), false)
          : null;
        return data ? { ok: true, status: 200, text: JSON.stringify(data, null, 1), type: 'application/json' } : { ok: false, status: 404, text: '', type: '' };
      } catch (e) { return { ok: false, status: 500, text: String((e as any)?.message ?? e).slice(0, 120), type: 'text/plain' }; }
    }
    if (SRT_DANGER.test(path)) return { ok: false, status: 0, text: '', type: '' };
    try {
      const r = await http(this.base() + path, { method: path.endsWith('.xml') ? 'POST' : 'GET' }, 10000);
      const text = await r.text();
      const type = /\.js(\?|$)/i.test(path) ? 'application/javascript' : /\.xml(\?|$)/i.test(path) ? 'application/xml' : /\.css(\?|$)/i.test(path) ? 'text/css' : 'text/html';
      return { ok: r.status >= 200 && r.status < 400, status: r.status, text, type };
    } catch { return { ok: false, status: 0, text: '', type: '' }; }
  }

  /** قناة الواي فاي — نفس طلبات wifiadvanced.js (قراءة get_mgdb_params · كتابة wifi_set_advanced_params) */
  private async wifiRead(): Promise<SrtWifi[]> {
    const q = (keys: string[]) => this.call('/action/get_mgdb_params', JSON.stringify({ keys }), false);
    const a = await q(['device_2g_ap_num', 'device_5g_ap_num']);
    if (!(a?.retcode === 0 && a?.data)) throw new Error('ما قدرنا نقرأ إعدادات الواي فاي من الراوتر');
    const total = srtWifiTotal(a.data);
    if (!total) return [];
    const b = await q(srtWifiKeys(total));
    if (!(b?.retcode === 0 && b?.data)) throw new Error('ما قدرنا نقرأ إعدادات الواي فاي من الراوتر');
    const list = srtWifiRadios(b.data, total);
    if (!this.wifiLogged) { this.wifiLogged = true; diag(`[srt] wifi: ${list.map(r => `${r.name}#${r.idx} ch=${r.channel} work=${r.work} ${r.mode}/${r.bw} [${r.allowed.join(',')}]`).join(' · ') || 'ما فيه'}`); }
    return list;
  }
  private wifiLogged = false;

  async getWifiRadios(): Promise<WifiRadio[]> {
    return (await this.wifiRead()).map(r => ({ band: r.band, channel: r.channel || r.work, allowed: r.allowed.length ? r.allowed : undefined, writable: true }));
  }

  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    const r = (await this.wifiRead()).find(x => x.band === band);
    if (!r) throw noChange(`راوترك ما فيه شبكة ${band === '5' ? '5GHz' : '2.4GHz'} نقدر نغيّر قناتها — ما غيّرنا شي.`);
    if (r.allowed.length && !r.allowed.includes(channel)) throw noChange(`القناة ${channel} مو من قنوات راوترك — ما غيّرنا شي.`);
    if (r.channel === channel) return;
    const res = await this.write('/action/wifi_set_advanced_params', JSON.stringify(srtWifiSetBody(r, channel)), 20000).catch(() => null);
    if (res && res.retcode !== 0) {
      if (String(res.error) === '5007') throw noChange('الراوتر رفض القناة (رادار على قنوات 5GHz هذي) — جرّب قناة ثانية.');
      throw noChange(`الراوتر رفض تغيير القناة (${res.retcode ?? res.__status ?? '؟'}) — ما تغيّر شي.`);
    }
    // الواي فاي يعيد تشغيله بعد الحفظ (والجوال ممكن ينقطع شوي) ← نتأكد بالقراءة
    for (const wait of [4000, 6000, 8000]) {
      await new Promise(x => setTimeout(x, wait));
      const now = await this.wifiRead().catch(() => null);
      const x = now?.find(y => y.band === band);
      if (x && x.channel === channel) return;
    }
    throw new Error('أرسلنا القناة بس ما قدرنا نتأكد إنها تغيّرت — افتح الشاشة من جديد وشوف القناة الحالية.');
  }

  /** صفحات القوائم (settings.html#<اسم> ← /html/<اسم>.html) + ملفات js بنفس الاسم — GET بس */
  afterLoginPages(): string[] {
    const ids = ['status', 'deviceinfo', 'rfparamters', 'bandlock', 'celllock', 'antenna', 'networksetting', 'mobileconnection',
      'profilemanagement', 'statistics', 'wanstatus', 'nr5g', 'pinmanagement', 'shortmessage', 'wlansettings', 'wifiadvanced',
      'dhcp', 'diagnosis', 'systemsettings', 'gameacceleration', 'mesh', 'wanping', 'atswitch', 'logqxdm', 'modemlog',
      // ٦ ديسمبر (عضو: DNS + الحظر): صفحات DNS والفلاتر — نشوف أوامرها قبل ما نضيف أي كتابة
      'dnssetting', 'macfilter', 'wlanmacfilter', 'ipfilter', 'urlfilter', 'parentalcontrol', 'macreservation', 'guestwifi', 'portforwarding', 'dmzsettings', 'mtu',
      // ٢٦ ديسمبر: ملفات مساعدة (إرسال الرسائل، تثبيت الخلية في الواجهة المعدّلة)
      'smssend', 'nr-cell-lock', 'rf-cells', 'nat', 'NR5GConfiguration', 'sipalgsettings', 'firewallswitch', 'smsettings',
      // صفحات الواجهة المعدّلة اللي ما انجمعت للحين
      'ttl', 'atsetting', 'qossettings', 'apntry', 'ddns', 'system-health-compact', 'wifi-summary'];
    const out = ['/config/global/config.xml', '/html/settings.html', '/html/leftmenu.html', '/html/home.html', '/html/quickguide.html'];
    for (const id of ids) out.push(`/html/${id}.html`, `/js/${id}.js`);
    out.push('/_bandly/srt/bandlock.json', '/_bandly/srt/ca.json', '/_bandly/srt/net.json', ...['lock', 'near', 'active', 'serving', 'ports', 'rsrp', 'ambr', 'endc'].map(x => `/_bandly/srt/at-${x}.json`));
    return out.filter(p => !SRT_DANGER.test(p));
  }

  /** مفاتيح get_mgdb_params (نفس طلب ajaxGetJsonData في الصفحة) — قراءة بس */
  private async mg(keys: string[]): Promise<Record<string, any>> {
    await this.read(); // يجدد الجلسة لو انتهت
    const o = await this.call('/action/get_mgdb_params', JSON.stringify({ keys }), false);
    if (!(o?.retcode === 0 && o?.data)) throw new Error('ما قدرنا نقرأ من الراوتر');
    return o.data;
  }

  /**
   * معلومات الجهاز (٥ ديسمبر — صورة عضو: الشركة/الآي بي/DNS «—»): الشركة من الحالة،
   * والآي بي وDNS من rt_wwan_conn_info (نفس home.js parseData).
   */
  async getDeviceDetails(): Promise<DeviceDetails> {
    const d = await this.read().catch(() => this.last ?? {});
    const w = await this.mg(['rt_wwan_conn_info']).catch(() => ({} as Record<string, any>));
    const wan = srtWan(w.rt_wwan_conn_info);
    if (!this.wanLogged) { this.wanLogged = true; diag(`[srt] wan: ${wan.connected ? 'connected' : String(w.rt_wwan_conn_info ?? '').split(',')[0] || '؟'} · ip ${wan.ip ? '✓' : '✗'} · dns ${wan.dns.length}`); }
    const ver = await this.mg(['device_software_version', 'device_hardware_version']).catch(() => ({} as Record<string, any>));
    const sim = String(d.mnet_sim_status ?? '');
    return {
      model: srtModel(ver.device_hardware_version, ver.device_software_version) ?? (this.variant === 'soyea' ? 'SOYEAlink' : 'SRT858M'), software: ver.device_software_version || 'srt-pages-3', hardware: ver.device_hardware_version || undefined,
      operator: d.mnet_operator_name || undefined, wanIp: wan.ip, dns: wan.dns.join(' · ') || undefined,
      simStatus: sim ? (sim === 'ready' ? 'جاهزة' : sim) : undefined,
    };
  }
  private wanLogged = false;

  /** الأجهزة المتصلة — نفس initClients في home.js: POST /action/router_get_hosts_info ← rt_hosts_list */
  async getDevices(): Promise<ConnectedDevice[]> {
    await this.read();
    const o = await this.call('/action/router_get_hosts_info', null, true);
    if (!(o?.retcode === 0 && o?.data)) throw new Error('ما قدرنا نقرأ الأجهزة المتصلة من الراوتر');
    const deny = await this.mg(['wifi_macfilter_mode', 'wifi_macfilter_deny_list']).catch(() => ({} as Record<string, any>));
    const list = srtHosts(o.data, deny.wifi_macfilter_mode === 'deny' ? deny.wifi_macfilter_deny_list : '');
    if (!this.hostsLogged) { this.hostsLogged = true; diag(`[srt] hosts: ${list.length} جهاز · حقول ${Object.keys(o.data.rt_hosts_list?.[0] ?? {}).join(',').slice(0, 120)}`); }
    return list;
  }
  private hostsLogged = false;

  /**
   * آي بي جديد بدون إعادة تشغيل — نفس زر «بيانات الجوال» في mobileconnection.js:
   * POST /action/dialup_set_dataswitch {dialup_dataswitch:"off"} ← انتظار ← "on" ونتأكد بالقراءة.
   * لو البيانات أصلاً مطفية من صفحته ما نلمسها. الإرجاع ("on") ٣ محاولات — أهم شي النت يرجع.
   */
  async reconnectData(opts?: { holdSecs?: number }): Promise<void> {
    const sw = async () => String((await this.mg(['dialup_dataswitch'])).dialup_dataswitch ?? '');
    const before = await sw();
    if (before !== 'on') throw noChange(before === 'off'
      ? 'بيانات الشريحة مطفية من صفحة الراوتر نفسها — ما لمسناها.'
      : 'ما قدرنا نقرأ حالة بيانات الشريحة من الراوتر — ما غيّرنا شي.');
    const set = (v: 'on' | 'off') => this.write('/action/dialup_set_dataswitch', JSON.stringify({ dialup_dataswitch: v }), 12000);
    const off = await set('off');
    diag(`[srt] dataswitch off → retcode ${off?.retcode ?? off?.__status ?? '؟'}`);
    if (off?.retcode !== 0) throw noChange('الراوتر ما قبل قطع البيانات — ما تغيّر شي.');
    await sleep(Math.max(3, opts?.holdSecs ?? 5) * 1000);
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      const on = await set('on').catch(() => null);
      diag(`[srt] dataswitch on (${i + 1}) → retcode ${on?.retcode ?? on?.__status ?? '؟'}`);
      if (on?.retcode === 0) { await sleep(1500); ok = (await sw().catch(() => '')) === 'on'; }
      if (!ok) await sleep(2000);
    }
    if (!ok) throw new Error('قطعنا البيانات بس الراوتر ما رجّعها — افتح صفحة الراوتر ← «بيانات الجوال» وخلها «تشغيل»، أو أعد تشغيله.');
  }

  // ═══ الترددات ووضع الشبكة (صفحة bandlock المخفية + networksetting — ٥ ديسمبر، AUTH عضو) ═══
  private async bands(): Promise<{ b: SrtBands; d: Record<string, any> }> {
    const d = await this.mg(BAND_KEYS);
    this.lastBandRaw = d;
    if (!this.bandLogged) {
      this.bandLogged = true;
      diag(`[srt] bandlock خام: ${BAND_KEYS.map(k => `${k}=${String(d[k] ?? '').slice(0, 90)}`).join(' · ')}`);
      // ٥ ديسمبر: أول عضو قال «ما أقدر أعدّل ولا أثبّت ولا ألغي» وما وصلنا شي — الرد الخام يوصل الرسيفر لحاله مرة
      this.report('raw', 'أول قراءة');
    }
    const b = srtBands(d);
    void this.checkDrift(b);
    return { b, d };
  }
  private driftChecked = false;
  /** نكتب ترددات الحين: القراءة اللي تتأكد من الكتابة تختلف عن آخر محفوظ — هذا تغييرنا مو drift (٢٦ ديسمبر: ٤١ تقرير غلط من ١٠٠) */
  private bandWriting = false;
  private async checkDrift(b: SrtBands): Promise<void> {
    if (this.driftChecked || this.bandWriting) return;
    try {
      const AS = require('@react-native-async-storage/async-storage').default;
      const raw = await AS.getItem(LAST_SET_KEY(this.base()));
      if (!raw || this.bandWriting) return;
      const w = JSON.parse(raw) as LastSet;
      const same = (a: number[], c: number[]) => a.length === c.length && a.every(x => c.includes(x));
      const l4 = srtNums(b.lock4), l5 = srtNums(b.lock5);
      if (same(w.lte, l4) && same(w.nr, l5)) return;
      this.driftChecked = true;
      const mins = Math.round((Date.now() - w.at) / 60000);
      const f = (a: number[], p: string) => a.map(x => p + x).join('+') || 'تلقائي';
      this.report('drift', `كتبنا 4G ${f(w.lte, 'B')} · 5G ${f(w.nr, 'n')} قبل ${mins} د والحين 4G ${f(l4, 'B')} · 5G ${f(l5, 'n')}`);
      await AS.removeItem(LAST_SET_KEY(this.base()));
    } catch {}
  }
  private async noteSet(lte: number[], nr: number[]): Promise<void> {
    try {
      const AS = require('@react-native-async-storage/async-storage').default;
      await AS.setItem(LAST_SET_KEY(this.base()), JSON.stringify({ lte, nr, at: Date.now() } satisfies LastSet));
      this.driftChecked = false;
    } catch {}
  }
  private bandLogged = false;
  private lastBandRaw: Record<string, any> | null = null;
  /** خطأ/رفض في الترددات أو الوضع ← errors.jsonl (srt-band:<دالة>) مع الرد الخام مختصر */
  private report(fn: string, err: unknown): void {
    const d = this.lastBandRaw ?? {};
    const c = (k: string, n: number) => String(d[k] ?? '∅').slice(0, n);
    const msg = `${String((err as any)?.message ?? err).slice(0, 70)} | L=${c('mnet_band_lock_list', 110)} T=${c('mnet_band_lock_type', 20)} I=${c('mnet_band_lock_info', 40)} M=${c('mnet_acqorder', 12)} ML=${c('mnet_acqorder_list', 50)}`;
    diag(`[srt] band ${fn}: ${msg}`);
    try { void require('../../services/errors').reportError('srt-band:' + fn, msg, { driverName: this.name }); } catch {}
  }
  private async guard<T>(fn: string, job: () => Promise<T>): Promise<T> {
    try { return await job(); } catch (e) { this.report(fn, e); throw e; }
  }

  async getBandConfig(): Promise<BandConfig> { return this.guard('getBandConfig', () => this._getBandConfig()); }
  private async _getBandConfig(): Promise<BandConfig> {
    const { b, d } = await this.bands();
    const modes = srtModes(d.mnet_acqorder_list);
    const cur = String(d.mnet_acqorder ?? '').toLowerCase();
    // SRT875: ما فيه قائمة ترددات أبداً، بس صفحته المخفية فيها «ثبّت على الخلية الحالية» ← الشاشة تدلّه عليها
    const cellHold = srtNoBandLock(d) && ['on', 'off'].includes(String((await this.mg(['mnet_celllock_switch']).catch(() => ({} as Record<string, any>))).mnet_celllock_switch ?? ''));
    return {
      ...(cellHold ? { cellHold } : {}),
      supported: srtNums(b.lte), locked: srtNums(b.lock4),
      nrSupported: srtNums(b.nr), nrLocked: srtNums(b.lock5), nrPreferred: srtNums(b.nr),
      nrLockable: b.show5 ? undefined : (b.show4 ? false : undefined),
      mode: modes.find(m => m.value === cur)?.code ?? cur, modes: modes.map(m => ({ value: m.code, label: m.label })),
    };
  }

  /** savebandData: POST /action/mnet_set_band_lock_switch ← نقرأ بعده ونقارن */
  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> { return this.guard('setBand', () => this._setBand(bands, nrBands)); }
  private async _setBand(bands: number[] | 'keep', nrBands?: number[], release = true): Promise<void> {
    await this.ensure('setBand');
    const { b, d } = await this.bands();
    // SRT875 (عضو ٣١ ديسمبر): فيرمويره بدون تثبيت ترددات ← «رجوع للتلقائي» والإرجاع كانوا يطلعون خطأ وما فيه شي ينفك
    if (srtNoBandLock(d) && (bands === 'keep' || !bands.length) && !nrBands?.length) {
      if (release && bands !== 'keep' && (await this.mg(['mnet_celllock_switch'])).mnet_celllock_switch === 'on') await this.runLab('celllock', '0');
      return;
    }
    if (!b.show4 && !b.show5) throw noChange('راوترك ما يعرض قائمة ترددات بهالوضع — ما غيّرنا شي.');
    const all4 = srtNums(b.lte), all5 = srtNums(b.nr);
    let w4 = srtNums(b.lock4), w5 = srtNums(b.lock5);
    if (bands !== 'keep') {
      const want = bands.filter(x => all4.includes(x));
      if (bands.length && !want.length) throw noChange(b.show4 ? 'الترددات اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.' : 'راوترك بوضع 5G SA — ترددات 4G ما تنقفل فيه. غيّر وضع الشبكة أول.');
      w4 = want.length === all4.length ? [] : want;
    }
    if (nrBands !== undefined) {
      const want = nrBands.filter(x => all5.includes(x));
      if (nrBands.length && !want.length) throw noChange(b.show5 ? 'ترددات 5G اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.' : 'راوترك بوضع 4G — ترددات 5G ما تنقفل فيه. غيّر وضع الشبكة أول.');
      w5 = want.length === all5.length ? [] : want;
    }
    const same = (a: number[], c: number[]) => a.length === c.length && a.every(x => c.includes(x));
    if (same(w4, srtNums(b.lock4)) && same(w5, srtNums(b.lock5))) { await this.noteSet(srtNums(b.lock4), srtNums(b.lock5)); return; }
    this.bandWriting = true;
    try { await this.sendBands(b, w4, w5, same); } catch (e) {
      // ما نعرف وش استقر عليه الراوتر ← المحفوظ القديم ما عاد ينفع للمقارنة
      try { await require('@react-native-async-storage/async-storage').default.removeItem(LAST_SET_KEY(this.base())); } catch {}
      throw e;
    } finally { this.bandWriting = false; }
  }
  private async sendBands(b: SrtBands, w4: number[], w5: number[], same: (a: number[], c: number[]) => boolean): Promise<void> {
    const body = srtBandBody(b, w4, w5);
    const r = await this.write('/action/mnet_set_band_lock_switch', JSON.stringify(body));
    diag(`[srt] band_lock ${body.mnet_band_lock_type} ${body.mnet_band_lock_info || '(فك)'} → retcode ${r?.retcode ?? r?.__status ?? '؟'}`);
    if (r?.retcode !== 0) throw new Error(`الراوتر رفض أمر الترددات (${r?.retcode ?? r?.__status ?? 'رد غير متوقع'})${this.kickHint()}`);
    await sleep(3000);
    const a = (await this.bands()).b;
    if (!same(srtNums(a.lock4), b.show4 ? w4 : srtNums(a.lock4)) || !same(srtNums(a.lock5), b.show5 ? w5 : srtNums(a.lock5))) {
      throw new Error('الراوتر قبل أمر الترددات بس القراءة بعده مختلفة');
    }
    await this.noteSet(srtNums(a.lock4), srtNums(a.lock5));
  }

  /** saveNetworkData: POST /action/mnet_set_prefer_net_mode {mnet_acqorder, mnet_band:auto, mnet_scan_mode:auto} */
  async setNetworkMode(mode: string): Promise<void> { return this.guard('setNetworkMode', () => this._setNetworkMode(mode)); }
  private async _setNetworkMode(mode: string): Promise<void> {
    await this.ensure('setNetworkMode');
    const { d } = await this.bands();
    const m = srtModes(d.mnet_acqorder_list).find(x => x.code === mode);
    if (!m) throw noChange('هالوضع مو موجود في قائمة راوترك — ما غيّرنا شي.');
    if (String(d.mnet_acqorder ?? '').toLowerCase() === m.value) return;
    const r = await this.write('/action/mnet_set_prefer_net_mode', JSON.stringify({ mnet_acqorder: m.value, mnet_band: 'auto', mnet_scan_mode: 'auto' }));
    diag(`[srt] net_mode ${m.value} → retcode ${r?.retcode ?? r?.__status ?? '؟'}`);
    if (r?.retcode !== 0) throw new Error(`الراوتر رفض أمر وضع الشبكة (${r?.retcode ?? r?.__status ?? 'رد غير متوقع'})${this.kickHint()}`);
    await sleep(3000);
    if (String((await this.mg(['mnet_acqorder'])).mnet_acqorder ?? '').toLowerCase() !== m.value) throw new Error('الراوتر قبل أمر وضع الشبكة بس ما تغيّر');
  }

  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.getBandConfig();
    return c.locked.length || c.nrLocked.length ? { bands: c.locked, nrBands: c.nrLocked } : null;
  }

  async readLockState(): Promise<LockSnapshot> { return this.guard('readLockState', () => this._readLockState()); }
  private async _readLockState(): Promise<LockSnapshot> {
    const { b, d } = await this.bands();
    const data = { lte: srtNums(b.lock4), nr: srtNums(b.lock5), mode: String(d.mnet_acqorder ?? '').toLowerCase() };
    if (!data.mode) throw new Error('ما قدرنا نقرأ وضع الشبكة من الراوتر');
    // القفل على خلية (لو المودم يرد) — عشان الإرجاع يرجّعه كما كان
    // المودم مشغول وما رد = لقطة بدون خلية (ما نوقف تجربة الترددات عشانها)
    const cell = this.atOk ? await this.lockState().catch(() => null) : null;
    const summary = `4G: ${data.lte.map(x => 'B' + x).join('+') || 'تلقائي'} · 5G: ${data.nr.map(x => 'n' + x).join('+') || 'تلقائي'} · ${data.mode}`;
    return { driver: this.id, at: Date.now(), summary: summary + (cell?.pci !== undefined ? ` · PCI ${cell.pci}` : ''), data: { ...data, ...(cell ? { cell } : {}) } };
  }
  async restoreLockState(snap: LockSnapshot): Promise<void> { return this.guard('restoreLockState', () => this._restoreLockState(snap)); }
  private async _restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    const x = snap.data as { lte: number[]; nr: number[]; mode: string; cell?: at.SrtCellLock };
    const miss: string[] = [];
    const { d } = await this.bands().catch(() => ({ d: {} as Record<string, any> }));
    const m = srtModes(d.mnet_acqorder_list).find(o => o.value === x.mode);
    if (m) { try { await this.setNetworkMode(m.code); } catch { miss.push('وضع الشبكة'); } }
    try { await this.guard('setBand', () => this._setBand(x.lte, x.nr, false)); } catch { miss.push('الترددات'); }
    if (x.cell && this.atOk) {
      try {
        const cur = await this.lockState();
        if (!cur) miss.push('تثبيت الخلية');
        else if (!at.srtSameLock(cur, x.cell)) {
          if (cur.rat) await this.doUnlock();
          if (x.cell.rat === 4) await this.sendNr(x.cell);
          else if (x.cell.rat === 3 && x.cell.pci !== undefined) await this.sendAction(x.cell);
          if (!at.srtSameLock(await this.lockState(), x.cell)) miss.push('تثبيت الخلية');
        }
      } catch { miss.push('تثبيت الخلية'); }
    }
    if (miss.length) throw new Error('mismatch: ' + miss.join('، '));
  }

  /** الدمج — نفس mnet_get_ca_list في rfparamters.js */
  async getCarriers(): Promise<Carrier[]> {
    const d = await this.read();
    const rf = await this.call('/action/get_mgdb_params', JSON.stringify({ keys: SRT_RF_KEYS }), false);
    const ca = await this.call('/action/mnet_get_ca_list', null, true).catch(() => null);
    if (!this.caLogged) { this.caLogged = true; diag(`[srt] ca_list: ${JSON.stringify(ca?.data ?? ca ?? null).slice(0, 200)}`); }
    const base = srtCarriers(rf?.data ?? {}, d.mnet_sysmode, ca?.data?.mnet_ca_list);
    this.idle = [];
    if (!this.atOk || !base.length) return base;
    const m = at.srtMergeCarriers(base, await this.active(), base.some(c => c.tech === 'NR') ? await this.pscell() : null);
    this.idle = m.idle;
    return m.list;
  }
  private idle: Carrier[] = [];
  idleCarriers(): Carrier[] { return this.idle; }
  private caLogged = false;

  // ═══ حجب المواقع (قسم العائلة) ═══
  private urlIo(): urlf.SrtIo {
    return {
      mg: k => this.mg(k),
      set: async b => {
        const r = await this.write('/action/router_set_urlfilter_params', JSON.stringify(b));
        diag(`[srt] urlfilter ${b.rt_obj_opt_type} → retcode ${r?.retcode ?? r?.__status ?? '؟'}`);
        if (r?.retcode !== 0) throw new Error(`الراوتر رفض أمر حجب المواقع (${r?.retcode ?? r?.__status ?? 'رد غير متوقع'})${this.kickHint()}`);
        await sleep(500);
      },
    };
  }
  async getExtras(): Promise<RouterExtras> {
    const out: RouterExtras = await urlf.srtUrlRead(this.urlIo()).catch(() => ({}));
    const d = await this.mg(['rt_dmz_switch', 'rt_dmz_ip', 'wifi_off_time', 'wifi_off_time_list', 'device_uptime']).catch(() => ({} as Record<string, any>));
    if (/^(enable|disable)$/.test(String(d.rt_dmz_switch ?? ''))) out.dmz = { on: d.rt_dmz_switch === 'enable', ip: String(d.rt_dmz_ip ?? '') };
    if (d.wifi_off_time_list && /^\d+$/.test(String(d.wifi_off_time ?? ''))) out.wifiSleep = Number(d.wifi_off_time) || -1;
    out.uptime = pg.srtUptime(d.device_uptime);
    try {
      const { d: w, l } = await this.nets();
      const main = pg.srtMain(w, l), guest = l.filter(x => x.guest);
      if (main.length) out.wifiNets = main.map(x => ({ index: String(x.i), band: x.band, name: x.ssid, secured: !pg.srtOpen(x) }));
      // النطاقين مدموجين باسم واحد ← ما فيه زر لكل نطاق (نفس صفحته)
      if (main.length > 1) out.bands = main.map(x => ({ band: x.band, on: x.on }));
      if (guest.length) out.guest = { on: guest.some(x => x.on), name: guest[0].ssid, open: guest.some(pg.srtOpen), offHours: 0, noTimer: true };
    } catch {}
    return out;
  }

  // ═══ صفحاته الأصلية: الواي فاي · الحظر · DMZ · الرسائل · الاستهلاك · APN · الأنتنا (pages.ts — ٢٦ ديسمبر) ═══
  /** أمر من صفحته: retcode 0 = قبله. lost = الواي فاي ينقطع وقت الأمر فالرد ممكن ما يوصل */
  private async act(path: string, body: Record<string, unknown>, what: string, timeout = 15000): Promise<any> {
    const r = await this.write('/action/' + path, JSON.stringify(body), timeout);
    diag(`[srt] ${path} → retcode ${r?.retcode ?? r?.__status ?? '؟'}`);
    if (r?.retcode !== 0) throw new Error(`الراوتر رفض ${what} (${r?.retcode ?? r?.__status ?? 'رد غير متوقع'})${this.kickHint()}`);
    return r;
  }
  private async nets(): Promise<{ d: Record<string, any>; l: pg.SrtNet[] }> {
    const total = srtWifiTotal(await this.mg(['device_2g_ap_num', 'device_5g_ap_num']));
    const d = total ? await this.mg(pg.SRT_NET_KEYS(total)) : {};
    return { d, l: pg.srtNets(d, total) };
  }
  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    const { d, l } = await this.nets();
    const body = pg.srtNamesBody(d, l, names, password);
    if (Object.keys(body).length) await this.act('wifi_set_basic_params', body, 'تغيير الواي فاي', 20000);
  }
  private async setNets(list: pg.SrtNet[], on: boolean, d: Record<string, any>): Promise<void> {
    if (!on && d.wifi_ezmesh_enable_state === 'ezmesh_enable') throw noChange('الميش (Mesh) شغّال في راوترك وما يسمح بإطفاء الواي فاي — طفّ الميش من صفحته أول. ما غيّرنا شي.');
    const body = Object.assign({}, ...list.filter(x => x.on !== on).map(x => pg.srtStateBody(x, on)));
    if (Object.keys(body).length) { await this.act('wifi_set_basic_params', body, 'تغيير الواي فاي', 20000); await sleep(4000); }
  }
  async setBandOn(band: '2.4' | '5', on: boolean): Promise<void> {
    const { d, l } = await this.nets();
    const x = pg.srtMain(d, l).filter(y => y.band === band);
    if (!x.length) throw noChange('ما لقينا هالشبكة في الراوتر — ما غيّرنا شي.');
    if (!on && !l.some(y => !y.guest && y.band !== band && y.on)) throw noChange('هذي آخر شبكة واي فاي شغّالة — لو طفّيناها تنقطع عن الراوتر. ما غيّرنا شي.');
    await this.setNets(x, on, d);
  }
  async setGuest(on: boolean): Promise<void> {
    const { d, l } = await this.nets();
    const x = l.filter(y => y.guest);
    if (!x.length) throw noChange('راوترك ما فيه شبكة ضيوف — ما غيّرنا شي.');
    await this.setNets(x, on, d);
  }
  async setWifiSleep(mins: number): Promise<void> {
    const v = mins < 0 ? 0 : mins;
    const allowed = String((await this.mg(['wifi_off_time_list'])).wifi_off_time_list ?? '').split(',').map(Number);
    if (!allowed.includes(v)) throw noChange('هالمدة مو من خيارات راوترك — ما غيّرنا شي.');
    await this.act('wifi_set_sleep_time', { wifi_off_time: String(v) }, 'وقت إطفاء الواي فاي');
  }
  async getBlockedDevices(): Promise<ConnectedDevice[]> {
    const d = await this.mg(pg.SRT_MAC_KEYS);
    return d.wifi_macfilter_mode === 'deny' ? pg.srtDeny(d).map(mac => ({ mac, blocked: true })) : [];
  }
  /** حظر من الواي فاي (نفس زر «حظر» في صفحته الرئيسية) — جهاز الكيبل ما ينحظر من هنا */
  async blockDevice(mac: string, block: boolean): Promise<void> {
    const body = pg.srtBlockBody(await this.mg(pg.SRT_MAC_KEYS), mac, block);
    if (!body) return;
    await this.act('wifi_set_macfilter_params', body, 'أمر الحظر', 20000);
    await sleep(2500);
    const now = await this.getBlockedDevices();
    if (now.some(x => x.mac === mac.trim().toUpperCase().replace(/-/g, ':')) !== block) throw new Error('الراوتر قبل أمر الحظر بس القائمة ما تغيّرت — جرّب مرة ثانية.');
  }
  async setDmz(on: boolean, ip: string): Promise<void> {
    await this.act('router_set_dmz_params', pg.srtDmzBody(await this.mg(['rt_dmz_ip', 'rt_dhcp_v4_mask', 'rt_dhcp_v4_gw']), on, ip), 'أمر DMZ');
  }
  async listSms(box: 'inbox' | 'sent' = 'inbox'): Promise<SmsMessage[]> {
    await this.read();
    const b = box === 'sent' ? 2 as const : 1 as const, out: SmsMessage[] = [];
    for (let i = 0; i < 10; i++) { // نفس الصفحة: ١٠ رسائل كل طلب
      const o = await this.call('/action/sms_get_sms_list', JSON.stringify({ start: i * 10 + 1, end: (i + 1) * 10, smsbox: b }), true);
      if (o?.retcode !== 0) { if (i) break; throw new Error('ما قدرنا نقرأ الرسائل من الراوتر'); }
      const l = pg.srtSms(o.data?.smsList, b);
      out.push(...l);
      if (!l.length || out.length >= Number(o.data?.totalCount ?? 0)) break;
    }
    return out;
  }
  async markSmsRead(index: string): Promise<void> {
    const r = pg.srtSmsRef(index);
    if (r) await this.act('sms_read_sms_info', { index: r.index, smsbox: r.box }, 'قراءة الرسالة');
  }
  async deleteSms(index: string): Promise<void> {
    const r = pg.srtSmsRef(index);
    if (!r) throw noChange('ما لقينا الرسالة — ما حذفنا شي.');
    await this.act('sms_del_sms_info', { index: [String(r.index)], smsbox: r.box }, 'حذف الرسالة');
  }
  async sendSms(phone: string, text: string): Promise<void> {
    const body = pg.srtSmsBody(phone, text);
    await this.ensure('sendSms');
    // بدون إعادة تلقائية (write تعيد مع 408) — عشان ما تنرسل الرسالة مرتين
    const r = await this.call('/action/sms_send_sms_info', JSON.stringify(body), true, 30000);
    diag(`[srt] sms_send → retcode ${r?.retcode ?? r?.__status ?? '؟'} · فشل ${r?.data?.failedCounts ?? '؟'}`);
    if (r?.retcode !== 0 || Number(r?.data?.failedCounts ?? 0) > 0) throw new Error('الراوتر ما قدر يرسل الرسالة — تأكد من الرقم والرصيد.');
  }
  async getUsage(): Promise<Usage> {
    const u = pg.srtUsage(await this.mg(pg.SRT_USAGE_KEYS));
    if (!u) throw new Error('الراوتر ما أعطانا الاستهلاك');
    return u;
  }
  async getTraffic(): Promise<Traffic> {
    const t = pg.srtTraffic(await this.mg(pg.SRT_TRAFFIC_KEYS));
    if (!t) throw new Error('الراوتر ما أعطانا السرعة');
    return t;
  }
  async getApnProfiles(): Promise<ApnProfile[]> { return pg.srtApns(await this.mg(pg.SRT_APN_KEYS)); }
  async selectApn(index: string): Promise<void> {
    const body = pg.srtApnSelect(await this.mg(pg.SRT_APN_KEYS), index);
    if (!body) throw noChange('ما لقينا ملف الاتصال هذا في الراوتر — ما غيّرنا شي.');
    await this.act('dialup_set_profile', body, 'تبديل ملف الاتصال');
    await sleep(2000);
    if (String((await this.mg(['dialup_profile_default'])).dialup_profile_default) !== index) throw new Error('الراوتر قبل الأمر بس الملف النشط ما تغيّر — بدّله من صفحة الراوتر.');
  }
  async setApn(p: { index: string; name: string; apn: string; username?: string; password?: string; authMode?: string }): Promise<void> {
    const j = pg.srtApnBody(await this.mg(pg.SRT_APN_KEYS), p);
    await this.act(j.path.replace('/action/', ''), j.body, 'حفظ APN');
    await sleep(1500);
    const x = (await this.getApnProfiles()).find(y => y.name === j.name);
    if (!x || x.apn !== p.apn.trim()) throw new Error('الراوتر قبل الأمر بس القراءة بعده مختلفة — شيك الـ APN من صفحته.');
    if (!x.current) await this.selectApn(x.index);
  }
  /** antenna.html: 1 = داخلية · 0 = داخلية + خارجية */
  async getAntenna(): Promise<AntennaInfo | null> {
    const v = String((await this.mg(['device_antennaswitch_value'])).device_antennaswitch_value ?? '');
    return /^[01]$/.test(v) ? { mode: Number(v), canSet: true, raw: [['device_antennaswitch_value', v]], options: [{ v: 1, label: 'داخلية', sub: 'بدون أنتنا خارجية' }, { v: 0, label: 'مختلطة', sub: 'داخلية وخارجية' }] } : null;
  }
  async setAntenna(mode: number): Promise<void> {
    if (mode !== 0 && mode !== 1) throw noChange('الخيار مو موجود في راوترك — ما غيّرنا شي.');
    await this.act('device_set_antenna_switch', { device_antennaswitch_value: String(mode) }, 'تغيير الأنتنا');
    await sleep(1500);
    if ((await this.getAntenna())?.mode !== mode) throw new Error('الراوتر قبل أمر الأنتنا بس ما تغيّرت');
  }
  /** diagnosis.js: الأمر الأول بالعنوان، وبعده {} لين يخلص (104 = لسا يشتغل) */
  async routerPing(host: string): Promise<RouterPingResult> {
    await this.ensure('ping');
    let r = await this.call('/action/exec_diag_ping', JSON.stringify({ domain: host, count: '4' }), true, 10000);
    for (let i = 0; i < 10 && r?.retcode === 104; i++) { await sleep(3000); r = await this.call('/action/exec_diag_ping', '{}', true, 10000); }
    if (r?.retcode !== 0) throw new Error(`الراوتر ما سوّى البنق (${r?.retcode ?? r?.__status ?? '؟'})`);
    return pg.srtPing(r.result);
  }

  // ═══ المودم (AT) — at.ts ═══
  private atAt = 0;
  private async at(cmd: string): Promise<string[] | null> {
    const w = this.atAt - Date.now();
    if (w > 0) await sleep(w);
    const o = await this.call('/action/atfwd_at_cmd_send_req', JSON.stringify({ atcmd: cmd }), true, 6500).catch(() => ({ __timeout: true } as any));
    this.lastAt = o;
    this.atAt = Date.now() + (o?.retcode === 103 || o?.__timeout ? 3500 : 450);
    return at.srtAtOk(o);
  }
  private lastAt: any = null;
  private qcOk = true;
  private atBusy() { const o = this.lastAt; return !!o?.__timeout || o?.retcode === 103 || o?.__status === 408; }
  /** مرة لكل اتصال: قراءة بس. مشغول/ما رد ← نعيدها مع الدخول الجاي */
  private async probeAt(): Promise<void> {
    if (this.atOk !== null || this.variant !== 'srt') return;
    try {
      const st = at.srtLockState(await this.at('AT^CELLLOCK?'));
      const o = this.lastAt;
      if (!st && (o?.__timeout || o?.retcode === 103 || o?.__status === 408)) return;
      this.atOk = !!st;
      const msg = st ? `ok rat ${st.rat}` : `لا — retcode ${o?.retcode ?? o?.__status ?? '؟'} · ${String(o?.response ?? '').replace(/\d{5,}/g, '#').replace(/\s+/g, ' ').slice(0, 60)}`;
      diag(`[srt] AT^CELLLOCK? → ${msg}`);
      // نعرف من الرسيفر هل الفيرموير الأصلي يقبلها
      try { void require('../../services/errors').reportStat('srt-at:' + (st ? 'ok' : 'no'), msg, 'زين SRT858M'); } catch {}
      if (!st) { this.cellLockNote = 'نسخة نظام راوترك ما تسمح بتثبيت البرج — جرّب «أفضل تردد»'; return; }
      this.lockCell = t => this.guard('lockCell', () => this.doLock(t));
      this.unlockCell = tech => this.guard('unlockCell', () => this.doUnlock(tech));
      this.getCellLocks = async () => at.srtLockOut(await this.lockState());
      this.getAntennas = async () => at.srtPorts(await this.at('AT^CELLINFO=4'));
    } catch {}
  }
  /** الواجهة المعدّلة: ملفات صحة جاهزة. الأصلية ترد 404/صفحة ← ما نطلبها مرة ثانية */
  private async jsonFile(name: 'status' | 'rf-neighbors'): Promise<any> {
    try {
      const r = await http(`${this.base()}/hololnet_health/${name}.json`, { method: 'GET', headers: { 'Cache-Control': 'no-store' } }, 3000);
      return r.status === 200 ? JSON.parse(await r.text()) : null;
    } catch { return null; }
  }
  private async probeHealth(): Promise<void> {
    if (this.modded !== null || this.variant !== 'srt') return;
    const h = at.srtHealth(await this.jsonFile('status'));
    this.modded = !!h;
    if (!h) return;
    diag(`[srt] واجهة معدّلة: ${h.temps.map(t => `${t.key} ${t.c}`).join(' · ')}`);
    this.getTemps = async () => at.srtHealth(await this.jsonFile('status'))?.temps ?? [];
  }
  // ═══ DNS (dnssetting.js) ═══
  private async probeDns(): Promise<void> {
    if (this.getDns || this.variant !== 'srt') return;
    const d = await this.mg(pg.SRT_DNS_KEYS).catch(() => null);
    if (!d || typeof d.rt_wwan_v4_pri_dns !== 'string') return;
    this.getDns = () => this.readDns();
    this.setDns = c => this.writeDns(c);
  }
  private async readDns(): Promise<DnsConfig> {
    const d = await this.mg(pg.SRT_DNS_KEYS);
    const p = String(d.rt_wwan_v4_pri_dns ?? '').trim(), q = String(d.rt_wwan_v4_sec_dns ?? '').trim();
    return { manual: !!(p || q), ...(p ? { primary: p } : {}), ...(q ? { secondary: q } : {}) };
  }
  private async writeDns(c: DnsConfig): Promise<void> {
    const body = pg.srtDnsBody(c);
    const old = await this.mg(pg.SRT_DNS_KEYS);
    const prev = Object.fromEntries(pg.SRT_DNS_KEYS.map(k => [k, String(old[k] ?? '').trim()]));
    if (pg.SRT_DNS_KEYS.every(k => prev[k] === body[k])) return;
    const same = async (w: Record<string, string>) => { const g = await this.readDns(); return (g.primary ?? '') === w.rt_wwan_v4_pri_dns && (g.secondary ?? '') === w.rt_wwan_v4_sec_dns; };
    const back = async () => { try { await this.act('router_set_dns', prev, 'إرجاع DNS'); await sleep(1500); return await same(prev); } catch { return false; } };
    const tail = (ok: boolean) => (ok ? ' — رجّعنا إعدادك السابق.' : ' — وما قدرنا نرجّع السابق، اضغط «رجوع للتلقائي».');
    await this.act('router_set_dns', body, 'تغيير DNS');
    await sleep(1500);
    if (!await same(body)) throw new Error('الراوتر قبل أمر DNS بس القراءة بعده مختلفة' + tail(await back()));
    if (!c.manual) return;
    // بعض الشركات تمنع DNS خارجي (1.1.1.1 على موبايلي) ← لو النت شغال والأسماء ما تنفتح نرجّع
    const ping = (h: string) => this.routerPing(h).then(r => r.ok, () => null);
    if (await ping('www.google.com') === false && await ping('8.8.8.8') === true && await ping('www.google.com') === false)
      throw new Error('شركتك ما تسمح بهالـ DNS (المواقع ما انفتحت)' + tail(await back()));
  }
  // ═══ نوع NAT + وضع 5G (NET_KEYS) ═══
  private async netLabs(): Promise<LabItem[]> {
    const d = await this.mg(NET_KEYS).catch(() => ({} as Record<string, any>));
    const out: LabItem[] = [];
    if (!SrtDriver.netWrite) {
      const nat = NATS.find(x => x.value === d.rt_nattype_type)?.label, nr = NR_MODES.find(x => x.value === d.mnet_nr5g_config_mode)?.label;
      const rows = [...(nat ? [{ label: 'نوع NAT', value: nat }] : []), ...(nr ? [{ label: 'نظام 5G', value: nr }] : [])];
      return rows.length ? [{ id: 'net', group: 'الشبكة', kind: 'info', title: 'نوع NAT ونظام 5G', desc: 'عرض بس الحين. التغيير من صفحة الراوتر نفسها.', rows }] : [];
    }
    if (d.rt_nattype_switch && NATS.some(x => x.value === d.rt_nattype_type)) out.push({
      id: 'nat', group: 'الألعاب', kind: 'choice', title: 'نوع NAT', cmd: 'router_set_nattype', value: d.rt_nattype_type, options: NATS,
      desc: '«مفتوح» أفضل للألعاب والبلايستيشن. لو شركتك نفسها مقفلة (CGNAT) ما يتغيّر شي في اللعبة.',
      confirm: 'نغيّر نوع NAT؟ الاتصالات المفتوحة (لعبة أو مكالمة) ممكن تنقطع لحظة.',
    });
    const list = String(d.mnet_nr5g_config_mode_list ?? '').split(',').map(x => x.trim()).filter(Boolean);
    const opts = NR_MODES.filter(x => list.includes(x.value));
    if (opts.length > 1 && opts.some(x => x.value === d.mnet_nr5g_config_mode)) out.push({
      id: 'nrmode', group: 'الشبكة', kind: 'choice', title: 'نظام 5G', cmd: 'mnet_set_nr5g_config_mode', value: d.mnet_nr5g_config_mode, options: opts,
      desc: 'خله «تلقائي» إلا لو تبي تجرّب. غير وضع الشبكة في صفحة الترددات، ولو كان هنا مقفول على نوع ممكن 5G ما يطلع.',
      confirm: 'نغيّر نظام 5G؟ النت ينقطع شوي، ولو ما رجع نرجّع إعدادك لحاله.',
    });
    return out;
  }
  private async setNatType(v: string): Promise<string> {
    const d = await this.mg(NET_KEYS);
    if (!NATS.some(x => x.value === v) || !d.rt_nattype_switch) throw noChange('الخيار مو موجود في راوترك — ما غيّرنا شي.');
    if (d.rt_nattype_type !== v) {
      await this.act('router_set_nattype', { rt_nattype_switch: String(d.rt_nattype_switch), rt_nattype_type: v }, 'تغيير نوع NAT');
      await sleep(1500);
      const got = (await this.mg(NET_KEYS)).rt_nattype_type;
      if (got !== v) throw new Error(`router_set_nattype: الراوتر قبل الأمر بس القراءة «${got}»`);
    }
    return 'تم — نوع NAT تغيّر';
  }
  private async online(): Promise<boolean> {
    const d = await this.mg(['dialup_dial_status', 'mnet_sysmode']).catch(() => null);
    return d?.dialup_dial_status === 'connected' && !!srtNetwork(d.mnet_sysmode);
  }
  private async waitOnline(): Promise<boolean> {
    let ok = 0;
    for (let i = 0; i < 30; i++) { await sleep(3000); ok = await this.online() ? ok + 1 : 0; if (ok >= 2) return true; }
    return false;
  }
  private async setNrMode(v: string): Promise<string> {
    const d = await this.mg(NET_KEYS);
    const prev = String(d.mnet_nr5g_config_mode ?? '');
    if (!NR_MODES.some(x => x.value === v) || !String(d.mnet_nr5g_config_mode_list ?? '').split(',').map(x => x.trim()).includes(v) || !prev) throw noChange('الخيار مو موجود في راوترك — ما غيّرنا شي.');
    if (prev === v) return 'هذا وضعك الحين';
    await this.noCall();
    const was = await this.online();
    const send = async (m: string) => {
      await this.act('mnet_set_nr5g_config_mode', { mnet_nr5g_config_mode: m }, 'تغيير نظام 5G');
      await sleep(2000);
      return (await this.mg(NET_KEYS)).mnet_nr5g_config_mode === m;
    };
    let why = '';
    try {
      if (!await send(v)) why = 'الراوتر قبل الأمر بس نظام 5G ما تغيّر';
      else if (was && !await this.waitOnline()) why = 'النت ما رجع على هالنظام';
    } catch (e) { if ((e as any)?.noChange) throw e; why = String((e as any)?.message ?? e); }
    if (!why) return 'تم — نظام 5G تغيّر';
    // الراوتر رفض الأمر والوضع ما تغيّر ← ما فيه شي نرجّعه
    let back = (await this.mg(NET_KEYS).catch(() => ({} as Record<string, any>))).mnet_nr5g_config_mode === prev;
    if (back) throw new Error(why + ' — ما تغيّر شي.');
    for (let i = 0; i < 3 && !back; i++) { back = await send(prev).catch(() => false); if (!back) await sleep(3000); }
    throw new Error(why + (back ? ' — رجّعنا إعدادك السابق.' : ' — وما قدرنا نرجّع السابق، رجّعه من هنا أو أعد تشغيل الراوتر.'));
  }
  // ═══ دمج الشبكتين (wlansettings.js) + حد الاستهلاك وتصفيره (statistics.js) ═══
  private async pageLabs(): Promise<LabItem[]> {
    const d = await this.mg(['wifi_bandsteer_enable_state', ...pg.SRT_LIMIT_KEYS]).catch(() => ({} as Record<string, any>));
    const out: LabItem[] = [], v = (k: string) => String(d[k] ?? '');
    if (/^bandsteer_(en|dis)able$/.test(v('wifi_bandsteer_enable_state'))) out.push({
      id: 'steer', group: 'الواي فاي', kind: 'toggle', title: 'دمج 2.4G و 5G باسم واحد', cmd: 'wifi_set_bandsteer_enable_state', value: pg.srtSteer(d) ? '1' : '0',
      desc: 'شبكة وحدة وجوالك يختار الأسرع. لو شغّلته الشبكتين تاخذ اسم وكلمة 2.4G.', confirm: 'الواي فاي يفصل شوي، وممكن تحتاج تشبك من جديد. كمّل؟',
    });
    if (/^(on|off)$/.test(v('statistics_mgmt_switch')) && /^(MB|GB|TB)$/.test(v('statistics_limit_unit_source'))) out.push({
      id: 'limit', group: 'الباقة', kind: 'form', title: 'حد الاستهلاك في الراوتر', cmd: 'statistics_set_dsflow', btn: 'احفظ',
      desc: v('statistics_mgmt_switch') === 'on' ? 'شغّال الحين في الراوتر.' : 'طافي الحين — الحفظ يشغّله.',
      confirm: 'لو اخترت «يوقف أو يبطّئ النت» ووصلت الحد، النت يتأثر على البيت كله. كمّل؟',
      fields: [
        { key: 'limit', label: 'حجم الباقة', type: 'text', value: v('statistics_limit_source') },
        { key: 'unit', label: 'الوحدة', type: 'choice', value: v('statistics_limit_unit_source'), options: ['MB', 'GB', 'TB'].map(x => ({ value: x, label: x })) },
        { key: 'pct', label: 'نبّهني عند %', type: 'text', value: v('statistics_threshold_percent') || '80', hint: 'من 1 إلى 100' },
        { key: 'notify', label: 'التنبيه', type: 'switch', value: v('statistics_notify_switch') === 'on' ? '1' : '0' },
        { key: 'over', label: 'لو وصلت الحد', type: 'choice', value: v('statistics_overtake_action') === '2' ? '2' : '0', options: [{ value: '0', label: 'كمّل عادي' }, { value: '2', label: 'يوقف أو يبطّئ النت' }] },
        { key: 'reset', label: 'تصفير العداد', type: 'choice', value: v('statistics_auto_clean_switch') !== 'on' ? 'off' : v('statistics_auto_clean_mode') === '1' ? '1' : '3', options: [{ value: 'off', label: 'يدوي' }, { value: '1', label: 'كل يوم' }, { value: '3', label: 'كل شهر' }] },
        { key: 'day', label: 'يوم التصفير', type: 'text', value: v('statistics_auto_clean_day') || '1', hint: 'من 1 إلى 28' },
      ],
    });
    if (/^(on|off)$/.test(v('statistics_mgmt_switch'))) out.push({
      id: 'usage-reset', group: 'الباقة', kind: 'action', title: 'صفّر عدّاد الاستهلاك', cmd: 'statistics_clear_dsflow', confirm: 'نمسح كل استهلاك الراوتر المسجّل؟ ما يرجع بعدها.',
    });
    return out;
  }
  private async setSteer(on: boolean): Promise<string> {
    const want = on ? 'bandsteer_enable' : 'bandsteer_disable';
    // الواي فاي يفصل وقت الأمر فالرد ممكن ما يوصل ← الحكم للقراءة بعده
    const r = await this.write('/action/wifi_set_bandsteer_enable_state', JSON.stringify({ wifi_bandsteer_enable_state: want })).catch(() => null);
    if (r?.retcode !== undefined && r.retcode !== 0) throw new Error(`الراوتر رفض دمج الشبكتين (${r.retcode})`);
    for (let i = 0; i < 8; i++) {
      await sleep(3000);
      const got = (await this.mg(['wifi_bandsteer_enable_state']).catch(() => null))?.wifi_bandsteer_enable_state;
      if (got === want) return on ? 'تم التشغيل' : 'تم الإطفاء';
    }
    throw new Error('ما تأكدنا من الراوتر — ارجع اشبك الواي فاي وافتح الصفحة من جديد.');
  }
  private async setLimit(value?: string): Promise<string> {
    let f: Record<string, string>;
    try { f = JSON.parse(String(value)); } catch { throw noChange('البيانات ناقصة — ما غيّرنا شي.'); }
    const d = await this.mg(pg.SRT_LIMIT_KEYS);
    const b = pg.srtLimitBody({ ...f, mode: String(d.statistics_auto_clean_mode ?? '') });
    await this.act('statistics_set_dsflow', b, 'حد الاستهلاك');
    await sleep(1500);
    const g = await this.mg(pg.SRT_LIMIT_KEYS);
    if (String(g.statistics_limit_source) !== String(b.statistics_data_limit) || g.statistics_limit_unit_source !== b.statistics_data_limit_unit || String(g.statistics_overtake_action) !== b.statistics_overtake_action)
      throw new Error('statistics_set_dsflow: الراوتر قبل الأمر بس القراءة بعده مختلفة');
    return 'تم — انحفظ حد الاستهلاك';
  }
  /** سقف الشركة + هل البرج يعطي 5G — للمودم اللي يقبل الأوامر بس */
  private async capLab(): Promise<LabItem | null> {
    if (!this.atOk) return null;
    const a = at.srtAmbr(await this.at('AT^DSAMBR=1')), e = at.srtEndc(await this.at('AT^LENDC?'));
    const rows = [
      ...(a ? [{ label: 'أقصى تحميل من الشركة', value: at.srtRate(a.dl) }, { label: 'أقصى رفع من الشركة', value: at.srtRate(a.ul) }] : []),
      ...(e ? [{ label: 'البرج يسمح بـ 5G مع 4G', value: e.allowed ? 'نعم' : 'لا' }, { label: '5G شابك الحين', value: e.active ? 'نعم' : 'لا' }] : []),
    ];
    return rows.length ? { id: 'cap', group: 'الشبكة', kind: 'info', title: 'حد السرعة و5G من الشركة', desc: 'لو سرعتك قريبة من الحد فالسبب الباقة مو البرج.', rows } : null;
  }
  async getMods(): Promise<ModInfo | null> { return this.modded ? srtMod(!!this.atOk) : null; }
  private async healthLab(): Promise<LabItem | null> {
    const h = this.modded ? at.srtHealth(await this.jsonFile('status')) : null;
    let cpu = h?.cpu, used = h?.ramUsedMb, total = h?.ramTotalMb;
    if (!h) { // deviceinfo.js getDeviceStatus
      const o = await this.call('/action/get_device_state', null, true, 5000).catch(() => null);
      if (o?.retcode !== 0) return null;
      const n = (v: unknown) => (v !== '' && v != null && Number(v) >= 0 ? Number(v) : undefined);
      cpu = n(o.cpuusage);
      const u = n(o.usageram), t = n(o.totalram);
      if (u !== undefined && t) { used = Math.round(u / 1048576); total = Math.round(t / 1048576); }
    }
    const rows = [
      ...(cpu !== undefined ? [{ label: 'المعالج', value: `${Math.round(cpu)}%` }] : []),
      ...(used !== undefined && total ? [{ label: 'الذاكرة', value: `${used} / ${total} MB` }] : []),
      ...(h?.temps ?? []).map(t => ({ label: t.label, value: `${t.c}°C` })),
      ...(h?.ports ?? []).map(p => ({ label: p.name, value: p.up ? `${p.mbps ?? '؟'} Mb/s` : 'غير موصول' })),
    ];
    return rows.length ? { id: 'health', group: 'الجهاز', kind: 'info', title: 'صحة الجهاز', rows } : null;
  }
  private async lockState(): Promise<at.SrtCellLock | null> {
    const st = at.srtLockState(await this.at('AT^CELLLOCK?'));
    if (st?.rat !== 3) return st;
    return at.srtLteLockInfo((await this.mg(['mnet_cell_lock_info']).catch(() => ({} as Record<string, any>))).mnet_cell_lock_info) ?? st;
  }
  private actCache: { t: number; l: at.SrtAtCell[] } | null = null;
  private async active(): Promise<at.SrtAtCell[]> {
    if (this.actCache && Date.now() - this.actCache.t < 5000) return this.actCache.l;
    const l = at.srtActive(await this.at('at+cellinfo=3'));
    this.actCache = { t: Date.now(), l };
    return l;
  }
  private psCache: { t: number; v: ReturnType<typeof at.srtPscell> } | null = null;
  private async pscell() {
    if (!this.psCache || Date.now() - this.psCache.t > 20_000) this.psCache = { t: Date.now(), v: at.srtPscell(await this.at('AT+SGCELLINFOEX?')) };
    return this.psCache.v;
  }
  /** الأبراج: اللي متصل عليها من صفحته + الثانوية والمجاورة من المودم (لو يرد) */
  async getCells(): Promise<CellTower[]> {
    const s = await this.getSignal();
    const b = (x?: string) => Number(String(x ?? '').replace(/\D/g, '')) || undefined;
    const out: CellTower[] = [];
    if (s.pci) out.push({ kind: 'serving', tech: 'LTE', arfcn: s.earfcn, band: b(s.band), pci: s.pci, cellId: s.cellId, rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr, rssi: s.rssi });
    if (s.nrPci) out.push({ kind: 'serving', tech: 'NR', arfcn: s.nrArfcn, band: b(s.nrBand), pci: s.nrPci, rsrp: s.nrRsrp, rsrq: s.nrRsrq, sinr: s.nrSinr });
    if (!this.atOk) return out;
    const has = (t: string, ch?: number, pci?: number) => out.some(c => c.tech === t && c.pci === String(pci) && (!c.arfcn || c.arfcn === String(ch)));
    const act = await this.active();
    for (const c of act) {
      if (c.pci === undefined || c.channel === undefined || has(c.tech, c.channel, c.pci)) continue;
      out.push({ kind: 'secondary', tech: c.tech, arfcn: String(c.channel), band: c.band, pci: String(c.pci), rsrp: c.rsrp, rsrq: c.rsrq, sinr: c.sinr, rssi: c.rssi });
    }
    const near = at.srtNeighbors(await this.at('at+cellinfo=2'));
    if (this.modded) near.push(...at.srtNasNeighbors(await this.jsonFile('rf-neighbors'), Date.now()));
    // المودم ما أعطى مجاورات 4G ← نسأله بالأمر الثاني (ولو رفضه ما نعيده)
    if (this.qcOk && !near.some(c => c.tech === 'LTE')) {
      const r = await this.at('AT$QCRSRP?');
      if (r) near.push(...at.srtQcCells(r, await this.at('AT$QCRSRQ?')));
      else if (!this.atBusy()) this.qcOk = false;
    }
    for (const c of near) {
      if (c.pci === undefined || c.channel === undefined || has(c.tech, c.channel, c.pci)) continue;
      out.push({ kind: 'neighbor', tech: c.tech, arfcn: String(c.channel), band: act.find(a => a.tech === c.tech && a.channel === c.channel)?.band ?? bandOfArfcn(c.tech, c.channel), pci: String(c.pci), rsrp: c.rsrp, rsrq: c.rsrq, rssi: c.rssi });
    }
    return out;
  }

  /** checkCallStatus: ما نلمس المودم وقت المكالمة */
  private async noCall(): Promise<void> {
    const st = String((await this.mg(['voice_callstate']).catch(() => ({} as Record<string, any>))).voice_callstate ?? '');
    if (st && st !== 'end') throw noChange('فيه مكالمة شغّالة على الراوتر — خلّصها وجرّب. ما غيّرنا شي.');
  }
  private async sendNr(t: at.SrtCellLock): Promise<boolean> { await sleep(500); return !!(await this.at(at.srtNrLockCmd(t))); }
  /** mnet_set_celllock_switch ثم إعادة تشغيل المودم (CFUN 0/1) — sendPccPayload في rf-cells.js */
  private async sendAction(t: at.SrtCellLock | { rat: 13 | 14 }): Promise<void> {
    const r = await this.write('/action/mnet_set_celllock_switch', JSON.stringify(at.srtLockBody(t)));
    diag(`[srt] celllock rat ${t.rat} → retcode ${r?.retcode ?? r?.__status ?? '؟'}`);
    if (r?.retcode !== 0) throw noChange(`الراوتر رفض أمر الخلية (${r?.retcode ?? r?.__status ?? 'رد غير متوقع'}) — ما تغيّر شي.${this.kickHint()}`);
    await this.at('AT+CFUN=0');
    await sleep(2000);
    // أهم شي المودم يرجع يشتغل
    let on = false;
    for (let i = 0; i < 4 && !on; i++) { on = !!(await this.at('AT+CFUN=1')); if (!on) await sleep(2000); }
    if (!on) throw new Error('المودم ما رجع يشتغل بعد أمر الخلية — أعد تشغيل الراوتر.');
    await sleep(4000);
  }
  private async doLock(t: CellLockTarget): Promise<void> {
    await this.ensure('lockCell');
    const sys = String((await this.read()).mnet_sysmode ?? '').toLowerCase();
    const nr = t.tech === 'NR';
    if (nr ? sys !== 'nsa' && sys !== 'nr5g' : sys !== 'nsa' && sys !== 'lte') throw noChange(nr ? 'راوترك مو متصل على 5G الحين — ما غيّرنا شي.' : 'راوترك مو متصل على 4G الحين — ما غيّرنا شي.');
    const serving = nr && sys === 'nsa' ? at.srtServingNr(await this.at('AT+CELLINFO=1')) : null;
    const same = serving && String(serving.channel) === t.arfcn && String(serving.pci) === t.pci ? serving : null;
    const want = nr ? same ?? at.srtNrTarget(t.arfcn, t.pci, srtScsOf(t.band), t.band) : at.srtLteTarget(t.arfcn, t.pci);
    if (!want) throw noChange('رقم القناة أو البرج ناقص — حدّث القائمة وجرّب. ما غيّرنا شي.');
    if (nr && sys === 'nsa' && !serving) throw noChange('ما فيه خلية 5G شغّالة الحين — حدّث وجرّب مرة ثانية. ما غيّرنا شي.');
    const prev = await this.lockState();
    if (!prev) throw noChange('ما قدرنا نقرأ حالة التثبيت من المودم — ما غيّرنا شي.');
    if (at.srtSameLock(prev, want)) return;
    if (prev.rat && prev.rat !== want.rat) throw noChange(`عندك تثبيت على خلية ${prev.rat === 4 ? '5G' : '4G'} — فكّه أول وبعدها ثبّت هذي. ما غيّرنا شي.`);
    if (prev.rat === 3 && prev.pci === undefined) throw noChange('عندك تثبيت قديم على خلية 4G ما قدرنا نقرأ رقمها — فكّه أول. ما غيّرنا شي.');
    await this.noCall();
    this.actCache = this.psCache = null;
    const at5 = nr && sys === 'nsa';
    let seen = false;
    try {
      if (at5) await this.sendNr(want); else await this.sendAction(want);
      // نفس فحص الصفحة: القفل مسجّل + الخلية نفسها هي المتصلة
      for (let i = 0; i < 9; i++) {
        await sleep(i ? 2250 : 750);
        const st = await this.lockState();
        if (!(at.srtSameLock(st, want) || (want.rat === 3 && st?.rat === 3 && st.pci === undefined))) continue;
        seen = true;
        if (at5) { if (at.srtSameLock(at.srtServingNr(await this.at('AT+CELLINFO=1')), want)) return; continue; }
        const s = await this.getSignal().catch(() => null);
        if ((nr ? s?.nrPci : s?.pci) === String(want.pci)) return;
      }
    } catch (e) { if ((e as any)?.noChange) throw e; }
    const back = await this.restoreCell(prev);
    throw new Error((seen ? 'الراوتر سجّل التثبيت بس ما اتصل على هالخلية' : 'المودم ما أكّد التثبيت') + (back ? ' — رجّعنا إعدادك السابق.' : ' — وما قدرنا نتأكد من رجوع إعدادك، افتح «الأبراج» وفك التثبيت.'));
  }
  private async restoreCell(prev: at.SrtCellLock): Promise<boolean> {
    for (let i = 0; i < 3; i++) {
      try {
        const cur = await this.lockState();
        if (at.srtSameLock(cur, prev)) return true;
        if (prev.rat === 4 || (prev.rat === 0 && cur?.rat === 4)) await this.sendNr(prev);
        else if (prev.rat === 3) await this.sendAction(prev);
        else if (cur?.rat === 3) await this.sendAction({ rat: 13 });
        await sleep(1000);
      } catch {}
    }
    return at.srtSameLock(await this.lockState().catch(() => null), prev);
  }
  private async doUnlock(tech?: 'LTE' | 'NR'): Promise<void> {
    await this.ensure('unlockCell');
    const st = await this.lockState();
    if (!st) throw noChange('ما قدرنا نقرأ حالة التثبيت من المودم — ما غيّرنا شي.');
    if (!st.rat || (tech && st.rat !== (tech === 'NR' ? 4 : 3))) return;
    await this.noCall();
    this.actCache = this.psCache = null;
    const off = async () => (await this.lockState())?.rat === 0;
    if (st.rat === 4) {
      await this.sendNr({ rat: 0 });
      for (let i = 0; i < 5; i++) { await sleep(i ? 2250 : 750); if (await off()) return; }
      await this.sendAction({ rat: 14 });
    } else if (st.rat === 3) await this.sendAction({ rat: 13 });
    else throw noChange('فيه تثبيت من نوع ثاني (3G) — فكّه من صفحة الراوتر. ما غيّرنا شي.');
    for (let i = 0; i < 5; i++) { if (await off()) return; await sleep(2000); }
    throw new Error('أرسلنا فك التثبيت بس المودم ما أكّده — أعد تشغيل الراوتر وشيك «الأبراج».');
  }
  async setUrlBlocks(list: { url: string; macs: string[] }[]): Promise<void> { await urlf.srtUrlSet(this.urlIo(), list); }
  async enableUrlFilter(): Promise<void> { await urlf.srtUrlOn(this.urlIo()); }

  /** إعادة التشغيل — نفس dhcp.js/systemsettings: POST /action/reboot */
  async reboot(): Promise<void> {
    try { await this.call('/action/reboot', null, true, 8000); } catch (e) {
      if (!/abort|timeout|network|تعذر|ما رد/i.test(String((e as any)?.message ?? e))) throw e;
    }
  }

  // ═══ مزايا تجريبية (من صفحاته: celllock · gameacceleration · mobileconnection) ═══
  async getLabs(): Promise<LabItem[]> {
    const d = await this.mg(['mnet_celllock_switch', 'rt_game_accele_switch', 'dialup_roamswitch']).catch(() => ({} as Record<string, any>));
    const items: LabItem[] = [];
    if (d.mnet_celllock_switch !== undefined) items.push({
      id: 'celllock', group: 'الخلية', kind: 'toggle', title: 'ثبّت على الخلية الحالية', cmd: 'mnet_set_cell_lock_switch',
      desc: 'من صفحة الراوتر المخفية (Cell Lock) — يمسك الخلية اللي متصل عليها الحين. لو ضعف النت طفّها.',
      value: d.mnet_celllock_switch === 'on' ? '1' : '0',
    });
    if (d.rt_game_accele_switch !== undefined) items.push({
      id: 'game', group: 'الألعاب', kind: 'toggle', title: 'تسريع الألعاب (من الراوتر)', cmd: 'game_accele_switch',
      value: srtGame(d.rt_game_accele_switch) === 'true' ? '1' : '0',
    });
    if (d.dialup_roamswitch !== undefined) items.push({
      id: 'roam', group: 'الشريحة', kind: 'toggle', title: 'التجوال', cmd: 'dialup_set_roamswitch',
      desc: 'شغّله بس لو شريحتك من خارج البلد — التجوال ممكن يكلّف.', value: d.dialup_roamswitch === 'on' ? '1' : '0',
    });
    items.push(...await this.netLabs());
    items.push(...await this.pageLabs());
    const cap = await this.capLab().catch(() => null);
    if (cap) items.push(cap);
    const h = await this.healthLab().catch(() => null);
    if (h) items.push(h);
    return items;
  }
  async runLab(id: string, value?: string): Promise<string> {
    if ((id === 'nat' || id === 'nrmode') && !SrtDriver.netWrite) throw noChange('ميزة مو معروفة');
    if (id === 'steer') return this.setSteer(value === '1');
    if (id === 'limit') return this.setLimit(value);
    if (id === 'usage-reset') { await this.act('statistics_clear_dsflow', {}, 'تصفير العداد'); return 'تم — تصفّر عداد الراوتر'; }
    if (id === 'nat') return this.setNatType(String(value ?? ''));
    if (id === 'nrmode') return this.setNrMode(String(value ?? ''));
    const on = value === '1';
    const job = id === 'celllock' ? { path: '/action/mnet_set_cell_lock_switch', key: 'mnet_celllock_switch', val: on ? 'on' : 'off' }
      : id === 'game' ? { path: '/action/game_accele_switch', key: 'rt_game_accele_switch', val: on ? 'true' : 'false' }
      : id === 'roam' ? { path: '/action/dialup_set_roamswitch', key: 'dialup_roamswitch', val: on ? 'on' : 'off' }
      : null;
    if (!job) throw noChange('ميزة مو معروفة');
    const r = await this.write(job.path, JSON.stringify({ [job.key]: job.val }), 12000);
    if (r?.retcode !== 0) throw new Error(`${job.path.split('/').pop()}: الراوتر رفض (${r?.retcode ?? r?.__status ?? 'رد غير متوقع'})`);
    await sleep(1500);
    const got = String((await this.mg([job.key]))[job.key] ?? '');
    if ((id === 'game' ? srtGame(got) : got) !== job.val) throw new Error(`${job.path.split('/').pop()}: الراوتر قبل الأمر بس القراءة «${got}»`);
    return on ? 'تم التشغيل' : 'تم الإطفاء';
  }
}
