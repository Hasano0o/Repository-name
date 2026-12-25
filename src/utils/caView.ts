/**
 * وش نعرض في «الأساسي والثانوي» (١٩ ديسمبر — حسن: «الدمج مايظهر حتى في 5G»). صافي — tests/caView.test.ts.
 * في NSA الدرايفرات ترجّع أساسي الـ5G كـ SCC: وجوده لحاله مو دمج، وما يمنع عرض الدمج اللي قريناه وقت التحميل.
 */
import type { Carrier } from '../drivers/types';

/** الثانويات الفعلية: بدون أساسي الـ5G (أول NR) لو الأساسي 4G */
export function realScc(list: Carrier[]): Carrier[] {
  const scc = list.filter(c => c.role === 'SCC');
  const pcc = list.find(c => c.role === 'PCC');
  if (pcc?.tech !== 'LTE') return scc;
  const main = scc.find(c => c.tech === 'NR');
  return scc.filter(c => c !== main);
}

/**
 * 4G + 5G شغالين مع بعض (NSA) بدون تردد زيادة — هذا وضع سليم مو «دمج نايم» (٢٥ ديسمبر — أعضاء: «تنشيط الدمج لازم إعادة اتصال»:
 * الزر كان يقول «ما رجع» لـ B1+n78 ويوديهم لإعادة اتصال ثم إعادة تشغيل بدون داعي).
 */
export function nsaOnly(list: Carrier[]): boolean {
  return list.find(c => c.role === 'PCC')?.tech === 'LTE' && list.some(c => c.tech === 'NR') && !realScc(list).length;
}

/** نعرض قراءة التحميل بدل الحالية؟ لو الحالية بدون ثانوي فعلي، وقراءة التحميل فيها، على نفس الأساسي (4G و5G) */
export function preferWoke(live: Carrier[], woke: Carrier[] | null | undefined): boolean {
  if (!woke || realScc(live).length || !realScc(woke).length) return false;
  const a = live.find(c => c.role === 'PCC'), b = woke.find(c => c.role === 'PCC');
  if (a && (!b || a.tech !== b.tech || a.band !== b.band)) return false;
  const nr = a?.tech === 'LTE' ? live.find(c => c.tech === 'NR') : undefined;
  return !nr || woke.some(c => c.tech === 'NR' && c.band === nr.band);
}

/** أسماء الثانويات النايمة: من الراوتر نفسه أول، وإلا آخر دمج شفناه — بدون اللي معروض شغّال */
export function sleepingBands(shown: Carrier[], idle: string[], last: string[]): string[] {
  // النايمة من الراوتر نفسه انشال مكررها بالقناة (idleFromCA) — B3 ثاني بقناة ثانية (B3+B3) ناقل حقيقي ما ينشال
  if (idle.length) return idle;
  const on = new Set(shown.map(c => `${c.tech === 'NR' ? 'n' : 'b'}${c.band}`));
  const out: string[] = [];
  for (const b of last) {
    const k = b.toLowerCase();
    if (on.has(k)) continue;
    on.add(k); out.push(b);
  }
  return out;
}
