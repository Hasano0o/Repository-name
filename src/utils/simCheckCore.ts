/** «فحص شريحتي» (حسن ٢ يناير ٢٠٢٧) — الحكم بكلام بسيط. منطق صافي (tests/simCheck.test.ts) */
import { gameScore, scoreLight, type LatencyResult } from './latency';
import { connLevel } from './signalCore';

export type Grade = 'good' | 'mid' | 'bad' | 'none';
export interface SimSignal { rsrp?: number; sinr?: number; nrRsrp?: number; nrSinr?: number; nrBand?: string; band?: string; network?: string; nrActiveFromStatus?: boolean; nrAvailable?: number }
export interface SimInput { /** الآيفون ما يعطي إشارة ← undefined */ sig?: SimSignal | null; lat?: LatencyResult | null; /** ميقابت */ down?: number | null }
export interface SimVerdict { net: Grade; game: Grade; video: Grade; tip: string }

export const GRADE_WORD: Record<Grade, string> = { good: 'ممتاز', mid: 'متوسط', bad: 'ضعيف', none: 'ما انقاس' };
/** الشبكة والمقاطع مؤنث */
export const GRADE_WORD_F: Record<Grade, string> = { good: 'ممتازة', mid: 'متوسطة', bad: 'ضعيفة', none: 'ما انقاست' };

export const gameGrade = (lat?: LatencyResult | null): Grade => (!lat ? 'none' : ({ green: 'good', yellow: 'mid', red: 'bad' } as const)[scoreLight(gameScore(lat))]);
const byDown = (d: number | null | undefined, hi: number, lo: number): Grade => (d == null ? 'none' : d >= hi ? 'good' : d >= lo ? 'mid' : 'bad');
const signalGrade = (s?: SimSignal | null): Grade => ({ excellent: 'good', good: 'good', fair: 'mid', poor: 'bad', unknown: 'none' } as const)[connLevel(s)];

/** 5G بصراحة: بعض الجوالات تقول إنه شغال وما تعطي قوته */
export function fiveLine(s?: SimSignal | null): string | undefined {
  if (!s) return undefined;
  if (s.nrRsrp !== undefined) return 'شغال';
  if (s.nrActiveFromStatus) return 'شغال، وجوالك ما يعطي قوته';
  if (s.nrAvailable) return 'متاح حولك وجوالك على 4G';
  return 'مو شغال الحين';
}

export function judgeSim({ sig, lat, down }: SimInput): SimVerdict {
  const dead = !!lat && !lat.samples && !down;
  const s = signalGrade(sig), game = gameGrade(lat), slow = down != null && down < 8;
  let video = byDown(down, 25, 8);
  if (video === 'good' && lat && lat.lossPct >= 5) video = 'mid';
  let net: Grade = s === 'none' ? byDown(down, 20, 5) : s;
  // إشارة زينة ونت بطيء = الشبكة مو ممتازة عند العضو
  if (net === 'good' && slow) net = 'mid';
  if (dead) return { net: 'bad', game: 'bad', video: 'bad', tip: 'ما فيه نت على شريحتك الحين. تأكد إن بيانات الجوال شغالة وباقتك ما خلصت.' };
  const tip = s === 'bad' ? 'إشارتك ضعيفة هنا. قرّب من الشباك أو غيّر مكانك وافحص مرة ثانية.'
    : slow ? (s === 'none' ? 'النت بطيء الحين. غيّر مكانك وافحص، ولو بقى كذا جرّب بوقت ثاني.' : 'إشارتك معقولة بس النت بطيء. ممكن البرج زحمة أو الشركة خففت سرعتك، جرّب بوقت ثاني.')
    : game === 'bad' || game === 'mid' ? 'البنق مو ثابت. قبل القيم غيّر مكانك أو اختر سيرفر أقرب.'
    : sig && !sig.nrActiveFromStatus && sig.nrRsrp === undefined && sig.nrAvailable ? '5G متاح حولك وجوالك على 4G. تأكد إن 5G مفعّل من إعدادات الشبكة.'
    : 'كل شي تمام. العب وشاهد براحتك.';
  return { net, game, video, tip };
}

/** «جاهز للعب؟» — جواب واحد واضح */
export function readyLine(lat?: LatencyResult | null): { title: string; text: string; grade: Grade } {
  const grade = gameGrade(lat);
  if (grade === 'none') return { grade, title: 'جاهز للعب؟', text: 'فحص سريع قبل القيم: البنق والتذبذب والفقد.' };
  if (grade === 'good') return { grade, title: 'إيه، ابدأ القيم', text: 'البنق ثابت وما فيه فقد يذكر.' };
  if (grade === 'mid') return { grade, title: 'تقدر، بس ممكن تلقّ شوي', text: 'فيه تذبذب. غيّر مكانك وافحص قبل تبدأ.' };
  return { grade, title: 'لا تبدأ الحين', text: 'بتحس باللاق. غيّر مكانك أو انتظر شوي وافحص مرة ثانية.' };
}
