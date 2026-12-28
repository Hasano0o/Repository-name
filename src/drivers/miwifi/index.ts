/**
 * شاومي / ريدمي بالنظام الأصلي (MiWiFi، 192.168.31.1) — مصادر الأوامر في parse.ts. لسا ما انجرّب على راوتر حقيقي (٢٨ ديسمبر ٢٠٢٦).
 * الدخول: password = SHA(nonce + SHA(كلمة + مفتاح الصفحة)) — SHA1 للقديم و SHA256 لو init_info رد newEncryptMode=1 (مثل الصفحة).
 */
import {
  Capability, ConnectedDevice, DeviceDetails, DeviceTemp, DeviceUsageReport, NetworkInfo, RouterDriver, RouterExtras, Traffic, Uplink, WifiRadio,
} from '../types';
import { sha1 } from '@noble/hashes/legacy';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { noChange } from '../noChange';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import {
  miBlocked, miChannels, miDevices, miDns, miExtras, miHash, miIsInit, miIsPage, miLoginVars, miMerged, miNonce, miRadios, miScrub, miSecured, miTemps, miTraffic, miUplink, miUsage, miWifiBody, miWifis,
} from './parse';

const hex = (f: (b: Uint8Array) => Uint8Array) => (t: string) => bytesToHex(f(utf8ToBytes(t)));
const DUMP = ['xqsystem/init_info', 'misystem/status', 'misystem/newstatus', 'misystem/devicelist', 'xqnetwork/wan_info', 'xqnetwork/wifi_detail_all', 'xqnetwork/mode', 'misystem/led'];
const dumpPath = (p: string) => `/_bandly/miwifi/${p.replace('/', '_')}.json`;

export class MiwifiDriver implements RouterDriver {
  readonly id = 'miwifi';
  name = 'شاومي';
  readonly capabilities: Capability[] = ['devices', 'traffic', 'reboot', 'block'];

  private host = '';
  private stok = '';
  private init: any = null;
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  private loginP: { k: string; p: Promise<void> } | null = null;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private async json(path: string, init: RequestInit = {}, timeout = 10000): Promise<any> {
    const r = await http(this.base() + path, init, timeout);
    const t = await r.text();
    try { return JSON.parse(t); } catch { return null; }
  }
  private setInit(j: any) {
    this.init = j;
    const hw = String(j?.hardware ?? '').trim();
    this.name = hw ? `${Number(j?.isRedmi) === 1 ? 'Redmi' : 'Xiaomi'} ${hw.toUpperCase()}` : 'شاومي';
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const j = await this.json('/cgi-bin/luci/api/xqsystem/init_info', {}, 4000);
      if (miIsInit(j)) { this.setInit(j); return true; }
      return miIsPage(await (await http(this.base() + '/cgi-bin/luci/web', {}, 4000)).text());
    } catch { return false; }
  }

  login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    const k = `${host}\n${password}`;
    if (this.loginP?.k === k) return this.loginP.p;
    const p = this.loginOnce(host, username, password, opts).finally(() => { if (this.loginP?.p === p) this.loginP = null; });
    this.loginP = { k, p };
    return p;
  }
  private async loginOnce(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    const fp = bytesToHex(sha256(utf8ToBytes(`miwifi:${password}`))), bad = 'miwifi:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(bad, fp)) {
      throw new Error('كلمة المرور رفضها الراوتر قبل. افتح «تعديل الراوتر» واكتبها من جديد — وقفنا المحاولات عشان ما ينقفل.');
    }
    this.stok = '';
    const init = await this.json('/cgi-bin/luci/api/xqsystem/init_info').catch(() => null);
    if (miIsInit(init)) this.setInit(init);
    if (init && init.inited !== undefined && Number(init.inited) === 0) throw new Error('راوترك جديد وما اكتمل إعداده — كمّل الإعداد من صفحته أو تطبيق شاومي أول، وبعدها أضفه هنا.');
    const page = await http(this.base() + '/cgi-bin/luci/web', {}, 10000).then(r => r.text()).catch(() => '');
    const v = miLoginVars(page);
    const nonce = miNonce(v.deviceId ?? '02:00:00:00:00:01', Date.now(), Math.random());
    const mode = Number(init?.newEncryptMode) === 1 ? 256 : 1;
    const pass = miHash(hex(mode === 256 ? sha256 : sha1), nonce, password, v.key);
    let j: any;
    try {
      j = await this.json('/cgi-bin/luci/api/xqsystem/login', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: this.base() + '/cgi-bin/luci/web' },
        body: `username=admin&password=${pass}&logtype=2&nonce=${encodeURIComponent(nonce)}`,
      }, 15000);
    } catch (e: any) { throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`); }
    diag(`[miwifi] login sha${mode} · ${this.name} · rom ${this.init?.romversion ?? '؟'} → code ${j?.code ?? '؟'} · token ${j?.token ? '✓' : '✗'}`);
    if (Number(j?.code) === 401) {
      await markBadPassword(bad, fp);
      throw new Error('كلمة المرور غلط — اكتب كلمة صفحة الراوتر (نفس اللي تفتح فيها 192.168.31.1)، وغالباً تكون نفس كلمة الواي فاي. لا تكررها كثير عشان ما ينقفل الدخول.');
    }
    if (Number(j?.code) !== 0 || !j?.token) throw new Error(`الراوتر ما قبل الدخول (رمز ${j?.code ?? '؟'}) — جرّب بعد دقيقة، ولو تكرر اضغط «أرسل الخطأ للمطوّر».`);
    this.stok = String(j.token);
    this.creds = { user: username, password };
    await markBadPassword(bad, null);
  }
  async logout(): Promise<void> {
    const t = this.stok; this.stok = '';
    if (t) await http(`${this.base()}/cgi-bin/luci/;stok=${t}/web/logout`, {}, 4000).catch(() => {});
  }
  async isConnected(): Promise<boolean> { try { return miIsInit(await this.json('/cgi-bin/luci/api/xqsystem/init_info', {}, 5000)); } catch { return false; } }

  private async api(path: string, form?: Record<string, string>): Promise<any> {
    const once = () => this.json(`/cgi-bin/luci/;stok=${this.stok}/api/${path}`, form ? {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: Object.entries(form).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&'),
    } : {});
    let j = this.stok ? await once() : { code: 401 };
    if ((Number(j?.code) === 401 || Number(j?.code) === 403) && this.creds && Date.now() - this.reloginAt > 60_000) {
      this.reloginAt = Date.now();
      await this.login(this.host, this.creds.user, this.creds.password);
      j = await once();
    }
    if (Number(j?.code) !== 0) {
      diag(`[miwifi] ${path.split('?')[0]} → code ${j?.code ?? 'رد مو JSON'} ${String(j?.msg ?? '').slice(0, 60)}`);
      const e: any = new Error(`الراوتر رفض الطلب (${j?.code ?? 'رد غير مفهوم'})`); e.router = true;
      throw e;
    }
    return j;
  }

  async identify(): Promise<ModelProfile | null> {
    const key = String(this.init?.hardware ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return { id: 'miwifi' + (key ? '-' + key : ''), label: this.name, brand: 'xiaomi', tech: '4G', note: 'راوتر واي فاي من شاومي بدون شريحة، فما فيه إشارة ولا أبراج. المتاح: الأجهزة، الحظر، السرعة، الواي فاي، وإعادة التشغيل.' };
  }
  async getDeviceDetails(): Promise<DeviceDetails> {
    const w = await this.api('xqnetwork/wan_info').catch(() => null);
    return { model: this.name, software: this.init?.romversion, hardware: this.init?.hardware, wanIp: miUplink(w)?.wanIp, dns: miDns(w) };
  }
  async getUplink(): Promise<Uplink | null> { return miUplink(await this.api('xqnetwork/wan_info')); }
  async getNetworkInfo(): Promise<NetworkInfo> { return { connected: (await this.getUplink())?.connected }; }
  async getDevices(): Promise<ConnectedDevice[]> { return miDevices(await this.api('misystem/devicelist')); }
  async getTraffic(): Promise<Traffic> { return miTraffic(await this.api('misystem/status')); }
  async getTemps(): Promise<DeviceTemp[]> { return miTemps(await this.api('misystem/status')); }
  async getDeviceUsage(): Promise<DeviceUsageReport | null> { return miUsage(await this.api('misystem/status')); }

  async reboot(): Promise<void> { try { await this.api('xqsystem/reboot?client=web'); } catch (e: any) { if (e?.router) throw e; } }

  async getBlockedDevices(): Promise<ConnectedDevice[]> { return miBlocked(await this.api('misystem/devicelist')); }
  async blockDevice(mac: string, block: boolean): Promise<void> {
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) throw noChange('عنوان الجهاز (MAC) غير صحيح');
    await this.api(`xqsystem/set_mac_filter?mac=${encodeURIComponent(mac.toUpperCase())}&wan=${block ? 0 : 1}`);
    if ((await this.getBlockedDevices()).some(d => d.mac === mac.toUpperCase()) !== block) throw new Error('الراوتر قبل الأمر بس القائمة ما تغيّرت');
  }

  async getExtras(): Promise<RouterExtras> {
    const [w, l, st] = await Promise.all(['xqnetwork/wifi_detail_all', 'misystem/led', 'misystem/status'].map(p => this.api(p).catch(() => null)));
    return miExtras(w, l, st);
  }
  async setLed(on: boolean): Promise<void> {
    await this.api(`misystem/led?on=${on ? 1 : 0}`);
    if (Number((await this.api('misystem/led')).status) !== (on ? 1 : 0)) throw new Error('الراوتر قبل الأمر بس الإعداد ما تغيّر');
  }
  /** نقرأ الشبكة ونرجّع كل خاناتها كما هي + التغيير */
  private async writeWifi(edits: { band?: '2.4' | '5'; index?: string; ch: Record<string, string> }[], password?: string): Promise<void> {
    const cur = await this.api('xqnetwork/wifi_detail_all');
    if (miMerged(cur)) throw noChange('الدمج الذكي للشبكتين شغال في راوترك — طفّه من صفحة الراوتر أول، وبعدها غيّر من هنا. ما غيّرنا شي.');
    const bodies = edits.map(e => {
      const x = miWifis(cur).find(y => (e.band ? y.band === e.band : String(y.index) === e.index));
      if (x && password && !miSecured(x.w)) throw noChange('شبكتك مفتوحة بدون حماية — فعّل الحماية من صفحة الراوتر أول. ما غيّرنا شي.');
      return x ? miWifiBody(x.index, x.w, { ...e.ch, ...(password ? { pwd: password } : {}) }) : null;
    });
    if (!bodies.length || bodies.some(b => !b)) throw noChange('ما قدرنا نقرأ إعدادات الواي فاي كاملة، فما غيّرنا شي.');
    // مع بعض: الواي فاي يعيد التشغيل بعد أول أمر ويفصل الجوال
    const r = await Promise.allSettled(bodies.map(b => this.api('xqnetwork/set_wifi', b!)));
    const bad = r.find((x): x is PromiseRejectedResult => x.status === 'rejected' && !!x.reason?.router);
    if (bad) throw bad.reason;
  }
  async setBandOn(band: '2.4' | '5', on: boolean): Promise<void> { await this.writeWifi([{ band, ch: { on: on ? '1' : '0' } }]); }
  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    if (password && (password.length < 8 || password.length > 63)) throw noChange('كلمة الواي فاي من ٨ إلى ٦٣ خانة');
    await this.writeWifi(names.map(x => ({ index: x.index, ch: { ssid: x.name } })), password);
  }
  async getWifiRadios(): Promise<WifiRadio[]> {
    const w = await this.api('xqnetwork/wifi_detail_all');
    const ch = (i: number) => this.api(`xqnetwork/avaliable_channels?wifiIndex=${i}`).then(miChannels).catch(() => []);
    const [a, b] = await Promise.all([ch(1), ch(2)]);
    return miRadios(w, { '2.4': a, '5': b });
  }
  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    const r = (await this.getWifiRadios()).find(x => x.band === band);
    if (!r?.writable || (channel !== '0' && !r.allowed?.includes(channel))) throw noChange('هالقناة مو في قائمة راوترك — ما غيّرنا شي.');
    await this.writeWifi([{ band, ch: { channel } }]);
  }

  afterLoginPages(): string[] { return DUMP.map(dumpPath); }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const p = DUMP.find(x => dumpPath(x) === path);
    if (!p) return { ok: false, status: 0, text: '', type: '' };
    const j = await this.api(p).catch(() => null);
    return { ok: true, status: 200, text: j ? JSON.stringify(miScrub(j), null, 1) : '(ما رد)', type: 'text/plain' };
  }
}
