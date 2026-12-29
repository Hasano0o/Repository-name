/**
 * زيكسل (NR5103E / NR7101 / FWA505 / LTE5398 … — صفحة «Web-Based Configurator» الجديدة).
 * مرجع: zulufoxtrot/nr7101 v2 (MIT) + ha-zyxel.
 *
 * النسخة الأولى: **قراءة بس** (الإشارة، الدمج، الاستهلاك) + إعادة التشغيل.
 *  - الدخول: GET /getRSAPublickKey ← لو فيه مفتاح: الطلب يتشفّر AES-256-CBC والمفتاح RSA PKCS#1،
 *    والرد يتفك بنفس مفتاح AES. لو ما فيه: JSON عادي.
 *  - البيانات: /cgi-bin/DAL?oid=cellwan_status&sessionkey=…
 *  - كلمة مرور انرفضت ← نتذكرها وما نعيدها (زيكسل يقفل الدخول بعد محاولات).
 */
import { kindOf, saveName, zxKind } from '../hostName';
import * as Crypto from 'expo-crypto';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { RouterDriver, Capability, Uplink, DeviceDetails, Signal, Carrier, Usage, NetworkInfo, SignalSnapshot, CellTower, BandConfig, ConnectedDevice, ActiveLock, RouterExtras, SmsMessage, WifiRadio, LabItem, ApnProfile, CellLockTarget, CellLockState } from '../types';
import { zxLabs, zxRunLab, ZxLabIo } from './labs';
import { zxLockFlags, zxAnyFlag, ZxLockFlags, ZxLockIo, ZxLockSnap, zxLock, zxUnlock, zxLocksOut, zxLockRead, zxLockRestore, zxScanCells, zxLockLabs, zxRunLockLab } from './lock';
import { zxApns, zxApnPayload } from './ca';
import { zxLoginFail } from './loginFail';
import { unesc, zxWlanPayload, zxSecured, zxSmsList, zxSmsBody, zxBlocked, zxBlockPayload, zxAzimuth, ZxAzimuth, zxChannels, zxChannelPayload, ZxWifiVariant } from './extra';
import { LockSnapshot, restoreMismatch } from '../lockSnapshot';
import { noChange } from '../noChange';
import { http } from '../http';
import { diag } from '../../services/diag';
import { buildSnapshot } from '../../utils/snapshot';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import { ModelProfile } from '../models';
import { aesCbcEncrypt, aesCbcDecrypt, b64, unb64, rsaPkcs1Encrypt, utf8, fromUtf8 } from './crypto';
import { zxStatus, ZxStatus, zxWiredWritable, zxwExtras, zxwWlanPayload, zxwOneSsid, zxwSecured, zxwDevices, zxwBlocked, zxwBlockPayload, zxwLanFilterOk, zxwLink, zxwWifiBlocked, zxwWifiDeny, zxNameable, zxNameOf, zxNamePayload } from './wired';
import { zxCells, zxPcc, zxNrMain, zxTac } from './ca';

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : undefined;
};
const neg = (v: unknown, floor = -140) => { const n = num(v); return n !== undefined && n < 0 && n > floor ? n : undefined; };
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
/** "LTE_BC28" → 28 · "NR5G_BAND78"/"n78" → 78 */
const bandOf = (v: unknown) => { const m = str(v).match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : undefined; };

/** موديلات زيكسل بدون شريحة (إيثرنت / DSL / فايبر) — الشريحة عندهم NR / FWA / LTE */
export const zxWiredModel = (m: string): boolean => /^(EX|DX|VMG|AX|PX|EMG|PMG)\d{3,5}/i.test(m.trim());
const ZX_CELL_METHODS = [
  'getSignal', 'getCarriers', 'getSnapshot', 'getNetworkInfo', 'isConnected', 'getUsage', 'getBandConfig', 'setBand', 'setNetworkMode', 'getActiveLock',
  'readLockState', 'restoreLockState', 'restoreAll', 'cellwanDump', 'getApnProfiles', 'setApn', 'getLabs', 'runLab', 'listSms', 'markSmsRead', 'deleteSms', 'sendSms',
  'getAzimuth', 'getCells', 'lockCell', 'unlockCell', 'getCellLocks',
  // أوامر كتابة من صفحات NR/FWA — صيغة EX تختلف، فبديلها من wired.ts (attachWired)
  'getExtras', 'setWifiNames', 'setBandOn', 'setUpnp', 'setDmz', 'setGuest', 'getBlockedDevices', 'blockDevice',
] as const;

/** اللي تركّبه attachWired بدل دوال NR/FWA — تنشال لو انربط نفس الدرايفر براوتر شريحة */
const WIRED_METHODS = ['getMods', 'getNetworkInfo', 'getExtras', 'setWifiNames', 'setBandOn', 'setGuest', 'getBlockedDevices', 'blockDevice'] as const;

const zzz = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export class ZyxelDriver implements RouterDriver {
  id = 'zyxel';
  name = 'Zyxel';
  capabilities: Capability[] = ['signal', 'reboot', 'usage', 'devices', 'bandLock', 'sms', 'block'];

  private host = '';
  private user = 'admin';
  private password = '';
  private sessionkey = '';
  private rsaPem: string | null | undefined;
  private aesKey: Uint8Array = new Uint8Array(32);
  private iv: Uint8Array = new Uint8Array(32);

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private hdr(extra: Record<string, string> = {}) {
    return { Accept: 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest', Referer: this.base() + '/', ...extra };
  }

  async detect(host: string): Promise<boolean> {
    this.host = host;
    try {
      const r = await http(this.base() + '/getBasicInformation', { headers: this.hdr() }, 4000);
      const j: any = await r.json();
      return j?.result === 'ZCFG_SUCCESS';
    } catch {
      return false;
    }
  }

  private prof: { host: string; p: ModelProfile } | null = null;
  async identify(): Promise<ModelProfile | null> {
    // EX: صفحة التعريف نفسها تعلّق لما الراوتر مشغول — الموديل ما يتغيّر، قراءة وحدة تكفي
    if (this.noModem && this.prof?.host === this.host) return this.prof.p;
    try {
      const r = await http(this.base() + '/getBasicInformation', { headers: this.hdr() }, 4000);
      const txt = await r.text();
      const m = txt.match(/\b((?:NR|FWA|LTE|AX|VMG|EX|DX|PX|EMG|PMG)\d{3,5}[A-Z0-9-]*(?:\s*5G)?(?:\s*V\d)?)\b/i);
      const label = m ? 'Zyxel ' + m[1] : 'Zyxel';
      // اشتغلت عند أعضاء (ملفات FULL ٣١ أكتوبر): NR5103E — الدخول والإشارة وتثبيت ترددات 4G (PUT cellwan_band انقبل)؛
      // FWA505 — الدخول والإشارة. غيرها (ومنها NR5103EV2) يبقى غير مؤكد لين يوصلنا منه
      const verified = /^(NR5103E|FWA505)$/i.test(m?.[1] ?? '') || undefined;
      const wired = zxWiredModel(m?.[1] ?? '');
      const p: ModelProfile = {
        id: 'zyxel-' + (m ? m[1].toLowerCase() : 'generic'), label, brand: 'zyxel', tech: wired || /LTE/i.test(m?.[1] ?? '') ? '4G' : '5G', verified,
        ...(wired ? { note: 'راوتر واي فاي من زيكسل — ما فيه شريحة، فما فيه إشارة ولا أبراج ولا ترددات. المتاح: الأجهزة المتصلة وقناة الواي فاي (عرض) وإعادة التشغيل.' } : {}),
      };
      if (m) this.prof = { host: this.host, p };
      return p;
    } catch { return null; }
  }

  private async rsaKey(): Promise<string | null> {
    if (this.rsaPem !== undefined) return this.rsaPem;
    try { await http(this.base() + '/GetInfoNoLogin', { headers: this.hdr() }, 5000); } catch {}
    try {
      const r = await http(this.base() + '/getRSAPublickKey', { headers: this.hdr({ 'If-Modified-Since': 'Thu, 01 Jun 1970 00:00:00 GMT' }) }, 5000);
      const j: any = await r.json();
      const k = str(j?.RSAPublicKey);
      this.rsaPem = k && k !== 'None' ? k : null;
    } catch { this.rsaPem = null; }
    return this.rsaPem;
  }

  private encrypt(obj: unknown, aesKey = this.aesKey, iv = this.iv): string {
    const content = aesCbcEncrypt(aesKey, iv, utf8(JSON.stringify(obj)));
    const key = rsaPkcs1Encrypt(this.rsaPem!, utf8(b64(aesKey)), n => Crypto.getRandomBytes(n));
    return JSON.stringify({ content: b64(content), key: b64(key), iv: b64(iv) });
  }
  /**
   * زيكسل بدون شريحة (EX/DX): أوامر الحفظ مثل app.js حق EX3301-T0 بالضبط — المفتاح في ترويسة CSRFToken مو في الرابط،
   * والجسم {content, iv} بدون key. بدونها الراوتر يرد 403 فاضي (عضو EX3301-T0 ٢٨ ديسمبر · DX3300-T1 ٢٩ نوفمبر).
   */
  private wiredWrite(used: string, body?: unknown, pem?: string | null, aesKey = this.aesKey): { headers: Record<string, string>; body?: string } {
    const headers = this.hdr({ CSRFToken: used, Origin: this.base(), 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' });
    if (body === undefined) return { headers };
    if (!pem) return { headers, body: JSON.stringify(body) };
    const iv = Crypto.getRandomBytes(32);
    return { headers, body: JSON.stringify({ content: b64(aesCbcEncrypt(aesKey, iv, utf8(JSON.stringify(body)))), iv: b64(iv) }) };
  }
  private decrypt(j: any, aesKey = this.aesKey): any {
    if (!j || typeof j !== 'object' || !j.content || !j.iv) return j;
    const plain = aesCbcDecrypt(aesKey, unb64(j.iv), unb64(j.content));
    return JSON.parse(fromUtf8(plain));
  }
  /**
   * دخول واحد بس في نفس الوقت (تقرير NR5103EV2 ٣٠ أكتوبر: ٥ UserLogin بنفس اللحظة ← كل دخول يغيّر مفتاح AES
   * ويلغي الجلسة اللي قبله ← الردود ما تنفك و/cgi-bin/DAL يرد 401 ← «كلمة المرور غلط» وهي صحيحة).
   */
  private loginP: Promise<void> | null = null;
  private loginKey = '';
  private ensure(): Promise<void> {
    if (this.sessionkey) return Promise.resolve();
    return this.login(this.host, this.user, this.password);
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    const k = `${host}\n${username || 'admin'}\n${password}`;
    if (this.loginP && this.loginKey === k) return this.loginP;
    this.loginKey = k;
    const p = this.loginOnce(host, username, password, opts);
    this.loginP = p;
    try { await p; } finally { if (this.loginP === p) this.loginP = null; }
  }
  private async loginOnce(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    this.host = host;
    this.user = username || 'admin';
    this.password = password || '';
    if (!this.password) throw new Error('نحتاج كلمة مرور الراوتر');
    const fp = bytesToHex(sha256(utf8ToBytes('bandly-zx:' + this.user + ':' + this.password)));
    // «zx2»: قبل ٢٨ ديسمبر كان القفل وزحمة الجلسات ينحفظون «كلمة غلط» — نبدأ من جديد
    const badKey = 'zx2:' + host;
    if (!(opts?.fresh || opts?.lastTry) && await isBadPassword(badKey, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل الدخول. حدّثها من إعدادات الراوتر.');
    }
    const pem = await this.rsaKey();
    // مفتاح هالدخول محلي — ما نحطه للجلسة إلا لما ينجح (ما يخرب طلبات شغالة)
    const aesKey = Crypto.getRandomBytes(32);
    const iv = Crypto.getRandomBytes(32);
    const params = {
      Input_Account: this.user,
      Input_Passwd: b64(utf8(this.password)),
      currLang: 'en',
      RememberPassword: 0,
      SHA512_password: false,
    };
    const body = pem ? this.encrypt(params, aesKey, iv) : JSON.stringify(params);
    const r = await http(this.base() + '/UserLogin', {
      method: 'POST',
      headers: this.hdr({ 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', Origin: this.base(), Referer: this.base() + '/login' }),
      body,
    }, 10000);
    let j: any = null;
    try { j = this.decrypt(await r.json(), aesKey); } catch {}
    const key = str(j?.sessionkey);
    if (r.status !== 200 || !key) {
      const no = zxLoginFail(j);
      diag(`[zyxel] UserLogin → ${r.status} · ${no.kind}${no.secs ? ` · ${no.secs}ث` : ''}`);
      if (no.kind === 'locked') throw new Error(`الراوتر قافل الدخول بعد محاولات غلط — انتظر ${Math.max(1, Math.ceil((no.secs ?? 300) / 60))} دقيقة وجرّب.`);
      if (no.kind === 'busy') throw new Error('فيه جهاز ثاني داخل صفحة الراوتر — سكّرها منه وجرّب بعد دقيقة.');
      if (no.kind === 'other' && r.status !== 401) throw new Error(`الراوتر ما كمّل الدخول (HTTP ${r.status}) — جرّب بعد شوي، ولو تكرر اضغط «أرسل الخطأ للمطوّر».`);
      await markBadPassword(badKey, fp);
      throw new Error('كلمة المرور أو اسم المستخدم غلط (زيكسل يستخدم اسم مستخدم غالباً admin). تأكد منها — ما بنجرّب مرة ثانية لحالنا.');
    }
    await markBadPassword(badKey, null);
    this.aesKey = aesKey;
    this.iv = iv;
    this.sessionkey = key;
    await this.checkModem();
    if (!this.noModem) await this.attachLocks();
  }

  /**
   * EX/DX/VMG/AX/PX = راوترات كيبل/DSL/فايبر بدون شريحة على نفس واجهة NR/FWA (عضو EX3301-T0 ٢٦ ديسمبر):
   * cellwan_status يرجع فاضي ← كنا نقول «الأبراج طايحة — رجّع الإشارة» والراوتر شغّال.
   * شرطين مع بعض: الموديل من العائلة + الراوتر رد بقراءة خلوية فاضية (لو راكب مودم USB تبقى الشبكة ظاهرة).
   * أي شك (ما قرينا الموديل / خطأ في الرد) ← يبقى راوتر شريحة مثل قبل.
   */
  noModem = false;
  private modemHost = '';
  private async checkModem(): Promise<void> {
    if (this.modemHost === this.host) return; // انعرف — ما نعيد الفحص مع كل تجديد جلسة
    this.setNoModem(false);
    const model = (await this.identify().catch(() => null))?.label.replace(/^Zyxel\s*/i, '') ?? '';
    if (!model) return;
    if (!zxWiredModel(model)) { this.modemHost = this.host; return; }
    // بدون إعادة: إحنا وسط الدخول — ensure() هنا ينتظر نفسه
    let st: Record<string, any> | null;
    try { st = await this.dal('cellwan_status', false); } catch { if ((await this.guiFlags()).cellwan !== false) return; st = null; }
    if (st && ['INTF_Status', 'INTF_Current_Access_Technology', 'INTF_Current_Band', 'INTF_RSRP', 'INTF_IMEI'].some(k => str(st![k]) && str(st![k]) !== '0')) return;
    diag(`[zyxel] ${model}: بدون شريحة — نخفي الإشارة والأبراج`);
    this.modemHost = this.host;
    this.setNoModem(true);
    this.attachWired(model);
  }
  /** نظلّل دوال الشبكة الخلوية على هالجلسة بس — الشاشات تشيك وجود الدالة فتطلع صفحة «راوتر واي فاي» */
  private setNoModem(on: boolean): void {
    this.noModem = on;
    if (!on) {
      this.getUplink = undefined; this.getDeviceDetails = undefined;
      for (const k of WIRED_METHODS) delete (this as any)[k];
    }
    for (const k of ZX_CELL_METHODS) { if (on) (this as any)[k] = undefined; else if (Object.prototype.hasOwnProperty.call(this, k) && (this as any)[k] === undefined) delete (this as any)[k]; }
    this.capabilities = on ? ['reboot', 'devices'] : ['signal', 'reboot', 'usage', 'devices', 'bandLock', 'sms', 'block'];
  }

  // ─── زيكسل بدون شريحة: خط النت والواي فاي والضيوف وإيقاف النت عن جهاز (wired.ts — من صفحة EX3301-T0) ───
  getUplink?: () => Promise<Uplink | null>;
  getDeviceDetails?: () => Promise<DeviceDetails>;
  private stP: { at: number; p: Promise<ZxStatus | null> } | null = null;
  /** الصفحة تقرا الخط والتفاصيل والاتصال مع بعض — طلب واحد يكفيها */
  private wiredStatus(): Promise<ZxStatus | null> {
    if (this.stP && Date.now() - this.stP.at < 20000) return this.stP.p;
    const p = this.dalList('status').then(l => zxStatus(l[0]));
    this.stP = { at: Date.now(), p };
    p.catch(() => { if (this.stP?.p === p) this.stP = null; });
    return p;
  }
  private lhP: { at: number; p: Promise<any> } | null = null;
  /** الأجهزة والمحظورين من نفس الرد — طلب واحد للاثنين */
  private wiredHosts(fresh = false): Promise<any> {
    if (!fresh && this.lhP && Date.now() - this.lhP.at < 8000) return this.lhP.p;
    const p = this.dalList('lanhosts').then(l => l[0] ?? {});
    this.lhP = { at: Date.now(), p };
    p.catch(() => { if (this.lhP?.p === p) this.lhP = null; });
    return p;
  }
  private attachWired(model: string): void {
    const me = this as any;
    this.stP = null; this.lhP = null;
    me.getMods = async () => null; // فحص صفحة OpenWrt المخفية يزحمه وهو مو معدّل
    this.getUplink = async () => (await this.wiredStatus())?.uplink ?? null;
    me.getNetworkInfo = async (): Promise<NetworkInfo> => ({ connected: (await this.wiredStatus())?.connected });
    this.getDeviceDetails = async () => { const x = await this.wiredStatus(); return { model: x?.model ?? model, software: x?.software, wanIp: x?.uplink.wanIp, dns: x?.dns }; };
    if (!zxWiredWritable(model)) return;
    const n24 = async () => Number((await this.guiFlags()).TOTAL_INTERFACE_24G) || 4;
    const wlan = async () => { const n = await n24(); return { n, list: await this.dalList('wlan') }; };
    const save = async (body: unknown[] | null, ok: (l: any[]) => boolean) => {
      if (!body) throw noChange('حماية شبكتك من نوع ما نعرفه — غيّرها من صفحة الراوتر. ما غيّرنا شي.');
      await this.dalReq('PUT', 'wlan', body);
      await this.wlCheck();
      // جوال العضو ممكن ينفصل عن الواي فاي هنا — ما قدرنا نقرأ = ما نقول فشل
      const after = await this.dalList('wlan').catch(() => null);
      if (after?.length && !ok(after)) throw new Error('الراوتر قبل الأمر بس الإعداد ما تغيّر');
    };
    me.getExtras = async (): Promise<RouterExtras> => { const { n, list } = await wlan(); return zxwExtras(list, n); };
    me.setWifiNames = async (names: { index: string; name: string }[], password?: string): Promise<void> => {
      for (const x of names) { const v = x.name.trim(); if (!v || utf8(v).length > 32) throw noChange('اسم الشبكة لازم يكون من ١ إلى ٣٢ حرف — ما غيّرنا شي.'); }
      if (password !== undefined && !/^[!-~]{8,32}$/.test(password)) throw noChange('كلمة الواي فاي في راوترك من ٨ إلى ٣٢ حرف إنجليزي أو رقم بدون مسافات — ما غيّرنا شي.');
      const { n, list } = await wlan();
      const one = zxwOneSsid(list[0]);
      if (password && (!zxwSecured(list[n]) || (!one && !zxwSecured(list[0])))) throw noChange('شبكتك مفتوحة بدون حماية — فعّل الحماية من صفحة الراوتر أول. ما غيّرنا شي.');
      const nm = (i: string) => names.find(x => x.index === i)?.name.trim();
      const five = { name: one ? nm('1') : nm('5'), pass: password }, two = { name: nm('1'), pass: password };
      await save(zxwWlanPayload(list, n, { two, five }), l => (!five.name || l[n]?.SSID === five.name) && (one || !two.name || l[0]?.SSID === two.name));
    };
    me.setBandOn = async (band: '2.4' | '5', on: boolean): Promise<void> => {
      const { n, list } = await wlan();
      const i = band === '2.4' ? 0 : n;
      if (!!list[i]?.wlEnable === on) return;
      await save(zxwWlanPayload(list, n, band === '2.4' ? { two: { on } } : { five: { on } }), l => !!l[i]?.wlEnable === on);
    };
    me.setGuest = async (on: boolean): Promise<void> => {
      const { n, list } = await wlan();
      if (!list[1] || !list[n + 1]) throw noChange('راوترك ما فيه شبكة ضيوف — ما غيّرنا شي.');
      await save(zxwWlanPayload(list, n, { two: { on }, five: { on } }, true), l => !!l[1]?.wlEnable === on);
    };
    me.getBlockedDevices = async (): Promise<ConnectedDevice[]> => {
      const o = await this.wiredHosts(), out = zxwBlocked(o);
      const more = [...zxwWifiBlocked(await this.dalList('wifi_macfilter').catch(() => [])), ...zxBlocked((await this.dalList('macfilter').catch(() => []))[0]).map(d => d.mac)];
      for (const mac of more) if (!out.some(d => d.mac === mac)) out.push({ ...(zxwDevices(o).find(d => d.mac === mac) ?? { mac }), blocked: true });
      return out;
    };
    me.blockDevice = async (mac: string, block: boolean, name?: string): Promise<void> => {
      const o = await this.wiredHosts(true), body = zxwBlockPayload(o, mac, block);
      if (!body && block) throw noChange('الجهاز مو في قائمة راوترك الحين — ما غيّرنا شي.');
      if (body) {
        await this.dalReq('PUT', 'lanhosts', body);
        const read = async () => zxwBlocked(await this.wiredHosts(true)).some(d => d.mac === mac.toUpperCase());
        let after = await read();
        if (after !== block) { await zzz(2500); after = await read(); }
        if (after !== block) throw new Error('الراوتر قبل أمر الحظر بس القائمة ما تغيّرت');
      }
      await this.wiredFilter(mac, block, zxwLink(o, mac), name);
    };
    this.capabilities = ['reboot', 'devices', 'block'];
  }
  /**
   * علامة Internet_Blocking لحالها ما قطعت النت عند عضو (٢٨ ديسمبر) ← نمنع الجهاز نفسه: واي فاي = wifi_macfilter لكل شبكة شغالة،
   * كيبل = macfilter. فك الحظر يشيله من الثنتين. الواي فاي ممكن يعيد التشغيل بعد كل أمر ← ننتظر ونعيد مرة.
   */
  private async wiredFilter(mac: string, block: boolean, link: 'wifi' | 'wired' | null, name?: string): Promise<void> {
    const put = async (oid: string, b: unknown) => {
      try { await this.dalReq('PUT', oid, b); } catch (e) {
        if (/الراوتر رفض/.test(String((e as any)?.message))) throw e;
        await zzz(8000); await this.dalReq('PUT', oid, b);
      }
    };
    const fail = (why: string) => new Error(`الراوتر سجّل الحظر بس ما قدرنا نفصل الجهاز: ${why}`);
    if (!block || link !== 'wired') {
      const plan = async () => zxwWifiDeny(await this.dalList('wlan'), await this.dalList('wifi_macfilter'), mac, block);
      const p = await plan();
      diag(`[zyxel] فلتر الواي فاي: ${p ? `${p.puts.length} شبكة · سماح ${p.allow}${p.full ? ' · ممتلئ' : ''}` : 'شكله مختلف'} · الجهاز ${link ?? '؟'}`);
      if (block && link === 'wifi') {
        if (!p) throw fail('صفحة فلتر الواي فاي في راوترك مختلفة عن اللي نعرفها.');
        if (p.full) throw fail('قائمة فلتر الواي فاي ممتلئة (25 جهاز).');
        if (p.allow) throw fail('فلتر الواي فاي في راوترك على «السماح فقط» — شيل الجهاز من قائمته في صفحة الراوتر.');
      }
      for (const b of p?.puts ?? []) await put('wifi_macfilter', b);
      if (p?.puts.length) {
        await zzz(2000);
        const left = await plan().catch(() => null); // ما قدرنا نقرأ = ما نقول فشل
        if (left?.puts.length) throw block ? fail('فلتر الواي فاي ما انحفظ.') : new Error('الجهاز لسا في فلتر الواي فاي — جرّب فك الحظر مرة ثانية');
      }
    }
    if (!block || link === 'wired') {
      const o = (await this.dalList('macfilter').catch(() => []))[0];
      if (block && !zxwLanFilterOk(o)) throw fail('فلتر الكيبل في راوترك عليه إعداد خاص. عدّله من صفحة الراوتر: Security ← MAC Filter.');
      const b = o ? zxBlockPayload(o, mac, block, name?.replace(/\s+/g, '-')) : null;
      if (b) await put('macfilter', b);
    }
  }
  /** صفحات الإعدادات (القناة، UPnP، DMZ، فتح المنافذ) في ملفات منفصلة ما توصلنا مع app.js — أسماؤها من manifest.js */
  afterLoginPages(): string[] {
    return this.noModem ? ['networksetting', 'security', 'systemmonitor', 'maintenance'].map(x => `/static/js/app.${x}.js`) : [];
  }

  // ─── تثبيت الخلية / فحص الخلايا / eSIM (FWA505 بفيرموير أحدث) — تظهر بس لو أعلام الصفحة تقول مدعومة ───
  lockCell?: (t: CellLockTarget) => Promise<void>;
  unlockCell?: (tech?: 'LTE' | 'NR') => Promise<void>;
  getCellLocks?: () => Promise<CellLockState[]>;
  getCells?: () => Promise<CellTower[]>;
  private lk: ZxLockFlags | null = null;
  private async attachLocks(): Promise<void> {
    if (this.lk) return;
    const f = await this.guiFlags();
    if (!Object.keys(f).length) { this.flags = null; return; } // ما انقرت ← نعيدها مع الدخول الجاي
    const lk = this.lk = zxLockFlags(f);
    if (!zxAnyFlag(lk)) return;
    const msg = `4G ${lk.lte ? '✓' : '✗'} · 5G ${lk.nr ? '✓' : '✗'} · فحص ${lk.scan ? '✓' : '✗'} · eSIM ${lk.esim ? '✓' : '✗'}`;
    diag(`[zyxel] تثبيت الخلية: ${msg}`);
    try { void require('../../services/errors').reportStat('zx-lock', msg, 'Zyxel'); } catch {}
    const io = this.lockIo();
    if (lk.lte || lk.nr) {
      this.lockCell = async t => zxLock(io, lk, t, str((await this.dal('cellwan_status'))?.INTF_Current_Access_Technology));
      this.unlockCell = tech => zxUnlock(io, lk, tech);
      this.getCellLocks = async () => zxLocksOut(lk.lte ? await io.get('cellwan_lock') : null, lk.nr ? await io.get('cellwan_nr_lock') : null);
    }
    if (lk.scan) this.getCells = async () => {
      const sig = await this.getSignal().catch(() => null);
      return zxScanCells(await io.get('cellwan_qscan').catch(() => null), sig);
    };
  }
  private lockIo(): ZxLockIo {
    return {
      get: async oid => (await this.dalList(oid))[0] ?? null,
      send: async (method, oid, body) => { await this.dalReq(method, oid, body); },
      wait: ms => new Promise(r => setTimeout(r, ms)),
    };
  }

  /**
   * الراوتر يبدّل مفتاح الجلسة مع الردود (NR5103EV2 — app.js: بعد فك أي رد cgi-bin
   * «if(v.sessionkey) localStorage.setItem("zySessionKey", v.sessionkey)»). كنا نتجاهله ← أول PUT بعد الدخول 200
   * واللي بعده 403 بالمفتاح القديم (تقرير nrdual ١٢ نوفمبر: PUT 200 ← PUT 403 ← دخول force ← PUT 200).
   */
  private rotate(j: any, used: string): void {
    const k = str(j?.sessionkey);
    if (k && this.sessionkey === used) this.sessionkey = k;
  }

  async logout(): Promise<void> {
    if (!this.sessionkey) return;
    try { await http(`${this.base()}/cgi-bin/UserLogout?sessionkey=${this.sessionkey}`, { headers: this.hdr() }, 5000); } catch {}
    this.sessionkey = '';
  }

  /**
   * EX3301-T0 (تشخيص عضو ٢٦ ديسمبر): كل قراءة ٢٫٥–٤ ث لحالها، ومع بعض وصلت ١٥ ث وطاحت بالمهلة ← الشاشة تعلّق.
   * بدون شريحة: طلب واحد في نفس الوقت، والمهلة تبدأ من دوره. راوترات الشريحة مثل ما هي.
   */
  private static lines = new Map<string, Promise<unknown>>(); // لكل عنوان — شاشة «إضافة راوتر» لها نسخة ثانية من الدرايفر
  private gate<T>(f: () => Promise<T>): Promise<T> {
    if (!this.noModem) return f();
    const k = this.base();
    const p = (ZyxelDriver.lines.get(k) ?? Promise.resolve()).then(f, f);
    ZyxelDriver.lines.set(k, p.catch(() => {}));
    return p;
  }
  private wait(ms: number): number { return this.noModem ? 25000 : ms; }

  private async dal(oid: string, again = true): Promise<Record<string, any> | null> {
    await this.ensure();
    // المفتاح ينقرأ وقت الدور — لو تجددت الجلسة وهو ينتظر ما نرسل القديم
    const { r, used, aesKey } = await this.gate(async () => {
      const used = this.sessionkey, aesKey = this.aesKey;
      const r = await http(`${this.base()}/cgi-bin/DAL?oid=${oid}&sessionkey=${used}`, { headers: this.hdr() }, this.wait(8000));
      return { r, used, aesKey };
    });
    // 401: الجلسة انتهت — لو طلب ثاني جدّدها خلاص نستخدم الجديدة بدون دخول زايد
    if (r.status === 401 && again) { if (this.sessionkey === used) this.sessionkey = ''; return this.dal(oid, false); }
    let j: any;
    try { j = this.decrypt(await r.json(), aesKey); } catch {
      if (again) { if (this.sessionkey === used) this.sessionkey = ''; return this.dal(oid, false); }   // مفتاح AES ما يطابق الجلسة
      throw new Error('رد غير مفهوم من الراوتر');
    }
    this.rotate(j, used);
    if (j?.result !== 'ZCFG_SUCCESS' || !Array.isArray(j.Object)) return null;
    return j.Object[0] ?? null;
  }

  async getSignal(): Promise<Signal> {
    const c = (await this.dal('cellwan_status')) ?? {};
    // NR5103EV2: الخانات قوائم للدمج كله (أول عنصر = الأساسي) — zxPcc
    const pcc = zxPcc(c);
    const b = pcc?.band;
    const nsaBand = bandOf(c.NSA_Band);
    const nrOn = !!c.NSA_Enable && (neg(c.NSA_RSRP) !== undefined || !!nsaBand);
    const sinr = num(c.INTF_SINR);
    const nsinr = num(c.NSA_SINR);
    const lteIsNr = pcc?.tech === 'NR';
    // NR5103EV2: أول 5G في القائمة = الأساسي 5G (مو NSA_Band) — وقراءات NSA له، مثل صفحة الراوتر
    const nm = zxNrMain(c);
    const nmOn = !!nm && (neg(c.NSA_RSRP) !== undefined || num(c.NSA_SINR) !== undefined);
    if (nm) {
      return {
        network: str(c.INTF_Current_Access_Technology) || undefined,
        band: b ? `B${b}` : undefined,
        cellId: str(c.INTF_Cell_ID) || undefined,
        tac: zxTac(c),
        pci: pcc?.pci || undefined,
        earfcn: pcc?.arfcn || undefined,
        rsrp: neg(c.INTF_RSRP),
        rsrq: num(c.INTF_RSRQ),
        sinr: sinr !== undefined && sinr > -20 && sinr < 50 ? sinr : undefined,
        rssi: neg(c.INTF_RSSI),
        cqi: num(c.INTF_CQI),
        nrBand: 'n' + nm.band,
        nrPci: nm.pci || (bandOf(c.NSA_Band) === nm.band ? str(c.NSA_PCI) || undefined : undefined),
        nrArfcn: nm.arfcn || undefined,
        nrRsrp: nmOn ? neg(c.NSA_RSRP) : undefined,
        nrRsrq: nmOn ? num(c.NSA_RSRQ) : undefined,
        nrSinr: nmOn && nsinr !== undefined && nsinr > -20 && nsinr < 50 ? nsinr : undefined,
      };
    }
    return {
      network: str(c.INTF_Current_Access_Technology) || undefined,
      band: b && !lteIsNr ? `B${b}` : undefined,
      cellId: str(c.INTF_Cell_ID) || undefined,
      tac: zxTac(c),
      pci: pcc?.pci || undefined,
      earfcn: pcc?.arfcn || undefined,
      rsrp: neg(c.INTF_RSRP),
      rsrq: num(c.INTF_RSRQ),
      sinr: sinr !== undefined && sinr > -20 && sinr < 50 ? sinr : undefined,
      rssi: neg(c.INTF_RSSI),
      cqi: num(c.INTF_CQI),
      nrBand: nrOn && nsaBand ? 'n' + nsaBand : lteIsNr && b ? 'n' + b : undefined,
      nrPci: nrOn ? str(c.NSA_PCI) || undefined : undefined,
      nrArfcn: nrOn && num(c.NSA_RFCN) ? str(c.NSA_RFCN) : undefined,
      nrRsrp: nrOn ? neg(c.NSA_RSRP) : undefined,
      nrRsrq: nrOn ? num(c.NSA_RSRQ) : undefined,
      nrSinr: nrOn && nsinr !== undefined && nsinr > -20 && nsinr < 50 ? nsinr : undefined,
    };
  }

  async getCarriers(): Promise<Carrier[]> {
    const c = (await this.dal('cellwan_status')) ?? {};
    const out: Carrier[] = [];
    const cells = zxCells(c);
    const pc = cells[0];
    if (pc?.band) out.push({ tech: pc.tech, role: 'PCC', band: pc.band, arfcn: pc.arfcn, pci: pc.pci, rsrp: neg(c.INTF_RSRP), rsrq: num(c.INTF_RSRQ) });
    // باقي القائمة = نواقل ثانوية (NR5103EV2). 4G أول، بعدها 5G بترتيب القائمة — أول 5G = الأساسي 5G
    // ومعه قراءات NSA (عضو ٢٨ نوفمبر: كنا نشيل 5G القائمة ونحط NSA_Band ← n41 أساسي و n78 يختفي)
    const nm = zxNrMain(c);
    for (const x of cells.slice(1)) {
      if (!x.band || x.tech !== 'LTE') continue;
      out.push({ tech: x.tech, role: 'SCC', band: x.band, arfcn: x.arfcn, pci: x.pci });
    }
    if (nm) {
      for (const x of cells.slice(1)) {
        if (!x.band || x.tech !== 'NR') continue;
        out.push(x.band === nm.band && x.arfcn === nm.arfcn
          ? { tech: 'NR', role: 'SCC', band: x.band, arfcn: x.arfcn, pci: x.pci, rsrp: neg(c.NSA_RSRP), rsrq: num(c.NSA_RSRQ) }
          : { tech: 'NR', role: 'SCC', band: x.band, arfcn: x.arfcn, pci: x.pci });
      }
    } else {
      // SA (الأساسي 5G) — نفس السابق بالضبط
      for (const x of cells.slice(1)) {
        if (!x.band || x.tech !== 'NR' || (c.NSA_Enable && bandOf(c.NSA_Band))) continue;
        out.push({ tech: x.tech, role: 'SCC', band: x.band, arfcn: x.arfcn, pci: x.pci });
      }
    }
    // للتأكد من شكوى ٢٨ نوفمبر: القائمة الخام مرة كل ما تتغيّر (تطلع في تقرير «أرسل الخطأ للمطوّر»)
    const bl = `${str(c.INTF_Current_Band)} | RFCN ${str(c.INTF_RFCN)} | NSA_Band ${str(c.NSA_Band) || '—'} | NSA_RFCN ${str(c.NSA_RFCN) || '—'}`;
    if (bl !== this.bandsLogged) { this.bandsLogged = bl; diag(`[zyxel] الترددات خام: ${bl}`); }
    const listed = out.length > 1;
    // SCC_Info: أسماء الحقول تختلف بين الفيرموير — نلقط اللي فيه Band/PCI/RFCN/RSRP
    // صفحة الراوتر نفسها (NR5103EV2) ما تعرض SCC_Info أبداً، فما عندنا دليل على صيغته. شكوى ١٣ نوفمبر:
    // ثبّت B3+n78 والترويسة تعرض B1 و B40 بعد ساعة ← نسجّل الخام مرة لكل جلسة (التقرير يوضّح هل هي
    // نواقل شغالة فعلاً أو خانات مطفية/فاضية)، ونتجاهل الخانة اللي تقول إنها مطفية أو قيمها افتراضية (-140).
    const scc = Array.isArray(c.SCC_Info) ? c.SCC_Info : [];
    const raw = JSON.stringify(scc).slice(0, 600);
    if (scc.length && raw !== this.sccLogged) {
      this.sccLogged = raw;
      diag(`[zyxel] SCC_Info خام: ${raw} · المفضّل: ${this.prefSeen || '—'}`);
    }
    for (const s of listed ? [] : scc) {
      if (!s || typeof s !== 'object') continue;
      const pick = (re: RegExp) => { const k = Object.keys(s).find(x => re.test(x)); return k ? s[k] : undefined; };
      const sb = bandOf(pick(/band/i));
      if (!sb) continue;
      const st = pick(/^(enable|enabled|active|activated|status|state)$/i);
      if (st === false || /^(0|false|inactive|deactivated?|disabled?|idle)$/i.test(str(st))) continue;
      const rp = num(pick(/rsrp/i));
      if (rp !== undefined && rp <= -140) continue;
      out.push({ tech: /NR|n\d/i.test(str(pick(/band/i))) ? 'NR' : 'LTE', role: 'SCC', band: sb, arfcn: str(pick(/rfcn|earfcn|arfcn/i)) || undefined, pci: str(pick(/pci|phy.*cell/i)) || undefined, rsrp: neg(pick(/rsrp/i)) });
    }
    const nb = bandOf(c.NSA_Band);
    if (c.NSA_Enable && nb && !out.some(x => x.tech === 'NR' && x.band === nb)) out.push({ tech: 'NR', role: out.length ? 'SCC' : 'PCC', band: nb, arfcn: num(c.NSA_RFCN) ? str(c.NSA_RFCN) : undefined, pci: str(c.NSA_PCI) || undefined, rsrp: neg(c.NSA_RSRP), rsrq: num(c.NSA_RSRQ) });
    return out;
  }

  private sccLogged = '';
  private bandsLogged = '';
  /** آخر قائمة مفضّلة قريناها (للتشخيص مع SCC_Info) */
  private prefSeen = '';

  async getSnapshot(): Promise<SignalSnapshot> {
    const sig = await this.getSignal();
    const ca = await this.getCarriers().catch(() => [] as Carrier[]);
    return buildSnapshot(sig, ca, [] as CellTower[], { driverId: this.id, driverName: this.name });
  }

  async getNetworkInfo(): Promise<NetworkInfo> {
    const c = (await this.dal('cellwan_status')) ?? {};
    return { mode: str(c.INTF_Current_Access_Technology) || undefined, connected: /^up$/i.test(str(c.INTF_Status)) };
  }
  async isConnected(): Promise<boolean> {
    try { return !!(await this.getNetworkInfo()).connected; } catch { return false; }
  }

  async getUsage(): Promise<Usage> {
    const t: any = (await this.dal('Traffic_Status')) ?? {};
    let down = 0, up = 0;
    const ifs = Array.isArray(t.ipIface) ? t.ipIface : [];
    const st = Array.isArray(t.ipIfaceSt) ? t.ipIfaceSt : [];
    ifs.forEach((f: any, i: number) => {
      if (/wwan|cell/i.test(str(f?.X_ZYXEL_IfName))) { down += num(st[i]?.BytesReceived) ?? 0; up += num(st[i]?.BytesSent) ?? 0; }
    });
    return { downloadBytes: down, uploadBytes: up };
  }

  async reboot(): Promise<void> {
    await this.ensure();
    const r = this.noModem ? await http(`${this.base()}/cgi-bin/Reboot`, { method: 'POST', ...this.wiredWrite(this.sessionkey) }, 8000)
      : await http(`${this.base()}/cgi-bin/Reboot?sessionkey=${this.sessionkey}`, { method: 'POST', headers: this.hdr() }, 8000);
    if (this.noModem && (r.status === 401 || r.status === 403)) { this.sessionkey = ''; throw new Error(`الراوتر رفض إعادة التشغيل (${r.status})`); }
    let j: any = null;
    try { j = this.decrypt(await r.json()); } catch {}
    if (j && j.result && j.result !== 'ZCFG_SUCCESS') throw new Error('الراوتر رفض إعادة التشغيل');
  }

  // ─── الأجهزة المتصلة (lanhosts) — أسماء الحقول تختلف، نلقط اللي فيه MAC ───
  async getDevices(): Promise<ConnectedDevice[]> {
    await this.ensure();
    if (this.noModem) { const w = await this.wiredHosts(); if (Array.isArray(w.lanhosts)) return zxwDevices(w); }
    const o: any = (await this.dal('lanhosts')) ?? {};
    const out: ConnectedDevice[] = [];
    const walk = (x: any) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (!x || typeof x !== 'object') return;
      const keys = Object.keys(x);
      const macK = keys.find(k => /mac|physaddr/i.test(k) && /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(str(x[k])));
      if (macK) {
        const ipK = keys.find(k => /^ip|ipaddr/i.test(k) && /\d+\.\d+\.\d+\.\d+/.test(str(x[k])));
        const nmK = keys.find(k => /host.?name|devicename|^name$/i.test(k));
        const act = keys.find(k => /^active$/i.test(k));
        if (!act || x[act] === true || /true|1/i.test(str(x[act]))) {
          out.push({ mac: str(x[macK]).toUpperCase(), ip: ipK ? str(x[ipK]) : undefined, name: str(x.curHostName) || (nmK ? str(x[nmK]) || undefined : undefined), ...(str(x.curHostName) && str(x.DeviceName) ? { hostName: str(x.DeviceName) } : {}), ...kindOf(zxKind(x.X_ZYXEL_ConnectionType)) });
        }
        return;
      }
      keys.forEach(k => walk(x[k]));
    };
    walk(o);
    const seen = new Set<string>();
    return out.filter(d => (seen.has(d.mac) ? false : (seen.add(d.mac), true)));
  }

  /** صفحة Connectivity: نفس نموذج الجهاز (الاسم ١٦ حرف). موديل بدون شريحة ما فتحنا كتابته ← لا */
  async canRenameDevice(): Promise<boolean> {
    await this.ensure();
    if (this.noModem && !(this as any).blockDevice) return false;
    return zxNameable(await this.wiredHosts());
  }
  async renameDevice(mac: string, name: string): Promise<void> {
    await this.ensure();
    await saveName({
      raw: name, max: 16, gap: 1500, read: async () => zxNameOf(await this.wiredHosts(true), mac),
      write: async n => {
        const body = zxNamePayload(await this.wiredHosts(true), mac, n);
        if (!body) throw noChange('ما لقينا الجهاز في قائمة الراوتر.');
        await this.dalReq('PUT', 'lanhosts', body);
      },
    });
  }

  // ─── الترددات ووضع الشبكة (cellwan_band — من تقرير FWA505) ───
  //   INTF_Supported_Bands / INTF_Preferred_Bands = "B1,B3,…,n78" · INTF_Preferred_Access_Technology = Auto | NR5G-SA | NR5G-NSA | LTE
  //   الكتابة: PUT على نفس الـ DAL بنفس التشفير، وبعدها نقرأ ونتأكد إنها انحفظت.

  private async dalPut(oid: string, obj: Record<string, unknown>): Promise<void> {
    await this.ensure();
    const send = async () => {
      const pem = await this.rsaKey();
      const used = this.sessionkey, aesKey = this.aesKey, iv = this.iv;
      const r = await http(`${this.base()}/cgi-bin/DAL?oid=${oid}&sessionkey=${used}`, {
        method: 'PUT',
        headers: this.hdr({ 'Content-Type': 'application/json', Origin: this.base() }),
        body: pem ? this.encrypt(obj, aesKey, iv) : JSON.stringify(obj),
      }, 15000);
      let j: any = null;
      try { j = this.decrypt(await r.json(), aesKey); } catch {}
      this.rotate(j, used);
      return { status: r.status, j, used };
    };
    let { status, j, used } = await send();
    if (status === 401 || status === 403) { if (this.sessionkey === used) this.sessionkey = ''; await this.ensure(); ({ status, j } = await send()); }
    if (j?.result !== 'ZCFG_SUCCESS') throw new Error(`الراوتر رفض الإعداد (${String(j?.result ?? j?.ReplyMsg ?? status).slice(0, 60)})`);
  }

  private async bandObj(): Promise<Record<string, any>> {
    const o = await this.dal('cellwan_band');
    if (!o) throw new Error('راوترك ما يعطي إعدادات الترددات');
    this.prefSeen = str(o.INTF_Preferred_Bands).slice(0, 120);
    return o;
  }
  /** الترددات المفضلة — «Auto» (اختيار تلقائي في صفحة الراوتر) = كل المدعوم */
  private static pref(o: Record<string, any>) {
    const raw = str(o.INTF_Preferred_Bands).trim();
    return ZyxelDriver.split(!raw || /^auto$/i.test(raw) ? o.INTF_Supported_Bands : raw);
  }
  private static split(v: unknown) {
    const lte: number[] = [], nr: number[] = [];
    for (const t of str(v).split(',').map(x => x.trim()).filter(Boolean)) {
      const n = parseInt(t.replace(/\D/g, ''), 10);
      if (!n) continue;
      (/^n/i.test(t) ? nr : lte).push(n);
    }
    return { lte: [...new Set(lte)], nr: [...new Set(nr)] };
  }
  private static join(lte: number[], nr: number[]) {
    return [...[...new Set(lte)].sort((a, b) => a - b).map(b => 'B' + b), ...[...new Set(nr)].sort((a, b) => a - b).map(b => 'n' + b)].join(',');
  }
  private static TECH_TO_CODE: Record<string, string> = { Auto: '00', 'NR5G-NSA': '0803', LTE: '03', 'NR5G-SA': '08' };
  private static CODE_TO_TECH: Record<string, string> = { '00': 'Auto', '0803': 'NR5G-NSA', '03': 'LTE', '08': 'NR5G-SA' };

  async getBandConfig(): Promise<BandConfig> {
    const o = await this.bandObj();
    const sup = ZyxelDriver.split(o.INTF_Supported_Bands);
    const pref = ZyxelDriver.pref(o);
    const all = (a: number[], b: number[]) => b.every(x => a.includes(x));
    const techs = str(o.INTF_Supported_Access_Technologies).split(',').map(x => x.trim()).filter(Boolean);
    const LABEL: Record<string, string> = { Auto: 'تلقائي', 'NR5G-NSA': '4G + 5G', LTE: '4G فقط', 'NR5G-SA': '5G فقط (SA)' };
    return {
      supported: sup.lte.sort((a, b) => a - b),
      locked: all(pref.lte, sup.lte) ? [] : pref.lte,
      nrSupported: sup.nr.sort((a, b) => a - b),
      nrLocked: all(pref.nr, sup.nr) ? [] : pref.nr,
      nrLockable: sup.nr.length > 0,
      nrPreferred: sup.nr,
      mode: ZyxelDriver.TECH_TO_CODE[str(o.INTF_Preferred_Access_Technology)] ?? str(o.INTF_Preferred_Access_Technology),
      modes: techs.filter(t => ZyxelDriver.TECH_TO_CODE[t]).map(t => ({ value: ZyxelDriver.TECH_TO_CODE[t], label: LABEL[t] ?? t })),
    };
  }

  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    const o = await this.bandObj();
    const sup = ZyxelDriver.split(o.INTF_Supported_Bands);
    const cur = ZyxelDriver.pref(o);
    const lte = bands === 'keep' ? cur.lte : (bands.length ? bands.filter(b => sup.lte.includes(b)) : sup.lte);
    const nr = nrBands === undefined ? cur.nr : (nrBands.length ? nrBands.filter(b => sup.nr.includes(b)) : sup.nr);
    if (!lte.length && !nr.length) throw noChange('ما فيه تردد يدعمه راوترك في الاختيار — ما غيّرنا شي.');
    const want = ZyxelDriver.join(lte, nr);
    if (want === ZyxelDriver.join(cur.lte, cur.nr)) return;
    await this.dalPut('cellwan_band', { INTF_Preferred_Bands: want });
    await new Promise(r => setTimeout(r, 1500));
    const after = ZyxelDriver.pref(await this.bandObj());
    if (ZyxelDriver.join(after.lte, after.nr) !== want) throw new Error('الراوتر قبل الطلب بس الترددات ما تغيّرت');
  }

  async setNetworkMode(mode: string): Promise<void> {
    const tech = ZyxelDriver.CODE_TO_TECH[mode] ?? mode;
    await this.dalPut('cellwan_band', { INTF_Preferred_Access_Technology: tech });
  }

  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.getBandConfig();
    return c.locked.length || c.nrLocked.length ? { bands: c.locked, nrBands: c.nrLocked } : null;
  }

  // لقطة قبل أي تجربة + إرجاع متحقق منه (نفس حماية هواوي و ZTE)
  async readLockState(): Promise<LockSnapshot> {
    const o = await this.bandObj();
    const bands = str(o.INTF_Preferred_Bands), tech = str(o.INTF_Preferred_Access_Technology);
    const p = ZyxelDriver.pref(o), sp = ZyxelDriver.split(o.INTF_Supported_Bands);
    const lAll = sp.lte.every(x => p.lte.includes(x)), nAll = sp.nr.every(x => p.nr.includes(x));
    const summary = `4G: ${lAll ? 'تلقائي' : p.lte.map(b => 'B' + b).join('+')} · 5G: ${nAll ? 'تلقائي' : p.nr.map(b => 'n' + b).join('+')} · ${tech || '—'}`;
    const cell: ZxLockSnap = this.lk ? await zxLockRead(this.lockIo(), this.lk) : {};
    const cl = zxLocksOut(cell.lte, cell.nr);
    return { driver: this.id, at: Date.now(), summary: cl.length ? `${summary} · خلية ${cl.map(c => c.pci).join('+')}` : summary, data: { bands, tech, cell } };
  }
  async restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني');
    const want = snap.data as { bands: string; tech: string; cell?: ZxLockSnap };
    const o = await this.bandObj();
    const patch: Record<string, unknown> = {};
    const norm = (v: unknown, b: Record<string, any>) => { const x = ZyxelDriver.pref({ ...b, INTF_Preferred_Bands: v }); return ZyxelDriver.join(x.lte, x.nr); };
    if (want.bands && norm(o.INTF_Preferred_Bands, o) !== norm(want.bands, o)) patch.INTF_Preferred_Bands = want.bands;
    if (want.tech && str(o.INTF_Preferred_Access_Technology) !== want.tech) patch.INTF_Preferred_Access_Technology = want.tech;
    if (Object.keys(patch).length) await this.dalPut('cellwan_band', patch);
    await new Promise(r => setTimeout(r, 1500));
    const a = await this.bandObj();
    const miss: string[] = [];
    if (want.bands && norm(a.INTF_Preferred_Bands, a) !== norm(want.bands, a)) miss.push('الترددات');
    if (want.tech && str(a.INTF_Preferred_Access_Technology) !== want.tech) miss.push('وضع الشبكة');
    if (want.cell) miss.push(...await zxLockRestore(this.lockIo(), want.cell));
    if (miss.length) throw restoreMismatch(miss);
  }

  /** إنقاذ: كل الترددات + تلقائي */
  async restoreAll(): Promise<void> {
    try { await this.unlockCell?.(); } catch {}
    try {
      const o = await this.bandObj();
      await this.dalPut('cellwan_band', { INTF_Preferred_Bands: str(o.INTF_Supported_Bands), INTF_Preferred_Access_Technology: 'Auto' });
    } catch {}
    try { await this.reboot(); } catch {}
  }

  /** أسماء إعدادات الشبكة الخلوية اللي يقبلها الراوتر — بدون الأرقام الحساسة */
  async cellwanDump(): Promise<string> {
    const OIDS = ['cellwan_band', 'cellwan_bandsel', 'cellular_band', 'cellwan_mgmt', 'cellwan_wan', 'cellwan_psru',
      'cellwan_lock', 'cellwan_ltecell', 'cellwan_nrcell', 'cellwan_cell_lock', 'cellwan_sim', 'cellwan_mapn', 'cellwan_nsa'];
    const SECRET = /imei|imsi|iccid|msisdn|mac|passw|psk|key|ssid|serial|phone|number|apn_?user|pin(?!g)/i;
    const clean = (x: any): any => {
      if (Array.isArray(x)) return x.slice(0, 8).map(clean);
      if (x && typeof x === 'object') {
        const o: any = {};
        for (const [k, v] of Object.entries(x)) o[k] = SECRET.test(k) ? '«محذوف»' : clean(v);
        return o;
      }
      return typeof x === 'string' && x.length > 120 ? x.slice(0, 120) + '…' : x;
    };
    const lines: string[] = [`Zyxel ${(await this.identify().catch(() => null))?.label ?? ''} — إعدادات الشبكة الخلوية`];
    for (const oid of OIDS) {
      try {
        const o = await this.dal(oid);
        lines.push(`--- ${oid}: ${o ? JSON.stringify(clean(o)).slice(0, 2500) : '(ما فيه)'}`);
      } catch (e: any) { lines.push(`--- ${oid}: ✗ ${String(e?.message ?? e).slice(0, 60)}`); }
    }
    return lines.join('\n');
  }


  // ═══════════ ميزات الصفحة (ملفات FULL لـ NR5103E و FWA505 — ٣١ أكتوبر) — كل الأوامر من app.js ═══════════

  /** طلب DAL بأي طريقة — GET/DELETE: القيم في الرابط (مثل httpReqSendAndRecv) · PUT/POST: الجسم مشفّر مثل dalPut */
  private async dalReq(method: 'GET' | 'PUT' | 'POST' | 'DELETE', oid: string, body?: unknown, query: Record<string, string | number> = {}): Promise<any> {
    await this.ensure();
    const send = () => this.gate(async () => {
      const pem = await this.rsaKey();
      const used = this.sessionkey, aesKey = this.aesKey, iv = this.iv;
      const q = Object.entries(query).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('');
      const hasBody = body !== undefined && (method === 'PUT' || method === 'POST');
      const r = this.noModem && method !== 'GET'
        ? await http(`${this.base()}/cgi-bin/DAL?oid=${oid}${q}`, { method, ...this.wiredWrite(used, hasBody ? body : undefined, pem, aesKey) }, this.wait(15000))
        : await http(`${this.base()}/cgi-bin/DAL?oid=${oid}&sessionkey=${used}${q}`, {
        method,
        headers: this.hdr(hasBody ? { 'Content-Type': 'application/json', Origin: this.base() } : {}),
        ...(hasBody ? { body: pem ? this.encrypt(body, aesKey, iv) : JSON.stringify(body) } : {}),
      }, this.wait(15000));
      let j: any = null;
      try { j = this.decrypt(await r.json(), aesKey); } catch {}
      this.rotate(j, used);
      return { status: r.status, j, used };
    });
    let { status, j, used } = await send();
    if (status === 401 || status === 403) { if (this.sessionkey === used) this.sessionkey = ''; await this.ensure(); ({ status, j } = await send()); }
    if (j?.result !== 'ZCFG_SUCCESS') throw new Error(`${oid}: الراوتر رفض (${String(j?.ReplyMsg || j?.result || status).slice(0, 60)})`);
    return method === 'GET' ? unesc(j) : j;
  }
  private async dalList(oid: string): Promise<any[]> {
    const j = await this.dalReq('GET', oid);
    return Array.isArray(j?.Object) ? j.Object : [];
  }
  /** إعدادات الواجهة (Support5G، supportSmsCmd) — نفس /getWebGuiFlag اللي تقراه الصفحة */
  private flags: Record<string, any> | null = null;
  private async guiFlags(): Promise<Record<string, any>> {
    if (this.flags) return this.flags;
    try {
      const r = await this.gate(() => http(this.base() + '/getWebGuiFlag', { headers: this.hdr() }, 6000));
      const j: any = this.decrypt(await r.json());
      this.flags = j && typeof j === 'object' ? j : {};
    } catch { this.flags = {}; }
    return this.flags!;
  }
  private async has5G(list: any[]): Promise<boolean> {
    const f = await this.guiFlags();
    if (typeof f.Support5G === 'boolean') return f.Support5G;
    return !!list[4] && /5/.test(String(list[4].band ?? list[4].Band ?? '5'));
  }

  // ─── الواي فاي: الاسم والكلمة (صفحة Wifisetting) وتشغيل كل نطاق (Main24gsubmit / Main5gsubmit) ───
  async getExtras(): Promise<RouterExtras> {
    const list = await this.dalList('wlan');
    const ex: RouterExtras = {};
    const w2 = list[0], w5 = list[4];
    if (!w2) return ex;
    const five = await this.has5G(list) && !!w5;
    const nets: NonNullable<RouterExtras['wifiNets']> = [{ index: '1', band: '2.4', name: String(w2.SSID ?? ''), secured: zxSecured(w2) }];
    if (five && !w2.oneSsidEnable) nets.push({ index: '5', band: '5', name: String(w5.SSID ?? ''), secured: zxSecured(w5) });
    ex.wifiNets = nets;
    ex.bands = [{ band: '2.4', on: !!w2.wlEnable }, ...(five ? [{ band: '5' as const, on: !!w5.wlEnable }] : [])];
    // ٢٩ نوفمبر: الضيوف (wlan[1]/[5]) · UPnP (lanadv) · DMZ (nat_conf) — من صفحة NR5103E/V2
    const g = list[1];
    if (g && g.SSID !== undefined) ex.guest = { on: !!g.wlEnable || (five && !!list[5]?.wlEnable), name: String(g.SSID ?? ''), open: !zxSecured(g), offHours: 0, noTimer: true };
    const [la, nc] = await Promise.all([this.dalList('lanadv').catch(() => [] as any[]), this.dalList('nat_conf').catch(() => [] as any[])]);
    if (la[0] && la[0].UPnPEnable !== undefined) ex.upnp = !!la[0].UPnPEnable;
    const dmz = String(nc[0]?.DMZHost ?? nc[0]?.DmzHost ?? '');
    if (nc[0]) ex.dmz = { on: !!dmz && dmz !== '0.0.0.0', ip: dmz };
    return ex;
  }
  /** بعد أي تغيير واي فاي الصفحة تنتظر Wireless?action=WlCheck (لين ٦٠ ث) — الواي فاي ممكن ينقطع وقتها */
  private async wlCheck() {
    try { await http(`${this.base()}/cgi-bin/Wireless?action=WlCheck&sessionkey=${this.sessionkey}`, { headers: this.hdr() }, 60000).then(r => r.text()); } catch {}
  }
  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    for (const n of names) {
      const v = n.name.trim();
      if (!v || v.length > 32) throw noChange('اسم الشبكة لازم يكون من ١ إلى ٣٢ حرف — ما غيّرنا شي.');
    }
    if (password !== undefined && (password.length < 8 || password.length > 63)) throw noChange('كلمة الواي فاي لازم تكون من ٨ إلى ٦٣ حرف — ما غيّرنا شي.');
    const list = await this.dalList('wlan');
    if (password && !zxSecured(list[0])) throw noChange('شبكتك مفتوحة بدون حماية — فعّل الحماية من صفحة الراوتر أول. ما غيّرنا شي.');
    const body = zxWlanPayload(list, await this.has5G(list), names.map(n => ({ index: n.index, name: n.name.trim() })), password);
    await this.dalReq('PUT', 'wlan', body);
    await this.wlCheck();
  }
  async setBandOn(band: '2.4' | '5', on: boolean): Promise<void> {
    const list = await this.dalList('wlan');
    const o = band === '2.4' ? list[0] : list[4];
    if (!o) throw noChange('راوترك ما فيه هالشبكة — ما غيّرنا شي.');
    if (!!o.wlEnable === on) return;
    await this.dalReq('PUT', 'wlan', { Index: band === '2.4' ? 1 : 5, wlEnable: on });
    await this.wlCheck();
  }
  async setUpnp(on: boolean): Promise<void> {
    const la = (await this.dalList('lanadv'))[0];
    if (!la) throw noChange('راوترك ما رجّع إعداد UPnP — ما غيّرنا شي.');
    // الصفحة: UPnP طافي لازم NAT-T طافي
    await this.dalReq('PUT', 'lanadv', { UPnPEnable: on, NATTEnable: on ? !!la.NATTEnable : false });
  }
  async setDmz(on: boolean, ip: string): Promise<void> {
    const nc = (await this.dalList('nat_conf'))[0];
    if (!nc) throw noChange('راوترك ما رجّع إعداد DMZ — ما غيّرنا شي.');
    const host = on ? ip : '';
    await this.dalReq('PUT', 'nat_conf', { ...nc, DMZHost: host, DmzHost: host });
  }
  async setGuest(on: boolean): Promise<void> {
    const list = await this.dalList('wlan');
    if (!list[1]) throw noChange('راوترك ما فيه شبكة ضيوف — ما غيّرنا شي.');
    const five = (await this.has5G(list)) && !!list[5];
    await this.dalReq('PUT', 'wlan', { Index: 2, wlEnable: on });
    if (five) await this.dalReq('PUT', 'wlan', { Index: 6, wlEnable: on });
    await this.wlCheck();
  }
  // ─── APN (cellwan_mapn: AP_Enable · AP_ManualAPN · AP_APN · AP_Username · AP_Password · AP_Auth_Type · AP_PDP_Type) ───
  async getApnProfiles(): Promise<ApnProfile[]> { return zxApns(await this.dalList('cellwan_mapn')); }
  async setApn(p: { index: string; name: string; apn: string; username?: string; password?: string; authMode?: string }): Promise<void> {
    const list = await this.dalList('cellwan_mapn');
    const body = zxApnPayload(list, p);
    if (!body) throw noChange('ما لقينا هالـ APN في الراوتر — ما غيّرنا شي.');
    await this.dalReq('PUT', 'cellwan_mapn', body);
  }
  // ─── مزايا تجريبية (zyxel/labs.ts) ───
  private labIo(): ZxLabIo {
    return {
      list: async (oid, query) => { const j = await this.dalReq('GET', oid, undefined, query ?? {}); return Array.isArray(j?.Object) ? j.Object : []; },
      put: async (oid, body) => { await this.dalReq('PUT', oid, body); },
      wlCheck: () => this.wlCheck(),
    };
  }
  async getLabs(): Promise<LabItem[]> {
    const own = await zxLabs(this.labIo());
    return this.lk && zxAnyFlag(this.lk) ? [...await zxLockLabs(this.lockIo(), this.lk), ...own] : own;
  }
  async runLab(id: string, value?: string): Promise<string | void> {
    return (await zxRunLockLab(this.lockIo(), id, value)) ?? zxRunLab(this.labIo(), id, value);
  }
  /** صيغة حفظ القناة تختلف بين صفحتي الموديلين — نسمح بس للي عندنا كود صفحته (كل موديل لحاله) */
  private async wifiVariant(): Promise<ZxWifiVariant | null> {
    const id = (await this.identify().catch(() => null))?.id ?? '';
    return id === 'zyxel-nr5103e' ? 'nr5103e' : id === 'zyxel-fwa505' ? 'fwa505' : null;
  }
  async getWifiRadios(): Promise<WifiRadio[]> {
    const list = await this.dalList('wlan');
    const f = await this.guiFlags();
    const writable = !!(await this.wifiVariant());
    const out: WifiRadio[] = [];
    const one = (o: any, band: '2.4' | '5') => {
      if (!o) return;
      out.push({ band, channel: o.AutoChannelEnable ? '0' : String(o.channel ?? '0'), allowed: zxChannels(o, band, f), writable });
    };
    one(list[0], '2.4');
    if (await this.has5G(list)) one(list[4], '5');
    return out;
  }
  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    const variant = await this.wifiVariant();
    if (!variant) throw noChange('تغيير القناة لراوترك ما انضاف للحين (نحتاج ملفات صفحته) — ما غيّرنا شي.');
    const list = await this.dalList('wlan');
    const o = band === '2.4' ? list[0] : list[4];
    if (!o) throw noChange('راوترك ما فيه هالشبكة — ما غيّرنا شي.');
    if (band === '5' && o.oneSsidEnable) throw noChange('راوترك على «شبكة وحدة للنطاقين» — قناة 5G تتغيّر معها تلقائي. ما غيّرنا شي.');
    const f = await this.guiFlags();
    const ch = String(Number(channel) || 0);
    if (ch !== '0' && !zxChannels(o, band, f).includes(ch)) throw noChange(`القناة ${ch} مو مسموحة بالعرض الحالي لراوترك — ما غيّرنا شي.`);
    const cur = o.AutoChannelEnable ? '0' : String(o.channel ?? '0');
    if (cur === ch) return;
    await this.dalReq('PUT', 'wlan', zxChannelPayload(list, band, ch, variant, f));
    await this.wlCheck();
    const after = (await this.dalList('wlan'))[band === '2.4' ? 0 : 4];
    const got = after?.AutoChannelEnable ? '0' : String(after?.channel ?? '');
    if (got !== ch) throw new Error('الراوتر قبل أمر القناة بس القراءة بعده مختلفة');
    // نتأكد إن الحماية ما تغيّرت (الأمر يرسل كل إعدادات الشبكة)
    if (String(after?.SecurityMode ?? '') !== String(o.SecurityMode ?? '') || String(after?.SSID ?? '') !== String(o.SSID ?? '')) {
      throw new Error('القناة تغيّرت بس إعدادات الشبكة اختلفت — شيّك اسم وكلمة الواي فاي');
    }
  }

  // ─── الرسائل (صفحة Cellular WAN › SMS) ───
  async listSms(box: 'inbox' | 'sent' = 'inbox'): Promise<SmsMessage[]> {
    const list = await this.dalList('cellwan_sms');
    return zxSmsList(list[0], box, !!(await this.guiFlags()).supportSmsCmd);
  }
  async markSmsRead(index: string): Promise<void> {
    // الصفحة تعلّمها مقروءة بس لو supportSmsCmd (stateHandler) — غيرها ما فيه أمر لها
    if (!(await this.guiFlags()).supportSmsCmd) return;
    await this.dalReq('PUT', 'cellwan_sms', { setSmsState: 1, SMS_InboxObjId: Number(index) });
  }
  async deleteSms(index: string): Promise<void> {
    await this.dalReq('DELETE', 'cellwan_sms', undefined, { objIndex: index });
  }
  async sendSms(phone: string, text: string): Promise<void> {
    if (!phone.replace(/\D/g, '')) throw noChange('رقم المستلم غير صحيح — ما انرسل شي.');
    const b = zxSmsBody(phone, text, !!(await this.guiFlags()).supportSmsCmd);
    if (!b) throw noChange('الرسالة طويلة — الحد ٧٠ حرف بالعربي أو ١٦٠ بالإنجليزي. ما انرسل شي.');
    await this.dalReq('POST', 'cellwan_sms', b);
  }

  // ─── حظر الأجهزة (صفحة Security › MAC Filter) ───
  async getBlockedDevices(): Promise<ConnectedDevice[]> {
    return zxBlocked((await this.dalList('macfilter'))[0]);
  }
  async blockDevice(mac: string, block: boolean, name?: string): Promise<void> {
    const o = (await this.dalList('macfilter'))[0];
    if (!o) throw new Error('macfilter: رد غير متوقع');
    if (o.MAC?.Filter_Enable && !o.MAC?.Restrict) {
      throw noChange('حظر الأجهزة في راوترك على «القائمة المسموحة بس» — غيّرها من صفحة الراوتر لو تبي تحظر من هنا. ما غيّرنا شي.');
    }
    const body = zxBlockPayload(o, mac, block, name);
    if (!body) return;
    await this.dalReq('PUT', 'macfilter', body);
    const after = zxBlocked((await this.dalList('macfilter'))[0]).some(d => d.mac === mac.toUpperCase());
    if (after !== block) throw new Error('الراوتر قبل أمر الحظر بس القائمة ما تغيّرت');
  }

  // ─── البوصلة (FWA505 الخارجي — صفحة Maintenance › Azimuth) ───
  async getAzimuth(): Promise<ZxAzimuth | null> {
    try { return zxAzimuth((await this.dalList('azimuth'))[0]); } catch { return null; }
  }
}
