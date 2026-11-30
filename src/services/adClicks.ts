import { LIVE_BASE } from './live';
import { deviceId } from './community';

/**
 * زوار الإعلان المميز (٣٠ نوفمبر — طلب حسن): كل عضو يضغط الإعلان ينحسب مرة وحدة (السيرفر يمنع التكرار بمعرّف
 * التطبيق العشوائي) والعدد يطلع تحت الإعلان. السيرفر: live-server/community.py (adclick / adclicks).
 */
const BASE = `${LIVE_BASE}/live-api/community`;

async function json(url: string, init?: RequestInit): Promise<any> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function adVisitors(ad: number): Promise<number | null> {
  const j = await json(`${BASE}/adclicks?ad=${ad}`);
  return typeof j?.count === 'number' ? j.count : null;
}

/** يسجّل ضغطة العضو ويرجّع العدد الجديد (null = ما وصل السيرفر) */
export async function recordAdVisit(ad: number): Promise<number | null> {
  const j = await json(`${BASE}/adclick`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ad, device: await deviceId() }),
  });
  return typeof j?.count === 'number' ? j.count : null;
}

/** «1٬234» بالأرقام اللي يعرضها التطبيق — ومن ١٠ آلاف «12.3 ألف» */
export function visitorsText(n: number): string {
  if (n >= 10000) return `${(Math.floor(n / 100) / 10).toString()} ألف`;
  return n.toLocaleString('en-US');
}
