/**
 * زين 5G Indoor CPE SRT858M (WiFi 7) — واجهة «5G Device» (goform/action + JSON، تشفير MG اختياري).
 * الأرقام (٢٨ نوفمبر): RSRP/RSRQ/SINR/RSSI والتردد والبرج و5G في NSA — بتحويل صفحة rfparamters.js نفسها.
 * المرحلة ١ (١٧ نوفمبر ٢٠٢٦، من ملفات «مو مدعوم؟» لعدة أعضاء): التعرّف + الدخول + الحالة (الشركة · الشبكة 4G/5G ·
 * أعمدة الإشارة · الشريحة · الاتصال) + كرت FULL — بدون أي أمر كتابة. الأرقام (RSRP/SINR) والترددات/البرج
 * (صفحاته فيها bandlock · celllock · rfparamters) بعد ما نشوف صفحاتها من FULL.
 * الدخول: admin + الكلمة اللي على الملصق (admin@5GCPE غالباً) — الراوتر يقفل بعد ٥ محاولات غلط.
 */
import { RouterDriver, RouterExtras, Capability, ConnectedDevice, DeviceDetails, NetworkInfo, Signal, WifiRadio, BandConfig, Carrier, ActiveLock, LabItem, LockSnapshot } from '../types';
import { noChange } from '../noChange';
import * as urlf from '../urlFilter';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { srtVariant, srtLoginBody, srtEncryptOn, parseMgKey, mgEncode, mgDecode, srtNetwork, MgKey, srtSignal, SRT_RF_KEYS, SrtWifi, srtWifiTotal, srtWifiKeys, srtWifiRadios, srtWifiSetBody, srtWan, srtHosts, srtBands, srtNums, srtBandBody, srtModes, srtCarriers, SrtBands } from './parse';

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
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class SrtDriver implements RouterDriver {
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
      note: 'من صفحة الراوتر نفسها: الإشارة 4G و5G والدمج · تثبيت ترددات 4G و5G · وضع الشبكة · آي بي جديد · الأجهزة · إعادة التشغيل · مزايا تجريبية (تثبيت الخلية الحالية، تسريع الألعاب). كل أمر نتأكد منه بالقراءة بعده.',
    };
  }

  private async loggedIn(): Promise<boolean> {
    const o = await this.call('/goform/get_login_info', null, true, 6000);
    return o?.retcode === 0 && Number(o?.loginStatus) === 1;
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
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
      await this.login(this.host, this.creds.user, this.creds.password);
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
    // ردود القراءة الخام (الترددات/الوضع/الدمج) — نتأكد من صيغة التوكنات عند العضو
    const v = path.match(/^\/_bandly\/srt\/(\w+)\.json$/);
    if (v) {
      try {
        const data = v[1] === 'ca' ? await this.call('/action/mnet_get_ca_list', null, true)
          : v[1] === 'bandlock' ? await this.call('/action/get_mgdb_params', JSON.stringify({ keys: [...BAND_KEYS, 'mnet_celllock_switch', 'rt_game_accele_switch', 'dialup_dataswitch'] }), false)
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
      'dnssetting', 'macfilter', 'wlanmacfilter', 'ipfilter', 'urlfilter', 'parentalcontrol', 'macreservation', 'guestwifi', 'portforwarding', 'dmzsettings', 'mtu'];
    const out = ['/config/global/config.xml', '/html/settings.html', '/html/leftmenu.html', '/html/home.html', '/html/quickguide.html'];
    for (const id of ids) out.push(`/html/${id}.html`, `/js/${id}.js`);
    out.push('/_bandly/srt/bandlock.json', '/_bandly/srt/ca.json');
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
    const sim = String(d.mnet_sim_status ?? '');
    return {
      model: this.variant === 'soyea' ? 'SOYEAlink' : 'SRT858M', software: 'srt-pages-2',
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
  private async checkDrift(b: SrtBands): Promise<void> {
    if (this.driftChecked) return;
    try {
      const AS = require('@react-native-async-storage/async-storage').default;
      const raw = await AS.getItem(LAST_SET_KEY(this.base()));
      if (!raw) return;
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
    try { void require('../../services/errors').reportError('srt-band:' + fn, msg, { driverName: 'زين SRT858M' }); } catch {}
  }
  private async guard<T>(fn: string, job: () => Promise<T>): Promise<T> {
    try { return await job(); } catch (e) { this.report(fn, e); throw e; }
  }

  async getBandConfig(): Promise<BandConfig> { return this.guard('getBandConfig', () => this._getBandConfig()); }
  private async _getBandConfig(): Promise<BandConfig> {
    const { b, d } = await this.bands();
    const modes = srtModes(d.mnet_acqorder_list);
    const cur = String(d.mnet_acqorder ?? '').toLowerCase();
    return {
      supported: srtNums(b.lte), locked: srtNums(b.lock4),
      nrSupported: srtNums(b.nr), nrLocked: srtNums(b.lock5), nrPreferred: srtNums(b.nr),
      nrLockable: b.show5 ? undefined : (b.show4 ? false : undefined),
      mode: modes.find(m => m.value === cur)?.code ?? cur, modes: modes.map(m => ({ value: m.code, label: m.label })),
    };
  }

  /** savebandData: POST /action/mnet_set_band_lock_switch ← نقرأ بعده ونقارن */
  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> { return this.guard('setBand', () => this._setBand(bands, nrBands)); }
  private async _setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    await this.ensure('setBand');
    const { b } = await this.bands();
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
    const summary = `4G: ${data.lte.map(x => 'B' + x).join('+') || 'تلقائي'} · 5G: ${data.nr.map(x => 'n' + x).join('+') || 'تلقائي'} · ${data.mode}`;
    return { driver: this.id, at: Date.now(), summary, data };
  }
  async restoreLockState(snap: LockSnapshot): Promise<void> { return this.guard('restoreLockState', () => this._restoreLockState(snap)); }
  private async _restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    const x = snap.data as { lte: number[]; nr: number[]; mode: string };
    const miss: string[] = [];
    const { d } = await this.bands().catch(() => ({ d: {} as Record<string, any> }));
    const m = srtModes(d.mnet_acqorder_list).find(o => o.value === x.mode);
    if (m) { try { await this.setNetworkMode(m.code); } catch { miss.push('وضع الشبكة'); } }
    try { await this.setBand(x.lte, x.nr); } catch { miss.push('الترددات'); }
    if (miss.length) throw new Error('mismatch: ' + miss.join('، '));
  }

  /** الدمج — نفس mnet_get_ca_list في rfparamters.js */
  async getCarriers(): Promise<Carrier[]> {
    const d = await this.read();
    const rf = await this.call('/action/get_mgdb_params', JSON.stringify({ keys: SRT_RF_KEYS }), false);
    const ca = await this.call('/action/mnet_get_ca_list', null, true).catch(() => null);
    if (!this.caLogged) { this.caLogged = true; diag(`[srt] ca_list: ${JSON.stringify(ca?.data ?? ca ?? null).slice(0, 200)}`); }
    return srtCarriers(rf?.data ?? {}, d.mnet_sysmode, ca?.data?.mnet_ca_list);
  }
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
  async getExtras(): Promise<RouterExtras> { return urlf.srtUrlRead(this.urlIo()); }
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
      value: String(d.rt_game_accele_switch) === 'true' ? '1' : '0',
    });
    if (d.dialup_roamswitch !== undefined) items.push({
      id: 'roam', group: 'الشريحة', kind: 'toggle', title: 'التجوال', cmd: 'dialup_set_roamswitch',
      desc: 'شغّله بس لو شريحتك من خارج البلد — التجوال ممكن يكلّف.', value: d.dialup_roamswitch === 'on' ? '1' : '0',
    });
    return items;
  }
  async runLab(id: string, value?: string): Promise<string> {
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
    if (got !== job.val) throw new Error(`${job.path.split('/').pop()}: الراوتر قبل الأمر بس القراءة «${got}»`);
    return on ? 'تم التشغيل' : 'تم الإطفاء';
  }
}
