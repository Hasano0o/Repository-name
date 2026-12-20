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
import { proState, rcKey, ProCfg, ProState, DEFAULT_ENTITLEMENT } from '../utils/proCore';

const CFG_KEY = 'bandly.pro.cfg';
const SEEN_KEY = 'bandly.pro.firstSeen';
const ENT_KEY = 'bandly.pro.entitled';
const REFRESH_MS = 6 * 3600_000;

type Listener = (s: ProState) => void;

let cfg: ProCfg | null = null;
let cfgAt = 0;
let firstSeen = 0;
let entitled = false;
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
  return proState(cfg, firstSeen, entitled, Date.now());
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
    const [c, s, e] = await Promise.all([AsyncStorage.getItem(CFG_KEY), AsyncStorage.getItem(SEEN_KEY), AsyncStorage.getItem(ENT_KEY)]);
    try { const j = JSON.parse(c || 'null'); if (j && typeof j === 'object') { cfg = j.cfg ?? null; cfgAt = j.at ?? 0; } } catch {}
    firstSeen = parseInt(s || '0', 10) || 0;
    if (!firstSeen) { firstSeen = Date.now(); AsyncStorage.setItem(SEEN_KEY, String(firstSeen)).catch(() => {}); }
    entitled = e === '1';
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

/** «عندي كود»: آيفون نافذة آبل · أندرويد صفحة الاستبدال في قوقل بلاي */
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
