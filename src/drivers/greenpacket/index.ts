/**
 * Green Packet 5G CPE (E5-250MK — زين، 192.168.0.1، الدخول admin/admin على الملصق).
 * واجهة REST عادية بدون تشفير: /web/v1/… JSON، الرد {code, msg, data}، الهوية في رأس authorization
 * (من /web/v1/user/login ← data.Authorization). كل شي من ملفات صفحة الراوتر الحقيقية (تقرير ٢٦ أكتوبر).
 *
 * الموجود في صفحته وبنيناه: الإشارة والدمج (cainfo) · تثبيت الترددات 4G/5G (LookBand) · تثبيت البرج
 * (Cell Selection ← Preferred Listing) · وضع الشبكة · إعادة التشغيل وضبط المصنع · الأجهزة وحظرها (فلتر الواي فاي)
 * الرسائل · معلومات الجهاز · مركز التحكم (DMZ، UPnP، تشغيل كل شبكة، الاسم والكلمة) · قناة الواي فاي.
 * كل تغيير نتأكد منه بإعادة القراءة، وفيه لقطة + إرجاع متحقق منه.
 * لسا ما انجرّب على راوتر حقيقي — أي رد غريب يطلع برسالة فيها اسم الأمر عشان يوصلنا في التقرير.
 *
 * D5H-EA20 (زين، ١ يناير ٢٠٢٧): صفحته (ملف 1212-2105) نفس أوامر E5 — LookBand و Cell Selection موجودة بنفس الحقول.
 * تقارير D5H حية نفس اليوم (diag-205834 · nrdual-210617): cainfo ما رد ولا مرة (يعلّق لين المهلة)، ومعه باقي الأوامر تعلّق
 * أو ترد 501 حتى productinfo اللي رد قبلها بثانية = الراوتر مشغول، مو «الميزة مو موجودة». العلاج: ٣ قراءات بالكثير مع بعض،
 * cainfo بمهلة قصيرة ويرتاح لو علّق، و501 على أمر اشتغل قبل ← نعيده مرة.
 */
import { nameIn, saveName } from '../hostName';
import {
  RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, BandConfig, ActiveLock, CellLockTarget, CellLockState,
  ConnectedDevice, DeviceDetails, Carrier, SmsMessage, RouterExtras, WifiRadio, AntennaSetInfo, LabItem, ApnProfile, PortRule, Traffic,
} from '../types';
import { gpLabs, gpRunLab } from './labs';
import { GpSettings } from './settings';
import { privateIp } from '../huawei/ports';
import { LockSnapshot, restoreMismatch } from '../lockSnapshot';
import { noChange, markNoChange } from '../noChange';
import * as urlf from '../urlFilter';
import { http } from '../http';
import { diag } from '../../services/diag';
import { buildSnapshot } from '../../utils/snapshot';
import { ModelProfile } from '../models';
import {
  GpRaw, signalFrom, cellsFrom, carriersFrom, neighborsFrom, lockedRows, bandSubmit, bandNo, BandRow, modesFrom, modeOptions, GpMode,
  devicesFrom, smsFrom, ssidError, wifiPassError, isIPv4, caCells, workModeOf, antennasFrom, apnsFrom, apnAuth, portsFrom, portProto,
  rawLine, wanBytes, rateOf, bandRowOut,
} from './parse';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** الجلسة انتهت أو الراوتر ما رد — لازم يوصل لـ withSession (يعيد الدخول) بدل ما ينبلع كـ«ما فيه إشارة» */
export const gpFatal = (e: unknown) => /انتهت الجلسة|تعذر الاتصال|Network request failed|timed? ?out|timeout|abort|ما رد/i.test(String((e as any)?.message ?? e));
const V = '/web/v1';
const is501 = (e: unknown) => /\(501\b/.test(String((e as any)?.message ?? e));
const isTimeout = (e: unknown) => /timed? ?out|timeout|abort|ما رد/i.test(String((e as any)?.message ?? e));
const CAINFO = '/dashboard/radio/cainfo', STATS = '/status/statistics', ENG = '/engineermode/radio/radioparainfo', SORTED = '/setting/network/cellselect/sortedcelllist';
/** قراءات زيادة: لو علّقت ما توقف الباقي، ونريّح الراوتر منها */
const EXTRA_READS = [CAINFO, STATS, ENG, SORTED];
/** الراوتر خادمه ضعيف — أكثر من كذا قراءة مع بعض تعلّقه */
const MAX_READS = 3;
const GP_PORT_MAX = 16;
interface GpLockData { lte: number[]; nr: number[]; cfg: string; cells: any[]; mode: string }

/** اللي نعرفه عن كل راوتر ويبقى بين الجلسات (كل دخول درايفر جديد) — cainfo المعلّق كان يضيّع ١٠ ثواني في كل دخول */
interface GpMemo { rest: Map<string, { until: number; fails: number; ok: boolean }>; extraKey: string; extraAt: number; eng?: any; sorted?: any; rawSig: string; portSig: string; tr?: { at: number; down: number; up: number } }
const memos = new Map<string, GpMemo>();
/** للاختبارات */
export const gpForget = () => memos.clear();

export class GreenPacketDriver implements RouterDriver {
  id = 'greenpacket';
  name = 'Green Packet';
  capabilities: Capability[] = ['signal', 'cells', 'reboot', 'bandLock', 'devices', 'block', 'sms'];

  private host = '';
  private token = '';
  private avail: { '4G': string[]; '5G': string[] } | null = null;
  private modes: GpMode[] | null = null;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }

  /** طلب مثل axios في الصفحة (b775): authorization + الرد {code,data} — غير 200 = رفض */
  private async req(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown, opts: { raw?: boolean; timeout?: number } = {}): Promise<any> {
    const headers: Record<string, string> = { Accept: 'application/json, text/plain, */*' };
    if (body !== undefined) headers['Content-Type'] = 'application/json;charset=UTF-8';
    if (this.token) headers.authorization = this.token;
    const r = await http(`${this.base()}${V}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, opts.timeout ?? 10000);
    if (r.status === 401) throw new Error('انتهت الجلسة');
    const t = await r.text();
    let j: any;
    try { j = JSON.parse(t); } catch { throw new Error(`${path}: رد غير متوقع (HTTP ${r.status})`); }
    if (opts.raw) return j;
    const code = Number(j?.code);
    if (code === 401) throw new Error('انتهت الجلسة');
    if (j && j.code !== undefined && code !== 200) throw new Error(`${path}: الراوتر رفض (${j.code}${j.msg ? ' ' + String(j.msg).slice(0, 60) : ''})`);
    return j?.data ?? j;
  }
  // ═══ طابور القراءات ═══
  private reading = 0;
  private waiting: { go: () => void; fail: (e: unknown) => void }[] = [];
  private inflight = new Map<string, Promise<any>>();
  /** أوامر ردّت قبل — 501 عليها يعني «مشغول» مو «مو موجود» */
  private worked = new Set<string>();

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.reading >= MAX_READS) await new Promise<void>((go, fail) => this.waiting.push({ go, fail }));
    else this.reading++;
    try { return await fn(); } finally {
      const next = this.waiting.shift();
      if (next) next.go(); else this.reading--;
    }
  }
  /** قراءة: نفس الأمر من شاشتين = طلب واحد */
  private get = (p: string, timeout?: number): Promise<any> => {
    const key = this.token + ' ' + p;
    const same = this.inflight.get(key);
    if (same) return same;
    const r = this.read(p, timeout).finally(() => { this.inflight.delete(key); });
    this.inflight.set(key, r);
    return r;
  };
  private async read(p: string, timeout?: number): Promise<any> {
    const once = () => this.slot(async () => {
      try { return await this.req('GET', p, undefined, { timeout }); } catch (e) {
        // الراوتر نفسه ما رد: اللي في الطابور ما ينتظر مهلته هو بعد (القراءات الزيادة مثل cainfo تعلّق لحالها والباقي شغال — ما تنحسب)
        if (!EXTRA_READS.includes(p) && gpFatal(e) && !/انتهت الجلسة/.test(String((e as any)?.message ?? e))) for (const w of this.waiting.splice(0)) w.fail(e);
        throw e;
      }
    });
    let v: any;
    try { v = await once(); } catch (e) {
      if (!is501(e) || !this.worked.has(p)) throw e;
      await sleep(1200);
      v = await once();
    }
    this.worked.add(p);
    return v;
  }

  private get memo(): GpMemo {
    let m = memos.get(this.host);
    if (!m) memos.set(this.host, m = { rest: new Map(), extraKey: '', extraAt: 0, rawSig: '', portSig: '' });
    return m;
  }
  /** قراءة زيادة: لو علّقت ترجع فاضية ونريّح الراوتر منها (ساعة لو ما قد ردت أو علّقت ٣ مرات، نص دقيقة لو ترد عادة) */
  private async extra(p: string): Promise<any> {
    const rest = this.memo.rest, st = rest.get(p) ?? { until: 0, fails: 0, ok: false };
    rest.set(p, st);
    if (Date.now() < st.until) return undefined;
    try { const v = await this.get(p, 5000); st.ok = true; st.fails = 0; return v; } catch (e) {
      if (!isTimeout(e)) throw e;
      if (Date.now() < st.until) return undefined; // شاشة ثانية كانت تنتظر نفس الطلب
      if (++st.fails >= 3) st.ok = false;
      const ms = st.ok ? 30_000 : 60 * 60_000;
      st.until = Date.now() + ms;
      diag(`[greenpacket] ${p.split('/').pop()} علّق — نتركه ${ms / 1000}ث`);
      return undefined;
    }
  }
  private post = (p: string, b?: unknown) => this.req('POST', p, b ?? {});
  private del = (p: string, b: unknown) => this.req('DELETE', p, b);

  async detect(host: string): Promise<boolean> {
    this.host = host;
    try {
      const ask = () => this.req('GET', '/startup/productinfo', undefined, { raw: true, timeout: 5000 });
      let j = await ask();
      if (Number(j?.code) === 501) { await sleep(1200); j = await ask(); } // مشغول (D5H) — مرة ثانية قبل ما نقول «مو هو»
      return !!j && typeof j === 'object' && Number(j.code) === 200 && !!j.data && typeof j.data === 'object';
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    try {
      const d = await this.get('/startup/productinfo');
      let m = String(d?.ProductModel ?? d?.ModelName ?? d?.DeviceName ?? '').trim();
      // D5H: productinfo فيه ProductType بس — الاسم في deviceinfo بعد الدخول
      if (!m && this.token) m = String((await this.get('/setting/deviceinfo').catch(() => null))?.ProductModel ?? '').trim();
      return { id: 'greenpacket' + (m ? '-' + m.toLowerCase() : ''), label: 'Green Packet' + (m ? ' ' + m : ' 5G'), brand: 'greenpacket', tech: '5G' };
    } catch { return null; }
  }

  async login(host: string, username: string, password: string): Promise<void> {
    this.host = host;
    this.token = '';
    const j = await this.req('POST', '/user/login', { username: (username || '').trim() || 'admin', password }, { raw: true });
    const code = Number(j?.code);
    if (code === 400) throw new Error('اسم المستخدم أو كلمة المرور غلط (الافتراضي على الملصق: admin / admin)');
    if (code === 403) throw new Error('الراوتر قفل الدخول بعد محاولات غلط — انتظر دقيقة وجرّب');
    const tok = j?.data?.Authorization;
    if (code !== 200 || !tok) throw new Error(`user/login: الراوتر رفض الدخول (${j?.code ?? '؟'})`);
    this.token = String(tok);
  }
  async logout(): Promise<void> {
    try { await this.post('/user/logout'); } catch {}
    this.token = '';
  }

  // ═══ الإشارة ═══
  private lastCaSig = '';
  private async raw(): Promise<GpRaw> {
    // عضو ٢٨ نوفمبر (منقطع + «الأبراج طايحة» والراوتر شغال): من تعديل D5H صرنا نبلع كل الأخطاء،
    // فلما الجلسة تنتهي (401) تطلع القراءة فاضية بدل ما ندخل من جديد. الحين: الجلسة/الاتصال يرمي (withSession يعيد الدخول)،
    // ورفض أمر بعينه (D5H internetinfo 501) بس اللي نتجاهله. ولو كل القراءات فشلت نرمي أول خطأ.
    const errs: unknown[] = [];
    const guard = (r: Promise<any>) => r.catch(e => { if (gpFatal(e)) throw e; errs.push(e); return undefined; });
    const safe = (p: string) => guard(this.get(p));
    // cainfo اللي يعلّق يعلّق معه اللي انطلب وراه (ملف D5H 2246: ٣ أوامر طاحت بـ ١٠ث) ← لين نعرف إنه يرد، نطلبه لحاله في الآخر
    const caFirst = !!this.memo.rest.get(CAINFO)?.ok;
    const [inet, ca0, nsa, nr, score] = await Promise.all([
      // D5H (٢٨ نوفمبر): internetinfo يرد 501 ← ما نخليه يوقف باقي القراءة
      safe('/dashboard/internetinfo'), caFirst ? guard(this.extra(CAINFO)) : undefined, safe('/dashboard/radio/nsacellinfo'),
      safe('/dashboard/radio/nrcellinfo'), safe('/startup/radiocellsinfo'),
    ]);
    const ca = caFirst ? ca0 : await guard(this.extra(CAINFO));
    const raw: GpRaw = { inet, ca, nsa, nr, score };
    // ١٣ ديسمبر (عضو: «قرين باكت ما يطلع الدمج» وهواوي يطلع): رد cainfo الخام مرة كل ما يتغيّر — نشوفه في تقرير العضو
    const caSig = ca ? JSON.stringify((Array.isArray(ca?.Items) ? ca.Items : []).map((it: any) => (Array.isArray(it?.CACells) ? it.CACells : []).map((c: any) => [c.Type, c.Band, c.ARFCN, c.PCI, c.FrequencyBandwidth]))).slice(0, 400) + (Array.isArray(ca?.Items) ? '' : ` keys=${Object.keys(ca ?? {}).join(',').slice(0, 80)}`) : 'none';
    if (caSig !== this.lastCaSig) { this.lastCaSig = caSig; diag(`[greenpacket] cainfo خام: ${caSig}`); }
    if (!inet && !ca && !nsa && !nr && !score && errs.length >= 4) throw errs[0];
    // D5H: ما فيه خلايا في cainfo ← قراءات لوحة الصفحة نفسها (deviceradioinfo ← ltecellinfo / 5gcellinfo)
    if (!caCells(ca).length) {
      const radio = await safe('/dashboard/radio/deviceradioinfo');
      const wm = workModeOf(inet?.WorkMode) || workModeOf(radio?.WorkMode);
      const [lte, g5] = await Promise.all([
        wm !== 'SA' ? safe('/dashboard/radio/ltecellinfo') : undefined,
        wm === 'SA' || wm === 'NSA' ? safe('/dashboard/radio/5gcellinfo') : undefined,
      ]);
      Object.assign(raw, { radio, lte, g5 });
      await this.extraRadio(raw);
    }
    return raw;
  }
  /**
   * القناة وعرض النطاق لما cainfo ما يرد: لو مو في ردود اللوحة نسأل radioparainfo وقائمة الأبراج المرتبة —
   * مرة لكل برج (أو كل ١٠ دقايق)، مو كل تحديث. أسماء الحقول الحقيقية تنكتب في التقرير عشان نكمّل الناقص.
   */
  private async extraRadio(raw: GpRaw): Promise<void> {
    const m = this.memo, s = signalFrom(raw);
    const key = [s.band, s.pci, s.nrBand, s.nrPci].join('|');
    const missing = (!!s.band && (!s.earfcn || !s.dlBandwidth)) || (!!s.nrBand && (!s.nrArfcn || !s.nrDlBandwidth));
    if (missing && (m.extraKey !== key || Date.now() - m.extraAt > 10 * 60_000)) {
      m.extraKey = key; m.extraAt = Date.now();
      const ask = (p: string) => this.extra(p).catch(e => { if (/انتهت الجلسة/.test(String((e as any)?.message ?? e))) { m.extraKey = ''; throw e; } return undefined; });
      m.eng = await ask(ENG);
      m.sorted = await ask(SORTED);
    }
    if (m.extraKey === key) { raw.eng = m.eng; raw.sorted = m.sorted; }
    const parts = { radio: raw.radio, lte: raw.lte, '5g': raw.g5, nsa: raw.nsa, nr: raw.nr, eng: raw.eng, sorted: raw.sorted };
    const sig = key + Object.values(parts).map(x => Object.keys(x ?? {}).join(',')).join(';');
    if (sig !== m.rawSig) {
      m.rawSig = sig;
      for (const [k, v] of Object.entries(parts)) diag(`[greenpacket] ${k} خام: ${v ? rawLine(v) || 'فاضي' : 'ما رد'}`);
    }
  }
  /** السرعة الحية من صفحة Statistics: فرق العدّاد بين قراءتين، أو Bandwidth لو معه وحدة واضحة */
  async getTraffic(): Promise<Traffic> {
    const m = this.memo;
    const read = async () => {
      const st = await this.extra(STATS);
      const sig = (Array.isArray(st?.Throughput) ? st.Throughput : []).map((x: any) => String(x?.Port)).join(',');
      if (sig !== m.portSig) { m.portSig = sig; diag(`[greenpacket] statistics منافذ: ${sig.slice(0, 200) || 'ما فيه'} · ${rawLine({ bw: st?.Bandwidth })}`); }
      return { at: Date.now(), dl: rateOf(st?.Bandwidth?.Dl), ul: rateOf(st?.Bandwidth?.Ul), sum: wanBytes(st) };
    };
    let now = await read();
    const out = (down: number, up: number): Traffic => ({
      downBytesPerSec: down, upBytesPerSec: up, connectedSecs: 0, ...(now.sum ? { sessionDownBytes: now.sum.down, sessionUpBytes: now.sum.up } : {}),
    });
    if (now.dl !== undefined && now.ul !== undefined) return out(now.dl, now.ul);
    if (!now.sum) throw new Error('status/statistics: ما فيه عدّاد بيانات نعرفه');
    let old = m.tr;
    if (!old || now.at - old.at > 60_000 || now.at - old.at < 1000) {
      old = { at: now.at, ...now.sum };
      await sleep(1500);
      now = await read();
    }
    if (!now.sum) throw new Error('status/statistics: ما فيه عدّاد بيانات نعرفه');
    m.tr = { at: now.at, ...now.sum };
    const secs = Math.max(0.001, (now.at - old.at) / 1000);
    // العدّاد نقص = الراوتر صفّره (إعادة تشغيل) ← صفر لين القراءة الجاية
    return out(Math.max(0, now.sum.down - old.down) / secs, Math.max(0, now.sum.up - old.up) / secs);
  }
  /** كل إعدادات صفحة الراوتر (settings.ts) + حمل الراوتر · Gaming Turbo · قراءات المهندس (labs.ts) */
  labsAreSettings = true;
  private settings = new GpSettings({
    get: (p, t) => this.get(p, t), post: (p, b, t) => this.req('POST', p, b, { timeout: t }), del: (p, b) => this.del(p, b),
  }, () => this.base());
  async getLabs(): Promise<LabItem[]> {
    const own = await this.settings.items();
    return [...own, ...await gpLabs({ get: p => this.get(p), post: (p, b) => this.post(p, b) })];
  }
  async runLab(id: string, value?: string, prefer?: string) {
    if (id === 'gp-turbo') return gpRunLab({ get: p => this.get(p), post: (p, b) => this.post(p, b) }, id, value, prefer);
    return this.settings.run(id, value);
  }

  // ═══ APN (apnmanagement) — الصفحة ترسل القائمة كاملة والمعدّل OperateType=update ═══
  async getApnProfiles(): Promise<ApnProfile[]> {
    const [r, st] = await Promise.all([this.get('/setting/network/apnmanagement'), this.get('/status/statistics').catch(() => null)]);
    return apnsFrom(r, st);
  }
  async setApn(p: { index: string; name: string; apn: string; username?: string; password?: string; authMode?: string }): Promise<void> {
    const apn = p.apn.trim(), user = (p.username ?? '').trim();
    if (!apn || apn.length > 32) throw noChange('اسم APN لازم يكون من ١ إلى ٣٢ حرف — ما غيّرنا شي.');
    if (user.length > 64 || (p.password ?? '').length > 64) throw noChange('اسم المستخدم وكلمة المرور حدهم ٦٤ حرف — ما غيّرنا شي.');
    const path = '/setting/network/apnmanagement';
    const items: any[] = (await this.get(path))?.Items ?? [];
    const cur = items.find(x => String(x?.IndexId) === p.index);
    if (!cur) throw noChange('ما لقينا ملف الاتصال في راوترك — ما غيّرنا شي.');
    const next = { ...cur, ApnName: apn, UserName: user, Password: p.password || cur.Password, Auth: p.authMode === undefined ? cur.Auth : apnAuth(p.authMode), OperateType: 'update' };
    if (['ApnName', 'UserName', 'Password', 'Auth'].every(k => String(next[k] ?? '') === String(cur[k] ?? ''))) return;
    await this.post(path, { Items: items.map(x => (x === cur ? next : x)) });
    await sleep(3000);
    const got = ((await this.get(path))?.Items ?? []).find((x: any) => String(x?.IndexId) === p.index);
    if (String(got?.ApnName) !== apn || String(got?.UserName ?? '') !== user) throw new Error('الراوتر قبل أمر APN بس القراءة بعده مختلفة');
  }

  // ═══ فتح المنافذ (portforwarding) — صفحته منفذ واحد لكل قاعدة، ١٦ قاعدة ═══
  private async portRows(): Promise<{ all: any; rows: any[] }> {
    const all = await this.get('/setting/firewall/portforwarding');
    if (!Array.isArray(all?.PortForwardings)) throw noChange('راوترك ما عطانا قائمة المنافذ — ما غيّرنا شي.');
    return { all, rows: all.PortForwardings };
  }
  async addPort(r: PortRule): Promise<void> {
    if (!isIPv4(r.ip)) throw noChange('عنوان الجهاز غير صحيح — ما غيّرنا شي.');
    if (r.from !== r.to) throw noChange('صفحة راوترك تفتح منفذ واحد في كل قاعدة — أضف كل منفذ لحاله. ما غيّرنا شي.');
    const { all, rows } = await this.portRows();
    if (rows.length >= GP_PORT_MAX) throw noChange('راوترك ما يقبل أكثر من ١٦ منفذ — احذف واحد أول.');
    if (portsFrom(rows).some(x => x.from === r.from && (x.proto === r.proto || x.proto === 'both' || r.proto === 'both'))) throw noChange('المنفذ مفتوح من قبل — ما غيّرنا شي.');
    const num = rows.length ? typeof rows[0].PortFrom !== 'string' : true;
    await this.post('/setting/firewall/portforwarding', { ...all, PortForwardings: [...rows, {
      Application: r.name.trim().slice(0, 32) || `Port${r.from}`, PortFrom: num ? r.from : String(r.from), Protocol: portProto(r.proto), IpAddress: r.ip,
      PortTo: num ? r.lanFrom ?? r.from : String(r.lanFrom ?? r.from), Enable: true, IndexId: '', OperateType: 'insert',
    }] });
  }
  async editPort(r: PortRule, on?: boolean): Promise<void> {
    const { all, rows } = await this.portRows();
    const i = portsFrom(rows).findIndex(x => x.ip === r.ip && x.from === r.from && x.proto === r.proto);
    if (i < 0) throw noChange('ما لقينا المنفذ في راوترك — ما غيّرنا شي.');
    if (on === undefined) await this.del('/setting/firewall/portforwarding', { PortForwardings: [{ ...rows[i], OperateType: 'delete' }] });
    else await this.post('/setting/firewall/portforwarding', { ...all, PortForwardings: rows.map((x, k) => (k === i ? { ...x, Enable: on, OperateType: 'update' } : x)) });
  }
  // ═══ التحديث التلقائي (otaupgrade/config: HTTP = تلقائي · Disable = يدوي) ═══
  async setAutoUpdate(on: boolean): Promise<void> {
    await this.post('/update/otaupgrade/config', { AutoUpdateStatus: on ? 'HTTP' : 'Disable' });
  }
  async getRoaming(): Promise<{ home?: string; serving?: string }> {
    const [d, nsa, nr] = await Promise.all([
      this.get('/setting/deviceinfo').catch(() => null), this.get('/dashboard/radio/nsacellinfo').catch(() => null), this.get('/dashboard/radio/nrcellinfo').catch(() => null),
    ]);
    const five = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(0, 5) || undefined;
    return { home: five(d?.IMSI), serving: five(nsa?.PLMN) ?? five(nr?.NR_PLMN) };
  }
  /** منافذ الأنتنا (D5H: status/wanstatus RSRP0/RSRP1) */
  async getAntennas(): Promise<AntennaSetInfo[]> {
    const w = await this.get('/status/wanstatus').catch(() => null);
    if (!w) return [];
    const radio = await this.get('/dashboard/radio/deviceradioinfo').catch(() => null);
    return antennasFrom(w, radio?.LTEBand);
  }
  private async wanUp(): Promise<boolean | undefined> {
    const w = await this.get('/status/wanstatus').catch(e => { if (gpFatal(e)) throw e; return null; });
    const st = String(w?.ConnectionStatus?.ConnectStatus ?? '');
    if (!st) return undefined;
    return /connect/i.test(st) && !/dis|not|un/i.test(st);
  }
  async getSignal(): Promise<Signal> { return signalFrom(await this.raw()); }
  async getCarriers(): Promise<Carrier[]> { return carriersFrom(await this.raw()); }
  async getCells(): Promise<CellTower[]> {
    const r = await this.raw();
    const sorted = await this.extra(SORTED).catch(() => undefined);
    const nb = neighborsFrom(sorted);
    if (sorted) { this.memo.sorted = sorted; r.sorted = sorted; } // أحدث قائمة ← رقم قناة البرج الحالي
    const own = cellsFrom(r);
    return [...own, ...nb.filter(n => !own.some(o => o.tech === n.tech && o.pci === n.pci && o.arfcn === n.arfcn))];
  }
  async getSnapshot(): Promise<SignalSnapshot> {
    const r = await this.raw();
    return buildSnapshot(signalFrom(r), carriersFrom(r), cellsFrom(r), { driverId: this.id, driverName: this.name });
  }
  async getNetworkInfo(): Promise<NetworkInfo> {
    const r = await this.raw();
    const connected = r.inet ? String(r.inet.Status) === 'Connected' : (await this.wanUp()) ?? !!r.radio?.WANExternalIPAddress;
    const plmn = String(r.nsa?.PLMN || r.nr?.NR_PLMN || '').match(/^\d{5,6}$/)?.[0];
    return { operator: r.inet?.Operator ? String(r.inet.Operator) : undefined, connected, mode: signalFrom(r).network, supports5g: true, ...(plmn ? { plmn } : {}) };
  }
  async isConnected(): Promise<boolean> {
    try { return String((await this.get('/dashboard/internetinfo'))?.Status) === 'Connected'; } catch (e) { if (/انتهت الجلسة/.test(String((e as any)?.message ?? e))) throw e; }
    // D5H: internetinfo يرد 501 (الجلسة بس ترمي — الانقطاع يبقى «مو متصل» مثل قبل عشان فحوص التثبيت)
    const up = await this.wanUp().catch(e => { if (/انتهت الجلسة/.test(String((e as any)?.message ?? e))) throw e; return undefined; });
    if (up !== undefined) return up;
    try { return !!(await this.get('/dashboard/radio/deviceradioinfo'))?.WANExternalIPAddress; } catch { return false; }
  }
  async getDeviceDetails(): Promise<DeviceDetails> {
    const [d, w, i, ws] = await Promise.all([
      this.get('/setting/deviceinfo').catch(() => ({} as any)), this.get('/dashboard/waninfo').catch(() => ({} as any)),
      this.get('/dashboard/internetinfo').catch(() => ({} as any)), this.get('/status/wanstatus').catch(() => ({} as any)),
    ]);
    const dns = [ws.WanStatus?.PrimaryDns, ws.WanStatus?.SecondaryDns].filter(Boolean).join(' · ') || w.DnsServer;
    const ip = w.IpAddress || (await this.get('/dashboard/radio/deviceradioinfo').catch(() => ({} as any))).WANExternalIPAddress;
    return { model: d.ProductModel, software: d.SoftwareVersion, hardware: d.HardwareVersion, wanIp: ip, operator: i.Operator,
      ...(/^\d{14,17}$/.test(String(d.IMEI ?? '')) ? { imei: String(d.IMEI) } : {}), ...(dns ? { dns: String(dns) } : {}),
      ...(ws.ConnectionStatus?.USIMStatus ? { simStatus: String(ws.ConnectionStatus.USIMStatus) } : {}) };
  }

  async reboot(): Promise<void> {
    try { await this.post('/setting/system/maintenance/reboot'); } catch (e) {
      if (!/تعذر الاتصال|ما رد|timeout|network|abort/i.test(String((e as any)?.message ?? e))) throw e;
    }
  }
  async factoryReset(): Promise<void> { await this.post('/setting/system/maintenance/factoryreset'); }

  // ═══ الترددات ═══
  private async available(): Promise<{ '4G': string[]; '5G': string[] }> {
    if (this.avail) return this.avail;
    let whole = true;
    const list = async (m: '4G' | '5G') => {
      const r = await this.get(`/setting/network/ltenetworkband?Mode=${m}`).catch(() => { whole = false; return null; });
      return (Array.isArray(r?.Items) ? r.Items : []).map((x: unknown) => String(x)).filter((x: string) => !isNaN(bandNo(x)));
    };
    const [a, b] = await Promise.all([list('4G'), list('5G')]);
    if (!a.length && !b.length) throw new Error('ltenetworkband: الراوتر ما أعطى قائمة الترددات');
    const av = { '4G': a, '5G': b };
    if (whole) this.avail = av; // قائمة ناقصة (الراوتر مشغول) ما تنحفظ
    return av;
  }
  /**
   * أخطاء nsacombo ١٥–٢٩ نوفمبر (٣ أعضاء، شاومي): «ltediscretebandsetting: الراوتر رفض (501 Not Implemented)».
   * صفحة D5H نفسها فيها الرابط (app.js: get/post/delete) بس فيرموير بعض الأجهزة يرد 501 = الميزة مقفولة فيه.
   * (١ يناير: 501 يطلع كمان لما الراوتر مشغول — نفرّق بينهم بـ productinfo: لو هو بعد يرد 501 فالراوتر مشغول مو مقفول.)
   * القراءة ← «ما فيه قفل» (الشاشة تفتح ووضع الشبكة يشتغل) · التغيير ← noChange برسالة واضحة بدل رد الراوتر الخام.
   */
  private no501 = false;
  private async locked(): Promise<BandRow[]> {
    const p = '/setting/network/ltediscretebandsetting';
    this.no501 = false;
    for (let i = 0; ; i++) {
      try { return lockedRows(await this.get(p)); } catch (e) {
        if (!is501(e)) throw e;
        const busy = this.worked.has(p) || await this.get('/startup/productinfo').then(() => false, () => true);
        if (!busy) { this.no501 = true; return []; }
        if (i >= 2) throw new Error('الراوتر مشغول وما عطانا الترددات — انتظر نص دقيقة وجرّب مرة ثانية');
        await sleep(2000);
      }
    }
  }
  private nums = (rows: BandRow[], m: string) => [...new Set(rows.filter(r => r.NetworkMode === m).map(r => bandNo(r.BandId)))].sort((a, b) => a - b);

  async getBandConfig(): Promise<BandConfig> {
    const [av, rows, modes, wm] = await Promise.all([this.available(), this.locked(), this.modeList(), this.get('/setting/network/wirelessnetworksetting/workmode').catch(() => null)]);
    const cur = String(wm?.PreferredMode ?? '');
    return {
      supported: av['4G'].map(bandNo), locked: this.nums(rows, '4G'),
      nrSupported: av['5G'].map(bandNo), nrLocked: this.nums(rows, '5G'),
      nrPreferred: av['5G'].map(bandNo),
      mode: modes.find(m => m.value === cur)?.code ?? cur, modes: modeOptions(modes),
    };
  }
  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    const P = '/setting/network/ltediscretebandsetting';
    const av = await this.available();
    const rows = await this.locked().catch(e => { throw markNoChange(e); });
    if (this.no501) {
      // فك القفل (تلقائي) = هو أصلاً ما فيه قفل ← ما نرمي (الإرجاع والحارس يمرون عادي)
      if ((bands === 'keep' || !bands.length) && !nrBands?.length) return;
      throw noChange('فيرموير راوترك ما يفتح تثبيت الترددات (الراوتر رد 501) — ما غيّرنا شي. تقدر تغيّر وضع الشبكة (4G/5G) من نفس الصفحة.');
    }
    const jobs: ['4G' | '5G', number[]][] = [];
    if (bands !== 'keep') {
      const want = bands.filter(b => av['4G'].some(x => bandNo(x) === b));
      if (bands.length && !want.length) throw noChange('الترددات اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
      jobs.push(['4G', want]);
    }
    if (nrBands !== undefined) {
      const want = nrBands.filter(b => av['5G'].some(x => bandNo(x) === b));
      if (nrBands.length && !want.length) throw noChange('ترددات 5G اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
      jobs.push(['5G', want]);
    }
    const same = (rs: BandRow[], m: string, want: number[]) => { const c = this.nums(rs, m); return c.length === want.length && c.every(x => want.includes(x)); };
    let wrote = false, refused: unknown;
    for (const [m, want] of jobs) {
      if (same(rows, m, want)) continue;
      const items = bandSubmit(m, av[m], rows, want);
      if (!items.some(i => i.OperateType !== 'none')) continue;
      await this.post(P, { Items: items }).catch(e => { if (gpFatal(e)) throw e; refused = e; });
      wrote = true;
    }
    if (!wrote) return;
    await sleep(3000);
    let after = await this.locked();
    if (jobs.every(([m, want]) => same(after, m, want))) return;
    // صفحة D5H الحي (ملف 0101-2246، netLockBand) غير صفحة LookBand: تضيف صف واحد بكل طلب، والحذف DELETE لصف واحد.
    // نكمّل الناقص بطريقتها: الإضافة أول عشان ما يبقى الراوتر بدون تردد.
    for (const [m, want] of jobs) {
      const have = this.nums(after, m);
      for (const b of want.filter(x => !have.includes(x))) {
        const id = av[m].find(x => bandNo(x) === b)!;
        await this.post(P, { Items: [bandRowOut({ IndexId: '', NetworkMode: m, BandId: id, StartFreq: '', EndFreq: '', StartEarfcn: '', EndEarfcn: '', OperateType: '' }, 'insert')] });
      }
      for (const r of after.filter(x => x.NetworkMode === m && !want.includes(bandNo(x.BandId)))) await this.del(P, { Items: [bandRowOut(r, 'delete')] });
    }
    await sleep(3000);
    after = await this.locked();
    if (!jobs.every(([m, want]) => same(after, m, want))) throw refused ?? new Error('الراوتر قبل أمر الترددات بس القراءة بعده مختلفة');
  }

  // ═══ وضع الشبكة ═══
  private async modeList(): Promise<GpMode[]> {
    if (this.modes) return this.modes;
    const m = modesFrom(await this.get('/setting/network/wirelessnetworksetting/preferredmode').catch(() => null));
    if (m.length) this.modes = m;
    return m;
  }
  async setNetworkMode(mode: string): Promise<void> {
    const m = (await this.modeList()).find(x => x.code === mode);
    if (!m) throw noChange('هالوضع مو موجود في قائمة راوترك — ما غيّرنا شي.');
    const cur = await this.get('/setting/network/wirelessnetworksetting/workmode');
    if (String(cur?.PreferredMode) === m.value) return;
    await this.post('/setting/network/wirelessnetworksetting/workmode', { ...(cur && typeof cur === 'object' ? cur : {}), PreferredMode: m.value });
    await sleep(3000);
    if (String((await this.get('/setting/network/wirelessnetworksetting/workmode'))?.PreferredMode) !== m.value) throw new Error('الراوتر قبل أمر وضع الشبكة بس ما تغيّر');
  }

  // ═══ تثبيت البرج (Cell Selection ← Preferred Listing) ═══
  private async cellState(): Promise<{ cfg: string; items: any[] }> {
    const c = await this.get('/setting/network/cellselect/config');
    const cfg = String(c?.Config ?? '');
    const l = cfg === 'PreferredListing' ? await this.get('/setting/network/cellselect/preferredlist').catch(() => null) : null;
    return { cfg, items: Array.isArray(l?.Items) ? l.Items : [] };
  }
  async getCellLocks(): Promise<CellLockState[]> {
    const s = await this.cellState();
    if (s.cfg !== 'PreferredListing') return [];
    return s.items.map(x => ({ tech: String(x.NetworkMode) === '5G' ? 'NR' as const : 'LTE' as const, pci: String(x.PCI ?? ''), arfcn: String(x.Earfcn ?? ''), band: bandNo(x.BandId) || undefined }));
  }
  async getCellLock(): Promise<CellLockState | null> { return (await this.getCellLocks())[0] ?? null; }
  private async clearPreferred(items: any[]) {
    for (const x of items) {
      await this.del('/setting/network/cellselect/preferredlist', { Items: [{
        IndexId: x.IndexId, NetworkMode: x.NetworkMode, BandId: x.BandId, Earfcn: x.Earfcn, PCI: x.PCI, Priority: x.Priority, OperateType: 'delete',
      }] });
    }
  }
  async lockCell(t: CellLockTarget): Promise<void> {
    const pci = String(t.pci ?? '').trim(), arfcn = String(t.arfcn ?? '').trim();
    if (!pci) throw noChange('ما عندنا رقم البرج (PCI) — ما نقدر نثبّت عليه');
    if (!arfcn) throw noChange('الراوتر ما أعطانا رقم قناة هذا البرج — ثبّت التردد بدلاً منه');
    const mode = t.tech === 'NR' ? '5G' : '4G';
    const av = await this.available();
    let band = t.band;
    if (!band) band = (await this.getCells().catch(() => [])).find(c => c.pci === pci && c.arfcn === arfcn)?.band;
    const bandId = av[mode].find(x => bandNo(x) === band);
    if (!bandId) throw noChange('ما عرفنا تردد هذا البرج من قائمة راوترك — ما غيّرنا شي.');
    const s = await this.cellState();
    if (s.cfg === 'PreferredListing' && s.items.length === 1 && String(s.items[0].PCI) === pci && String(s.items[0].Earfcn) === arfcn) return;
    if (s.cfg !== 'PreferredListing') await this.post('/setting/network/cellselect/config', { Config: 'PreferredListing' });
    const cur = s.cfg === 'PreferredListing' ? s.items : (await this.get('/setting/network/cellselect/preferredlist').catch(() => null))?.Items ?? [];
    await this.clearPreferred(cur);
    await this.post('/setting/network/cellselect/preferredlist', { Items: [{ IndexId: '', OperateType: 'insert', Priority: '1', NetworkMode: mode, BandId: bandId, Earfcn: arfcn, PCI: pci }] });
    await sleep(3000);
    const a = await this.cellState();
    if (a.cfg !== 'PreferredListing' || !a.items.some(x => String(x.PCI) === pci && String(x.Earfcn) === arfcn)) throw new Error('الراوتر قبل أمر تثبيت البرج بس القراءة بعده مختلفة');
  }
  async unlockCell(): Promise<void> {
    const s = await this.cellState();
    if (s.cfg === 'PreferredListing') {
      await this.clearPreferred(s.items).catch(() => {});
      await this.post('/setting/network/cellselect/config', { Config: 'AutoSelect' });
    }
  }
  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.getBandConfig();
    const cell = (await this.getCellLocks().catch(() => []))[0];
    if (!c.locked.length && !c.nrLocked.length && !cell) return null;
    return { bands: c.locked, nrBands: c.nrLocked, pci: cell?.pci };
  }

  // ═══ لقطة + إرجاع متحقق منه ═══
  async readLockState(): Promise<LockSnapshot> {
    const rows = await this.locked();
    const s = await this.cellState();
    const wm = await this.get('/setting/network/wirelessnetworksetting/workmode').catch(() => null);
    const data: GpLockData = { lte: this.nums(rows, '4G'), nr: this.nums(rows, '5G'), cfg: s.cfg, cells: s.items, mode: String(wm?.PreferredMode ?? '') };
    const summary = `4G: ${data.lte.map(x => 'B' + x).join('+') || 'تلقائي'} · 5G: ${data.nr.map(x => 'n' + x).join('+') || 'تلقائي'}${data.mode ? ' · ' + data.mode : ''}${data.cfg === 'PreferredListing' ? ` · برج ${data.cells.map(c => c.PCI).join('+')}` : ''}`;
    return { driver: this.id, at: Date.now(), summary, data };
  }
  async restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    const d = snap.data as GpLockData;
    const miss: string[] = [];
    try { await this.setBand(d.lte, d.nr); } catch { miss.push('الترددات'); }
    if (d.mode) {
      const m = (await this.modeList()).find(x => x.value === d.mode);
      if (m) { try { await this.setNetworkMode(m.code); } catch { miss.push('وضع الشبكة'); } }
    }
    try {
      const s = await this.cellState();
      if (d.cfg === 'PreferredListing') {
        const want = d.cells[0];
        if (want && !(s.cfg === 'PreferredListing' && s.items.some(x => String(x.PCI) === String(want.PCI)))) {
          await this.lockCell({ tech: String(want.NetworkMode) === '5G' ? 'NR' : 'LTE', pci: String(want.PCI), arfcn: String(want.Earfcn), band: bandNo(want.BandId) });
        }
      } else if (s.cfg === 'PreferredListing') await this.unlockCell();
      if ((await this.cellState()).cfg !== (d.cfg || 'AutoSelect') && d.cfg) miss.push('تثبيت البرج');
    } catch { miss.push('تثبيت البرج'); }
    if (miss.length) throw restoreMismatch(miss);
  }
  async restoreAll(): Promise<void> {
    try { await this.setBand([], []); } catch {}
    try { await this.unlockCell(); } catch {}
    try { const auto = (await this.modeList()).find(m => m.code === '00'); if (auto) await this.setNetworkMode('00'); } catch {}
  }

  // ═══ الأجهزة والحظر (فلتر الواي فاي — القائمة السوداء) ═══
  async getDevices(): Promise<ConnectedDevice[]> {
    // D5H (عضو ٢٩ نوفمبر): القائمة فشلت مرة — نعيد مرة بعد ثانية (الراوتر يرفض أحياناً الطلبات المتزامنة)
    const hosts = () => this.get('/setting/host/hostsinfo');
    const h = await hosts().catch(async () => { await new Promise(res => setTimeout(res, 1200)); return hosts(); });
    const b = await this.blackList().catch(() => [] as { mac: string; row: any }[]);
    const bl = new Set(b.map(x => x.mac));
    return devicesFrom(h).map(d => ({ ...d, blocked: bl.has(d.mac) }));
  }
  async canRenameDevice(): Promise<boolean> { return true; }
  async renameDevice(mac: string, name: string): Promise<void> {
    await saveName({
      raw: name, max: 32, read: async () => nameIn(await this.getDevices(), mac),
      write: async n => {
        const l = (await this.get('/setting/host/hostsinfo'))?.OnlineItems;
        const row = (Array.isArray(l) ? l : []).find((x: any) => String(x?.MacAddress ?? '').toUpperCase() === mac.toUpperCase());
        if (!row || row.IndexId === undefined || row.IndexId === '') throw noChange('ما لقينا الجهاز في قائمة الراوتر.');
        await this.post('/setting/host/hostname', { HostName: n, IndexId: row.IndexId });
      },
    });
  }
  private async filterMode(): Promise<string> { return String((await this.get('/setting/wifi/macfilterconfig'))?.Settings ?? ''); }
  private async blackList(): Promise<{ mac: string; row: any }[]> {
    if ((await this.filterMode()) !== 'blacklist') return [];
    const r = await this.get('/setting/wifi/macfilteraccesslist?Mode=blacklist');
    return (Array.isArray(r?.AccessList) ? r.AccessList : []).map((x: any) => ({ mac: String(x.MacAddress ?? '').toUpperCase(), row: x }));
  }
  async getBlockedDevices(): Promise<ConnectedDevice[]> { return (await this.blackList()).map(x => ({ mac: x.mac, blocked: true })); }
  async blockDevice(mac: string, block: boolean, name?: string): Promise<void> {
    const m = mac.toUpperCase();
    const mode = await this.filterMode();
    if (mode === 'whitelist') throw noChange('فلتر الأجهزة في راوترك على «القائمة البيضاء» — غيّره من صفحة الراوتر لو تبي تحظر من هنا. ما غيّرنا شي.');
    const r = mode === 'blacklist' ? await this.get('/setting/wifi/macfilteraccesslist?Mode=blacklist') : null;
    const list: any[] = Array.isArray(r?.AccessList) ? r.AccessList : [];
    const row = list.find(x => String(x.MacAddress ?? '').toUpperCase() === m);
    if (block) {
      if (!row) await this.post('/setting/wifi/macfilteraccesslist', { Mode: 'blacklist', AccessList: [{ IndexId: '', HostName: name ?? '', MacAddress: m, OperateType: 'insert' }] });
      if (mode !== 'blacklist') await this.post('/setting/wifi/macfilterconfig', { Settings: 'blacklist' });
    } else if (row) {
      await this.del('/setting/wifi/macfilteraccesslist', { Mode: 'blacklist', AccessList: [{ IndexId: row.IndexId, MacAddress: row.MacAddress, OperateType: 'delete' }] });
    }
  }

  // ═══ الرسائل ═══
  async listSms(box: 'inbox' | 'sent' = 'inbox'): Promise<SmsMessage[]> {
    const p = box === 'sent' ? 'outbox' : 'inbox';
    const out: SmsMessage[] = [];
    for (let start = 0; start < 100; start += 20) {
      const r = await this.get(`/sms/${p}?StartPos=${start}&ReadNum=20`);
      const got = smsFrom(r, box);
      out.push(...got);
      if (got.length < 20) break;
    }
    return out;
  }
  async markSmsRead(index: string): Promise<void> {
    if (index.startsWith('i')) await this.post('/sms/inbox', { SmsId: isNaN(Number(index.slice(1))) ? index.slice(1) : Number(index.slice(1)), Readed: true });
  }
  async deleteSms(index: string): Promise<void> {
    const id = index.slice(1);
    await this.del(index.startsWith('o') ? '/sms/outboxbatchsms' : '/sms/inboxbatchsms', { SmsIds: [isNaN(Number(id)) ? id : Number(id)] });
  }
  async sendSms(phone: string, text: string): Promise<void> {
    const d = new Date();
    await this.post('/sms/newmsg', {
      Recipient: phone, Content: text,
      SmsDate: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, SmsTime: `${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`,
    });
  }

  // ═══ مركز التحكم ═══
  async getExtras(): Promise<RouterExtras> {
    const safe = (p: string) => this.get(p).catch(() => null);
    const [dmz, upnp, ap, sec, pf, ota, dev, radio] = await Promise.all([
      safe('/setting/firewall/dmzsetting'), safe('/setting/firewall/upnpsetting'), safe('/setting/wifi/wlanapsetting'), safe('/setting/wifi/wlanapsecurity'),
      safe('/setting/firewall/portforwarding'), safe('/update/otaupgrade/config'), safe('/setting/deviceinfo'), safe('/dashboard/radio/deviceradioinfo'),
    ]);
    const ex: RouterExtras = { ...(await urlf.gpUrlRead(this.urlIo()).catch(() => ({}))) };
    const on = (v: unknown) => v === true || v === 1 || v === '1' || v === 'Enable' || v === 'true';
    if (dmz && dmz.DmzEnableStatus !== undefined) ex.dmz = { on: on(dmz.DmzEnableStatus), ip: String(dmz.DmzHostIpAddress ?? '') };
    if (upnp && upnp.UPnPServiceEnable !== undefined) ex.upnp = on(upnp.UPnPServiceEnable);
    if (ex.upnp) {
      const maps = (await safe('/setting/firewall/upnpforwarding'))?.UPnPForwardings;
      if (Array.isArray(maps)) ex.upnpMaps = maps.map((m: any) => ({ app: String(m.Description ?? ''), ip: String(m.IpAddress ?? ''), port: String(m.FromWAN ?? ''), proto: String(m.Protocol ?? '') }));
    }
    if (Array.isArray(pf?.PortForwardings)) { ex.ports = portsFrom(pf.PortForwardings); ex.portMax = GP_PORT_MAX; ex.behindNat = privateIp(String(radio?.WANExternalIPAddress ?? '')); }
    if (/^(http|disable)$/i.test(String(ota?.AutoUpdateStatus ?? ''))) ex.autoUpdate = /http/i.test(ota.AutoUpdateStatus);
    if (dev?.RunningTime) ex.uptime = String(dev.RunningTime);
    const sets: any[] = Array.isArray(ap?.Settings) ? ap.Settings : [];
    const bands = sets.map(s => ({ band: String(s.Band).startsWith('5') ? '5' as const : '2.4' as const, on: s.WlanStatus === 'Enable' }));
    if (bands.length) ex.bands = bands;
    const items: any[] = Array.isArray(sec?.Items) ? sec.Items : [];
    const nets = items.map((x, i) => ({ index: String(i), band: String(x.Band ?? '').startsWith('5') ? '5' as const : '2.4' as const, name: String(x.Ssid ?? ''), secured: String(x.SecurityMode ?? 'Disable') !== 'Disable' }))
      .filter(n => n.name);
    if (nets.length) ex.wifiNets = Number(sec?.IsSingleSsid) === 1 || sec?.IsSingleSsid === true ? nets.slice(0, 1) : nets;
    return ex;
  }
  private urlIo(): urlf.GpIo { return { get: p => this.get(p), post: (p, b) => this.post(p, b), del: (p, b) => this.del(p, b) }; }
  async setUrlBlocks(list: { url: string; macs: string[] }[]): Promise<void> { await urlf.gpUrlSet(this.urlIo(), list); }
  async enableUrlFilter(): Promise<void> { await urlf.gpUrlOn(this.urlIo()); }
  async setDmz(on: boolean, ip: string): Promise<void> {
    const a = String(ip ?? '').trim();
    if (on && !isIPv4(a)) throw noChange('عنوان الجهاز غير صحيح — ما غيّرنا شي.');
    const cur = await this.get('/setting/firewall/dmzsetting');
    await this.post('/setting/firewall/dmzsetting', {
      DmzEnableStatus: typeof cur?.DmzEnableStatus === 'number' ? (on ? 1 : 0) : on,
      ExcludePingService: cur?.ExcludePingService ?? false, ExcludeTelnetSSHPort: cur?.ExcludeTelnetSSHPort ?? false,
      ExcludeWebServerPort: cur?.ExcludeWebServerPort ?? false, DmzHostIpAddress: on ? a : String(cur?.DmzHostIpAddress ?? ''),
    });
  }
  async setUpnp(on: boolean): Promise<void> {
    const cur = await this.get('/setting/firewall/upnpsetting');
    await this.post('/setting/firewall/upnpsetting', {
      ForwardItems: cur?.ForwardItems ?? [],
      UPnPServiceEnable: typeof cur?.UPnPServiceEnable === 'number' ? (on ? 1 : 0) : on,
      UPnPNotifyInternal: String(cur?.UPnPNotifyInternal ?? ''),
    });
  }
  private apItem(s: any, patch: Record<string, unknown> = {}) {
    return {
      WlanStatus: s.WlanStatus === 'Enable' ? 'Enable' : '', Ssid: s.Ssid, CountryCode: s.CountryCode, Mode: s.Mode, ChannelBandwidth: s.ChannelBandwidth,
      ChannelMode: s.ChannelMode, Channel: s.Channel, TxPower: s.TxPower, MaxUsers: s.MaxUsers, Band: s.Band, IndexId: s.IndexId, ...patch,
    };
  }
  private async apFor(band: '2.4' | '5') {
    const ap = await this.get('/setting/wifi/wlanapsetting');
    const s = (Array.isArray(ap?.Settings) ? ap.Settings : []).find((x: any) => (String(x.Band).startsWith('5') ? '5' : '2.4') === band);
    if (!s) throw noChange(`ما لقينا شبكة ${band === '5' ? '٥' : '٢.٤'} جيجا في راوترك — ما غيّرنا شي.`);
    return s;
  }
  async setBandOn(band: '2.4' | '5', on: boolean): Promise<void> {
    const s = await this.apFor(band);
    if ((s.WlanStatus === 'Enable') === on) return;
    await this.post('/setting/wifi/wlanapsetting', { Settings: [this.apItem(s, { WlanStatus: on ? 'Enable' : '' })] });
  }
  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    for (const n of names) { const e = ssidError(n.name.trim()); if (e) throw noChange(e + ' ما غيّرنا شي.'); }
    if (password) { const e = wifiPassError(password); if (e) throw noChange(e + ' ما غيّرنا شي.'); }
    const sec = await this.get('/setting/wifi/wlanapsecurity');
    const items: any[] = Array.isArray(sec?.Items) ? sec.Items.map((x: any) => ({ ...x })) : [];
    if (!items.length) throw new Error('wlanapsecurity: رد غير متوقع');
    const single = Number(sec?.IsSingleSsid) === 1 || sec?.IsSingleSsid === true;
    items.forEach((x, i) => {
      const n = names.find(y => y.index === String(i)) ?? (single ? names[0] : undefined);
      if (n) x.Ssid = n.name.trim();
      if (password) {
        if (String(x.SecurityMode ?? 'Disable') === 'Disable' || x.SecurityMode === 'WEP') throw noChange('شبكتك مفتوحة أو على WEP — فعّل WPA من صفحة الراوتر أول، وبعدها غيّر كلمة المرور من هنا. ما غيّرنا شي.');
        x.PSKKey = password;
      }
    });
    await this.post('/setting/wifi/wlanapsecurity', { IsSingleSsid: sec.IsSingleSsid, Items: items });
  }

  // ═══ قناة الواي فاي ═══
  async getWifiRadios(): Promise<WifiRadio[]> {
    const [ap, para] = await Promise.all([this.get('/setting/wifi/wlanapsetting'), this.get('/setting/wifi/wlanapsettingpara').catch(() => null)]);
    const p: any[] = Array.isArray(para?.Items) ? para.Items : [];
    return (Array.isArray(ap?.Settings) ? ap.Settings : []).map((s: any) => {
      const band = String(s.Band).startsWith('5') ? '5' as const : '2.4' as const;
      const pp = p.find(x => String(x.Band) === String(s.Band));
      return { band, channel: s.ChannelMode === 'Auto' ? '0' : String(s.Channel ?? '0'), allowed: Array.isArray(pp?.Channels) ? pp.Channels.map((c: unknown) => String(c)) : undefined, writable: true };
    });
  }
  // ═══ أقصى عدد أجهزة (Max STAs) ═══
  // من كود صفحة D5H (wifiWlanSet): الحقل MaxUsers في wlanapsetting، والصفحة تحده 2.4 = (1~12) · 5G = (1~100)
  async getMaxUsers() {
    const ap = await this.get('/setting/wifi/wlanapsetting');
    return (Array.isArray(ap?.Settings) ? ap.Settings : [])
      .filter((s: any) => s.MaxUsers !== undefined && s.MaxUsers !== '')
      .map((s: any) => {
        const band = String(s.Band).startsWith('5') ? '5' as const : '2.4' as const;
        return { band, value: Number(s.MaxUsers) || 0, max: band === '5' ? 100 : 12, on: s.WlanStatus === 'Enable' };
      });
  }
  async setMaxUsers(band: '2.4' | '5', n: number): Promise<void> {
    const max = band === '5' ? 100 : 12;
    if (!Number.isInteger(n) || n < 1 || n > max) throw noChange(`الحد لشبكة ${band === '5' ? '5G' : '2.4G'} من ١ إلى ${max} — ما غيّرنا شي.`);
    const s = await this.apFor(band);
    if (Number(s.MaxUsers) === n) return;
    await this.post('/setting/wifi/wlanapsetting', { Settings: [this.apItem(s, { MaxUsers: typeof s.MaxUsers === 'string' ? String(n) : n })] });
    const after = await this.apFor(band).catch(() => null);
    if (after && Number(after.MaxUsers) !== n) throw new Error(`الراوتر ما حفظ العدد (باقي ${after.MaxUsers})`);
  }
  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    const s = await this.apFor(band);
    const auto = !Number(channel);
    await this.post('/setting/wifi/wlanapsetting', { Settings: [this.apItem(s, auto ? { ChannelMode: 'Auto' } : { ChannelMode: 'Manual', Channel: typeof s.Channel === 'number' ? Number(channel) : channel })] });
  }
}
