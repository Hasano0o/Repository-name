/**
 * زين 5G Indoor CPE SRT858M (WiFi 7) — واجهة «5G Device» (goform/action + JSON، تشفير MG اختياري).
 * الأرقام (٢٨ نوفمبر): RSRP/RSRQ/SINR/RSSI والتردد والبرج و5G في NSA — بتحويل صفحة rfparamters.js نفسها.
 * المرحلة ١ (١٧ نوفمبر ٢٠٢٦، من ملفات «مو مدعوم؟» لعدة أعضاء): التعرّف + الدخول + الحالة (الشركة · الشبكة 4G/5G ·
 * أعمدة الإشارة · الشريحة · الاتصال) + كرت FULL — بدون أي أمر كتابة. الأرقام (RSRP/SINR) والترددات/البرج
 * (صفحاته فيها bandlock · celllock · rfparamters) بعد ما نشوف صفحاتها من FULL.
 * الدخول: admin + الكلمة اللي على الملصق (admin@5GCPE غالباً) — الراوتر يقفل بعد ٥ محاولات غلط.
 */
import { RouterDriver, Capability, ConnectedDevice, DeviceDetails, NetworkInfo, Signal, WifiRadio } from '../types';
import { noChange } from '../noChange';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { srtVariant, srtLoginBody, srtEncryptOn, parseMgKey, mgEncode, mgDecode, srtNetwork, MgKey, srtSignal, SRT_RF_KEYS, SrtWifi, srtWifiTotal, srtWifiKeys, srtWifiRadios, srtWifiSetBody, srtWan, srtHosts } from './parse';

/** صفحات تغيّر شي — الجامع ما يفتحها */
const SRT_DANGER = /reboot|reset|restore|upgrade|logout|backup|factory/i;
const READ_KEYS = ['mnet_sig_level', 'mnet_sysmode', 'mnet_operator_name', 'mnet_sim_status', 'dialup_dial_status', 'mnet_roam_status', 'rt_internet_mode'];
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class SrtDriver implements RouterDriver {
  readonly id = 'srt';
  name = 'زين SRT858M';
  readonly capabilities: Capability[] = [];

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
      note: 'الدعم للحين: الدخول والشركة وأرقام الإشارة (4G و5G) والتردد والبرج — قراءة بس. تثبيت الترددات والبرج بعد ما نتأكد من القراءة عند الأعضاء.',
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

  /** الأرقام من نفس طلب صفحة rfparamters.js (قراءة بس) — يرجع الحالة بس لو الطلب ما رد */
  async getSignal(): Promise<Signal> {
    const d = await this.read();
    const rf = await this.call('/action/get_mgdb_params', JSON.stringify({ keys: SRT_RF_KEYS }), false).catch(() => null);
    if (!(rf?.retcode === 0 && rf?.data)) return { network: srtNetwork(d.mnet_sysmode) };
    if (!this.rfLogged) { this.rfLogged = true; diag(`[srt] rf: ${SRT_RF_KEYS.map(k => `${k}=${String(rf.data[k] ?? '').slice(0, 12)}`).join(' · ')}`); }
    return srtSignal(rf.data, d.mnet_sysmode);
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
    const res = await this.call('/action/wifi_set_advanced_params', JSON.stringify(srtWifiSetBody(r, channel)), true, 20000).catch(() => null);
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
      'dhcp', 'diagnosis', 'systemsettings', 'gameacceleration', 'mesh', 'wanping', 'atswitch', 'logqxdm', 'modemlog'];
    const out = ['/config/global/config.xml', '/html/settings.html', '/html/leftmenu.html', '/html/home.html', '/html/quickguide.html'];
    for (const id of ids) out.push(`/html/${id}.html`, `/js/${id}.js`);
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
      model: this.variant === 'soyea' ? 'SOYEAlink' : 'SRT858M', software: 'srt-pages-1',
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
    const set = (v: 'on' | 'off') => this.call('/action/dialup_set_dataswitch', JSON.stringify({ dialup_dataswitch: v }), true, 12000);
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
}
