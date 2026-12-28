/**
 * MikroTik (RouterOS 7) — REST API الرسمي: http://<الراوتر>/rest (http من 7.9 · https من 7.1 لو www-ssl شغّال)، دخول HTTP Basic.
 * كل الأوامر من توثيق MikroTik، ولسا ما انجرّبت على راوتر حقيقي (٢٨ ديسمبر ٢٠٢٦).
 * الكتابة: نقرأ ← نكتب ← نقرأ ونتأكد. قواعدنا في الراوتر عليها علامة «Bandly» وما نلمس غيرها.
 */
import {
  Capability, ConnectedDevice, DeviceDetails, DeviceTemp, LabItem, NetworkInfo, RouterDriver, RouterExtras, Signal, SpeedLimit, Traffic, Uplink,
} from '../types';
import { http } from '../http';
import { noChange } from '../noChange';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { b64, utf8 } from '../zyxel/crypto';
import type { ModelProfile } from '../models';
import {
  MtRow, MtWan, MtWifi, mtBlockBody, mtBlocked, mtBlockRules, mtDevices, mtExtras, mtFasttrack, mtFirst, mtHasSim, mtIsPage, mtLabs, mtLimitOf, mtMine, mtNetwork,
  mtNoFastBodies, mtNum, mtPageVersion, mtVersion, mtQueueBody, mtSecs, mtSignal, mtTemps, mtUplink, mtWan, mtWifis, mtYes,
} from './parse';

class MtError extends Error { constructor(msg: string, readonly status: number) { super(msg); } }

export class MikrotikDriver implements RouterDriver {
  readonly id = 'mikrotik';
  name = 'MikroTik';
  readonly capabilities: Capability[] = ['devices', 'traffic', 'reboot', 'block'];

  private host = '';
  private scheme: 'http' | 'https' = 'http';
  private auth = '';
  private res: MtRow | null = null;
  private lte = '';
  private wanAt: { at: number; w: MtWan; ifs: MtRow[] } | null = null;
  /** تنضاف بعد الدخول لو فيه شريحة */
  getSignal?: () => Promise<Signal>;

  private base(scheme = this.scheme) { return `${scheme}://${this.host.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`; }

  private async send(method: string, path: string, body?: unknown, timeout = 10000): Promise<{ status: number; j: any }> {
    const r = await http(`${this.base()}/rest/${path}`, {
      method, credentials: 'omit',
      headers: { Authorization: this.auth, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    } as RequestInit, timeout);
    let j: any = null;
    try { const t = await r.text(); j = t ? JSON.parse(t) : null; } catch {}
    return { status: r.status, j };
  }
  private async call(method: string, path: string, body?: unknown): Promise<any> {
    const { status, j } = await this.send(method, path, body);
    if (status >= 200 && status < 300) return j;
    const why = String(j?.detail ?? j?.message ?? '').slice(0, 90);
    diag(`[mikrotik] ${method} ${path} → ${status} ${why}`);
    if (/not enough permissions|not allowed/i.test(why)) throw new MtError('حسابك في MikroTik ما عنده صلاحية لهالأمر — ادخل بحساب صلاحيته full.', status);
    throw new MtError(`الراوتر رفض الطلب (${status}${why ? ` · ${why}` : ''})`, status);
  }
  private async list(path: string): Promise<MtRow[]> { const j = await this.call('GET', path); return Array.isArray(j) ? j : j && typeof j === 'object' ? [j] : []; }
  /** قوائم ممكن ما تكون موجودة في هالراوتر (حزمة مو مركّبة) */
  private opt(path: string): Promise<MtRow[]> { return this.list(path).catch(e => { if (e instanceof MtError) return []; throw e; }); }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try { return mtIsPage(await (await http(`${this.base('http')}/`, { method: 'GET', credentials: 'omit' } as RequestInit, 4000)).text()); } catch { return false; }
  }

  async login(host: string, username: string, password: string): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    this.auth = 'Basic ' + b64(utf8(`${(username || '').trim() || 'admin'}:${password}`));
    this.wanAt = null; this.lte = ''; this.getSignal = undefined; delete (this as any).getNetworkInfo;
    let r: { status: number; j: any } | null = null;
    for (const scheme of ['http', 'https'] as const) {
      this.scheme = scheme;
      try { r = await this.send('GET', 'system/resource'); } catch (e) { if (scheme === 'https' && !r) throw e; continue; }
      if ((r.status === 200 && r.j) || r.status === 401) break;
    }
    diag(`[mikrotik] login ${this.scheme} → ${r?.status ?? '✗'} · ${r?.j?.version ?? ''} · ${r?.j?.['board-name'] ?? ''}`);
    if (r?.status === 401) throw new Error('كلمة المرور غلط أو الحساب ما له صلاحية rest-api. اكتب نفس الاسم والكلمة اللي تدخل فيها WinBox.');
    if (r?.status === 500) throw new Error('حسابك في MikroTik ما عنده صلاحية api — ادخل بحساب صلاحيته full.');
    // الصفحة تفتح و /rest = 404 ← النظام أقدم من 7.9 (عضو HONOR ٢٨ ديسمبر: www شغالة و https مقفول)
    if (r?.status === 404) {
      const v = await http(`${this.base('http')}/`, { credentials: 'omit' } as RequestInit, 5000).then(x => x.text()).then(mtPageVersion).catch(() => undefined);
      diag(`[mikrotik] نسخة الصفحة: ${v ?? '؟'}`);
      if (v && mtVersion(v) < 709) throw new Error(`راوترك على RouterOS ${v}، والتحكم من التطبيق يحتاج 7.9 أو أحدث. كلمتك ما لها علاقة.`);
      if (!v) throw new Error('نظام راوترك (RouterOS) غالباً أقدم من 7.9، والتحكم من التطبيق يحتاج 7.9 أو أحدث. كلمتك ما لها علاقة.');
    }
    if (r?.status !== 200 || !r.j?.version) throw new Error('راوترك ما فتح التحكم من التطبيق. يحتاج RouterOS 7.9 أو أحدث، وخدمة www شغالة من WinBox: IP ثم Services.');
    this.res = r.j;
    const board = String(r.j['board-name'] ?? '').trim();
    this.name = board ? `MikroTik ${board}` : 'MikroTik';
    // فيه شريحة؟ نقرا الإشارة. ما فيه ← صفحة «راوتر واي فاي»
    const l = (await this.opt('interface/lte').catch(() => [])).find(x => !mtYes(x.disabled));
    if (l?.name) {
      this.lte = l.name;
      if (mtHasSim(await this.modem().catch(() => null))) this.getSignal = async () => mtSignal((await this.modem())!);
      else this.lte = '';
    }
    (this as any).getNetworkInfo = async (): Promise<NetworkInfo> => (this.lte ? mtNetwork((await this.modem())!) : { connected: (await this.uplink()).connected });
  }
  private async modem(): Promise<MtRow | null> {
    const j = await this.call('POST', 'interface/lte/monitor', { numbers: this.lte, once: '' });
    return (Array.isArray(j) ? j[0] : j) ?? null;
  }
  async logout(): Promise<void> { /* ما فيه جلسة — كل طلب بحسابه */ }
  async isConnected(): Promise<boolean> { try { return (await this.send('GET', 'system/identity', undefined, 5000)).status === 200; } catch { return false; } }

  async identify(): Promise<ModelProfile | null> {
    const key = this.name.replace(/^MikroTik\s*/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'mikrotik' + (key ? '-' + key : ''), label: this.name, brand: 'mikrotik', tech: /5G/i.test(this.name) ? '5G' : '4G',
      note: this.lte ? 'MikroTik بشريحة: الإشارة والأجهزة والتحكم. تثبيت الترددات والأبراج مو متاح للحين.' : 'راوتر بدون شريحة، فما فيه إشارة ولا أبراج. المتاح: الأجهزة، الحظر، تحديد السرعة، الواي فاي، وإعادة التشغيل.',
    };
  }
  pageFilesKnown(): boolean { return true; }

  private async wan(): Promise<{ w: MtWan; ifs: MtRow[] }> {
    if (this.wanAt && Date.now() - this.wanAt.at < 15000) return this.wanAt;
    const [routes, addrs, ifs] = await Promise.all([this.list('ip/route'), this.list('ip/address'), this.list('interface')]);
    const x = { at: Date.now(), w: mtWan(routes, addrs, ifs), ifs };
    this.wanAt = x;
    return x;
  }
  private async uplink(): Promise<Uplink> { const { w, ifs } = await this.wan(); return mtUplink(w, ifs); }
  async getUplink(): Promise<Uplink | null> { return this.uplink(); }
  async getDeviceDetails(): Promise<DeviceDetails> {
    const [{ w }, dns] = await Promise.all([this.wan(), this.opt('ip/dns')]);
    return { model: this.name, software: this.res?.version, hardware: this.res?.['architecture-name'], wanIp: w.ip, dns: dns[0]?.servers || dns[0]?.['dynamic-servers'] || undefined };
  }
  async getDevices(): Promise<ConnectedDevice[]> {
    const leases = await this.opt('ip/dhcp-server/lease');
    const d = mtDevices(leases);
    const all = d.length ? d : mtDevices([], await this.opt('ip/arp'));
    const off = new Set(mtBlocked(await this.opt('ip/firewall/filter')).map(x => x.mac));
    return all.filter(x => !off.has(x.mac));
  }
  async getTraffic(): Promise<Traffic> {
    const { w } = await this.wan();
    if (!w.iface) throw new Error('ما لقينا منفذ النت في الراوتر');
    const j = await this.call('POST', 'interface/monitor-traffic', { interface: w.iface, once: '' });
    const x: MtRow = (Array.isArray(j) ? j[0] : j) ?? {};
    return { downBytesPerSec: (mtNum(x['rx-bits-per-second']) ?? 0) / 8, upBytesPerSec: (mtNum(x['tx-bits-per-second']) ?? 0) / 8, connectedSecs: mtSecs(this.res?.uptime) };
  }
  async getTemps(): Promise<DeviceTemp[]> { return mtTemps(await this.opt('system/health')); }

  async reboot(): Promise<void> {
    // الراوتر ممكن يقطع قبل ما يرد
    try { await this.call('POST', 'system/reboot', {}); } catch (e) { if (e instanceof MtError) throw e; }
  }

  // ═══ إيقاف النت عن جهاز ═══
  async getBlockedDevices(): Promise<ConnectedDevice[]> { return mtBlocked(await this.list('ip/firewall/filter')); }
  async blockDevice(mac: string, block: boolean, name?: string): Promise<void> {
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) throw noChange('عنوان الجهاز (MAC) غير صحيح');
    // IPv6 له جدار لحاله — لو ما فيه نتخطاه
    for (const [path, must] of [['ip/firewall/filter', true], ['ipv6/firewall/filter', false]] as const) {
      try {
        const rules = await this.list(path);
        const mine = mtBlockRules(rules, mac);
        if (block && !mine.some(r => !mtYes(r.disabled))) await this.call('PUT', path, mtBlockBody(mac, name, mtFirst(rules)));
        if (!block) for (const r of mine) await this.call('DELETE', `${path}/${r['.id']}`);
      } catch (e) { if (must || !(e instanceof MtError)) throw e; }
    }
    if ((await this.getBlockedDevices()).some(d => d.mac === mac.toUpperCase()) !== block) throw new Error('الراوتر قبل الأمر بس القائمة ما تغيّرت');
  }

  // ═══ تحديد سرعة جهاز ═══
  async getSpeedLimit(mac: string): Promise<SpeedLimit | null> { return mtLimitOf(await this.list('queue/simple'), mac); }
  async setSpeedLimit(mac: string, l: SpeedLimit): Promise<void> {
    const drop = async () => {
      for (const p of ['queue/simple', 'ip/firewall/filter']) for (const r of mtMine(await this.list(p), mac)) await this.call('DELETE', `${p}/${r['.id']}`);
    };
    if (l.downKbps <= 0 && l.upKbps <= 0) { await drop(); }
    else {
      const lease = (await this.list('ip/dhcp-server/lease')).find(x => String(x['active-mac-address'] || x['mac-address'] || '').toUpperCase() === mac.toUpperCase());
      const ip = lease?.['active-address'] || lease?.address;
      if (!lease || !ip || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) throw noChange('الجهاز مو في قائمة عناوين الراوتر الحين — شبّكه وجرّب. ما غيّرنا شي.');
      await drop();
      // الحد على الآي بي ← نثبّت آي بي الجهاز عشان ما ينتقل الحد لجهاز ثاني
      if (mtYes(lease.dynamic)) await this.call('POST', 'ip/dhcp-server/lease/make-static', { numbers: lease['.id'] });
      try {
        const fast = mtFasttrack(await this.list('ip/firewall/filter'));
        if (fast) for (const b of mtNoFastBodies(mac, ip, fast)) await this.call('PUT', 'ip/firewall/filter', b);
        await this.call('PUT', 'queue/simple', mtQueueBody(mac, ip, l));
      } catch (e) { await drop().catch(() => {}); throw e; }
    }
    const now = mtLimitOf(await this.list('queue/simple'), mac);
    if (now.downKbps !== Math.max(0, Math.round(l.downKbps)) || now.upKbps !== Math.max(0, Math.round(l.upKbps))) throw new Error('الراوتر قبل الأمر بس الحد ما تغيّر');
  }

  // ═══ مركز التحكم ═══
  private async wifis(): Promise<MtWifi[]> {
    const [a, radio, b, prof] = await Promise.all([this.opt('interface/wifi'), this.opt('interface/wifi/radio'), this.opt('interface/wireless'), this.opt('interface/wireless/security-profiles')]);
    return [...mtWifis('wifi', a, radio), ...mtWifis('wireless', b, prof)];
  }
  async getExtras(): Promise<RouterExtras> {
    const [w, u, ui, res] = await Promise.all([this.wifis(), this.opt('ip/upnp'), this.opt('ip/upnp/interfaces'), this.list('system/resource')]);
    return mtExtras(w, u[0] ?? null, ui, res[0] ?? null);
  }
  async setUpnp(on: boolean): Promise<void> {
    await this.call('POST', 'ip/upnp/set', { enabled: on ? 'yes' : 'no' });
    if (mtYes((await this.list('ip/upnp'))[0]?.enabled) !== on) throw new Error('الراوتر قبل الأمر بس الإعداد ما تغيّر');
  }
  async setBandOn(band: '2.4' | '5', on: boolean): Promise<void> {
    const list = (await this.wifis()).filter(x => x.band === band);
    if (!list.length) throw noChange('ما لقينا شبكة على هالتردد');
    await this.patchAll(list.map(x => [`interface/${x.stack}/${x.id}`, { disabled: on ? 'false' : 'true' }]));
  }
  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    const all = await this.wifis();
    const pick = names.map(n => ({ n, w: all.find(x => x.stack + x.id === n.index) }));
    if (!pick.length || pick.some(p => !p.w?.ownSsid)) throw noChange('اسم شبكتك جاي من ملف إعدادات مشترك — غيّره من WinBox. ما غيّرنا شي.');
    if (password && pick.some(p => !p.w!.secured || !p.w!.ownPass)) throw noChange('كلمة شبكتك جاية من ملف حماية مشترك أو الشبكة مفتوحة — غيّرها من WinBox. ما غيّرنا شي.');
    if (password && (password.length < 8 || password.length > 63)) throw noChange('كلمة الواي فاي من ٨ إلى ٦٣ خانة');
    const ops: [string, MtRow][] = [];
    const profs = new Set<string>();
    for (const { n, w } of pick) {
      if (w!.stack === 'wifi') ops.push([`interface/wifi/${w!.id}`, { 'configuration.ssid': n.name, ...(password ? { 'security.passphrase': password } : {}) }]);
      else {
        ops.push([`interface/wireless/${w!.id}`, { ssid: n.name }]);
        if (password && w!.profile && !profs.has(w!.profile)) { profs.add(w!.profile); ops.push([`interface/wireless/security-profiles/${w!.profile}`, { 'wpa2-pre-shared-key': password }]); }
      }
    }
    await this.patchAll(ops);
  }
  /** مع بعض: أول تغيير على شبكة الجوال يفصله، فلو أرسلناها ورا بعض الباقي ما يوصل */
  private async patchAll(ops: [string, MtRow][]): Promise<void> {
    const r = await Promise.allSettled(ops.map(([p, b]) => this.call('PATCH', p, b)));
    const bad = r.find((x): x is PromiseRejectedResult => x.status === 'rejected' && x.reason instanceof MtError);
    if (bad) throw bad.reason;
  }

  async getLabs(): Promise<LabItem[]> {
    const [res, rules] = await Promise.all([this.list('system/resource'), this.opt('ip/firewall/filter')]);
    return mtLabs(res[0] ?? {}, !!mtFasttrack(rules));
  }
  async runLab(): Promise<void> { throw new Error('راوترك ما فيه هالميزة'); }
}
