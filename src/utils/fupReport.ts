/**
 * «وضع الخط» فوق كاشف تقييد السرعة + نص التقرير اللي ينشارك (١٩ ديسمبر) — صافي، اختباراته في tests/fupCore.test.ts.
 * اللي ما نعرفه ما نعرضه. ما فيه رقم برج ولا آي بي ولا أي بيانات تخص الراوتر.
 */
import { fmtBytes } from './format';
import { SHARE_LINKS, ShareSig, shareRows } from './shareReading';

export interface FupFact { k: string; v: string }
export interface FupLine { carrier?: string; sig?: ShareSig | null; todayBytes?: number; todayEst?: boolean }

export const fmtMbps = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1));

export function fupFacts(l: FupLine): FupFact[] {
  const out: FupFact[] = [];
  const op = (l.carrier ?? '').trim();
  if (op) out.push({ k: 'الشركة', v: op });
  // 5G أول لو شغال
  const rows = shareRows(l.sig).sort((a, b) => (a.tech === b.tech ? 0 : a.tech === '5G' ? -1 : 1));
  if (rows.length) {
    out.push({ k: 'الشبكة', v: rows.map(r => `${r.tech}${r.band ? ' ' + r.band : ''}`).join(' + ') });
    const m = rows[0];
    out.push({ k: 'الإشارة', v: `${m.rsrp} dBm` + (typeof m.sinr === 'number' && Number.isFinite(m.sinr) ? ` · SINR ${m.sinr}` : '') });
  }
  if (l.todayBytes !== undefined && l.todayBytes > 0) out.push({ k: 'استهلاك اليوم', v: (l.todayEst ? '≈ ' : '') + fmtBytes(l.todayBytes) });
  return out;
}

export interface FupReport { at: number; title: string; avg: number; peak: number; usual?: number; facts: FupFact[] }

export const fupWhen = (at: number) => {
  const d = new Date(at), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** t = الترجمة (tr) — بالعربي ترجع النص نفسه */
export function fupText(r: FupReport, t: (s: string) => string = s => s): string {
  const mb = (k: string, v: number) => `${t(k)}: ${fmtMbps(v)} Mbps`;
  return [
    `🚦 ${t('فحص تقييد السرعة')} · ${fupWhen(r.at)}`,
    t(r.title),
    mb('المتوسط', r.avg), mb('أعلى سرعة', r.peak),
    ...(r.usual !== undefined ? [mb('المعتاد', r.usual)] : []),
    ...r.facts.map(f => `${t(f.k)}: ${t(f.v)}`),
    '', t('قستها بتطبيق Bandly'), SHARE_LINKS.site,
  ].join('\n');
}
