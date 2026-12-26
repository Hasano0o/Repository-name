/**
 * TP-Link Deco (واي فاي ميش: BE65 وأمثاله · وX50-5G بشريحة) — ٢٦ ديسمبر ٢٠٢٦. دخول + قراءة بس، بدون أي أمر كتابة.
 * الدخول: login?form=keys (مفتاح الكلمة) ← login?form=auth (مفتاح التوقيع + seq) ← login?form=login مشفّر:
 *   sign = RSA("k=…&i=…&h=md5(admin+كلمة)&s=seq+طول") · data = AES(JSON) ← الرد {data} مشفّر فيه stok، والجلسة كوكي.
 * الكلمة = كلمة حساب TP-Link (نفس تطبيق Deco). الراوتر يقبل جلسة وحدة ← الدخول من هنا ممكن يطلّع اللي فاتح صفحته.
 * لسا ما انجرّب على راوتر حقيقي.
 */
import { RouterDriver, Capability, DeviceDetails, ConnectedDevice, Uplink, Traffic, LabItem, Signal, NetworkInfo } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { TpKeys, tpAesDecrypt, tpAesEncrypt, tpGenKeys, tpHash, tpRsaPad } from '../tplink/crypto';
import { DECO_PATH as P, decoClients, decoCpe, decoIsPage, decoKey, decoLabs, decoMaster, decoScrub, decoSignal, decoTraffic, decoUplink } from './parse';

interface DecoSession { stok: string; keys: TpKeys; n: string; e: string; seq: number; hash: string; fp: string; at: number; model?: string; cell?: boolean }
/** نفس الراوتر ونفس الكلمة من نسخة ثانية ← نكمّل على الجلسة */
const SHARED = new Map<string, DecoSession>();
const SHARED_AGE = 4 * 60 * 1000;
const READ = { operation: 'read' };
const CLIENTS = { operation: 'read', params: { device_mac: 'default' } };
const DUMP: Record<string, unknown> = {
  [P.devices]: READ, [P.clients]: CLIENTS, [P.wan]: READ, [P.internet]: READ, [P.perf]: READ, [P.mode]: READ, [P.wlan]: READ,
};
const dumpPath = (p: string) => `/_bandly/deco/${p.replace(/^admin\//, '').replace('?form=', '_')}.txt`;

export class TplinkDecoDriver implements RouterDriver {
  readonly id = 'tplink-deco';
  name = 'TP-Link Deco';
  readonly capabilities: Capability[] = ['devices', 'traffic'];

  private host = '';
  private s: DecoSession | null = null;
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  /** تنضاف بعد الدخول لو فيه شريحة (X50-5G) */
  getSignal?: () => Promise<Signal>;
  getNetworkInfo?: () => Promise<NetworkInfo>;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }

  private async post(path: string, body: string, stok = '', timeout = 12000): Promise<{ status: number; j: any }> {
    const r = await http(`${this.base()}/cgi-bin/luci/;stok=${stok}/${path}`, {
      method: 'POST', body,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest', Referer: `${this.base()}/webpages/index.html` },
    }, timeout);
    let j: any = null;
    try { j = JSON.parse(await r.text()); } catch {}
    return { status: r.status, j };
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      if (!decoIsPage(await (await http(this.base() + '/', { method: 'GET' }, 4000)).text())) return false;
      // Archer بنفس شكل الصفحة يرد {success,data} — Deco يرد {error_code,result}
      const { j } = await this.post(P.keys, JSON.stringify(READ), '', 5000);
      return j?.error_code === 0 && !!decoKey(j.result?.password);
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    const m = this.s?.model ?? '';
    const key = m.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'tplink-deco' + (key ? '-' + key : ''), label: this.name, brand: 'tplink', tech: /5G/i.test(m) ? '5G' : '4G', writeUnverified: true,
      note: this.s?.cell ? 'Deco بشريحة — قراءة بس للحين: الإشارة والأجهزة ووحدات الديكو.'
        : 'راوتر واي فاي بدون شريحة — ما فيه إشارة ولا ترددات نقرأها. المتاح للحين: الأجهزة المتصلة والسرعة ووحدات الديكو.',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    if (!password) throw new Error('اكتب كلمة حساب TP-Link (نفس اللي تدخل فيها تطبيق Deco) — مو كلمة الواي فاي.');
    const fp = bytesToHex(sha256(utf8ToBytes(`deco:${password}`)));
    const bad = 'deco:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(bad, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    this.creds = { user: username, password };
    const sh = SHARED.get(host);
    if (sh && !opts?.fresh && sh.fp === fp && Date.now() - sh.at < SHARED_AGE) {
      this.s = sh;
      if (await this.once(P.perf, READ).catch(() => null)) { diag('[deco] جلسة قائمة ← كمّلنا عليها ✓'); this.attach(sh); return; }
    }
    SHARED.delete(host);
    this.s = null;

    const k = decoKey((await this.post(P.keys, JSON.stringify(READ))).j?.result?.password);
    const a = (await this.post(P.auth, JSON.stringify(READ))).j?.result;
    const sk = decoKey(a?.key), seq = Number(a?.seq);
    if (!k || !sk || !Number.isFinite(seq)) {
      diag(`[deco] keys ${k ? '✓' : '✗'} · auth ${sk ? '✓' : '✗'}`);
      throw new Error('الراوتر ما أعطى مفتاح الدخول — اضغط «أرسل الخطأ للمطوّر»');
    }
    const ses: DecoSession = { stok: '', keys: tpGenKeys(), n: sk.n, e: sk.e, seq, hash: tpHash('admin', password), fp, at: Date.now() };
    const pwd = tpRsaPad(password, k.n, k.e, k.n.length * 4);
    const r = await this.post(P.login, this.pack(ses, { params: { password: pwd }, operation: 'login' }, true));
    const d = this.unpack(ses, r.j);
    const stok = String(d?.result?.stok ?? '');
    if (d?.error_code !== 0 || !stok) {
      const code = d?.error_code ?? r.j?.error_code ?? r.status;
      const left = Number(d?.result?.attemptsAllowed);
      diag(`[deco] login → ${r.status} · رمز ${code} · باقي ${Number.isFinite(left) ? left : '؟'} · طول الكلمة ${password.length}`);
      if (String(code) === '-5002' || Number.isFinite(left)) {
        await markBadPassword(bad, fp);
        throw new Error(`كلمة المرور غلط — اكتب كلمة حساب TP-Link (نفس اللي تدخل فيها تطبيق Deco)، مو كلمة الواي فاي${Number.isFinite(left) ? ` · باقي ${left} محاولات` : ''}`);
      }
      throw new Error(`الراوتر رفض الدخول (رمز ${code}) — سكّر صفحة الراوتر وتطبيق Deco وجرّب، ولو تكرر اضغط «أرسل الخطأ للمطوّر»`);
    }
    ses.stok = stok;
    this.s = ses;
    await markBadPassword(bad, null);
    const devs = await this.once(P.devices, READ).catch(() => null);
    diag(`[deco] login ✓ · القراءة ${devs ? '✓' : '✗'}`);
    if (!devs) { this.s = null; throw new Error('دخلنا الراوتر بس ما قدرنا نقرأ منه — اضغط «أرسل الخطأ للمطوّر»'); }
    ses.model = decoMaster(devs)?.model;
    ses.cell = !!decoCpe(await this.once(P.internet, READ).catch(() => null));
    this.attach(ses);
    SHARED.set(host, ses);
    try { void require('../../services/errors').reportStat('deco-login', `ok · sim ${ses.cell ? 1 : 0}`, this.name); } catch {}
  }

  private attach(x: DecoSession) {
    if (x.model) this.name = /deco/i.test(x.model) ? `TP-Link ${x.model}` : `TP-Link Deco ${x.model}`;
    if (!x.cell) return;
    this.getSignal = async () => decoSignal(await this.read(P.internet, READ));
    this.getNetworkInfo = async () => {
      const c = decoCpe(await this.read(P.internet, READ));
      return { mode: decoSignal({ mobile_cpe: c }).network, connected: c?.dial_status === 'connected' };
    };
  }

  /** الصفحة ترسلها كفورم (sign=…&data=…) مع رأس application/json */
  private pack(x: DecoSession, body: unknown, login = false): string {
    const data = tpAesEncrypt(JSON.stringify(body), x.keys);
    const t = `${login ? `k=${x.keys.key}&i=${x.keys.iv}&` : ''}h=${x.hash}&s=${x.seq + data.length}`;
    return `sign=${tpRsaPad(t, x.n, x.e, x.n.length * 4)}&data=${encodeURIComponent(data)}`;
  }
  private unpack(x: DecoSession, j: any): any {
    if (typeof j?.data !== 'string' || !j.data) return j;
    try { return JSON.parse(tpAesDecrypt(j.data, x.keys)); } catch { return null; }
  }
  /** null = الجلسة راحت أو الراوتر رفض القراءة */
  private async once(path: string, body: unknown): Promise<any | null> {
    const x = this.s;
    if (!x) return null;
    const r = await this.post(path, this.pack(x, body), x.stok);
    const d = r.status === 200 ? this.unpack(x, r.j) : null;
    if (d?.error_code !== 0) { diag(`[deco] ${path} → ${r.status} · رمز ${d?.error_code ?? '؟'}`); return null; }
    x.at = Date.now();
    return d.result ?? {};
  }
  /** الجلسة راحت (دخول من تطبيق Deco يطلّعنا) ← دخول جديد مرة كل دقيقتين بالكثير */
  private async read(path: string, body: unknown): Promise<any> {
    let r = await this.once(path, body);
    if (!r && this.creds && Date.now() - this.reloginAt >= 120_000) {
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
    const m = decoMaster(await this.read(P.devices, READ));
    const w = decoUplink(await this.read(P.wan, READ).catch(() => null));
    return { model: this.name, software: m?.software, hardware: m?.hardware, wanIp: w?.wanIp };
  }
  async getDevices(): Promise<ConnectedDevice[]> { return decoClients(await this.read(P.clients, CLIENTS)); }
  async getTraffic(): Promise<Traffic> { return decoTraffic(await this.read(P.clients, CLIENTS)); }
  async getUplink(): Promise<Uplink | null> { return decoUplink(await this.read(P.wan, READ)); }
  async getLabs(): Promise<LabItem[]> {
    const d = await this.read(P.devices, READ);
    return decoLabs(d, await this.read(P.perf, READ).catch(() => null));
  }
  async runLab(): Promise<void> { throw new Error('راوترك ما فيه هالميزة'); }

  afterLoginPages(): string[] { return Object.keys(DUMP).map(dumpPath); }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const p = Object.keys(DUMP).find(x => dumpPath(x) === path);
    if (!p) return { ok: false, status: 0, text: '', type: '' };
    const r = await this.read(p, DUMP[p]).catch(() => null);
    return { ok: true, status: 200, text: r ? JSON.stringify(decoScrub(r), null, 1) : '(فاضي)', type: 'text/plain' };
  }
}
