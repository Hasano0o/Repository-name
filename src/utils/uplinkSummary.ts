/** ملخص إشارة الأنتينا اللي قبل راوتر الواي فاي (كرت «النت جاي من…» — ٤ ديسمبر، BE3 حسن وراه WIS) */
import type { Signal } from '../drivers/types';

const band = (b?: string, nr = false) => {
  const v = String(b ?? '').trim();
  if (!v) return '';
  return /^[bn]/i.test(v) ? v.toUpperCase().replace(/^N/, 'n') : (nr ? `n${v}` : `B${v}`);
};

/** «B1 −48 · SINR 14» / «n77 −59 · SINR 20» — سطر لكل تقنية فيها قراءة */
export function uplinkLines(s: Signal | null | undefined): string[] {
  if (!s) return [];
  const out: string[] = [];
  if (typeof s.rsrp === 'number') out.push([band(s.band) || '4G', `${s.rsrp}`, typeof s.sinr === 'number' ? `SINR ${s.sinr}` : ''].filter(Boolean).join(' · '));
  if (typeof s.nrRsrp === 'number') out.push([band(s.nrBand, true) || '5G', `${s.nrRsrp}`, typeof s.nrSinr === 'number' ? `SINR ${s.nrSinr}` : ''].filter(Boolean).join(' · '));
  return out;
}

/** الراوتر المحفوظ اللي عنوانه = العنوان اللي قبل راوتر الواي فاي */
export function findUpstream<T extends { id: string; host: string }>(list: T[], upstream: string | undefined, selfId: string): T | undefined {
  if (!upstream) return undefined;
  const clean = (h: string) => h.replace(/^https?:\/\//, '').replace(/[:/].*$/, '').trim();
  return list.find(r => r.id !== selfId && clean(r.host) === upstream);
}
