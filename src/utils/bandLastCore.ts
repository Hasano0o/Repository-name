/**
 * آخر قراءة لكل تردد (٢ يناير ٢٠٢٧ — عضو E6888-982: الراوتر يعطي قراءة الأساسي و5G بس، والثانوي «–»).
 * نحفظ قراءة التردد لما الراوتر يعطيها (غالباً وهو أساسي)، ونعرضها باهتة بوقتها لما يصير بدون قراءة.
 * قراءة حقيقية قديمة — مو تقدير — وتختفي بعد ٢٤ ساعة. صافي (tests/bandLast.test.ts).
 */
import { CqCarrier, okRsrp, okSinr } from './carrierQuality';

export interface BandLast { rsrp?: number; sinr?: number; at: number }
export type BandLastMap = Record<string, BandLast>;
export const BAND_LAST_TTL = 24 * 3600_000;
/** ما نكتب في الذاكرة كل ٨ث لو القراءة ما تغيّرت */
const SAVE_EVERY = 60_000;
const key = (c: { tech: string; band: number }) => `${c.tech}:${c.band}`;
const fresh = (x: BandLast | undefined, now: number): x is BandLast => !!x && now - x.at < BAND_LAST_TTL && x.at <= now + 60_000;

/** يرجّع نفس الخريطة (نفس المرجع) لو ما فيه شي ينحفظ */
export function mergeBandLast(map: BandLastMap, list: CqCarrier[], now: number): BandLastMap {
  let out = map;
  // نفس التردد مرتين (ناقلين n41): نحفظ الأول بس — الأساسي قبل الثانوي
  const done = new Set<string>();
  for (const c of [...list].sort((a, b) => Number(b.role === 'PCC') - Number(a.role === 'PCC'))) {
    const rsrp = okRsrp(c.rsrp), sinr = okSinr(c.sinr), k = key(c);
    if (!(c.band > 0) || rsrp === undefined || done.has(k)) continue;
    done.add(k);
    const old = map[k];
    if (old && old.rsrp === rsrp && old.sinr === sinr && now - old.at < SAVE_EVERY && old.at <= now) continue;
    out = { ...out, [k]: { rsrp, sinr, at: now } };
  }
  return out === map ? map : Object.fromEntries(Object.entries(out).filter(([, v]) => fresh(v, now)));
}

/** آخر قراءة لتردد الراوتر ما يعطي قراءته الحين (لو يعطي أي رقم ← لا شي) */
export function bandLastFor(map: BandLastMap, c: CqCarrier, now: number): BandLast | undefined {
  if (c.rsrp !== undefined || c.sinr !== undefined) return undefined;
  const x = map[key(c)];
  return fresh(x, now) ? x : undefined;
}

export function agoText(at: number, now: number): string {
  const m = Math.floor((now - at) / 60_000);
  return m < 1 ? 'قبل قليل' : m < 60 ? `قبل ${m} دقيقة` : `قبل ${Math.floor(m / 60)} ساعة`;
}
