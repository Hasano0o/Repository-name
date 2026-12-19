/**
 * التواصل مع الفني من التطبيق (طلب خدمة / واتساب / اتصال): ينحفظ في «طلباتي»،
 * ونجيب رمز من السيرفر عشان العميل يقيّم الخدمة بعدها (live-server/techprofile.py).
 */
import { Linking } from 'react-native';
import { LIVE_BASE } from './live';
import type { Tech } from './techs';
import { addOrder, loadOrders, patchOrder, TechOrder } from '../store/techOrders';

async function post(path: string, body?: object): Promise<{ ok: boolean; j: any }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(`${LIVE_BASE}/live-api/techs/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: ctrl.signal });
    return { ok: r.ok, j: await r.json().catch(() => null) };
  } finally { clearTimeout(t); }
}

/** نفس الفني خلال يوم = نفس الطلب */
export async function noteContact(t: Tech, city: string, what: string): Promise<TechOrder[]> {
  let list = await loadOrders();
  let o = list.find(x => x.tech?.phone === t.phone && !x.stars && Date.now() - x.at < 86400_000);
  if (o) { if (what && what !== o.what) list = await patchOrder(o.id, { what }); }
  else { list = await addOrder({ city, what, tech: { name: t.name, phone: t.phone, id: t.id } }); o = list[0]; }
  return !o.token && t.id ? getToken(o) : list;
}
async function getToken(o: TechOrder): Promise<TechOrder[]> {
  const r = await post(`${encodeURIComponent(o.tech!.id!)}/job`).catch(() => null);
  return r?.ok && typeof r.j?.token === 'string' ? patchOrder(o.id, { token: r.j.token, at: Date.now() }) : loadOrders();
}
/** الجوال راح للواتساب قبل ما يوصل الرمز ← نجيبه أول ما يرجع */
export async function healOrders(): Promise<TechOrder[]> {
  let list = await loadOrders();
  for (const o of list.filter(x => x.tech?.id && !x.token && !x.stars && Date.now() - x.at < 7 * 86400_000).slice(0, 5)) list = await getToken(o);
  return list;
}

/** يفتح الواتساب/الاتصال ويسجّل التواصل */
export function contactTech(t: Tech, url: string, city: string, done?: (l: TechOrder[]) => void) {
  Linking.openURL(url).catch(() => {});
  noteContact(t, city, '').then(l => done?.(l)).catch(() => {});
}

export async function rateOrder(o: TechOrder, stars: number, note: string): Promise<void> {
  const r = await post(`${encodeURIComponent(o.tech?.id ?? '')}/rate`, { token: o.token, stars, note }).catch(() => null);
  if (!r) throw new Error('تأكد من النت وجرّب مرة ثانية.');
  if (!r.ok) throw new Error(typeof r.j?.detail === 'string' ? r.j.detail : 'ما انحفظ التقييم. جرّب بعد شوي.');
  await patchOrder(o.id, { stars });
}
