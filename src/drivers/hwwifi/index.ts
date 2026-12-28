/**
 * راوترات الواي فاي من هواوي (WiFi BE3 «WUKUN-BE32» · AX · WS…) — من ملفات «مو مدعوم؟» (٤ ديسمبر ٢٠٢٦).
 * ما فيها شريحة ولا فايبر ← صفحة الراوتر تطلع بشكل «راوتر واي فاي» (FiberHero wifiOnly) بدون إشارة.
 * المرحلة ١: التعرّف + الدخول (SCRAM مثل صفحته) + معلومات الجهاز + الأجهزة المتصلة + كرت FULL — بدون أي أمر تغيير.
 * لسا ما انجرّب ميداني.
 */
import { DeviceUsageReport, RouterDriver, Capability, DeviceDetails, ConnectedDevice, Uplink } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import * as Crypto from 'expo-crypto';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import { cookieFrom } from '../hgont/parse';
import type { ModelProfile } from '../models';
import { Csrf, LoginReply, loginReply, isHwWifiPage, csrfFromPage, pageUsesScram, modelFromPage, parseJson, scramProof, deviceInfoOf, hostsOf, hostUsageOf, uplinkOf } from './parse';

const PAGE = '/html/index.html';

export class HuaweiWifiDriver implements RouterDriver {
  // بدون «huawei» في المعرّف: قواعد الشريحة (كرت FULL وغيره) تعامل أي «huawei» كراوتر شريحة
  readonly id = 'hwwifi';
  name = 'هواوي واي فاي';
  readonly capabilities: Capability[] = ['devices'];

  private host = '';
  private model = '';
  private csrf: Csrf | null = null;
  private cookie = '';
  private creds: { user: string; password: string } | null = null;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private async req(path: string, init: RequestInit = {}, timeout = 8000) {
    const headers = { ...(init.headers as Record<string, string> | undefined), ...(this.cookie ? { Cookie: this.cookie } : {}) };
    const r = await http(this.base() + path, { ...init, headers, credentials: 'omit' } as RequestInit, timeout);
    let sc = '';
    try { sc = r.headers?.get?.('set-cookie') || ''; } catch {}
    const c = sc ? cookieFrom(sc) : '';
    if (c) this.cookie = mergeCookie(this.cookie, c);
    return { status: r.status, text: await r.text() };
  }
  authHeaders(): Record<string, string> { return this.cookie ? { Cookie: this.cookie } : {}; }

  private setModel(m: string) {
    this.model = m;
    this.name = /huawei/i.test(m) ? m : `هواوي واي فاي ${m}`;
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const r = await this.req(PAGE, { method: 'GET' }, 4000);
      if (r.status >= 400 || !isHwWifiPage(r.text)) return false;
      const m = modelFromPage(r.text);
      if (m) this.setModel(m);
      return true;
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    const key = this.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'hwwifi' + (key ? '-' + key : ''), label: this.name, brand: 'huawei', tech: '4G',
      writeUnverified: true,
      note: 'راوتر واي فاي من هواوي — ما فيه شريحة ولا فايبر، فما فيه إشارة ولا ترددات نقرأها. المتاح: معلومات الجهاز والأجهزة المتصلة.',
    };
  }

  /** POST JSON مثل commonPost في main.js — ونحدّث csrf من الرد */
  private async post(name: string, data: Record<string, unknown>): Promise<any> {
    if (!this.csrf) throw new Error('ما لقينا رمز الحماية في صفحة الراوتر');
    const body = JSON.stringify({ csrf: this.csrf, data });
    const r = await this.req('/api/' + name, {
      method: 'POST', body,
      headers: { 'Content-Type': 'application/json;charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: this.base() + PAGE },
    }, 10000);
    const j = parseJson(r.text);
    if (j?.csrf_param && j?.csrf_token) this.csrf = { csrf_param: j.csrf_param, csrf_token: j.csrf_token };
    if (!j) throw new Error(`رد غير مفهوم من الراوتر (${name} ${r.status})`);
    return j;
  }
  private async getJson(name: string): Promise<any> {
    const r = await this.req('/api/' + name, { method: 'GET', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    return parseJson(r.text);
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    this.cookie = '';
    this.csrf = null;
    const user = (username || '').trim() || 'admin';
    const fp = bytesToHex(sha256(utf8ToBytes(`hwwifi:${user}:${password}`)));
    // «hwwifi2»: العلامات القديمة انحفظت أحياناً بدون ما تكون الكلمة غلط (٢٨ ديسمبر) — نتركها ونبدأ من جديد
    const key = 'hwwifi2:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور رفضها الراوتر قبل. افتح «تعديل الراوتر» واكتبها من جديد — وقفنا المحاولات عشان ما ينقفل.');
    }
    if (!password) throw new Error('اكتب كلمة مرور صفحة الراوتر (اللي حطيتها أول ما ركّبته — مو كلمة الواي فاي إلا لو اخترت نفسها).');
    const page = (await this.req(PAGE, { method: 'GET' }, 10000)).text;
    if (!isHwWifiPage(page)) throw new Error('صفحة الراوتر ما ردت مثل المتوقع — تأكد إنك على واي فاي الراوتر وجرّب مرة ثانية.');
    const m = modelFromPage(page); if (m && !this.model) this.setModel(m);
    if (!pageUsesScram(page)) {
      diag('[hwwifi] g_userScram=0 — طريقة الدخول القديمة ما ندعمها للحين');
      throw new Error('صفحة راوترك تدخل بطريقة ما دعمناها للحين — أرسل ملفات راوترك من «مو مدعوم؟» عشان نضيفها.');
    }
    this.csrf = csrfFromPage(page);
    if (!this.csrf) throw new Error('ما لقينا رمز الحماية في صفحة الراوتر — جرّب مرة ثانية.');

    let r = await this.scramOnce(user, password);
    // err/errcode = 1 بدون سبب ← رمز الحماية قديم، مو كلمة غلط: الصفحة نفسها تحدّث الرمز وتعيد (index.html AX6/WS8700)
    if (r.kind === 'csrf') {
      diag('[hwwifi] رمز الحماية قديم — نعيد مرة وحدة');
      r = await this.scramOnce(user, password);
    }
    if (r.kind === 'locked') throw new Error(`الراوتر قافل الدخول بعد محاولات غلط — انتظر ${r.minutes} دقيقة وجرّب.`);
    if (r.kind === 'busy') throw new Error('الراوتر وصل الحد الأقصى من الأجهزة الداخلة على صفحته — سكّر صفحة الراوتر وتطبيق هواوي في الأجهزة الثانية، وجرّب بعد دقايق.');
    if (r.kind === 'password') {
      await markBadPassword(key, fp).catch(() => {});
      throw new Error(`الراوتر رفض كلمة المرور${r.left !== undefined ? ` — باقي ${r.left} محاولة قبل ما ينقفل` : ''}. هي كلمة صفحة الراوتر اللي اخترتها أول ما ركّبته.`);
    }
    // سبب ثاني غير الكلمة ← ما نحفظها «مرفوضة»
    if (r.kind !== 'ok') throw new Error(`الراوتر رفض بداية الدخول${r.kind === 'other' && r.code ? ` (رمز ${r.code})` : ''} — تأكد من اسم المستخدم (غالباً admin) وجرّب بعد دقيقة.`);
    this.creds = { user, password };
    // دخلنا ← نمسح علامة «الكلمة مرفوضة» (قبل كانت تبقى ويرفض إعادة الاتصال بعدين وهو متصل)
    await markBadPassword(key, null).catch(() => {});
  }

  /** محاولة دخول وحدة (nonce ثم proof) — ترجّع سبب الرفض بدل ما ترميه */
  private async scramOnce(user: string, password: string): Promise<LoginReply> {
    const firstNonce = bytesToHex(Crypto.getRandomBytes(32));
    const ch = await this.post('system/user_login_nonce', { username: user, firstnonce: firstNonce });
    diag(`[hwwifi] nonce: err=${ch?.err ?? '-'} errcode=${ch?.errcode ?? '-'} cat=${ch?.errorCategory ?? '-'} salt:${String(ch?.salt ?? '').length} it:${ch?.iterations ?? '-'} sn:${String(ch?.servernonce ?? '').length}`);
    if (ch?.errcode || !ch?.salt || !ch?.servernonce || !Number(ch?.iterations)) {
      const why = loginReply(ch);
      return why.kind === 'ok' ? { kind: 'other', code: '' } : why;
    }
    const { clientProof, serverSignature } = scramProof(password, String(ch.salt), Number(ch.iterations), firstNonce, String(ch.servernonce));
    const pr = await this.post('system/user_login_proof', { clientproof: clientProof, finalnonce: String(ch.servernonce) });
    diag(`[hwwifi] proof: err=${pr?.err ?? '-'} errcode=${pr?.errcode ?? '-'} cat=${pr?.errorCategory ?? '-'} count=${pr?.count ?? '-'} wait=${pr?.waitTime ?? '-'} sig=${pr?.serversignature ? (pr.serversignature === serverSignature ? 'مطابق' : 'مختلف') : '-'}`);
    return loginReply(pr);
  }

  async logout(): Promise<void> {
    try { if (this.csrf) await this.post('system/user_logout', {}); } catch {}
    this.cookie = '';
  }

  /** قراءة بعد الدخول — لو الجلسة راحت (رد مو JSON أو errcode) ندخل مرة ونعيد */
  private async readAuth(name: string): Promise<any> {
    let j = await this.getJson(name).catch(() => null);
    if ((!j || j.errcode) && this.creds) {
      await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
      j = await this.getJson(name).catch(() => null);
    }
    return j;
  }

  async getDeviceDetails(): Promise<DeviceDetails> {
    const info = deviceInfoOf(await this.getJson('system/deviceinfo').catch(() => null));
    if (info?.model && !/^[A-Z]+-[A-Z0-9]+$/.test(this.model)) this.setModel(info.model);
    return { model: info?.model || this.model || this.name, software: info?.software ?? 'hwwifi-pages-1', hardware: info?.hardware };
  }

  /** النت جاي من وين (WAN) — قراءة بس */
  async getUplink(): Promise<Uplink | null> {
    return uplinkOf(await this.readAuth('ntwk/wandetect'));
  }

  async getDevices(): Promise<ConnectedDevice[]> {
    return hostsOf(await this.readAuth('system/HostInfo'));
  }

  /** استهلاك كل جهاز — عدّاد الراوتر نفسه (قراءة بس). null = الموديل ما يعطيه */
  async getDeviceUsage(): Promise<DeviceUsageReport | null> {
    const list = hostUsageOf(await this.readAuth('system/HostInfo'));
    return list ? { enabled: true, canEnable: false, exact: true, list } : null;
  }

  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const r = await this.req(path, { method: 'GET', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    return { ok: r.status < 400, status: r.status, text: r.text, type: path.startsWith('/api/') ? 'application/json' : 'text/html' };
  }

  /** بصمة ملفات الصفحات (webpack) — من /js/main.js، تختلف بين الفيرمويرات */
  private chunkHash = '';

  /** كود صفحة من واجهة BE3 (قراءة ملف JS بس) — للحصاد التلقائي (pageChunkProbe): صفحة القناة ما انرسلت من أي عضو،
   *  فنسحبها لحالها أول ما تنفتح صفحة الراوتر (٥ ديسمبر). «api-<اسم>» = رد قراءة GET ntwk/<اسم> بدون حقول الكلمات */
  async getPageChunk(name: string): Promise<string> {
    if (name.startsWith('api-')) {
      const j = await this.readAuth('ntwk/' + name.slice(4).replace(/[^a-z_]/gi, ''));
      return j ? JSON.stringify(j, (k, v) => (/key|pass|psk|pwd/i.test(k) ? '«محذوف»' : v), 1) : '';
    }
    if (!this.chunkHash) await this.prepareAfterLogin().catch(() => {});
    if (!this.chunkHash || !/^[a-z]+$/.test(name)) return '';
    const r = await this.req(`/js/${name}.${this.chunkHash}.js`, { method: 'GET' }, 15000);
    return r.status === 200 ? r.text : '';
  }

  /** قبل الجامع: نقرأ main.js ونطلع بصمة الصفحات عشان نسحب صفحة «إعدادات الواي فاي المتقدمة» (القناة) */
  async prepareAfterLogin(): Promise<void> {
    const r = await this.req('/js/main.js', { method: 'GET' }, 15000).catch(() => null);
    this.chunkHash = r ? chunkHashOf(r.text) : '';
  }

  /** للجامع (FULL): قراءات بس من جدول أوامر main.js — بدون أوامر الواي فاي/الإنترنت (فيها كلمات مرور)
   *  + صفحة القناة (wlanadvance) وقراءة الراديو (ntwk/wlanradio) — ٤ ديسمبر: شاشة القناة ما تقدر تشتغل بدونها
   *  (ntwk/channelinfo ردت 404 على BE3) */
  afterLoginPages(): string[] {
    return [
      '/api/system/deviceinfo', '/api/system/HostInfo', '/api/system/device_count', '/api/system/onlinestate',
      '/api/ntwk/wandetect', '/api/hilink/hilink_status', '/api/system/wlanmode',
      '/api/ntwk/wlanradio', '/api/ntwk/aichanoptinfo',
      ...(this.chunkHash ? ['common', 'wlanadvance'].map(n => `/js/${n}.${this.chunkHash}.js`) : []),
    ];
  }
}

/** كوكي جديد يغطي القديم بنفس الاسم */
function mergeCookie(old: string, add: string): string {
  const map = new Map<string, string>();
  for (const part of [old, add].join('; ').split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0) map.set(part.slice(0, i), part.slice(i + 1));
  }
  return [...map].map(([k, v]) => `${k}=${v}`).join('; ');
}

/** بصمة ملفات صفحات webpack من main.js: `…wps"}[t]||t)+".<hash>.js"` */
export function chunkHashOf(mainJs: string): string {
  return mainJs.match(/\[t\]\|\|t\)\+"\.([0-9a-f]{8,32})\.js"/)?.[1] ?? '';
}
