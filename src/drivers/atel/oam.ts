/**
 * سلام HomeFi Max — الفيرموير الجديد («JX512»، ١٢ ديسمبر ٢٠٢٦) — الصيغة في oamParse.ts.
 * المرحلة ١: التعرّف + الدخول + القراءة (4G والدمج و5G والخلايا) + كرت FULL (صفحات .asp بعد الدخول).
 * بدون أي أمر كتابة: define.js فيه LOCKBAND/LOCKEARFCN/LOCKPCI/PREFERMODE بس صفحة lte-setting.asp ما انسجلت
 * (كانت داخل iframe) — الكتابة بعد ما يوصل كودها من FULL.
 */
import { RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, DeviceDetails, Carrier } from '../types';
import * as Crypto from 'expo-crypto';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { buildSnapshot } from '../../utils/snapshot';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { gwRsaB64 } from '../hwgw/parse';
import { parseRsaPem } from '../zyxel/crypto';
import { isSchdPage } from './parse';
import {
  isOamLoginPage, oamPubKey, oamErrString, oamPageToken, oamCookieToken, isOamXml, parseOamNodes, parseOamList,
  OAM, OAM_READ, OAM_LIST_SCC, OAM_LOCK_READ, OAM_LIST_NEIGHBOR, oamSignal, oamCarriers, oamConnected, oamNoService, OAM_PAGES, OAM_DANGER,
} from './oamParse';

type Res = { status: number; text: string; setCookie: string };

/** RSA مثل JSEncrypt: PKCS#1 v1.5 بمفتاح الصفحة ← base64 */
export function oamEncrypt(password: string, pem: string, rand: (n: number) => Uint8Array): string {
  const { n, e } = parseRsaPem(pem);
  return gwRsaB64(password, rand, n.toString(16), e.toString(16));
}

export class AtelOamDriver implements RouterDriver {
  readonly id = 'atel-oam';
  name = 'سلام HomeFi Max';
  readonly capabilities: Capability[] = ['signal'];

  private host = '';
  private token = '';
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  private last: { at: number; n: Record<string, string>; scc: Record<string, string>[] } | null = null;
  private logged1 = false;

  private base(h = this.host) { return 'http://' + h.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private async req(path: string, init: RequestInit = {}, timeout = 8000): Promise<Res> {
    const r = await http(this.base() + path, { ...init, headers: { Referer: this.base() + '/index.htm', ...(init.headers as any ?? {}) } }, timeout);
    let setCookie = '';
    try { setCookie = r.headers?.get?.('set-cookie') || ''; } catch {}
    const tk = oamCookieToken(setCookie);
    if (tk) this.token = tk;
    return { status: r.status, text: await r.text(), setCookie };
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const root = (await this.req('/', {}, 4000)).text;
      // «/» القديمة باقية (/schd/ + /rest/) أو تحويل لـ pub/login.htm — بعدها نشيك صفحة الدخول الجديدة
      if (!isSchdPage(root) && !/pub\/login\.htm/i.test(root)) return false;
      return isOamLoginPage((await this.req('/pub/login.htm', {}, 5000)).text);
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    return {
      id: 'atel-oam', label: 'سلام HomeFi Max', brand: 'atel', tech: '5G',
      writeUnverified: true,
      note: 'راوتر سلام بالفيرموير الجديد. الدعم للحين: الدخول والإشارة والدمج و5G. الترددات وتثبيت الخلية بعد ما توصل ملفات صفحة «NR/LTE» (الكرت تحت).',
    };
  }

  /** التوكن من index.htm (لو الجوال ما يعطينا set-cookie) · false = رجّعنا لصفحة الدخول */
  private async refreshToken(): Promise<boolean> {
    const r = await this.req('/index.htm', {}, 10000);
    if (isOamLoginPage(r.text)) return false;
    const t = oamPageToken(r.text);
    if (t) this.token = t;
    return true;
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    const user = (username || '').trim() || 'admin';
    const fp = bytesToHex(sha256(utf8ToBytes(`atel-oam:${user}:${password}`)));
    const key = 'atel-oam:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    // جلسة شغالة (الصفحة الرئيسية تفتح بدون دخول) ← ما نصرف محاولة
    if (!opts?.fresh) {
      try { if (await this.refreshToken() && await this.nodes([OAM.MAIN_STATUS]).catch(() => null)) { this.creds = { user, password }; diag('[atel-oam] جلسة قائمة ✓'); return; } } catch {}
    }
    const page = await this.req('/pub/login.htm', {}, 10000)
      .catch((e: any) => { throw new Error(`الراوتر ما رد (صفحة الدخول) — ${String(e?.message ?? e).slice(0, 60)}`); });
    const pem = oamPubKey(page.text);
    if (!pem) throw new Error('صفحة الدخول في راوترك ما فيها مفتاح التشفير — اضغط «أرسل الخطأ للمطوّر»');
    let enc: string;
    try { enc = oamEncrypt(password, pem, n => Crypto.getRandomBytes(n)); }
    catch (e: any) { throw new Error(`تشفير الكلمة فشل — ${String(e?.message ?? e).slice(0, 60)}`); }

    let r: Res;
    try {
      r = await this.req('/action/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + '/pub/login.htm' },
        body: `username=${encodeURIComponent(user)}&password=${encodeURIComponent(enc)}`,
      }, 15000);
    } catch (e: any) {
      throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`);
    }
    const back = isOamLoginPage(r.text);
    const err = back ? oamErrString(r.text) : '';
    diag(`[atel-oam] login (${user === 'admin' ? 'admin' : 'مستخدم مخصص'}، طول الكلمة ${password.length}) → ${r.status} · ${back ? `رجعنا لصفحة الدخول${err ? ` («${err.slice(0, 60)}»)` : ''}` : 'تحوّلنا للرئيسية'} · توكن الكوكي ${oamCookieToken(r.setCookie) ? '✓' : '✗'}`);
    let ok = !back && await this.refreshToken().catch(() => false);
    // انتقلنا للرئيسية بس التوكن ما انقرا ← مو رفض للكلمة
    if (!ok && !back) throw new Error('الراوتر قبل الدخول بس الجلسة ما ثبتت — جرّب بعد شوي.');
    if (!ok) {
      await markBadPassword(key, fp);
      throw new Error(err
        ? `الراوتر رفض الدخول: ${err.slice(0, 80)}`
        : 'اسم المستخدم أو الكلمة غلط. المستخدم admin والكلمة اللي على ملصق الجهاز تحت — مو كلمة الواي فاي. انتبه: كثرة المحاولات تقفل الدخول.');
    }
    this.creds = { user, password };
    this.last = null;
    // نتأكد بقراءة
    const n = await this.nodes([OAM.MAIN_STATUS, OAM.BAND]).catch((e: any) => { diag(`[atel-oam] أول قراءة ✗ ${String(e?.message ?? e).slice(0, 80)}`); return null; });
    diag(`[atel-oam] بعد الدخول: توكن ${this.token ? '✓' : '✗'} · ${n ? `الحالة=${n[OAM.MAIN_STATUS] ?? '—'} · التردد=${n[OAM.BAND] ?? '—'}` : 'القراءة ما ردت'}`);
    await markBadPassword(key, null);
  }

  async logout(): Promise<void> { /* ما نرسل /action/logout — الجلسة تنتهي لحالها، والعضو ممكن فاتح الصفحة */ }

  /** طلب _request.xml — الرد مو XML (صفحة الدخول) ← توكن جديد من index.htm، ولو الجلسة راحت ← دخول جديد (مرة كل دقيقتين) */
  private async xml(query: string, again = true): Promise<string> {
    const r = await this.req(`/_request.xml?${query}&token=${encodeURIComponent(this.token)}`, {}, 10000);
    if (isOamXml(r.text)) return r.text;
    if (!again) throw new Error('الراوتر ما رجّع بيانات (الجلسة؟)');
    let alive = false;
    try { alive = await this.refreshToken(); } catch {}
    if (!alive && this.creds && Date.now() - this.reloginAt > 120_000) {
      this.reloginAt = Date.now();
      diag('[atel-oam] الجلسة انتهت — دخول جديد');
      await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
    }
    return this.xml(query, false);
  }
  private async nodes(list: readonly string[]): Promise<Record<string, string>> {
    const t = await this.xml(`cmd=OAM_MIDWARE_NODE_GET&node=${list.join(';')};`);
    return parseOamNodes(t);
  }

  /** كل خانات القراءة + قائمة الخلايا الثانوية — مرة كل ٣ ثواني بالكثير */
  private async read(): Promise<{ n: Record<string, string>; scc: Record<string, string>[] }> {
    if (this.last && Date.now() - this.last.at < 3000) return this.last;
    const n = await this.nodes(OAM_READ);
    let scc: Record<string, string>[] = [];
    try { scc = parseOamList(await this.xml(`cmd=OAM_MIDWARE_LIST_FULL&list=${OAM_LIST_SCC}`)); } catch {}
    if (!this.logged1) {
      this.logged1 = true;
      diag(`[atel-oam] الخانات: ${Object.entries(n).filter(([k]) => k !== OAM.ECGI).map(([k, v]) => `${k}=${String(v).slice(0, 18)}`).join(' · ').slice(0, 1200)}`);
      diag(`[atel-oam] SCC ×${scc.length}: ${scc.map(r => Object.entries(r).map(([k, v]) => `${k}=${String(v).slice(0, 12)}`).join(',')).join(' | ').slice(0, 900)}`);
    }
    this.last = { at: Date.now(), n, scc };
    return this.last;
  }

  async isConnected(): Promise<boolean> {
    try { return (await this.req('/session.asp', {}, 4000)).status === 200; } catch { return false; }
  }

  async getSignal(): Promise<Signal> {
    const { n, scc } = await this.read();
    const s = oamSignal(n, scc);
    const ns = oamNoService(n);
    if (ns && s.rsrp === undefined) s.network = ns;
    return s;
  }

  async getCarriers(): Promise<Carrier[]> {
    const { n, scc } = await this.read();
    return oamCarriers(n, scc);
  }

  async getNetworkInfo(): Promise<NetworkInfo> {
    const { n, scc } = await this.read();
    const s = oamSignal(n, scc);
    const op = n[OAM.OPERATOR]?.trim();
    return { operator: op && !/^(n\/a|none)$/i.test(op) ? op : undefined, connected: oamConnected(n), mode: s.network, supports5g: true };
  }

  async getSnapshot(): Promise<SignalSnapshot> {
    const sig = await this.getSignal();
    return buildSnapshot(sig, [], cellsOf(sig, await this.getCarriers().catch(() => [])), { driverId: this.id, driverName: this.name });
  }
  async getCells(): Promise<CellTower[]> { return cellsOf(await this.getSignal(), await this.getCarriers().catch(() => [])); }

  async getDeviceDetails(): Promise<DeviceDetails> {
    let n: Record<string, string> = {};
    try { n = (await this.read()).n; } catch {}
    const op = n[OAM.OPERATOR]?.trim();
    return { model: this.name, operator: op || undefined, software: `${(n[OAM.FW] || 'oam').slice(0, 40)}|atel-oam-pages-2` };
  }

  /** FULL: صفحات .asp بعد الدخول (lte-setting فيها الجدول والترددات) + ردود القراءة الخام */
  afterLoginPages(): string[] {
    return [...OAM_PAGES, '/_bandly/oam/nodes.xml', '/_bandly/oam/scc.xml', '/_bandly/oam/lock.xml', '/_bandly/oam/neighbors.xml'];
  }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    try {
      if (path === '/_bandly/oam/nodes.xml') return { ok: true, status: 200, text: (await this.xml(`cmd=OAM_MIDWARE_NODE_GET&node=${OAM_READ.filter(k => k !== OAM.ECGI).join(';')};`)), type: 'text/xml' };
      if (path === '/_bandly/oam/lock.xml') return { ok: true, status: 200, text: await this.xml(`cmd=OAM_MIDWARE_NODE_GET&node=${OAM_LOCK_READ.join(';')};`), type: 'text/xml' };
      if (path === '/_bandly/oam/neighbors.xml') return { ok: true, status: 200, text: await this.xml(`cmd=OAM_MIDWARE_LIST_FULL&list=${OAM_LIST_NEIGHBOR}`), type: 'text/xml' };
      if (path === '/_bandly/oam/scc.xml') return { ok: true, status: 200, text: await this.xml(`cmd=OAM_MIDWARE_LIST_FULL&list=${OAM_LIST_SCC}`), type: 'text/xml' };
    } catch (e: any) { return { ok: true, status: 200, text: `خطأ: ${String(e?.message ?? e).slice(0, 120)}`, type: 'text/plain' }; }
    if (OAM_DANGER.test(path)) return { ok: false, status: 0, text: '', type: '' };
    try {
      const r = await this.req(path, {}, 10000);
      const type = /\.js(\?|$)/i.test(path) ? 'application/javascript' : 'text/html';
      return { ok: r.status >= 200 && r.status < 400, status: r.status, text: r.text.replace(/(id=["']token["'][^>]*value=["'])[^"']*/i, '$1«محذوف»'), type };
    } catch { return { ok: false, status: 0, text: '', type: '' }; }
  }
}

function cellsOf(s: Signal, cs: Carrier[]): CellTower[] {
  const out: CellTower[] = [];
  for (const c of cs) {
    if (c.rsrp === undefined) continue;
    out.push({ kind: c.role === 'PCC' ? 'serving' : 'secondary', tech: c.tech, band: c.band, pci: c.pci, arfcn: c.arfcn, rsrp: c.rsrp, rsrq: c.rsrq, sinr: c.sinr, ...(c.role === 'PCC' ? { cellId: s.cellId } : {}) });
  }
  return out;
}
