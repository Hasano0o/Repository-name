/**
 * Netgear Nighthawk — MR1100 «M1» (4G) · MR2100 · M5/M6 (5G). كلها نفس الواجهة («aircard» API، NetgearStrings.js).
 * ١٢ ديسمبر ٢٠٢٦ — طلب حسن («عندي نتقير MR1100 ما يقبله البرنامج»)، من ملفات الأعضاء على الرسيفر:
 *   archive/router--FULL-1031-194958.zip (MR1100) · router--mr2100-1126-0539 · router--mr21000-1201-0026 · router-NETGEAR-M5100-1123-1754
 *
 * البروتوكول (من static/js/script.js):
 *  • القراءة: GET /api/model.json?internalapi=1 — كل شي (wwan.signalStrength · wwanadv · wwan.lteBandInfo/nr5gBandInfo ·
 *    router.clientList · sms.msgs · power · general · session.secToken/userRole/passwordCooloff)
 *  • الدخول: فورم login_form ← POST /Forms/config  session.password + token (secToken) + ok/err_redirect ← session.userRole ≠ Guest
 *  • الكتابة: نفس الفورم + token (Zf في script.js). مسارات خاصة: /Forms/smsSendMsg · /Forms/wifiACL. أي حقل wifi.* يتبعه wifi.restart.
 *    wwan.connect = DefaultProfile / "0" · general.shutdown = restart · wwan.bandRegion.setIndex · wwan.netScan / netManual / netAutomatic ·
 *    sms.readId / sms.deleteId · wifi.accessBlackList.deleteId · wifi.primary/secondary.SSID/passPhrase · wwan.autoconnect
 *  • ما فيه تثبيت برج ولا تردد حر في الواجهة — الترددات = «باقات» جاهزة من الفيرموير (wwan.bandRegion) ← في المزايا التجريبية.
 * لسا ما انجرّب ميداني.
 */
import { RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, DeviceDetails, Usage, ConnectedDevice, Carrier, DeviceTemp, BatteryInfo, SmsMessage, LabItem, RouterExtras } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { noChange } from '../noChange';
import * as urlf from '../urlFilter';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { buildSnapshot } from '../../utils/snapshot';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import {
  isNetgearPage, isModelJson, is5gModel, pick, num, str, techOf, connectedOf, signalFrom, carriersFrom, cellsFrom, usageFrom,
  devicesFrom, blackListFrom, smsFrom, bandRegionsFrom, netScanFrom, formBody, formFailed, scrubModel,
  wifiNetsFrom, wifiFields, uptimeText, TX_POWER,
} from './parse';

const MODEL_PATH = '/api/model.json?internalapi=1';
/** صفحات/أوامر تغيّر شي — الجامع ما يفتحها */
const NG_DANGER = /\/Forms\/|shutdown|reset|reboot|restore|upgrade|firmware|export\.cfg|logout/i;

export class NetgearDriver implements RouterDriver {
  readonly id = 'netgear';
  name = 'Netgear Nighthawk';
  readonly capabilities: Capability[] = ['signal', 'usage', 'devices'];

  /** الانتظار بين الأوامر — الاختبارات تبدّله */
  sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
  private host = '';
  private creds: { password: string } | null = null;
  private reloginAt = 0;
  private cache: { at: number; j: any } | null = null;
  private loggedKeys = false;

  private base(host = this.host) { return 'http://' + host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }

  /**
   * الكوكي على جرة النظام (credentials: include) — ما نرسله يدوي: الآيفون يضيف اليدوي فوق حق الجرة (addValue ← «a,a»).
   * أوامر /Forms: ما نتبع التحويل (١٩ ديسمبر — كل أعضاء الآيفون «ما رد على الدخول» = too many redirects):
   * الآيفون يعيد كوكي ما قبل الدخول مع كل تحويل ← الراوتر يحوّله لنفس الصفحة للأبد. نقرا الوجهة من Location بس
   * (success.json / error.json) والكوكي الجديد تحفظه الجرة من رد 302.
   */
  private async req(path: string, init: RequestInit = {}, timeout = 8000): Promise<{ status: number; url: string; text: string }> {
    const form = path.startsWith('/Forms/');
    const r = await http(this.base() + path, form ? { ...init, redirect: 'manual' } : init, timeout);
    const loc = r.status >= 300 && r.status < 400 ? String(r.headers?.get?.('location') ?? '') : '';
    let text = '';
    try { text = await r.text(); } catch (e) { if (!loc) throw e; }
    return { status: r.status, url: loc || String((r as any).url ?? ''), text };
  }

  /**
   * model.json — بكاش ٤ ثواني، **طلب واحد بالمرة** (١٢ ديسمبر، جهاز عضو MR1100: ٩ طلبات مع بعض ← كل واحد ٣ث
   * والأخيرة ترجع مقطوعة 21–22KB بدل 29KB ← «الراوتر ما أعطى model.json»). اللي يطلب وفيه طلب شغال ياخذ نفس الرد؛
   * fresh بعد طلب بدأ قبله ينتظره ويطلب بعده. رد مقطوع ← نعيد مرة بعد ثانية.
   */
  private inflight: { at: number; p: Promise<any> } | null = null;
  private async model(fresh = false): Promise<any> {
    const now = Date.now();
    if (!fresh && this.cache && now - this.cache.at < 4000) return this.cache.j;
    const cur = this.inflight;
    if (cur && (!fresh || cur.at >= now - 50)) return cur.p;
    const prev = cur ? cur.p.catch(() => null) : null;
    const entry = { at: now, p: (async () => { if (prev) await prev; return this.fetchModel(); })() };
    this.inflight = entry;
    try { return await entry.p; } finally { if (this.inflight === entry) this.inflight = null; }
  }
  private async fetchModel(): Promise<any> {
    let last = 0;
    for (let i = 0; i < 2; i++) {
      const r = await this.req(`${MODEL_PATH}&x=${Math.floor(Math.random() * 1e5) + 1}`, { method: 'GET', headers: { Accept: 'application/json, text/javascript, */*' } }, 12000);
      last = r.status;
      let j: any = null;
      try { j = JSON.parse(r.text); } catch {}
      if (isModelJson(j)) { this.cache = { at: Date.now(), j }; return j; }
      if (r.status !== 200) break;
      diag(`[netgear] model.json مقطوع (${r.text.length} حرف) — نعيد`);
      await this.sleep(1000);
    }
    throw new Error(`الراوتر ما أعطى model.json (HTTP ${last})`);
  }

  private role(j: any) { return String(pick(j, 'session.userRole') ?? ''); }
  private loggedIn(j: any) { const r = this.role(j); return !!r && !/^guest$/i.test(r); }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const r = await this.req('/', { method: 'GET' }, 4000);
      if (isNetgearPage(r.text)) return true;
      if (!/netgear/i.test(r.text)) return false;
      return isModelJson(await this.model(true));
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    let model = '';
    try { model = str(pick(await this.model(), 'general.model')) ?? ''; } catch {}
    const is5g = is5gModel(model);
    if (model) this.name = `Netgear ${model}`;
    return {
      id: 'netgear-' + (model ? model.toLowerCase().replace(/[^a-z0-9]+/g, '') : 'nighthawk'),
      label: model ? `Netgear Nighthawk ${model}` : 'Netgear Nighthawk', brand: 'netgear', tech: is5g ? '5G' : '4G',
      writeUnverified: true,
      note: 'راوتر نتقير: قوة الإشارة والدمج والأجهزة والرسائل وآي بي جديد. صفحته ما فيها تثبيت برج — الترددات «باقات» جاهزة في المزايا التجريبية.',
    };
  }

  async login(host: string, _username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    const fp = bytesToHex(sha256(utf8ToBytes(`netgear:${password}`)));
    const key = 'netgear:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية. عدّلها من إعدادات الراوتر.');
    }
    let j: any;
    try { j = await this.model(true); }
    catch (e: any) { throw new Error(`الراوتر ما رد (model.json) — ${String(e?.message ?? e).slice(0, 60)}`); }
    // جلسة شغالة؟ ما نصرف محاولة
    if (!opts?.fresh && this.loggedIn(j)) { this.creds = { password }; return; }
    const cool = num(pick(j, 'session.passwordCooloff'));
    if (cool && cool > 0) throw new Error(`الراوتر قافل الدخول بعد محاولات غلط — انتظر ${Math.ceil(cool)} ثانية وجرّب مرة وحدة.`);
    const token = String(pick(j, 'session.secToken') ?? '');
    diag(`[netgear] model.json · ${pick(j, 'general.model') ?? '—'} · fw ${pick(j, 'general.FWversion') ?? '—'} · role ${this.role(j) || '—'} · token ${token ? token.length + ' خانة' : '✗'}`);
    if (!token) throw new Error('الراوتر ما أعطى رمز الدخول (secToken) — اضغط «أرسل الخطأ للمطوّر»');

    let r: { status: number; url: string; text: string } | null = null;
    let fail = '';
    try {
      r = await this.req('/Forms/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + '/index.html' },
        body: formBody({ 'session.password': password }, token),
      }, 15000);
    } catch (e: any) { fail = String(e?.message ?? e).slice(0, 60); }
    // انقطع الرد؟ الراوتر ممكن قبل الكلمة — نسأله عن الجلسة قبل ما نقول «فشل» (بدون محاولة ثانية)
    let after: any = null;
    try { after = await this.model(true); } catch {}
    const to = r ? r.url.replace(/^https?:\/\/[^/]+/, '') : '';
    diag(`[netgear] login (طول الكلمة ${password.length}) → ${r ? r.status : '✗ ' + fail} · ${to || '—'} · role ${after ? this.role(after) || '—' : '✗'}`);
    if (!r && !(after && this.loggedIn(after))) throw new Error(`الراوتر ما رد على الدخول — ${fail}`);
    // قبل الكلمة (success) بس الجلسة ما ثبتت ← مو «كلمة غلط» وما نحفظها كغلط
    if (/\/success\.json/i.test(to) && !(after && this.loggedIn(after))) {
      throw new Error('الراوتر قبل الكلمة بس الجلسة ما ثبتت — سكّر صفحة الراوتر لو مفتوحة في المتصفح وجرّب بعد دقيقة');
    }
    // رد على الدخول بس ما قدرنا نقرأ حالته ← ما نحكم على الكلمة
    if (!after) throw new Error('الراوتر ما رد بعد الدخول — تأكد إنك على شبكته وجرّب بعد شوي.');
    if (!this.loggedIn(after)) {
      const c2 = num(pick(after, 'session.passwordCooloff'));
      await markBadPassword(key, fp);
      if (c2 && c2 > 0) throw new Error(`الكلمة غلط والراوتر قفل الدخول ${Math.ceil(c2)} ثانية. الكلمة هي كلمة لوحة الإدارة (الافتراضية على ملصق الجهاز أو شاشته) — مو كلمة الواي فاي.`);
      throw new Error('الكلمة غلط. هي كلمة لوحة إدارة الراوتر (الافتراضية مكتوبة على الملصق أو في شاشة الجهاز) — مو كلمة الواي فاي.');
    }
    await markBadPassword(key, null);
    this.creds = { password };
    if (!this.loggedKeys) {
      this.loggedKeys = true;
      const top = Object.keys(after).join(',');
      const ww = Object.keys(after.wwan ?? {}).join(',');
      diag(`[netgear] مفاتيح model.json: ${top.slice(0, 300)} · wwan: ${ww.slice(0, 500)} · wwanadv: ${Object.keys(after.wwanadv ?? {}).join(',').slice(0, 200)}`);
    }
  }

  async logout(): Promise<void> { /* الجلسة تنتهي لحالها */ }
  markStale(): void { this.cache = null; }

  /** model.json بجلسة — لو رجعنا Guest ندخل مرة وحدة كل دقيقتين بالكثير (أو دايماً قبل الكتابة) */
  private async ensure(forWrite = false): Promise<any> {
    let j = await this.model(forWrite);
    if (!this.loggedIn(j) && this.creds && (forWrite || Date.now() - this.reloginAt > 120_000)) {
      this.reloginAt = Date.now();
      diag('[netgear] الجلسة انتهت — دخول جديد');
      try { await this.login(this.host, '', this.creds.password, { fresh: true }); j = await this.model(true); }
      catch (e: any) { diag(`[netgear] إعادة الدخول ✗ ${String(e?.message ?? e).slice(0, 80)}`); }
    }
    return j;
  }

  /**
   * كتابة مثل الصفحة: الحقول + token. wifi=true ← بعدها wifi.restart (الصفحة تسويها لأي حقل wifi.*).
   * يرمي لو الراوتر حوّل لـ /error.json.
   */
  private async write(fields: Record<string, string | number | boolean>, o: { path?: string; wifi?: boolean; restart?: boolean } = {}): Promise<void> {
    const path = o.path ?? '/Forms/config';
    const name = Object.keys(fields).filter(k => k !== 'action')[0] ?? path;
    for (let attempt = 0; attempt < 2; attempt++) {
      const j = await this.ensure(true);
      if (!this.loggedIn(j)) throw noChange('الجلسة مو داخلة — افتح صفحة الراوتر مرة ثانية');
      const token = String(pick(j, 'session.secToken') ?? '');
      const r = await this.req(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + '/index.html' },
        body: formBody(fields, token),
      }, 15000);
      this.cache = null;
      const failed = formFailed(r.status, r.url, r.text);
      diag(`[netgear] ${path} ${name} → ${r.status} · ${r.url.replace(/^https?:\/\/[^/]+/, '') || '—'}${failed ? ' ✗' : ''}`);
      if (!failed) break;
      if (attempt === 0) {
        // يمكن الرمز تغيّر أو الجلسة راحت — نعيد مرة بجلسة/رمز جديد
        try { const j2 = await this.model(true); if (!this.loggedIn(j2) && this.creds) await this.login(this.host, '', this.creds.password, { fresh: true }); } catch {}
        continue;
      }
      throw new Error(`${name}: الراوتر رفض الأمر (HTTP ${r.status})`);
    }
    if (o.restart) {
      // صفحته (lb() = "full" لأي حقل router.*) ترسل بعدها general.shutdown=Restart — الإعداد ما يسري إلا بعد إعادة التشغيل
      try {
        const j = await this.model(true);
        await this.req('/Forms/config', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + '/index.html' },
          body: formBody({ 'general.shutdown': 'Restart' }, String(pick(j, 'session.secToken') ?? '')),
        }, 10000);
      } catch { /* الراوتر يطفي قبل الرد */ }
      this.cache = null;
      return;
    }
    if (o.wifi) {
      try {
        const j = await this.model(true);
        await this.req('/Forms/config', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + '/index.html' },
          body: formBody({ 'wifi.restart': 'Restart' }, String(pick(j, 'session.secToken') ?? '')),
        }, 10000);
      } catch { /* الواي فاي يعيد تشغيل نفسه — الجوال ممكن ينفصل قبل الرد */ }
    }
  }

  async isConnected(): Promise<boolean> {
    try { return connectedOf(await this.model()); } catch { return false; }
  }

  private sigLog = '';
  async getSignal(): Promise<Signal> {
    const j = await this.ensure();
    const s = signalFrom(j);
    const k = `${pick(j, 'wwan.currentPSserviceType') ?? '—'}|${pick(j, 'wwanadv.curBand') ?? '—'}|${pick(j, 'wwan.connection') ?? '—'}|${s.rsrp !== undefined ? 'rsrp' : '0'}`;
    if (k !== this.sigLog) {
      this.sigLog = k;
      const ss = pick(j, 'wwan.signalStrength') ?? {};
      diag(`[netgear] إشارة: ${k} · ${Object.entries(ss).map(([a, b]) => `${a}=${b}`).join(' ').slice(0, 200)} · lteBandInfo ${JSON.stringify(pick(j, 'wwan.lteBandInfo') ?? null).slice(0, 300)}`);
    }
    return s;
  }

  async getNetworkInfo(): Promise<NetworkInfo> {
    const j = await this.ensure();
    const sim = String(pick(j, 'sim.status') ?? '');
    const info: NetworkInfo = {
      operator: str(pick(j, 'wwan.registerNetworkDisplay')), connected: connectedOf(j), mode: techOf(j),
      supports5g: Array.isArray(pick(j, 'wwan.nr5gBandInfo')) || is5gModel(pick(j, 'general.model')),
    };
    if (/absent|not.?inserted|nosim/i.test(sim)) info.sim = 'absent';
    else if (/puk/i.test(sim)) info.sim = 'puk';
    else if (/pin/i.test(sim) && !/ready/i.test(sim)) info.sim = 'pin';
    return info;
  }

  async getCarriers(): Promise<Carrier[]> {
    const j = await this.ensure();
    const ca = carriersFrom(j);
    if (ca.length) return ca;
    // فيرموير MR1100 12.06 ما فيه lteBandInfo — الأساسي من wwanadv (curBand + chanId)، والثانوي عدد بس (wwan.ca.SCCcount)
    const s = signalFrom(j);
    const b = s.band ? parseInt(s.band.slice(1), 10) : NaN;
    return b > 0 ? [{ tech: 'LTE', band: b, role: 'PCC', arfcn: s.earfcn }] : [];
  }

  async getSnapshot(): Promise<SignalSnapshot> {
    const j = await this.ensure();
    const sig = signalFrom(j);
    return buildSnapshot(sig, carriersFrom(j), cellsFrom(sig), { driverId: this.id, driverName: this.name });
  }

  async getCells(): Promise<CellTower[]> { return cellsFrom(await this.getSignal()); }

  async getUsage(): Promise<Usage> {
    const u = usageFrom(await this.ensure());
    if (!u) throw new Error('الراوتر ما أعطى عدّاد الاستهلاك');
    return u;
  }

  async getTemps(): Promise<DeviceTemp[]> {
    const j = await this.ensure();
    const out: DeviceTemp[] = [];
    const dev = num(pick(j, 'general.devTemperature'));
    if (dev !== undefined && dev > 0 && dev < 120) out.push({ key: 'dev', label: 'داخل الجهاز', c: dev });
    const bat = num(pick(j, 'power.batteryTemperature'));
    if (bat !== undefined && bat > 0 && bat < 100) out.push({ key: 'battery', label: 'البطارية', c: bat });
    return out;
  }

  async getBattery(): Promise<BatteryInfo | null> {
    const j = await this.ensure();
    const p = num(pick(j, 'power.battChargeLevel'));
    if (p === undefined || p < 0 || p > 100) return null;
    if (/no.?battery/i.test(String(pick(j, 'power.batteryState') ?? ''))) return null; // M1 شغال بدون بطارية: يرجّع 0
    const ch = pick(j, 'power.charging');
    const state = String(pick(j, 'power.batteryState') ?? '');
    const src = String(pick(j, 'power.battChargeSource') ?? '');
    const tC = num(pick(j, 'power.batteryTemperature'));
    return {
      percent: p, charging: ch === true || ch === 'true' || /charging/i.test(state),
      plugged: !!src && !/none|battery/i.test(src) ? true : undefined, tempC: tC && tC > 0 && tC < 100 ? tC : undefined,
    };
  }

  async getDevices(): Promise<ConnectedDevice[]> {
    const j = await this.ensure();
    return devicesFrom(j, blackListFrom(j));
  }
  async getBlockedDevices(): Promise<ConnectedDevice[]> {
    return blackListFrom(await this.ensure()).map(b => ({ mac: b.MAC, name: b.name, blocked: true }));
  }

  /** حظر جهاز من الواي فاي (القائمة السوداء) — نفس «حظر» في خريطة الشبكة بصفحته (/Forms/wifiACL) */
  async blockDevice(mac: string, block: boolean, name?: string): Promise<void> {
    const MAC = mac.toUpperCase();
    const list = blackListFrom(await this.ensure(true));
    if (block) {
      if (list.some(b => b.MAC === MAC)) return;
      await this.write({ action: 'create', 'wifi.acEntry.type': 'black', 'wifi.newACentry.MAC': MAC, 'wifi.newACentry.name': (name || MAC).slice(0, 32), 'wifi.accessControl': 'BlackList' }, { path: '/Forms/wifiACL', wifi: true });
    } else {
      const hit = list.find(b => b.MAC === MAC);
      if (!hit) return;
      await this.write({ 'wifi.accessBlackList.deleteId': hit.id }, { wifi: true });
    }
    await this.sleep(2500);
    let now: { MAC: string }[] = [];
    try { now = blackListFrom(await this.model(true)); } catch { return; /* الواي فاي يعيد تشغيله — ما نقدر نتأكد الحين */ }
    if (block !== now.some(b => b.MAC === MAC)) throw new Error(block ? 'الراوتر قبل الأمر بس الجهاز ما انضاف للقائمة السوداء' : 'الراوتر قبل الأمر بس الجهاز باقي في القائمة السوداء');
  }

  async reboot(): Promise<void> {
    await this.write({ 'general.shutdown': 'restart' });
  }

  /** آي بي جديد: قطع البيانات ورجوعها (wwan.connect "0" ← DefaultProfile — زر الاتصال في صفحته) */
  async reconnectData(opts?: { holdSecs?: number }): Promise<void> {
    await this.write({ 'wwan.connect': '0' });
    await this.sleep(Math.max(2, opts?.holdSecs ?? 3) * 1000);
    await this.write({ 'wwan.connect': 'DefaultProfile' });
    for (let i = 0; i < 15; i++) {
      await this.sleep(2000);
      try { if (connectedOf(await this.model(true))) return; } catch {}
    }
    throw new Error('قطعنا البيانات ورجّعناها بس الراوتر ما اتصل للحين — انتظر شوي أو اضغط «اتصال» من صفحته');
  }

  async listSms(box?: 'inbox' | 'sent'): Promise<SmsMessage[]> {
    if (box === 'sent') return [];
    return smsFrom(await this.ensure());
  }
  async markSmsRead(index: string): Promise<void> { await this.write({ 'sms.readId': index }); }
  async deleteSms(index: string): Promise<void> { await this.write({ 'sms.deleteId': index }); }
  async sendSms(phone: string, text: string): Promise<void> {
    const j = await this.ensure(true);
    if (pick(j, 'sms.sendEnabled') === false || pick(j, 'sms.sendEnabled') === 'false') throw noChange('راوترك مقفول عليه إرسال الرسائل من الشركة');
    await this.write({ 'sms.sendMsg.receiver': phone, 'sms.sendMsg.text': text, 'sms.sendMsg.clientId': 'webUi', action: 'send' }, { path: '/Forms/smsSendMsg' });
  }

  /**
   * مركز التحكم + شبكات الواي فاي. أسماء الجهاز (model.json، ١٢ ديسمبر): الأساسية `wifi.SSID` · الثانية (5GHz في Dual) `wifi.guest.*`
   * · الضيوف/Arlo `wifi.aux.*` — الفورم يكتب wifi.primary/secondary/guestAP بس script.js يرسلها بأسماء الجهاز (دالة j: wifi.SSID + wifi.guest.SSID).
   */
  async getExtras(): Promise<RouterExtras> {
    const j = await this.ensure();
    const nets = wifiNetsFrom(j);
    const x: RouterExtras = { ...urlf.ngUrlRead(j) };
    if (nets.length) x.wifiNets = nets;
    const upnp = pick(j, 'router.UPNPenabled');
    if (upnp !== undefined && pick(j, 'router.UPNPsupported') !== false) x.upnp = upnp === true || upnp === 'true';
    const dmzOn = pick(j, 'router.DMZenabled');
    if (dmzOn !== undefined) x.dmz = { on: dmzOn === true || dmzOn === 'true', ip: String(pick(j, 'router.DMZaddress') ?? '') };
    const led = pick(j, 'general.LEDenabled');
    if (led !== undefined) x.led = led === true || led === 'true';
    const up = num(pick(j, 'general.upTime'));
    if (up !== undefined) x.uptime = uptimeText(up);
    const bat = num(pick(j, 'power.battChargeLevel'));
    const t = num(pick(j, 'general.devTemperature'));
    x.health = {
      ...(bat !== undefined ? { battery: bat } : {}),
      charging: pick(j, 'power.charging') === true,
      ...(t !== undefined && t > 0 ? { tempC: t } : {}),
      throttle: pick(j, 'power.deviceTempCritical') === true || /critical|high/i.test(String(pick(j, 'wwan.thermalState') ?? '')),
    };
    return x;
  }

  private urlIo(): urlf.NgIo { return { model: () => this.ensure(true), write: (f, path) => this.write(f, { path }) }; }
  async setUrlBlocks(list: { url: string; macs: string[] }[]): Promise<void> { await urlf.ngUrlSet(this.urlIo(), list); }
  async enableUrlFilter(): Promise<void> { await urlf.ngUrlOn(this.urlIo()); }
  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    if (password !== undefined && password !== '' && (password.length < 8 || password.length > 63)) throw noChange('كلمة الواي فاي لازم تكون من ٨ إلى ٦٣ حرف');
    const fields = wifiFields(names, password);
    if (!Object.keys(fields).length) throw noChange('ما فيه تغيير');
    await this.write(fields, { wifi: true });
  }

  /** UPnP — form_other في صفحته (الراوتر يعيد التشغيل بعدها) */
  async setUpnp(on: boolean): Promise<void> {
    await this.write({ 'router.UPNPenabled': on ? 'true' : 'false' }, { restart: true });
  }
  /** DMZ — router.DMZenabled + router.DMZaddress (نفس form_other — إعادة تشغيل) */
  async setDmz(on: boolean, ip: string): Promise<void> {
    if (on && !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) throw noChange('اختر جهاز له آي بي');
    await this.write(on ? { 'router.DMZenabled': 'true', 'router.DMZaddress': ip } : { 'router.DMZenabled': 'false' }, { restart: true });
  }
  /** وميض أنوار الجهاز — modal_led_settings (general.LEDenabled) */
  async setLed(on: boolean): Promise<void> {
    await this.write({ 'general.LEDenabled': on ? 'true' : 'false' });
    await this.sleep(1200);
    const got = pick(await this.model(true), 'general.LEDenabled');
    if ((got === true || got === 'true') !== on) throw new Error('general.LEDenabled: الراوتر قبل الأمر بس القراءة ما تغيّرت');
  }

  async getDeviceDetails(): Promise<DeviceDetails> {
    const j = await this.ensure();
    const model = str(pick(j, 'general.model'));
    if (model) this.name = `Netgear ${model}`;
    return {
      model: model ? `Netgear Nighthawk ${model}` : this.name,
      imei: str(pick(j, 'general.IMEI')),
      software: `${str(pick(j, 'general.FWversion')) ?? 'netgear'}|netgear-pages-2`,
      hardware: str(pick(j, 'general.HWversion')),
      wanIp: str(pick(j, 'wwan.IP')),
      operator: str(pick(j, 'wwan.registerNetworkDisplay')),
      simStatus: str(pick(j, 'sim.status')),
    };
  }

  /* ═══ مزايا تجريبية — كل الأوامر من script.js حقه ═══ */
  async getLabs(): Promise<LabItem[]> {
    const j = await this.ensure();
    const items: LabItem[] = [];
    const regions = bandRegionsFrom(j);
    if (regions.length > 1) items.push({
      id: 'bandregion', group: 'الترددات', kind: 'choice', title: 'باقة الترددات', cmd: 'wwan.bandRegion.setIndex',
      desc: 'راوترك ما يسمح تختار تردد واحد — يختار بين باقات جاهزة من الشركة المصنّعة (مثل صفحته: الشبكة ← النطاق). الراوتر ممكن يقطع النت لحظات.',
      value: regions.find(r => r.current)?.index ?? regions[0].index,
      options: regions.map(r => ({ value: r.index, label: r.name })),
    });
    const scan = netScanFrom(j);
    const status = String(pick(j, 'wwan.netScanStatus') ?? '');
    items.push({
      id: 'netscan', group: 'الشبكة', kind: 'action', title: 'ابحث عن الشبكات (الشركات)', cmd: 'wwan.netScan',
      desc: 'يدوّر على كل الشركات حولك عشان تختار وحدة يدوي. ⚠️ النت ينقطع وقت البحث (دقيقة إلى دقيقتين).',
      confirm: 'النت بينقطع وقت البحث (دقيقة إلى دقيقتين). نكمل؟',
    });
    items.push({
      id: 'netsel', group: 'الشبكة', kind: 'choice', title: 'اختيار الشبكة', cmd: 'wwan.netManual / wwan.netAutomatic',
      desc: scan.length ? 'اختر شركة يدوي، أو «تلقائي» يرجع مثل ما كان.' : `اضغط «ابحث عن الشبكات» أول عشان تطلع القائمة${status ? ` (آخر بحث: ${status})` : ''} — أو اختر «تلقائي».`,
      value: /manual/i.test(String(pick(j, 'wwan.netRegMode') ?? '')) ? (scan.find(s => s.current)?.value ?? 'auto') : 'auto',
      options: [{ value: 'auto', label: 'تلقائي' }, ...scan.filter(s => !s.forbidden).map(s => ({ value: s.value, label: s.label }))],
    });
    const ac = String(pick(j, 'wwan.autoconnect') ?? '');
    if (ac) items.push({
      id: 'roam', group: 'الشريحة', kind: 'toggle', title: 'البيانات وقت التجوال', cmd: 'wwan.autoconnect',
      desc: 'شغّله بس لو شريحتك من خارج البلد — التجوال ممكن يكلّف.', value: ac === 'Always' ? '1' : '0',
    });
    const on = (v: unknown) => v === true || v === 'true';
    const txp = String(pick(j, 'wifi.txPower') ?? '');
    if (txp) items.push({
      id: 'txpower', group: 'الواي فاي', kind: 'choice', title: 'مدى الواي فاي', cmd: 'wifi.txPower',
      desc: 'نفس «نطاق WiFi» في صفحته — «طويل» يوصل أبعد ويصرف بطارية أكثر. الواي فاي يعيد تشغيله.',
      value: txp, options: TX_POWER.map(([v, label]) => ({ value: v, label })),
    });
    if (pick(j, 'router.VPNpassthrough') !== undefined) items.push({
      id: 'vpn', group: 'الشبكة', kind: 'toggle', title: 'عبور VPN', cmd: 'router.VPNpassthrough',
      desc: 'يخلي برامج الـ VPN تشتغل من ورا الراوتر. ⚠️ الراوتر يعيد التشغيل بعد التغيير (مثل صفحته).',
      value: on(pick(j, 'router.VPNpassthrough')) ? '1' : '0',
    });
    if (pick(j, 'mediaserver.dlnaSupported') === true) items.push({
      id: 'dlna', group: 'الشبكة', kind: 'toggle', title: 'مشاركة الوسائط (DLNA)', cmd: 'mediaserver.dlnaEnabled',
      desc: 'يعرض ملفات كرت الذاكرة على التلفزيون والأجهزة. يحتاج UPnP شغّال.',
      value: on(pick(j, 'mediaserver.dlnaEnabled')) ? '1' : '0',
    });
    const rows: { label: string; value: string }[] = [];
    const add = (label: string, v: unknown) => { const s = str(v); if (s) rows.push({ label, value: s }); };
    add('نوع الاتصال', pick(j, 'wwan.connectionText'));
    add('الثانويات (الدمج)', pick(j, 'wwan.ca.SCCcount'));
    add('حالة الحرارة', pick(j, 'wwan.thermalState'));
    add('الشبكة', pick(j, 'wwan.currentNWserviceType'));
    add('التردد الحالي', pick(j, 'wwanadv.curBand'));
    add('جودة الراديو', pick(j, 'wwanadv.radioQuality'));
    add('MCC/MNC', [pick(j, 'wwanadv.MCC'), pick(j, 'wwanadv.MNC')].filter(Boolean).join('/'));
    add('سبب الرفض (EMM)', pick(j, 'wwan.emmRejectCause'));
    add('الفيرموير', pick(j, 'general.FWversion'));
    const prof = (pick(j, 'wwan.profileList') ?? []).find((p: any) => p && p.apn);
    if (prof) add('APN', `${prof.name ?? ''} · ${prof.apn}`);
    add('DNS', [pick(j, 'router.DHCP.DNS1'), pick(j, 'router.DHCP.DNS2')].filter(Boolean).join(' · '));
    const cyc = num(pick(j, 'wwan.dataUsage.generic.dataTransferred'));
    if (cyc !== undefined) add('استهلاك الدورة', `${(cyc / 1073741824).toFixed(2)} GB`);
    add('يوم تجديد الدورة', pick(j, 'wwan.dataUsage.generic.billingDay'));
    const mv = num(pick(j, 'power.batteryVoltage'));
    if (mv) add('جهد البطارية', `${(mv / 1000).toFixed(2)} V`);
    if (rows.length) items.push({ id: 'info', group: 'معلومات', kind: 'info', title: 'تفاصيل من صفحة الراوتر', rows });
    return items;
  }

  async runLab(id: string, value?: string): Promise<string> {
    if (id === 'bandregion') {
      const regions = bandRegionsFrom(await this.ensure(true));
      const hit = regions.find(r => r.index === value);
      if (!hit) throw noChange('الباقة مو موجودة في راوترك');
      if (hit.current) return 'هذي الباقة مختارة أصلاً';
      await this.write({ 'wwan.bandRegion.setIndex': hit.index });
      for (let i = 0; i < 5; i++) {
        await this.sleep(2000);
        try { if (bandRegionsFrom(await this.model(true)).find(r => r.index === hit.index)?.current) return `تم: ${hit.name}`; } catch {}
      }
      throw new Error(`wwan.bandRegion.setIndex: الراوتر قبل الأمر بس القراءة ما تغيّرت`);
    }
    if (id === 'netscan') {
      await this.write({ 'wwan.netScan': 1 });
      for (let i = 0; i < 60; i++) {
        await this.sleep(3000);
        let j: any;
        try { j = await this.model(true); } catch { continue; }
        const st = String(pick(j, 'wwan.netScanStatus') ?? '');
        if (/finished/i.test(st)) { const n = netScanFrom(j).length; return n ? `لقينا ${n} شبكة — اختر من «اختيار الشبكة»` : 'البحث خلص بس ما لقى شبكات'; }
        if (/failed/i.test(st)) throw new Error('wwan.netScan: البحث فشل في الراوتر');
      }
      throw new Error('wwan.netScan: البحث طوّل — جرّب بعد شوي');
    }
    if (id === 'netsel') {
      if (!value || value === 'auto') {
        await this.write({ 'wwan.netAutomatic': 1 });
        return 'رجع تلقائي';
      }
      const scan = netScanFrom(await this.ensure(true));
      if (!scan.some(s => s.value === value)) throw noChange('الشبكة مو في آخر بحث — ابحث من جديد');
      await this.write({ 'wwan.netManual': value });
      await this.sleep(4000);
      return 'تم — لو النت ما رجع خلال دقيقة اختر «تلقائي»';
    }
    if (id === 'roam') {
      const want = value === '1' ? 'Always' : 'HomeNetwork';
      await this.write({ 'wwan.autoconnect': want });
      await this.sleep(1500);
      const got = String(pick(await this.model(true), 'wwan.autoconnect') ?? '');
      if (got !== want) throw new Error(`wwan.autoconnect: الراوتر قبل الأمر بس القراءة «${got}»`);
      return value === '1' ? 'تم التشغيل' : 'تم الإطفاء';
    }
    if (id === 'txpower') {
      if (!TX_POWER.some(([v]) => v === value)) throw noChange('قيمة مو موجودة في صفحته');
      await this.write({ 'wifi.txPower': value! }, { wifi: true });
      await this.sleep(3000);
      try { if (String(pick(await this.model(true), 'wifi.txPower') ?? '') !== value) throw new Error('wifi.txPower: الراوتر قبل الأمر بس القراءة ما تغيّرت'); }
      catch (e: any) { if (/wifi\.txPower/.test(String(e?.message))) throw e; /* الجوال انفصل مع إعادة الواي فاي */ }
      return 'تم — الواي فاي يرجع خلال ثواني';
    }
    if (id === 'vpn') {
      await this.write({ 'router.VPNpassthrough': value === '1' ? 'true' : 'false' }, { restart: true });
      return 'تم — الراوتر يعيد التشغيل (دقيقة تقريباً)';
    }
    if (id === 'dlna') {
      await this.write({ 'mediaserver.dlnaEnabled': value === '1' ? 'true' : 'false' });
      await this.sleep(1500);
      const got = pick(await this.model(true), 'mediaserver.dlnaEnabled');
      if ((got === true || got === 'true') !== (value === '1')) throw new Error('mediaserver.dlnaEnabled: الراوتر قبل الأمر بس القراءة ما تغيّرت');
      return value === '1' ? 'تم التشغيل' : 'تم الإطفاء';
    }
    throw noChange('ميزة مو معروفة');
  }

  /* ═══ الجامع (FULL/AUTH) ═══ */
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    if (NG_DANGER.test(path)) return { ok: false, status: 0, text: '', type: '' };
    try { await this.ensure(); } catch {}
    const r = await this.req(path, { method: 'GET' }, 12000).catch(() => ({ status: 0, url: '', text: '' }));
    const isJson = /\.json(\?|$)/i.test(path);
    const type = isJson ? 'application/json' : /\.js(\?|$)/i.test(path) ? 'application/javascript' : /\.css(\?|$)/i.test(path) ? 'text/css' : 'text/html';
    return { ok: r.status >= 200 && r.status < 400, status: r.status, text: isJson ? scrubModel(r.text) : r.text, type };
  }
  authHeaders(): Record<string, string> { return {}; } // الجلسة في جرة الكوكيز
  afterLoginPages(): string[] {
    return [MODEL_PATH, '/index.html', '/js/NetgearStrings.js', '/static/js/script.js', '/success.json', '/error.json', '/api/model.json'];
  }
}
