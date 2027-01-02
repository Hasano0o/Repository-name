/**
 * «مقاطع وبيت» في «ولّف على كيفك» (حسن ٢ يناير ٢٠٢٧) — منطق صافي (tests/homeTune.test.ts).
 * يقيس الثبات مو السرعة: القطعات، الفقد والتذبذب، وتأرجح الإشارة. ترددات بس — ما يقفل خلايا أبداً.
 */
import type { BandTestResult } from './bandTest';
import type { LatencyResult } from './latency';

/**
 * false = يطلع على جوال المطوّر بس (نفس مفتاح utils/devLab: ضغطة طويلة على «عن التطبيق») لراوترات HOME_DRIVERS.
 * بعد نجاح التجربة على MU5001 وهواوي ← true وينفتح للكل.
 */
export const HOME_FOR_ALL = false;
const HOME_DRIVERS = ['zte', 'huawei-lte'];
export const homeReady = (driverId: string | undefined, dev: boolean, all = HOME_FOR_ALL) =>
  all || (dev && !!driverId && HOME_DRIVERS.includes(driverId));

/** مدة قياس الإشارة لكل تردد — ٦ ثواني (الفحص السريع) ما تكشف التأرجح */
export const HOME_MS = 20_000;
/** أقل فرق يستاهل نغيّر إعداد العضو عشانه */
const GAIN = 0.05;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const swing = (min?: number, max?: number, bad = 15) => (min === undefined || max === undefined ? 0.5 : clamp01(1 - (max - min) / bad));

/** درجة الثبات (0..1): ٣٥% فقد وتذبذب · ٢٥% اتصال بدون قطع · ٢٠% إشارة ما تتأرجح · ٢٠% قوة ونقاء */
export function homeScore(r: BandTestResult, lat: LatencyResult | undefined = r.latency): number {
  if (r.status !== 'done') return 0;
  const net = !lat ? 0.5 : !lat.samples ? 0 : clamp01(1 - lat.jitter / 60) * 0.5 + clamp01(1 - lat.lossPct / 10) * 0.5;
  const steady = (swing(r.rsrpMin, r.rsrpMax) + swing(r.sinrMin, r.sinrMax)) / 2;
  const level = ((r.rsrpAvg === undefined ? 0.3 : clamp01((r.rsrpAvg + 120) / 45)) + (r.sinrAvg === undefined ? 0.3 : clamp01((r.sinrAvg + 5) / 30))) / 2;
  const penalty = Math.min(0.4, r.disconnectCount * 0.08 + r.pciChanges * 0.06);
  return clamp01(net * 0.35 + (r.onlinePct / 100) * 0.25 + steady * 0.2 + level * 0.2 - penalty);
}

/** نثبّت الجديد بس لو أثبت من إعداد العضو بفرق واضح (ما قدرنا نقيس إعداده = القفل الآمن يحكم) */
export const worthSwitch = (best: number, now: number | undefined) => now === undefined || best - now >= GAIN;
