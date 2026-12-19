/**
 * ZTE الواجهة الجديدة «loginData» — ZXHN H188A V6 (مودم DSL/VDSL من WE وفودافون مصر) وعائلتها.
 * المرحلة ١ (١٢ ديسمبر ٢٠٢٦ — طلب حسن من فيديو عضو): التعرّف + الدخول + كرت FULL/AUTH (كل صفحات القائمة وبياناتها، GET بس).
 * بدون أي أمر كتابة. ما فيه شريحة ولا ترددات جوال — صفحة الراوتر بشكل «راوتر واي فاي».
 * المرحلة ٢ (FULL ١٢ ديسمبر ٤:١٧ م): حالة الخط `getDsl` (dsl_interface_status) · الأجهزة (dhcp4s_dhcphostinfo + ssiddev)
 *   · تنبيه وضع الواي فاي (wlan_basicadconf: b/a بس).
 * H288A (١٩ ديسمبر): صفحة البيانات لازم تنفتح قبلها (ZL_VIEW) · قناة الواي فاي — الحفظ للفيرموير اللي Check فيه sha256 مباشر بس.
 */
import { RouterDriver, Capability, DeviceDetails, NetworkInfo, ConnectedDevice, DslStatus, WifiRadio } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { isZtLuaLogin, ztLuaModel, ztLuaTokenText, ztLuaBody, ztLuaReply, ztLuaMenuPages, ztLuaDataUrls, ztLuaLoggedIn, ztLuaNowStatus, ztLuaMergeCookies, ztLuaCookieHeader, ZL_DANGER,
  ztLuaExpired, ztLuaDsl, ztLuaRadios, ztLuaWifiWarnings, ztLuaDevices, ZL_DSL, ZL_WLAN, ZL_HOSTS, ZL_SSIDDEV,
  ZL_VIEW, ztLuaView, ztLuaPageToken, ztLuaPlainCheck, ztLuaWlanFields, ztLuaChannels, ztLuaChannelBody, ztLuaCheck, ztLuaSaved } from './parse';

const ENTRY = '/?_type=loginData&_tag=login_entry';
const TOKEN = '/?_type=loginData&_tag=login_token';

export class ZteLuaDriver implements RouterDriver {
  readonly id = 'ztlua';
  name = 'ZTE (DSL)';
  readonly capabilities: Capability[] = ['devices'];

  private host = '';
  private model = '';
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  private pages: string[] = [];

  /**
   * ١٢ ديسمبر (FULL عضو فودافون مصر): الدخول ينجح (login_need_refresh) بس «/» بعده ترجع showloginPage وكل بيانات
   * SessionTimeout ← جرة كوكيز الجوال ما ترجّع كوكي الجلسة (غالباً Secure لأن الراوتر يشتغل على https). الحين:
   * نمسك الكوكي بأنفسنا (credentials: omit + ترويسة Cookie)، ولو http ما نفع نعيد الدخول على https.
   */
  private scheme: 'http' | 'https' = 'http';
  private jar: Record<string, string> = {};
  private base(host = this.host) { return this.scheme + '://' + host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private async req(path: string, init: RequestInit = {}, timeout = 8000) {
    const cookie = ztLuaCookieHeader(this.jar);
    const headers: Record<string, string> = { Referer: this.base() + '/', ...(init.headers as any), ...(cookie ? { Cookie: cookie } : {}) };
    const r = await http(this.base() + path, { ...init, headers, credentials: 'omit' } as RequestInit, timeout);
    const sc = r.headers?.get?.('set-cookie') || '';
    if (sc) this.jar = ztLuaMergeCookies(this.jar, sc);
    return { status: r.status, text: await r.text() };
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const r = await this.req('/', { method: 'GET' }, 4000);
      if (!isZtLuaLogin(r.text)) return false;
      const m = ztLuaModel(r.text); if (m) this.setModel(m);
      return true;
    } catch { return false; }
  }
  private setModel(m: string) { this.model = m; this.name = `ZTE ${m.replace(/^ZXHN\s+/i, '')}`; }

  async identify(): Promise<ModelProfile | null> {
    const key = this.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'ztlua' + (key ? '-' + key : ''), label: this.name, brand: 'ont', tech: '4G',
      writeUnverified: true,
      note: 'مودم DSL (خط أرضي) — ما فيه شريحة ولا ترددات جوال. المدعوم: حالة الخط والأجهزة وقناة الواي فاي (تغييرها حسب فيرموير راوترك).',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    const first = this.scheme;
    try {
      await this.loginOnce(host, username, password, opts);
      if (await this.sessionOk()) return;
      diag(`[ztlua] الدخول قال تم بس «/» لسا صفحة الدخول على ${this.scheme} — نجرّب ${first === 'http' ? 'https' : 'http'}`);
    } catch (e: any) {
      // الكلمة غلط / قفل = لا نعيد على الثاني (نزيد القفل)
      if (/رفض|قفل|قافل|المحفوظة/.test(String(e?.message ?? e))) throw e;
      diag(`[ztlua] ${this.scheme} ✗ ${String(e?.message ?? e).slice(0, 60)} — نجرّب ${first === 'http' ? 'https' : 'http'}`);
    }
    this.scheme = first === 'http' ? 'https' : 'http';
    this.jar = {};
    await this.loginOnce(host, username, password, { ...opts, fresh: true });
    if (!(await this.sessionOk())) {
      this.scheme = first;
      throw new Error('دخلنا بس الراوتر رجّعنا لصفحة الدخول (الجلسة ما ثبتت) — اضغط «أرسل الخطأ للمطوّر»');
    }
  }

  /** «/» بعد الدخول = الرئيسية (NowStatus ≠ showloginPage) */
  private async sessionOk(): Promise<boolean> {
    const h = await this.req('/', { method: 'GET' }, 10000).catch(() => ({ status: 0, text: '' }));
    const ok = !!h.text && ztLuaLoggedIn(h.text);
    diag(`[ztlua] / بعد الدخول (${this.scheme}) → ${h.status} · ${h.text.length}B · NowStatus=${ztLuaNowStatus(h.text) ?? '—'} · كوكيز: ${Object.keys(this.jar).join(',') || 'ما فيه'}`);
    if (ok) this.home = h.text;
    return ok;
  }
  private home = '';

  private async loginOnce(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    const user = (username || '').trim() || 'admin';
    const fp = bytesToHex(sha256(utf8ToBytes(`ztlua:${user}:${password}`)));
    const key = 'ztlua:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    // ١) رمز الجلسة + حالة القفل
    const g = ztLuaReply((await this.req(ENTRY, { method: 'GET' }, 10000)).text);
    if (g.lockSec) throw new Error(`الراوتر قافل الدخول بعد محاولات غلط — انتظر ${Math.ceil(g.lockSec / 60)} دقيقة وجرّب مرة وحدة`);
    if (!g.sess) {
      // ممكن الجلسة شغالة أصلاً («/» مو صفحة دخول)
      const home = await this.req('/', { method: 'GET' }, 10000).catch(() => ({ status: 0, text: '' }));
      if (home.text && ztLuaLoggedIn(home.text)) { diag('[ztlua] / مو صفحة دخول — الجلسة شغالة'); this.creds = { user, password }; return; }
      throw new Error('صفحة الدخول في راوترك مختلفة عن اللي نعرفه — اضغط «أرسل الخطأ للمطوّر»');
    }
    // ٢) الرمز العشوائي
    const tok = ztLuaTokenText((await this.req(TOKEN, { method: 'GET' }, 10000)).text);
    if (!tok) throw new Error('الراوتر ما عطى رمز الدخول — جرّب مرة ثانية');
    // ٣) الدخول
    let r: { status: number; text: string };
    try {
      r = await this.req(ENTRY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
        body: ztLuaBody(user, password, tok, g.sess),
      }, 15000);
    } catch (e: any) {
      throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`);
    }
    const res = ztLuaReply(r.text);
    diag(`[ztlua] login (${user}) → ${r.status} · ${res.ok ? 'دخلنا ✓' : `رفض${res.err ? ` «${res.err.slice(0, 80)}»` : ''}${res.lockSec ? ` · قفل ${res.lockSec}ث` : ''}`}`);
    if (!res.ok) {
      if (res.lockSec) throw new Error(`الراوتر قفل الدخول ${Math.ceil(res.lockSec / 60)} دقيقة بعد محاولات غلط — انتظر وجرّب بالكلمة اللي على الملصق`);
      if (res.err) { await markBadPassword(key, fp); throw new Error(`الراوتر رفض اسم المستخدم أو الكلمة («${res.err.slice(0, 60)}»). شوف الملصق تحت الراوتر.`); }
      throw new Error('ما قدرنا ندخل — الراوتر ما قال السبب. تأكد من اسم المستخدم والكلمة أو اضغط «أرسل الخطأ للمطوّر».');
    }
    await markBadPassword(key, null);
    this.creds = { user, password };
  }

  async logout(): Promise<void> { /* ما نرسل خروج */ }

  private async relogin(path: string) {
    if (!this.creds || Date.now() - this.reloginAt < 120_000) return false;
    this.reloginAt = Date.now();
    diag(`[ztlua] الجلسة انتهت عند ${path.slice(0, 60)} — دخول جديد`);
    try { await this.login(this.host, this.creds.user, this.creds.password, { fresh: true }); return true; } catch { return false; }
  }

  /** قبل الجامع: الرئيسية بعد الدخول ← أسماء صفحات القائمة ← كل صفحة ← روابط بياناتها (GET بس) */
  async prepareAfterLogin(): Promise<void> {
    let home = await this.req('/', { method: 'GET' }, 10000).catch(() => ({ status: 0, text: '' }));
    if (!ztLuaLoggedIn(home.text) && await this.relogin('/')) home = await this.req('/', { method: 'GET' }, 10000).catch(() => ({ status: 0, text: '' }));
    const names = ztLuaMenuPages(home.text);
    diag(`[ztlua] القائمة: ${names.length} صفحة — ${names.join(' · ').slice(0, 500)}`);
    const out: string[] = [];
    for (const n of names.slice(0, 80)) {
      const p = `/?_type=menuView&_tag=${n}&Menu3Location=0`;
      if (ZL_DANGER.test(p)) continue;
      out.push(p);
      const r = await this.req(p, { method: 'GET' }, 8000).catch(() => ({ status: 0, text: '' }));
      for (const u of ztLuaDataUrls(r.text)) if (!ZL_DANGER.test(u)) out.push(u);
    }
    this.pages = [...new Set(out)];
    diag(`[ztlua] صفحات + بيانات: ${this.pages.length}`);
  }

  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    if (ZL_DANGER.test(path)) return { ok: false, status: 0, text: '', type: '' };
    let r = await this.req(path, { method: 'GET' }, 10000).catch(() => ({ status: 0, text: '' }));
    const expired = (t: string) => /SessionTimeout/.test(t) || (path === '/' ? !ztLuaLoggedIn(t) : false);
    if (expired(r.text) && await this.relogin(path)) r = await this.req(path, { method: 'GET' }, 10000).catch(() => ({ status: 0, text: '' }));
    const type = /_type=menuData|_type=hiddenData/.test(path) ? 'application/xml'
      : /\.js(\?|$)/i.test(path) ? 'application/javascript' : /\.css(\?|$)/i.test(path) ? 'text/css' : 'text/html';
    return { ok: r.status >= 200 && r.status < 400, status: r.status, text: r.text, type };
  }

  afterLoginPages(): string[] {
    return ['/', '/?_type=hiddenData&_tag=accessdev_data', ...this.pages];
  }

  /** الراوتر يتذكر آخر صفحة انفتحت — القراءات بالدور عشان ما تتداخل صفحتين */
  private chain: Promise<unknown> = Promise.resolve();
  private locked<T>(f: () => Promise<T>): Promise<T> {
    const p = this.chain.then(f, f);
    this.chain = p.catch(() => {});
    return p;
  }
  /** صفحتها (menuView) ثم بياناتها (menuData) — مثل المتصفح. انتهت الجلسة ← دخول جديد مرة */
  private async viewData(path: string): Promise<{ view: string; xml: string }> {
    const once = async () => {
      const view = ZL_VIEW[path] ? (await this.req(ztLuaView(ZL_VIEW[path]), { method: 'GET' }, 10000)).text : '';
      return { view, xml: (await this.req(path, { method: 'GET' }, 8000)).text };
    };
    let r = await once();
    if (ztLuaExpired(r.xml) && await this.relogin(path)) r = await once();
    return r;
  }
  private data(path: string): Promise<string> { return this.locked(async () => (await this.viewData(path)).xml); }

  async getDsl(): Promise<DslStatus | null> {
    const line = ztLuaDsl(await this.data(ZL_DSL));
    if (!line) { diag('[ztlua] حالة الخط: ما فيه رد'); return null; }
    const wifiWarn = ztLuaWifiWarnings(ztLuaRadios(await this.data(ZL_WLAN).catch(() => '')));
    return { line, wifiWarn };
  }

  async getDevices(): Promise<ConnectedDevice[]> {
    const [h, w] = await Promise.all([this.data(ZL_HOSTS), this.data(ZL_SSIDDEV).catch(() => '')]);
    return ztLuaDevices(h, w).map(d => ({ mac: d.mac, ip: d.ip, name: d.name }));
  }

  async getWifiRadios(): Promise<WifiRadio[]> {
    const { view, xml } = await this.locked(() => this.viewData(ZL_WLAN));
    const fields = ztLuaWlanFields(view);
    const plain = ztLuaPlainCheck(this.home);
    return ztLuaRadios(xml).map(r => {
      const ch = ztLuaChannels(xml, r.band);
      // نجرّب نبني الجسم: أي خانة أو وضع ما نعرفه ← عرض بس
      const writable = plain && !!fields && ch.length > 0 && !!ztLuaChannelBody(xml, fields, r.band, '0', 'x') && !!ztLuaChannelBody(xml, fields, r.band, ch[0], 'x');
      return { band: r.band, channel: r.auto ? '0' : String(r.channel ?? '0'), allowed: ch.length ? ['0', ...ch] : undefined, writable };
    });
  }

  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    if (!ztLuaPlainCheck(this.home)) throw new Error('فيرموير راوترك يشفّر الحفظ بطريقة ما ندعمها للحين — غيّر القناة من صفحة الراوتر');
    await this.locked(async () => {
      const { view, xml } = await this.viewData(ZL_WLAN);
      const fields = ztLuaWlanFields(view), token = ztLuaPageToken(view);
      const body = fields && token ? ztLuaChannelBody(xml, fields, band, channel, token) : null;
      if (!body) throw new Error(`الراوتر ما قبل القناة ${channel} — مو من القنوات المسموحة أو إعداد الواي فاي مختلف عن اللي نعرفه`);
      const r = await this.req(ZL_WLAN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Check: ztLuaCheck(body) },
        body,
      }, 30000);
      const res = ztLuaSaved(r.text);
      diag(`[ztlua] قناة ${band} ← ${channel === '0' ? 'تلقائي' : channel}: ${r.status} · ${res.err.slice(0, 60) || '؟'}`);
      if (!res.ok) throw new Error(`الراوتر ما قبل تغيير القناة${res.err ? ` («${res.err.slice(0, 60)}»)` : ''}`);
    });
  }
  async wifiDebug(): Promise<string> {
    const { view, xml } = await this.locked(() => this.viewData(ZL_WLAN));
    return `Check مباشر: ${ztLuaPlainCheck(this.home)} · الخانات: ${ztLuaWlanFields(view)?.join(',') ?? 'شكل ثاني'} · الرمز: ${ztLuaPageToken(view) ? '✓' : '✗'}\n${xml}`;
  }

  async isConnected(): Promise<boolean> {
    try { await this.req('/', { method: 'GET' }, 4000); return true; } catch { return false; }
  }
  async getNetworkInfo(): Promise<NetworkInfo> { return { connected: true, mode: 'DSL' }; }
  /** software = نسخة قائمة الصفحات — نرفعها لو غيّرنا الجمع عشان يرجع كرت FULL */
  async getDeviceDetails(): Promise<DeviceDetails> { return { model: this.name, software: 'ztlua-pages-2' }; }
}
