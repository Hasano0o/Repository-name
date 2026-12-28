/**
 * Bandly Pro — الاشتراكات (RevenueCat) + الإعداد من الرسيفر (١٣ ديسمبر ٢٠٢٦).
 *
 * - الإعداد: https://has-host.com/dl/bandly-pro.json (live-server/pro.sh) — كل ٦ ساعات، والنسخة الأخيرة محفوظة بالجوال.
 *   ما فيه ملف / on=false ← كل شي مجاني (التراجع بدون تحديث: pro.sh --off).
 * - المكتبة الأصلية (react-native-purchases) موجودة من بناء 1.1.6 بس — النسخ الأقدم (اللي يوصلها التحديث عن بعد)
 *   ما فيها RNPurchases ← نعتبرها «ما تقدر تشترك»: ما نقفل عليها شي (proState تشوف nativeOk=false).
 * - أول مرة نشوف الجهاز = bandly.pro.firstSeen (للهدية: أي جهاز قبل launchAt ياخذ أسبوعين).
 */
import { Platform, NativeModules, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LIVE_BASE } from './live';
import { diag } from './diag';
import { linkUntil, linkErrText, proState, rcKey, ProCfg, ProState, DEFAULT_ENTITLEMENT } from '../utils/proCore';

const CFG_KEY = 'bandly.pro.cfg';
const SEEN_KEY = 'bandly.pro.firstSeen';
const ENT_KEY = 'bandly.pro.entitled';
const LINK_KEY = 'bandly.pro.link';
const REFRESH_MS = 6 * 3600_000;

type Listener = (s: ProState) => void;

let cfg: ProCfg | null = null;
let cfgAt = 0;
let firstSeen = 0;
let entitled = false;
/** «اربط جهاز ثاني»: رمز الربط + مفتوح لين متى + آخر تأكيد من الرسيفر */
let link: { token: string; until: number; at: number } | null = null;
let loaded: Promise<void> | null = null;
let rc: any = null;
let rcReady = false;
const listeners = new Set<Listener>();

export function nativeOk(): boolean {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  try { return !!(NativeModules as any).RNPurchases; } catch { return false; }
}

function emit() {
  const s = current();
  listeners.forEach(l => { try { l(s); } catch {} });
}

/** الحالة الحين (بدون انتظار) — قبل التحميل = مفتوح */
export function current(): ProState {
  // جهاز ما يقدر يشترك (ويب/ويندوز/بناء قديم) ← ما نقفل عليه
  if (!nativeOk()) return proState(null, 0, false, Date.now());
  return proState(cfg, firstSeen, entitled, Date.now(), link?.until ?? 0);
}

export function onPro(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

async function fetchCfg(): Promise<ProCfg | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(`${LIVE_BASE}/dl/bandly-pro.json?t=${Math.floor(Date.now() / 600_000)}`, { signal: ctrl.signal });
    if (r.status === 404) return {};
    if (!r.ok) return null;
    return (await r.json()) as ProCfg;
  } catch { return null; } finally { clearTimeout(t); }
}

async function loadOnce() {
  try {
    const [c, s, e, l] = await Promise.all([AsyncStorage.getItem(CFG_KEY), AsyncStorage.getItem(SEEN_KEY), AsyncStorage.getItem(ENT_KEY), AsyncStorage.getItem(LINK_KEY)]);
    try { const j = JSON.parse(c || 'null'); if (j && typeof j === 'object') { cfg = j.cfg ?? null; cfgAt = j.at ?? 0; } } catch {}
    firstSeen = parseInt(s || '0', 10) || 0;
    if (!firstSeen) { firstSeen = Date.now(); AsyncStorage.setItem(SEEN_KEY, String(firstSeen)).catch(() => {}); }
    entitled = e === '1';
    try { const j = JSON.parse(l || 'null'); if (j && typeof j.token === 'string') link = { token: j.token, until: Number(j.until) || 0, at: Number(j.at) || 0 }; } catch {}
  } catch {}
  emit();
}

/** الحالة بعد تحميل المحفوظ (بدون شبكة) — للمهام بالخلفية */
export async function proNow(): Promise<ProState> {
  if (!loaded) loaded = loadOnce();
  await loaded.catch(() => {});
  return current();
}

/** يحمّل المحفوظ ويحدّث من الرسيفر ويشغّل RevenueCat (لو جاهز). نستدعيه أول ما يفتح التطبيق. */
export function initPro(): Promise<void> {
  if (!loaded) loaded = loadOnce();
  return loaded.then(async () => {
    // الاشتراكات طافية بالمحفوظ ← نسأل الرسيفر كل فتحة (عشان الإطلاق يوصل على طول، مو بعد ٦ ساعات)
    if (Date.now() - cfgAt > REFRESH_MS || !cfg || cfg.on !== true) {
      const got = await fetchCfg();
      if (got) {
        cfg = got; cfgAt = Date.now();
        AsyncStorage.setItem(CFG_KEY, JSON.stringify({ cfg, at: cfgAt })).catch(() => {});
      }
    }
    await startRc();
    await refreshLink();
    emit();
  }).catch(() => {});
}

async function startRc() {
  if (rcReady || !nativeOk()) return;
  const key = rcKey(cfg, Platform.OS);
  if (!key) return;
  try {
    // require داخل try: البناء القديم ما فيه المكتبة الأصلية
    rc = require('react-native-purchases').default;
    rc.configure({ apiKey: key });
    rcReady = true;
    rc.addCustomerInfoUpdateListener((info: any) => setEntitled(hasEnt(info)));
    const info = await rc.getCustomerInfo();
    setEntitled(hasEnt(info));
  } catch (e) {
    diag(`[pro] RevenueCat: ${String((e as any)?.message ?? e).slice(0, 160)}`);
  }
}

function hasEnt(info: any): boolean {
  const id = cfg?.entitlement || DEFAULT_ENTITLEMENT;
  return !!info?.entitlements?.active?.[id];
}

function setEntitled(v: boolean) {
  if (v === entitled) return;
  entitled = v;
  AsyncStorage.setItem(ENT_KEY, v ? '1' : '0').catch(() => {});
  emit();
}

export type ProPlan = { id: string; kind: 'monthly' | 'annual' | 'other'; price: string; amount: number; currency: string; trialDays: number; pkg: any };

/** الباقات من RevenueCat (العرض الحالي) */
export async function getPlans(): Promise<ProPlan[]> {
  await initPro();
  if (!rcReady) return [];
  const off = await rc.getOfferings();
  const pkgs: any[] = off?.current?.availablePackages ?? [];
  return pkgs.map(p => {
    const prod = p.product ?? {};
    const intro = prod.introPrice;
    const trialDays = intro && intro.price === 0
      ? (intro.periodUnit === 'WEEK' ? 7 * intro.periodNumberOfUnits : intro.periodUnit === 'DAY' ? intro.periodNumberOfUnits : intro.periodUnit === 'MONTH' ? 30 * intro.periodNumberOfUnits : 0)
      : 0;
    const kind: ProPlan['kind'] = p.packageType === 'MONTHLY' ? 'monthly' : p.packageType === 'ANNUAL' ? 'annual' : 'other';
    return { id: p.identifier, kind, price: prod.priceString ?? '', amount: prod.price ?? 0, currency: prod.currencyCode ?? '', trialDays, pkg: p };
  });
}

/** يشتري. يرجّع true لو صار Pro، false لو العضو لغى. يرمي خطأ لو فشل. */
export async function buy(plan: ProPlan): Promise<boolean> {
  if (!rcReady) throw new Error('الاشتراكات مو جاهزة في هالنسخة');
  try {
    const r = await rc.purchasePackage(plan.pkg);
    const ok = hasEnt(r?.customerInfo);
    setEntitled(ok);
    return ok;
  } catch (e: any) {
    if (e?.userCancelled) return false;
    throw e;
  }
}

/** «استعادة المشتريات» */
export async function restore(): Promise<boolean> {
  await initPro();
  if (!rcReady) return false;
  const info = await rc.restorePurchases();
  const ok = hasEnt(info);
  setEntitled(ok);
  return ok;
}

/** «عندي كود»: آيفون نافذة آبل · أندرويد صفحة الاستبدال (للكود الفردي بس — الكود العام داخل نافذة الشراء، تشرحه الشاشة) */
export async function redeemCode(): Promise<void> {
  if (Platform.OS === 'ios' && rcReady && rc.presentCodeRedemptionSheet) {
    try { await rc.presentCodeRedemptionSheet(); return; } catch {}
  }
  if (Platform.OS === 'android') {
    try { await Linking.openURL('https://play.google.com/redeem'); } catch {}
  }
}

/** إدارة الاشتراك (الإلغاء من المتجر) */
export async function manageSub(): Promise<void> {
  const u = Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : 'https://play.google.com/store/account/subscriptions?package=com.hasan.bandly';
  try { await Linking.openURL(u); } catch {}
}

// ---------- «اربط جهاز ثاني» (٢٨ ديسمبر) — live-server/prolink.py ----------
export type LinkedDevice = { id: string; name: string; at: number };

async function linkApi(path: string, body: Record<string, unknown>): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  let status = 0;
  try {
    const r = await fetch(`${LIVE_BASE}/live-api/pro/link/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal,
    });
    status = r.status;
    if (r.ok) return await r.json();
  } catch { status = 0; } finally { clearTimeout(t); }
  throw new Error(linkErrText(status));
}

function setLink(v: typeof link) {
  link = v;
  (v ? AsyncStorage.setItem(LINK_KEY, JSON.stringify(v)) : AsyncStorage.removeItem(LINK_KEY)).catch(() => {});
  emit();
}

/** الجهاز المربوط يسأل الرسيفر كل ٦ ساعات (ولو مقفول: كل فتحة، عشان التجديد يفتح على طول). ما فيه نت ← يبقى على المحفوظ */
async function refreshLink(): Promise<void> {
  const l = link;
  if (!l || (l.until > Date.now() && Date.now() - l.at < REFRESH_MS)) return;
  try {
    const r = await linkApi('check', { token: l.token });
    if (link?.token !== l.token) return;
    if (r.linked === false) setLink(null);
    else if (r.linked === true) setLink({ token: l.token, until: linkUntil(r.until, Date.now()), at: Date.now() });
  } catch {}
}

async function myUid(): Promise<string> {
  await initPro();
  if (!rcReady) throw new Error('الاشتراكات مو جاهزة في هالنسخة');
  return String(await rc.getAppUserID());
}

/** المشترك: كود ٦ أرقام لجهازه الثاني */
export async function newLinkCode(): Promise<{ code: string; ttl: number; devices: LinkedDevice[] }> {
  return linkApi('code', { uid: await myUid() });
}

export async function linkedDevices(): Promise<LinkedDevice[]> {
  return (await linkApi('list', { uid: await myUid() })).devices ?? [];
}

export async function unlinkDevice(id: string): Promise<LinkedDevice[]> {
  return (await linkApi('remove', { uid: await myUid(), id })).devices ?? [];
}

function deviceName(): string {
  const c = (Platform.constants ?? {}) as Record<string, any>;
  if (Platform.OS === 'ios') return c.interfaceIdiom === 'pad' ? 'iPad' : 'iPhone';
  return [c.Brand, c.Model].filter(Boolean).join(' ') || 'Android';
}

/** الجهاز الثاني: يدخل الكود */
export async function enterLinkCode(code: string): Promise<void> {
  await initPro();
  const r = await linkApi('use', { code, name: deviceName(), token: link?.token });
  const until = linkUntil(r?.until, Date.now());
  if (typeof r?.token !== 'string' || !until) throw new Error(linkErrText(0));
  setLink({ token: r.token, until, at: Date.now() });
}

/** الجهاز الثاني: يفك نفسه */
export async function unlinkMe(): Promise<void> {
  if (!link) return;
  await linkApi('remove', { token: link.token });
  setLink(null);
}
