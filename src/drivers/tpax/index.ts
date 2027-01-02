/**
 * TP-Link Archer AX / BE / C6 الجديد (واي فاي بدون شريحة) — ٣٠ ديسمبر ٢٠٢٦. دخول + قراءة، والكتابة UPnP والأنوار بس (٣ يناير). التفاصيل في parse.ts.
 * الكلمة = كلمة صفحة الراوتر (نفس تطبيق Tether)، بدون اسم مستخدم. الدخول والقراءة مجرّبة على AX12 و AX10 و AX53 و AX55؛ أوامر الكتابة لسا ما انجرّبت.
 */
import { RouterDriver, Capability, DeviceDetails, ConnectedDevice, RouterExtras, Traffic, Uplink, WifiRadio } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { tpGenKeys, tpRsaPad } from '../tplink/crypto';
import { decoKey, decoScrub } from '../deco/parse';
import { AX, AxCrypt, AxMode, axAlive, axExtras, axLoad, AxLoad, axRadios, axRate, axWrite, axBody, axDevices, axFallback, axHash, axIsPage, axLogin, axMode, axName, axOpen, axPageModel, axUplink } from './parse';

interface AxSession extends AxCrypt { stok: string; proto: 'http' | 'https'; fp: string; at: number; model?: string }
/** نفس الراوتر ونفس الكلمة من نسخة ثانية ← نكمّل على الجلسة (الراوتر يقبل جلسة وحدة) */
const SHARED = new Map<string, AxSession>();
const SHARED_AGE = 4 * 60 * 1000;
const READ = 'operation=read', LOAD = 'operation=load';
const ALL = 'admin/status?form=all', FW = 'admin/firmware?form=upgrade';
const CONFIG = 'device_config?form=config';
/** قراءة بس. اللي مو موجود في الموديل يرد «no such callback» وما يضر */
const DUMP = [ALL, FW, 'admin/status?form=internet', 'admin/system?form=sysmode', CONFIG, 'admin/status?form=perf', 'admin/status?form=router',
  'admin/network?form=status_ipv4', 'admin/network?form=wan_ipv4_dynamic', AX.upnp, AX.led, AX.ledNight, 'admin/firmware?form=auto_upgrade', 'admin/reboot?form=set',
  'admin/wireless?form=wireless_2g', 'admin/wireless?form=wireless_5g', 'admin/wireless?form=guest', 'admin/wireless?form=guest_2g', 'admin/wireless?form=guest_5g',
  'admin/nat?form=dmz', 'admin/dhcps?form=setting', 'admin/access_control?form=enable', 'admin/access_control?form=mode', 'admin/smart_network?form=qos'];
const DUMP_LOAD = [AX.upnpMaps, 'admin/nat?form=vs', 'admin/dhcps?form=reservation', 'admin/dhcps?form=client', 'admin/access_control?form=black_list'];
const CLIENTS = 'admin/smart_network?form=game_accelerator', LOAD_DEVICE = 'operation=loadDevice';
/** ملفات واجهة الراوتر الثابتة — تنفتح بدون دخول وبدون تشفير */
const STATIC = /^\/($|index\.html$|webpages\/[\w./-]+\.(html|js)$)/;
const dumpPath = (p: string) => `/_bandly/tpax/${p.replace(/^admin\//, '').replace('?form=', '_')}.txt`;

export class TplinkAxDriver implements RouterDriver {
  readonly id = 'tplink-ax';
  name = 'TP-Link Archer';
  readonly capabilities: Capability[] = ['devices'];
  private host = '';
  private proto: 'http' | 'https' = 'http';
  private s: AxSession | null = null;
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  private model = '';
  /** آخر رد من جلسة شغّالة (حتى لو رفض الطلب نفسه) */
  private alive = false;

  private base() { return `${this.proto}://` + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private async post(path: string, body: string, stok = '', timeout = 12000): Promise<{ status: number; j: any }> {
    const r = await http(`${this.base()}/cgi-bin/luci/;stok=${stok}/${path}`, {
      method: 'POST', body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json, text/plain, */*', 'X-Requested-With': 'XMLHttpRequest', Referer: `${this.base()}/webpages/index.html` },
    }, timeout);
    let j: any = null;
    try { j = JSON.parse(await r.text()); } catch {}
    return { status: r.status, j };
  }
  private setModel(m: string) { this.model = m; this.name = axName(m); }

  /** مفتاح الكلمة — http أول، وإلا https (فيرموير يقفل http). null = مو من العائلة */
  private async key(timeout = 5000, protos: ('http' | 'https')[] = ['http', 'https']): Promise<{ n: string; e: string } | null> {
    for (const p of protos) {
      this.proto = p;
      try {
        const { j } = await this.post('login?form=keys', READ, '', timeout);
        const k = j?.success ? decoKey(j.data?.password) : null;
        if (k) return k;
      } catch (e: any) { if (p === 'https') diag(`[tpax] https ✗ ${String(e?.message ?? e).slice(0, 80)}`); }
    }
    this.proto = 'http';
    return null;
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host; this.proto = 'http';
    try {
      const page = await (await http(this.base() + '/', { method: 'GET' }, 4000)).text();
      // صفحة «/» قصيرة ما نعرف شكلها (عضو ٣٠ ديسمبر: 1456 حرف) ← المفتاح هو اللي يحكم، على http بس
      const known = axIsPage(page);
      if (!known && page.length > 3000) return false;
      if (!(await this.key(known ? 5000 : 3000, known ? undefined : ['http']))) { if (known) diag('[tpax] الصفحة TP-Link بس المفتاح ما وصل'); return false; }
      let m = axPageModel(page);
      if (!m) m = axPageModel(await http(this.base() + '/webpages/index.html', { method: 'GET' }, 4000).then(r => r.text()).catch(() => ''));
      if (m) this.setModel(m);
      return true;
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    const key = this.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'tplink-ax' + (key ? '-' + key : ''), label: this.name, brand: 'tplink', tech: '4G', writeUnverified: true,
      note: 'راوتر واي فاي بدون شريحة — ما فيه إشارة ولا ترددات نقرأها. المتاح للحين: الأجهزة المتصلة، حالة الواي فاي، UPnP والأنوار.',
    };
  }

  private async tryLogin(mode: AxMode, k: { n: string; e: string }, password: string, fp: string): Promise<{ ses: AxSession; r: ReturnType<typeof axLogin> }> {
    const ses: AxSession = { mode, keys: tpGenKeys(), n: '', e: '', seq: 0, hash: axHash(mode, password), stok: '', proto: this.proto, fp, at: Date.now() };
    if (mode !== 'plain') {
      const a = (await this.post('login?form=auth', READ)).j?.data, sk = decoKey(a?.key), seq = Number(a?.seq);
      if (!sk || !Number.isFinite(seq)) { diag(`[tpax] auth ✗ (${mode})`); return { ses, r: undefined }; }
      Object.assign(ses, sk, { seq });
    }
    const pwd = tpRsaPad(password, k.n, k.e, k.n.length * 4);
    const res = await this.post('login?form=login', axBody(ses, `operation=login&password=${pwd}${mode === 'plain' ? '' : '&confirm=true'}`, true));
    const r = axLogin(axOpen(ses, res.j)) ?? axLogin(res.j);
    diag(`[tpax] login (${this.proto} · ${mode}) → ${res.status} · ${r?.stok ? '✓' : r ? `${r.code || '؟'} · باقي ${r.left ?? '؟'}` : `ما فهمنا الرد: ${String(res.j?.errorcode ?? (res.j ? 'JSON' : 'مو JSON')).slice(0, 40)}`}`);
    return { ses, r };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    if (!password) throw new Error('اكتب كلمة مرور صفحة الراوتر (نفس اللي تدخل فيها تطبيق Tether) — مو كلمة الواي فاي.');
    const fp = bytesToHex(sha256(utf8ToBytes(`tpax:${password}`))), bad = 'tpax:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(bad, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    this.creds = { user: username, password };
    const sh = SHARED.get(host);
    if (sh && !opts?.fresh && sh.fp === fp && Date.now() - sh.at < SHARED_AGE) {
      this.s = sh; this.proto = sh.proto;
      if (await this.once(ALL).catch(() => null)) { if (sh.model) this.setModel(sh.model); return; }
    }
    SHARED.delete(host);
    this.s = null;

    const k = await this.key(8000);
    if (!k) throw new Error('الراوتر ما أعطى مفتاح الدخول — اضغط «أرسل الخطأ للمطوّر»');
    const cfg = (await this.post('device_config?form=config', READ).catch(() => null))?.j;
    const first = axMode(cfg, this.proto === 'https');
    diag(`[tpax] ${this.proto} · الشهادة ${JSON.stringify(cfg?.data?.certification ?? '؟')} ← ${first}`);
    let ses: AxSession | null = null;
    for (const m of [first, ...axFallback(first)]) {
      const t = await this.tryLogin(m, k, password, fp);
      if (!t.r) continue; // الراوتر ما فهم الصيغة (مو كلمة غلط) ← الصيغة الثانية
      if (t.r.stok) { ses = t.ses; ses.stok = t.r.stok; break; }
      const code = t.r.code ?? '', left = t.r.left;
      if (/conflict/i.test(code)) throw new Error('فيه أحد داخل صفحة الراوتر من جهاز ثاني — سكّرها وجرّب بعد دقيقة');
      if (/exceed|max/i.test(code) || left === 0) throw new Error('الراوتر قفل الدخول مؤقتاً بسبب محاولات غلط — انتظر شوي (ممكن ساعتين) أو أعد تشغيله، وتأكد من الكلمة');
      await markBadPassword(bad, fp);
      throw new Error(`كلمة المرور غلط — اكتب كلمة صفحة الراوتر (نفس تطبيق Tether)، مو كلمة الواي فاي${left !== undefined ? ` · باقي ${left} محاولات` : ''}`);
    }
    if (!ses) throw new Error('طريقة دخول راوترك جديدة علينا — اضغط «أرسل الخطأ للمطوّر» عشان نضيفها');
    this.s = ses;
    await markBadPassword(bad, null);
    const all = await this.once(ALL).catch(() => null);
    diag(`[tpax] القراءة ${all ? '✓ ' + Object.keys(all).length + ' خانة' : '✗'}`);
    if (!all) { this.s = null; throw new Error('دخلنا الراوتر بس ما قدرنا نقرأ منه — اضغط «أرسل الخطأ للمطوّر»'); }
    const fw = await this.once(FW).catch(() => null);
    if (fw?.model) this.setModel(String(fw.model));
    ses.model = this.model || undefined;
    SHARED.set(host, ses);
    try { void require('../../services/errors').reportStat('tpax-login', `ok · ${ses.proto} · ${ses.mode}`, this.name); } catch {}
  }

  /** null = الجلسة راحت أو الراوتر رفض القراءة */
  private async once(path: string, body = READ): Promise<any | null> {
    const x = this.s;
    this.alive = false;
    if (!x) return null;
    const r = await this.post(path, axBody(x, body), x.stok);
    const d = r.status === 200 ? axOpen(x, r.j) : null;
    this.alive = axAlive(d);
    if (!d?.success) { diag(`[tpax] ${path} → ${r.status} · ${String(d?.errorcode ?? r.j?.errorcode ?? '؟').slice(0, 40)}`); return null; }
    x.at = Date.now();
    return d.data ?? {};
  }
  /** الجلسة راحت (دخول من Tether يطلّعنا) ← دخول جديد مرة كل دقيقتين بالكثير */
  private async read(path: string, body = READ): Promise<any> {
    let r = await this.once(path, body);
    if (!r && !this.alive && this.creds && Date.now() - this.reloginAt >= 120_000) {
      this.reloginAt = Date.now();
      await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
      r = await this.once(path, body);
    }
    if (!r) throw new Error('الراوتر ما رد على القراءة — جرّب بعد شوي');
    return r;
  }

  async logout(): Promise<void> { /* الجلسة تنتهي لحالها */ }
  async isConnected(): Promise<boolean> {
    try { await http(this.base() + '/', { method: 'GET' }, 4000); return true; } catch { return false; }
  }
  async getDeviceDetails(): Promise<DeviceDetails> {
    const fw = await this.read(FW).catch(() => null);
    const w = axUplink(await this.read(ALL));
    return { model: this.name, software: fw?.firmware_version ? String(fw.firmware_version) : undefined, hardware: fw?.hardware_version ? String(fw.hardware_version) : undefined, wanIp: w?.wanIp };
  }
  async getDevices(): Promise<ConnectedDevice[]> { return axDevices(await this.read(ALL)); }
  private load: AxLoad | null = null;
  private rate: { down: number; up: number; at: number } | null = null;
  private wan: { secs: number; at: number } | null = null;
  async getTraffic(): Promise<Traffic> {
    const now = axLoad(await this.read(CLIENTS, LOAD_DEVICE), Date.now());
    if (!now) throw new Error('راوترك ما يعطي السرعة الحية');
    const was = this.load;
    if (!was || now.at - was.at > 60_000) { this.load = now; this.rate = null; }
    else if (now.at - was.at >= 1500) {
      const r = axRate(was, now);
      if (r) {
        // أول قياس ينكتب في التشخيص — نعرف منه وحدة السرعة اللي يعطيها الراوتر
        if (!this.rate) diag(`[tpax] السرعة: من الاستهلاك ${Math.round(r.down + r.up)} بايت/ث · الراوتر يقول ${now.down}/${now.up}`);
        this.rate = { ...r, at: now.at }; this.load = now;
      } else if (now.down + now.up === 0 || now.at - was.at > 20_000) { this.rate = { down: 0, up: 0, at: now.at }; this.load = now; }
    }
    if (!this.rate) throw new Error('نقيس السرعة — القراءة الجاية تطلع');
    if (!this.wan || Date.now() - this.wan.at > 120_000) {
      const up = Number((await this.once(ALL).catch(() => null))?.wan_ipv4_uptime);
      this.wan = { secs: Number.isFinite(up) && up > 0 ? up : 0, at: Date.now() };
    }
    return { downBytesPerSec: this.rate.down, upBytesPerSec: this.rate.up, connectedSecs: this.wan.secs ? Math.round(this.wan.secs + (Date.now() - this.wan.at) / 1000) : 0 };
  }
  async getWifiRadios(): Promise<WifiRadio[]> { return axRadios(await this.read(ALL)); }

  /* ═══ مركز التحكم ═══ */
  async getExtras(): Promise<RouterExtras> {
    const all = await this.read(ALL), opt = (p: string, b = READ) => this.once(p, b).catch(() => null);
    const upnp = await opt(AX.upnp);
    return axExtras(all, { upnp, maps: upnp?.enable === 'on' ? await opt(AX.upnpMaps, LOAD) : null, led: await opt(AX.led), night: await opt(AX.ledNight) });
  }
  /** نقرأ أول (الجلسة حيّة والإعداد موجود في هالموديل) وبعدها نكتب مرة وحدة */
  private async write(path: string, make: (now: any) => Record<string, string>): Promise<void> {
    const now = await this.read(path);
    if (now.enable !== 'on' && now.enable !== 'off') throw new Error('راوترك ما أعطانا هالإعداد — ما غيّرنا شي');
    if (!(await this.once(path, axWrite(make(now))))) throw new Error('الراوتر ما قبل التغيير — جرّبه من صفحة الراوتر');
  }
  async setUpnp(on: boolean): Promise<void> { await this.write(AX.upnp, () => ({ enable: on ? 'on' : 'off' })); }
  async setLed(on: boolean): Promise<void> { await this.write(AX.led, () => ({ enable: on ? 'on' : 'off' })); }
  async setLedNight(on: boolean, start: string, end: string): Promise<void> {
    await this.write(AX.ledNight, now => ({ enable: on ? 'on' : 'off', time_start: start, time_end: end, ledpm_support: String(now.ledpm_support ?? 'yes') }));
  }
  async getUplink(): Promise<Uplink | null> { return axUplink(await this.read(ALL)); }

  afterLoginPages(): string[] { return [...DUMP, ...DUMP_LOAD, CLIENTS].map(dumpPath); }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    if (STATIC.test(path)) {
      const r = await http(this.base() + path, { method: 'GET', headers: { Referer: `${this.base()}/webpages/index.html` } }, 20000);
      return { ok: r.ok, status: r.status, text: await r.text(), type: r.headers.get('content-type') || '' };
    }
    const p = [...DUMP, ...DUMP_LOAD, CLIENTS].find(x => dumpPath(x) === path);
    if (!p) return { ok: false, status: 404, text: '', type: '' };
    // device_config بدون جلسة وبدون تشفير مثل الصفحة — مع stok يرد «no such callback» (AX12)
    const r = p === CONFIG ? (await this.post(p, READ).catch(() => null))?.j?.data : await this.read(p, p === CLIENTS ? LOAD_DEVICE : DUMP_LOAD.includes(p) ? LOAD : READ).catch(() => null);
    return { ok: true, status: 200, text: r ? JSON.stringify(decoScrub(r), null, 1) : '(فاضي)', type: 'text/plain' };
  }
}
