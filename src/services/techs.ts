/** دليل الفنيين المعتمدين — نفس اللي يطلع في البوت (live-server: /live-api/techs) */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LIVE_BASE } from './live';
import type { SvcId } from '../utils/techRank';

/** التخصصات — الفنيين القدامى (من البوت) = فني أنتنا */
export type TechKind = 'antenna' | 'repair';
export const KIND_LABEL: Record<TechKind, string> = { antenna: 'فني أنتنا', repair: 'صيانة أجهزة' };
export const KIND_ICON: Record<TechKind, string> = { antenna: '📡', repair: '🔧' };

export interface Review { stars: number; at: number; note: string }
export interface Tech {
  name: string; city: string; phone: string; note?: string; areas?: string; years?: string;
  rating: number | null; rating_n: number; kinds?: TechKind[];
  /** من السيرفر الجديد (techprofile.py) — السيرفر القديم ما يرسلها */
  id?: string; photo?: string | null; works?: string[]; svc?: SvcId[]; sessions?: number;
  /** عدد التقييمات من نجمة لخمس نجوم */
  dist?: number[];
}

export const kindsOf = (t: Tech): TechKind[] => (t.kinds && t.kinds.length ? t.kinds : ['antenna']);

export const BOT_TECH_SIGNUP = 'https://t.me/NetGuide1_bot?start=tech';

let last: Tech[] | null = null;
export const techKey = (t: { name: string; phone: string }) => `${t.name}|${t.phone}`;
/** ملف الفني: من آخر قائمة انحملت، وإلا نحملها */
export async function techByKey(k: string): Promise<Tech | null> {
  return (last ?? await fetchTechs()).find(t => techKey(t) === k) ?? null;
}
export async function fetchReviews(id: string): Promise<Review[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(`${LIVE_BASE}/live-api/techs/${encodeURIComponent(id)}/reviews`, { signal: ctrl.signal });
    const j = r.ok ? await r.json() : null;
    return Array.isArray(j?.reviews) ? j.reviews : [];
  } finally { clearTimeout(t); }
}
/** صفحة رفع الصور — المفتاح بعد # ما ينرسل للسيرفر في الرابط */
export const photosUrl = (key: string) => `${LIVE_BASE}/live-api/tech/photos#${encodeURIComponent(key)}`;

export async function fetchTechs(): Promise<Tech[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(`${LIVE_BASE}/live-api/techs`, { signal: ctrl.signal });
    const j = await r.json();
    const list: Tech[] = Array.isArray(j?.techs) ? j.techs : [];
    last = list;
    return list;
  } finally {
    clearTimeout(t);
  }
}

/** ٠٥xxxxxxxx أو ٥xxxxxxxx أو +٩٦٦… → 9665xxxxxxxx للواتساب */
export function waNumber(phone: string): string | null {
  const d = (phone || '').replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '').replace(/^00/, '');
  if (/^9665\d{8}$/.test(d)) return d;
  if (/^05\d{8}$/.test(d)) return '966' + d.slice(1);
  if (/^5\d{8}$/.test(d)) return '966' + d;
  return d.length >= 9 ? d : null;
}

export { sameCity } from '../utils/techRank';

/** طلب فني: يوصل لفنيين المدينة في البوت. يرجّع كم فني وصله */
export async function requestTech(r: { city: string; phone: string; note: string; name?: string }): Promise<number> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${LIVE_BASE}/live-api/techreq`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal, body: JSON.stringify(r),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j?.detail || 'ما قدرنا نرسل الطلب');
    return Number(j?.sent) || 0;
  } finally {
    clearTimeout(t);
  }
}

// ═══ تسجيل فني من التطبيق — الموافقة توصل المالك في البوت، والنتيجة ترجع هنا ═══
export interface TechSignup { id: string; token: string; status: 'new' | 'ok' | 'no'; key?: string; name: string; at: number }
const SIGNUP_KEY = 'bandly.techSignup';

export async function loadSignup(): Promise<TechSignup | null> {
  try { const v = await AsyncStorage.getItem(SIGNUP_KEY); return v ? JSON.parse(v) : null; } catch { return null; }
}
async function saveSignup(v: TechSignup | null) {
  try { v ? await AsyncStorage.setItem(SIGNUP_KEY, JSON.stringify(v)) : await AsyncStorage.removeItem(SIGNUP_KEY); } catch {}
}
export const clearSignup = () => saveSignup(null);

export async function signupTech(f: { name: string; phone: string; city: string; areas: string; services: string; years: string; kinds: TechKind[]; svc?: SvcId[] }): Promise<TechSignup> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${LIVE_BASE}/live-api/app/techsignup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal, body: JSON.stringify(f),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j?.id) throw new Error(j?.detail || 'ما قدرنا نرسل التسجيل');
    const v: TechSignup = { id: j.id, token: j.token, status: 'new', name: f.name, at: Date.now() };
    await saveSignup(v);
    return v;
  } finally {
    clearTimeout(t);
  }
}

/** يشيك على نتيجة الموافقة ويحفظها */
export async function refreshSignup(v: TechSignup): Promise<TechSignup> {
  if (v.status !== 'new') return v;
  try {
    const r = await fetch(`${LIVE_BASE}/live-api/app/techsignup/${encodeURIComponent(v.id)}?token=${encodeURIComponent(v.token)}`);
    if (!r.ok) return v;
    const j = await r.json();
    if (j?.status === 'cancel') { await saveSignup(null); return { ...v, status: 'no' }; }
    if (j?.status === 'ok' || j?.status === 'no') {
      const next: TechSignup = { ...v, status: j.status, key: j.key };
      await saveSignup(next);
      return next;
    }
  } catch {}
  return v;
}

// ═══ الفني يدير بياناته بمفتاحه (٦ ديسمبر — «الفنيين ما يقدرون يعدلون ولا يحذفون بياناتهم») ═══
export interface TechProfile {
  key: string; name: string; phone: string; city: string; areas: string; services: string; years: string;
  kinds: TechKind[]; svc?: SvcId[]; listed: boolean; active: boolean; expires?: number;
}

async function post(path: string, body: unknown): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${LIVE_BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j?.detail || 'ما قدرنا نوصل — جرّب بعد شوي');
    return j;
  } finally {
    clearTimeout(t);
  }
}

/** بياناته الحالية — ولو دخل بمفتاحه (فني من البوت) ينحفظ هنا عشان ما يكتبه كل مرة */
export async function techMe(key: string, remember = false): Promise<TechProfile> {
  const p: TechProfile = await post('/live-api/app/tech/me', { key: key.trim().toUpperCase() });
  if (remember) await saveSignup({ id: 'key', token: '', status: 'ok', key: p.key, name: p.name, at: Date.now() });
  return p;
}

export async function techUpdate(key: string, f: Omit<TechProfile, 'key' | 'active' | 'expires'>): Promise<TechProfile> {
  const j = await post('/live-api/app/tech/update', { key, ...f });
  const cur = await loadSignup();
  if (cur?.key === key) await saveSignup({ ...cur, name: f.name });
  return j.tech;
}

export async function techDelete(key: string): Promise<void> {
  await post('/live-api/app/tech/delete', { key });
  await saveSignup(null);
}

/** يلغي تسجيل لسا عند المراجعة (رقمه واسمه ينشالون من الطلب) */
export async function cancelSignup(v: TechSignup): Promise<void> {
  await post(`/live-api/app/techsignup/${encodeURIComponent(v.id)}/cancel?token=${encodeURIComponent(v.token)}`, {});
  await saveSignup(null);
}

/** نسيت المفتاح ← لو رقمه مسجّل، المفتاح يوصله في بوت Bandly (تليجرام)، وغيره يوصل المبرمج خبر */
export async function forgotKey(phone: string): Promise<void> {
  await post('/live-api/app/tech/forgot', { phone });
}
