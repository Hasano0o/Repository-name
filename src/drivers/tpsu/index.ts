/**
 * TP-Link واي فاي بالواجهة الجديدة (Archer C50 الجديد · C54 · C6 · C24 · C64 · C80) — ٢٥ ديسمبر ٢٠٢٦.
 * بدون شريحة ← صفحة «راوتر واي فاي». المرحلة ١: الدخول + معلومات الجهاز + المتصلين + النت جاي من وين — بدون أي أمر تغيير.
 * البروتوكول ومصدره في parse.ts. لسا ما انجرّب ميداني.
 */
import { RouterDriver, Capability, DeviceDetails, ConnectedDevice, Uplink } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { scrubLive } from '../../services/routerDump';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { TpKeys, tpAesDecrypt, tpAesEncrypt, tpGenKeys, tpRsaPad } from '../tplink/crypto';
import { SU, SU_TRIES, SuAuth, SuBlock, suAuth, suBlocks, suClients, suDevice, suIsPage, suRsa, suSessionId, suSplit, suUplink } from './parse';

interface SuEnc { keys: TpKeys; nn: string; ee: string; seq: number }
interface SuSession { id: string; enc: SuEnc | null; fp: string; at: number }
/** نفس الراوتر ونفس الكلمة من نسخة ثانية ← نكمّل على الجلسة (الراوتر يحدد عدد المتصلين بصفحته) */
const SHARED = new Map<string, SuSession>();
const SHARED_AGE = 4 * 60 * 1000;
/** قراءات FULL — بدون بلوكات الواي فاي (33) لأن فيها الكلمات */
const DUMP = ['0|1,0,0', '1|1,0,0', '4|1,0,0', '13|1,0,0', '22|1,0,0', '23|1,0,0', '32|1,0,0', '32|2,0,0'];

export class TplinkSuDriver implements RouterDriver {
  readonly id = 'tplink-su';
  name = 'TP-Link';
  readonly capabilities: Capability[] = ['devices'];

  private host = '';
  private model = '';
  private s: SuSession | null = null;
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private setModel(m: string) { this.model = m; this.name = /tp-?link/i.test(m) ? m : `TP-Link ${m}`; }

  private async post(q: string, body: string, timeout = 10000): Promise<{ status: number; text: string }> {
    const r = await http(`${this.base()}/?${q}`, {
      method: 'POST', body, credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: this.base() + '/' },
    }, timeout);
    return { status: r.status, text: await r.text() };
  }

  /** معلومات الجهاز تنقرأ بدون دخول ولا تشفير (الصفحة نفسها تعرض الموديل قبل الدخول) */
  private async deviceNoLogin() {
    const a = suSplit((await this.post('code=2&asyn=1', SU.device, 5000)).text);
    return a?.code === 0 ? suDevice(suBlocks(a.data)[SU.device]) : null;
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const page = await (await http(this.base() + '/', { method: 'GET' }, 4000)).text();
      if (!suIsPage(page)) return false;
      const d = await this.deviceNoLogin();
      if (!d) return false;
      if (d.model) this.setModel(d.model);
      return true;
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    const key = this.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'tplink-su' + (key ? '-' + key : ''), label: this.name, brand: 'tplink', tech: '4G', writeUnverified: true,
      note: 'راوتر واي فاي بدون شريحة — ما فيه إشارة ولا ترددات نقرأها. المتاح: معلومات الجهاز والأجهزة المتصلة.',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    if (!password) throw new Error('اكتب كلمة مرور صفحة الراوتر (اللي حطيتها أول ما ركّبته — مو كلمة الواي فاي إلا لو اخترت نفسها).');
    // الصفحة بدون اسم مستخدم — الكلمة بس
    const fp = bytesToHex(sha256(utf8ToBytes(`tpsu:${password}`)));
    const key = 'tpsu:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    const sh = SHARED.get(host);
    if (sh && !opts?.fresh && sh.fp === fp && Date.now() - sh.at < SHARED_AGE) {
      this.s = sh; this.creds = { user: username, password };
      if (await this.readOnce([SU.device]).catch(() => null)) { diag('[tpsu] جلسة قائمة ← كمّلنا عليها ✓'); return; }
    }
    SHARED.delete(host);
    this.s = null;

    // ١) مفتاح الدخول — قراءة، ما تنحسب محاولة
    const pre = await this.challenge();
    if (pre.state === 1) throw new Error('الراوتر قافل الدخول بعد محاولات غلط كثيرة — انتظر لين يفتح (ساعتين بالكثير) وجرّب مرة وحدة.');
    const left0 = SU_TRIES - pre.wrong;
    if (left0 <= 1 && !opts?.lastTry) {
      const e: any = new Error(`الراوتر باقي له محاولة وحدة قبل ما يقفل الدخول ساعتين (${pre.wrong} محاولات غلط) — تأكد من الكلمة بصفحة الراوتر أول.`);
      e.code = 'LAST_TRY'; e.left = 1;
      throw e;
    }
    // ٢) التشفير مفعّل؟ (الصفحة تسأل نفس السؤال)
    let enc: SuEnc | null = null;
    if (suSplit((await this.post('code=16&asyn=0', 'enable')).text)?.code === 0) {
      const g = suSplit((await this.post('code=16&asyn=0', 'get')).text);
      const p = g?.code === 0 ? suRsa(g.data) : null;
      if (!p) throw new Error('الراوتر ما أعطى مفتاح التشفير — اضغط «أرسل الخطأ للمطوّر»');
      enc = { keys: tpGenKeys(), ...p };
    }
    // ٣) الدخول
    const id = suSessionId(password, pre);
    const r = await this.post(`code=7&asyn=0&id=${encodeURIComponent(id)}`, '');
    const a = suSplit(r.text);
    if (a?.code !== 0) {
      const f = suAuth(a?.data ?? '');
      const left = f ? SU_TRIES - f.wrong : undefined;
      diag(`[tpsu] login → ${r.status} · رمز ${a?.code ?? '؟'} · حالة ${f?.state ?? '؟'} · غلط ${f?.wrong ?? '؟'} · طول الكلمة ${password.length}`);
      if (f?.state === 0) throw new Error('صفحة الراوتر مفتوحة من أجهزة كثيرة — سكّرها منها وجرّب بعد شوي.');
      if (f?.state === 1) throw new Error('الراوتر قفل الدخول بعد محاولات غلط كثيرة — انتظر لين يفتح (ساعتين بالكثير) وجرّب مرة وحدة.');
      if (f?.state === 5 && pre.state === 5) throw new Error('راوترك ما انحطت له كلمة دخول للحين — افتح صفحته من المتصفح وأنشئ الكلمة، وبعدها ارجع لـ Bandly.');
      if (f && [3, 5, 6].includes(f.state)) {
        await markBadPassword(key, fp);
        throw new Error(`كلمة المرور غلط — اكتب كلمة صفحة الراوتر اللي حطيتها أول ما ركّبته، مو كلمة الواي فاي${left !== undefined && left >= 0 ? ` · باقي ${left} محاولات` : ''}`);
      }
      throw new Error(`الراوتر رفض الدخول (رمز ${a?.code ?? r.status}${f ? `/${f.state}` : ''}) — اضغط «أرسل الخطأ للمطوّر»`);
    }
    // ٤) نعطيه مفتاح التشفير — من بعدها كل القراءات مشفّرة
    if (enc) {
      const set = await this.post(`code=16&asyn=0&id=${encodeURIComponent(id)}`, 'set ' + tpRsaPad(`k=${enc.keys.key}&i=${enc.keys.iv}`, enc.nn, enc.ee));
      if (suSplit(set.text)?.code !== 0) { diag(`[tpsu] set → ${set.status}`); throw new Error('الراوتر ما قبل مفتاح التشفير — اضغط «أرسل الخطأ للمطوّر»'); }
    }
    this.s = { id, enc, fp, at: Date.now() };
    this.creds = { user: username, password };
    await markBadPassword(key, null);
    const ok = await this.readOnce([SU.device]).catch(() => null);
    diag(`[tpsu] login ✓ · ${enc ? 'مشفّر' : 'بدون تشفير'} · القراءة ${ok ? '✓' : '✗'}`);
    if (!ok) { this.s = null; throw new Error('دخلنا الراوتر بس ما قدرنا نقرأ منه — اضغط «أرسل الخطأ للمطوّر»'); }
    SHARED.set(host, this.s);
  }

  /** code=2 بدون جسم ← 401 وفيه المفتاح والقاموس (getLoginParams) */
  private async challenge(): Promise<SuAuth> {
    const r = await this.post('code=2&asyn=1', '');
    const a = suAuth(suSplit(r.text)?.data ?? '');
    if (!a) { diag(`[tpsu] challenge → ${r.status} · ${r.text.length}B`); throw new Error('الراوتر ما أعطى مفتاح الدخول — اضغط «أرسل الخطأ للمطوّر»'); }
    return a;
  }

  /** قراءة بلوكات بالجلسة الحالية — null = الجلسة راحت أو الرد ما انفك */
  private async readOnce(ids: string[]): Promise<{ text: string; b: Record<string, SuBlock> } | null> {
    const s = this.s;
    if (!s) return null;
    const plain = ids.join('#');
    let body = plain;
    if (s.enc) {
      const data = tpAesEncrypt(plain, s.enc.keys);
      body = `sign=${tpRsaPad(`k=${s.enc.keys.key}&i=${s.enc.keys.iv}&s=${s.enc.seq + data.length}`, s.enc.nn, s.enc.ee)}\r\ndata=${data}`;
    }
    const r = await this.post(`code=2&asyn=1&id=${encodeURIComponent(s.id)}`, body);
    if (r.status === 401) return null;
    let t = r.text;
    if (s.enc && !/^\d{5}\r?\n/.test(t)) { try { t = tpAesDecrypt(t, s.enc.keys); } catch { return null; } }
    const a = suSplit(t);
    if (a?.code !== 0) { if (a) diag(`[tpsu] قراءة ${plain} → رمز ${a.code}`); return null; }
    s.at = Date.now();
    return { text: a.data, b: suBlocks(a.data) };
  }
  /** الجلسة راحت ← دخول جديد مرة كل دقيقتين بالكثير */
  private async read(ids: string[]) {
    const r = await this.readOnce(ids);
    if (r) return r;
    if (!this.creds || Date.now() - this.reloginAt < 120_000) return null;
    this.reloginAt = Date.now();
    diag('[tpsu] الجلسة انتهت — دخول جديد');
    await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
    return this.readOnce(ids);
  }

  async logout(): Promise<void> { /* الجلسة تنتهي لحالها مثل الصفحة */ }

  async isConnected(): Promise<boolean> {
    try { await http(this.base() + '/', { method: 'GET' }, 4000); return true; } catch { return false; }
  }

  async getDeviceDetails(): Promise<DeviceDetails> {
    const d = suDevice((await this.read([SU.device]).catch(() => null))?.b[SU.device]) ?? await this.deviceNoLogin().catch(() => null);
    if (d?.model) this.setModel(d.model);
    return { model: this.name, software: d?.software ?? 'tpsu', hardware: d?.hardware };
  }

  async getDevices(): Promise<ConnectedDevice[]> {
    const r = await this.read([SU.clients]);
    if (!r) throw new Error('الراوتر ما رد على قراءة الأجهزة');
    return suClients(r.b[SU.clients]);
  }

  /** النت جاي من وين (WAN) — قراءة بس */
  async getUplink(): Promise<Uplink | null> {
    return suUplink((await this.read([SU.wan]))?.b[SU.wan]);
  }

  afterLoginPages(): string[] { return DUMP.map(x => `/_bandly/tpsu/${x.replace('|', '_').replace(/,/g, '-')}.txt`); }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const m = path.match(/^\/_bandly\/tpsu\/(\d+)_(\d+)-(\d+)-(\d+)\.txt$/);
    const id = m ? `${m[1]}|${m[2]},${m[3]},${m[4]}` : '';
    if (!DUMP.includes(id)) return { ok: false, status: 0, text: '', type: '' };
    const r = await this.read([id]).catch(() => null);
    const text = (r?.text ?? '')
      .replace(/([0-9A-F]{2}[-:][0-9A-F]{2}[-:][0-9A-F]{2})([-:][0-9A-F]{2}){3}/gi, '$1-••-••-••')
      .replace(/^((?:\w*(?:key|secret|pwd|pass|ssid)\w*|(?:reserved_)?name)(?: \d+)?) .*$/gim, '$1 •');
    return { ok: true, status: 200, text: text ? scrubLive(text) : '(فاضي)', type: 'text/plain' };
  }
}
