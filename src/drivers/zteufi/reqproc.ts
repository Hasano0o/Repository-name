/**
 * راوترات 4G بواجهة ZTE القديمة بس على «/reqproc/proc_get · proc_post» بدل goform — Cool4G E815A (192.168.100.1).
 * من ملفات «مو مدعوم؟» لعضوين (٤ و١٠ ديسمبر): index.html (knockout + require-jquery، data-main js/main) + js/com.js:
 *   • القراءة: GET /reqproc/proc_get?cmd=a,b&multi_data=1 (JSON) · الأوامر: POST /reqproc/proc_post (form، goformId)
 *   • الدخول: {goformId:"LOGIN", password} بدون username — الرد result 0/4 نجح · 3 كلمة غلط · 2 فيه أحد داخل
 *     الكلمة base64 لو PASSWORD_ENCODE (من js/set.js — نفس شرط CHANGE_PASSWORD في com.js)، ما لقيناه ← base64 (مثل ZTE UFI)
 *   • المحاولات: psw_fail_num_str · login_lock_time · loginfo = "ok" لما الجلسة داخلة
 *   • الإشارة (من صفحة «معلومات الجهاز» في com.js): lte_rsrp nv_rsrq lte_sinr/nv_sinr nv_pci nv_arfcn cell_id lte_band rssi
 * المرحلة ١: تعرّف + دخول + إشارة + FULL. بدون أي أمر كتابة (صفحته ما فيها lockband/SET_BAND_LOCK).
 */
import { RouterDriver, RouterExtras, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, DeviceDetails } from '../types';
import { http } from '../http';
import { zteSetUrlBlocks } from '../zte/extras';
import { diag } from '../../services/diag';
import { ghostSession, ghostSettled } from './ghost';
import { isLanHost } from '../../utils/host';
import { buildSnapshot } from '../../utils/snapshot';
import { scrubLive } from '../../services/routerDump';
import type { ModelProfile } from '../models';
import { ufiSignal, ufiPasswordEncode } from './index';

const str = (v: unknown) => { const s = String(v ?? '').trim(); return s && s !== '--' ? s : undefined; };
const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
};

/** PASSWORD_ENCODE من js/set.js — null = ما لقيناه */
export const rpPasswordEncode = ufiPasswordEncode;

/** حقول الإشارة من رد proc_get ← صيغة ufiSignal (nv_cellid / lte_sinr) */
export function rpSignal(r: Record<string, string>): Signal {
  const sub = str(r.sub_network_type);
  return ufiSignal({
    ...r,
    network_type: sub && !/no_service|limited/i.test(sub) ? sub : (r.network_type ?? ''),
    nv_cellid: r.nv_cellid ?? r.cell_id ?? '',
    lte_sinr: str(r.lte_sinr) ?? r.nv_sinr ?? '',
  });
}

const SIG_CMDS = ['network_type', 'sub_network_type', 'network_provider', 'lte_rsrp', 'nv_rsrq', 'lte_sinr', 'nv_sinr', 'nv_pci', 'nv_arfcn', 'cell_id', 'lte_band', 'rssi', 'signalbar', 'ppp_status'];

export class ZteReqprocDriver implements RouterDriver {
  readonly id = 'zte-reqproc';
  name = 'Cool4G';
  readonly capabilities: Capability[] = ['signal', 'cells'];

  private host = '';
  private encode: boolean | null = null;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private headers(extra: Record<string, string> = {}) {
    return { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01', Referer: this.base() + '/index.html', ...extra };
  }
  private async get(cmds: string[], timeout = 8000): Promise<Record<string, string>> {
    const multi = cmds.length > 1 ? '&multi_data=1' : '';
    const r = await http(`${this.base()}/reqproc/proc_get?cmd=${encodeURIComponent(cmds.join(','))}${multi}&_=${Date.now()}`, { headers: this.headers() }, timeout);
    const t = await r.text();
    let j: any;
    try { j = JSON.parse(t); } catch { throw new Error('proc_get: رد غير متوقع'); }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('proc_get: رد غير متوقع');
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(j)) out[k] = typeof v === 'string' ? v : JSON.stringify(v);
    return out;
  }
  private async post(body: Record<string, string>): Promise<any> {
    const form = Object.entries(body).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
    const r = await http(`${this.base()}/reqproc/proc_post`, {
      method: 'POST', headers: this.headers({ 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }), body: form,
    }, 12000);
    const t = await r.text();
    try { return JSON.parse(t); } catch { throw new Error(`${body.goformId}: رد غير متوقع`); }
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const r = await this.get(['cr_version', 'loginfo', 'modem_main_state'], 4000);
      // الرد JSON بنفس المفاتيح اللي طلبناها (الصفحة اللي ترجّع index لأي مسار ما تمر من JSON.parse)
      return 'loginfo' in r && 'modem_main_state' in r;
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    const r = await this.get(['cr_version', 'hw_version']).catch(() => ({} as Record<string, string>));
    const v = str(r.cr_version) ?? '';
    const m = v.match(/^([A-Za-z0-9]+?)(?:_|V\d|$)/)?.[1] ?? '';
    return {
      id: 'zte-reqproc' + (m ? '-' + m.toLowerCase() : ''), label: m ? `${m} (4G)` : 'Cool4G (4G)', brand: 'zte', tech: '4G', nrLock: false,
      writeUnverified: true,
      note: 'راوتر 4G بواجهة ZTE القديمة (Cool4G). الدعم للحين: الدخول والإشارة. أرسل ملفات راوترك (الكرت تحت) عشان نضيف الباقي.',
    };
  }

  /** PASSWORD_ENCODE من js/set.js (مرة) */
  private async readEncode(): Promise<boolean> {
    if (this.encode !== null) return this.encode;
    let f: boolean | null = null;
    try { f = rpPasswordEncode(await (await http(`${this.base()}/js/set.js`, { headers: this.headers() }, 6000)).text()); } catch {}
    this.encode = f ?? true;
    diag(`[zte-reqproc] PASSWORD_ENCODE = ${f === null ? 'ما لقيناه ← base64' : f ? '1' : '0'}`);
    return this.encode;
  }

  async login(host: string, _username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    let ghost = false;
    if (!opts?.fresh && !opts?.lastTry) {
      let inside = false;
      try { inside = (await this.get(['loginfo'])).loginfo === 'ok'; } catch {}
      if (inside) { ghost = !!password && await ghostSession(host, f => this.get(f)); if (!ghost) return; }
    }
    const st = await this.get(['psw_fail_num_str', 'login_lock_time']).catch(() => ({} as Record<string, string>));
    let left = parseInt(st.psw_fail_num_str ?? '', 10);
    // MR46 (ملف 1230-2303): القفل خلص (login_lock_time ≤ 0) والعدّاد واقف على ٠ لين الصفحة ترسل RESET_LEFTTimes (com.js
    // startLoginLockInterval) ← كنا نقول «مقفول… بعد 0 دقايق» للأبد. نسوي مثل الصفحة، بس لما العضو نفسه يضغط دخول.
    if (left === 0 && st.login_lock_time && Number(st.login_lock_time) <= 0 && (opts?.fresh || opts?.lastTry)) {
      const j = await this.post({ goformId: 'RESET_LEFTTimes' }).catch(() => null);
      diag(`[zte-reqproc] القفل خلص ← RESET_LEFTTimes → ${String(j?.result ?? '؟')}`);
      const n = parseInt((await this.get(['psw_fail_num_str', 'login_lock_time']).catch(() => ({} as Record<string, string>))).psw_fail_num_str ?? '', 10);
      left = n;
    }
    if (left === 0) throw new Error(`الراوتر قفل الدخول بعد محاولات غلط — جرّب بعد ${Math.max(1, Math.ceil(Number(st.login_lock_time || 300) / 60))} دقايق`);
    if (left === 1 && !opts?.lastTry) {
      const e = new Error('باقي محاولة وحدة قبل ما يقفل الراوتر الدخول — تأكد من كلمة المرور.');
      (e as any).code = 'LAST_TRY'; (e as any).left = 1;
      throw e;
    }
    const enc = await this.readEncode();
    const j = await this.post({ goformId: 'LOGIN', password: enc ? b64(password) : password });
    const res = String(j?.result ?? '');
    diag(`[zte-reqproc] LOGIN (${enc ? 'base64' : 'عادي'}، طول الكلمة ${password.length}) → ${res || '؟'}${Number.isFinite(left) ? ` · باقي قبل ${left}` : ''}`);
    if (res === '0' || res === '4') { if (ghost) await ghostSettled(host, f => this.get(f)); return; }
    if (res === '3') throw new Error('كلمة المرور غلط — اكتب كلمة دخول صفحة الراوتر (الافتراضية admin غالباً، أو اللي على الملصق)');
    if (res === '2') throw new Error('فيه أحد داخل صفحة الراوتر من جهاز ثاني — سكّرها وجرّب بعد دقيقة');
    throw new Error(`LOGIN: الراوتر رفض الدخول (${res || '؟'}) — اضغط «أرسل الخطأ للمطوّر»`);
  }
  async logout(): Promise<void> {
    try { await this.post({ goformId: 'LOGOUT' }); } catch {}
  }

  private logged1 = false;
  private async sig(): Promise<Record<string, string>> {
    const r = await this.get(SIG_CMDS);
    if (!this.logged1) {
      this.logged1 = true;
      diag(`[zte-reqproc] الإشارة خام: ${scrubLive(SIG_CMDS.map(k => `${k}=${String(r[k] ?? '').slice(0, 24)}`).join(' · '))}`);
    }
    return r;
  }
  async getSignal(): Promise<Signal> { return rpSignal(await this.sig()); }
  async getCells(): Promise<CellTower[]> {
    const s = await this.getSignal();
    return s.pci || s.rsrp !== undefined
      ? [{ kind: 'serving', tech: 'LTE', pci: s.pci, arfcn: s.earfcn, band: s.band ? parseInt(s.band.slice(1), 10) : undefined, cellId: s.cellId, rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr }]
      : [];
  }
  async getSnapshot(): Promise<SignalSnapshot> {
    const s = await this.getSignal();
    return buildSnapshot(s, [], await this.getCells(), { driverId: this.id, driverName: this.name });
  }
  async getNetworkInfo(): Promise<NetworkInfo> {
    const r = await this.sig();
    const p = r.ppp_status ?? '';
    return { operator: str(r.network_provider), connected: p ? /connected/i.test(p) && !/disconnected/i.test(p) : undefined, mode: rpSignal(r).network, supports5g: false };
  }
  async isConnected(): Promise<boolean> {
    try { const p = (await this.get(['ppp_status'])).ppp_status ?? ''; return /connected/i.test(p) && !/disconnected/i.test(p); } catch { return false; }
  }
  async getDeviceDetails(): Promise<DeviceDetails> {
    const r = await this.get(['cr_version', 'hw_version', 'wan_ipaddr', 'network_provider']).catch(() => ({} as Record<string, string>));
    return { model: (await this.identify())?.label, software: `${str(r.cr_version) ?? 'reqproc'}|rp-pages-1`, hardware: str(r.hw_version), wanIp: str(r.wan_ipaddr), operator: str(r.network_provider) };
  }

  // ═══ حجب المواقع (قسم العائلة) — firewall_url_filter في js/net.js: نفس أوامر ZTE، والحد urlFilterMax=10 من js/set.js ═══
  async getExtras(): Promise<RouterExtras> {
    const r = await this.get(['websURLFilters']);
    if (r.websURLFilters === undefined) return {};
    return { urlBlocks: r.websURLFilters.split(';').map(x => x.trim()).filter(Boolean).map(url => ({ url, macs: [] })), urlBlockMax: 10 };
  }
  async setUrlBlocks(list: { url: string; macs: string[] }[]): Promise<void> {
    await zteSetUrlBlocks({ get: f => this.get(f), getRaw: async () => null, act: async b => JSON.stringify(await this.post(b)) }, list);
  }

  /** FULL: ملف الإعدادات + صفحات القوالب + ردود القراءة (بدون أسرار) */
  afterLoginPages(): string[] {
    return ['/js/set.js', '/subpg.js', '/_bandly/reqproc/signal.json', '/_bandly/reqproc/device.json', '/_bandly/reqproc/bands.json'];
  }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const m = path.match(/^\/_bandly\/reqproc\/(signal|device|bands)\.json$/);
    if (m) {
      const cmds = m[1] === 'signal' ? [...SIG_CMDS, 'nv_globecellid', 'nv_enodebid', 'nv_rsrp', 'lte_rssi', 'lte_rsrq']
        : m[1] === 'device' ? ['cr_version', 'hw_version', 'modem_main_state', 'blc_wan_mode', 'opms_wan_mode', 'net_select', 'pin_status']
          : ['lockband1', 'lockband3', 'lockband28', 'lockband41', 'band_lock', 'lte_band_lock', 'current_band', 'net_select_mode'];
      try {
        const r = await this.get(cmds);
        return { ok: true, status: 200, text: scrubLive(JSON.stringify(r, null, 1)), type: 'application/json' };
      } catch (e: any) {
        return { ok: true, status: 200, text: `خطأ: ${String(e?.message ?? e).slice(0, 120)}`, type: 'text/plain' };
      }
    }
    if (/reboot|reset|restore|factory|upgrade|logout|backup/i.test(path)) return { ok: false, status: 0, text: '', type: '' };
    try {
      const r = await http(this.base() + path, { headers: this.headers() }, 10000);
      const text = await r.text();
      return { ok: r.status >= 200 && r.status < 400, status: r.status, text, type: /\.js(\?|$)/i.test(path) ? 'application/javascript' : 'text/html' };
    } catch { return { ok: false, status: 0, text: '', type: '' }; }
  }
}
