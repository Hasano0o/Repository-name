/**
 * «هل يفيدك مسرّع؟» — المنطق الصافي (بدون react-native، عليه اختبارات).
 *
 * الطريق المباشر:  الجوال ← سيرفر اللعبة            (نقيسه من الجوال)
 * طريق المسرّع:    الجوال ← سيرفرنا ← سيرفر اللعبة  (الجزء الأول من الجوال، والثاني يقيسه سيرفرنا كل دقيقتين)
 * القياسين نفس الطريقة (HTTPS بعد التسخين) فالمقارنة عادلة. نضيف كلفة النفق (WireGuard) تقريباً.
 */

export const TUNNEL_MS = 3;
/** أقل فرق نعتبره «يفيد» — أقل منه ما يحس فيه اللاعب */
export const GAIN_MIN = 10;

export interface Leg { median: number; jitter: number; lossPct: number; samples: number }

export type AccelKind = 'helps' | 'small' | 'no' | 'fail';

export interface AccelVerdict {
  kind: AccelKind;
  direct: number;
  /** البنق المتوقع عبر المسرّع */
  via: number;
  /** كم ينقص (موجب = أحسن) */
  gain: number;
  /** التذبذب المتوقع عبر المسرّع */
  viaJitter: number;
  /** الفقد المتوقع عبر المسرّع */
  viaLoss: number;
}

export function accelVerdict(direct: Leg | null, toServer: Leg | null, serverToGame: Leg | null): AccelVerdict {
  const fail: AccelVerdict = { kind: 'fail', direct: direct?.median ?? 0, via: 0, gain: 0, viaJitter: 0, viaLoss: 0 };
  if (!toServer?.samples || !serverToGame?.samples) return fail;
  const via = Math.round(toServer.median + serverToGame.median + TUNNEL_MS);
  const viaJitter = Math.round(toServer.jitter + serverToGame.jitter);
  const viaLoss = Math.min(100, Math.round(toServer.lossPct + serverToGame.lossPct));
  // الطريق المباشر ما رد أبداً وطريقنا يرد = المسرّع يفيد أكيد
  if (!direct?.samples) return { kind: 'helps', direct: 0, via, gain: 0, viaJitter, viaLoss };
  const gain = Math.round(direct.median - via);
  // الفقد يفرق أكثر من البنق في الألعاب
  // بس لو البنق مو أبطأ بشكل واضح — تقرير ٢٧ نوفمبر: الدمام «يستفيد» ٥١٪ ومباشر 113 ← عبرنا 203 (طريق سيرفرنا مكسور)
  const lossBetter = direct.lossPct - viaLoss >= 10 && gain > -GAIN_MIN;
  const kind: AccelKind = gain >= GAIN_MIN || lossBetter ? 'helps' : gain >= 4 ? 'small' : 'no';
  return { kind, direct: direct.median, via, gain, viaJitter, viaLoss };
}

/** إعدادات المسرّع من الرسيفر — نتأكد من شكلها قبل نستخدمها */
export interface AccelServer { id: string; name: string; url: string }

export function parseAccelConfig(j: any): AccelServer[] {
  const list = Array.isArray(j?.servers) ? j.servers : [];
  return list
    .filter((x: any) => x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.url === 'string' && /^https:\/\/[^\s/]+$/.test(x.url.replace(/\/+$/, '')))
    .map((x: any) => ({ id: x.id.slice(0, 20), name: x.name.slice(0, 40), url: x.url.replace(/\/+$/, '') }));
}

/**
 * «المسرّع للي يستفيد بس» (٦ ديسمبر — تقرير المسرّع: ١١٪ بس يستفيدون، والعضو العادي أبطأ ١٩ms):
 * نحفظ آخر فحوص العضو لكل منطقة ونحكم من أكثر من فحص — فحص واحد ممكن يطلع بوقت زحمة/صحوة الجوال.
 *  • helps  = آخر فحصين أو أكثر من ٣ يقولون يفيد (أو فحص واحد يفيد بفرق ٢٠ms فأكثر / طريقه المباشر ما يوصل)
 *  • no     = أغلب الفحوص «ما يفيد/فرق بسيط» ← البطاقة تصغر لسطر وما نزعجه
 *  • unsure = مختلطة ← نطلب فحص بوقت ثاني (الليل وقت الزحمة)
 *  • none   = ما فحص للحين / آخر فحص أقدم من ٣٠ يوم
 */
export interface AccelRecord { at: number; kind: AccelKind; gain: number; direct: number; via: number }
export type AccelStanding = { state: 'helps' | 'no' | 'unsure' | 'none'; gain?: number; ageDays?: number; checks: number };

export const ACCEL_KEEP_DAYS = 30;
export const ACCEL_KEEP_N = 5;

export function addAccelRecord(list: AccelRecord[], rec: AccelRecord, now = Date.now()): AccelRecord[] {
  if (rec.kind === 'fail') return pruneAccel(list, now);
  return pruneAccel([...list, rec], now);
}
export function pruneAccel(list: AccelRecord[], now = Date.now()): AccelRecord[] {
  return list.filter(r => r && now - r.at < ACCEL_KEEP_DAYS * 86400_000 && r.kind !== 'fail')
    .sort((a, b) => a.at - b.at).slice(-ACCEL_KEEP_N);
}

export function accelStanding(list: AccelRecord[], now = Date.now()): AccelStanding {
  const recs = pruneAccel(list, now);
  if (!recs.length) return { state: 'none', checks: 0 };
  const last3 = recs.slice(-3);
  const ageDays = Math.floor((now - recs[recs.length - 1].at) / 86400_000);
  const helps = last3.filter(r => r.kind === 'helps');
  const gains = helps.map(r => r.gain).filter(g => g > 0).sort((a, b) => a - b);
  const gain = gains.length ? gains[Math.floor(gains.length / 2)] : undefined;
  const base = { ageDays, checks: recs.length };
  if (last3.length === 1) {
    const r = last3[0];
    if (r.kind === 'helps' && (r.gain >= 20 || r.direct === 0)) return { state: 'helps', gain, ...base };
    if (r.kind === 'helps') return { state: 'unsure', gain, ...base };
    return { state: 'no', ...base };
  }
  if (helps.length * 2 > last3.length) return { state: 'helps', gain, ...base };
  if (helps.length === 0) return { state: 'no', ...base };
  return { state: 'unsure', gain, ...base };
}
