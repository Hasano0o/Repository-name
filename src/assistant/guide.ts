/**
 * «مساعد Bandly» — دليل المشاكل (منطق صافي بدون react-native):
 *   العضو يقول مشكلته ← نشخّص من قراءة حقيقية ← خطوات مرتّبة، وحدة وحدة، وكل خطوة نقيس قبلها وبعدها.
 * • ما فيه أوامر جديدة للراوتر: التردد/البرج/القناة تمر على «الضبط الشامل» (يحفظ إعدادك ويرجّعه)،
 *   والباقي خطوات يسويها العضو بنفسه (المكان، الشريحة، التهوية).
 * • ما نوعد بشي ما نسويه: جملة «أرجّعها بنفسي» ما تطلع إلا في الخطوات اللي فيها رجوع تلقائي فعلاً.
 */
import { normalize, matchIntent, ActionId } from './core';
import type { PilotPlan, PlanKey, PlanLevel } from './pilotPlan';

export type ProblemId = 'weak' | 'slow' | 'drops' | 'lag' | 'wifi' | 'no5g' | 'hot' | 'dead';

export const PROBLEMS: Record<ProblemId, { label: string; sub: string }> = {
  weak: { label: 'الشبكة ضعيفة', sub: 'أقوّيها معك' },
  slow: { label: 'النت بطيء', sub: 'نلقى السبب' },
  drops: { label: 'النت يقطع', sub: 'نثبّت الاتصال' },
  lag: { label: 'لاق بالألعاب', sub: 'بنق أقل' },
  wifi: { label: 'الواي فاي ضعيف', sub: 'بعيد عن الراوتر' },
  no5g: { label: 'ما يجيني 5G', sub: 'نعرف ليش' },
  hot: { label: 'الراوتر حار', sub: 'نبرّده' },
  dead: { label: 'النت مقطوع', sub: 'نرجّعه' },
};
export const PROBLEM_LIST: ProblemId[] = ['weak', 'slow', 'drops', 'lag', 'wifi', 'dead'];

const PROBLEM_WORDS: [ProblemId, string[]][] = [
  ['wifi', ['الواي فاي ضعيف', 'واي فاي ضعيف', 'الواي فاي ما يوصل', 'ما يوصل للغرفه', 'الواي فاي يقطع', 'الواي فاي بطيء', 'الوايفاي ضعيف', 'الواي فاي سيء', 'wifi ضعيف', 'weak wifi']],
  ['dead', ['النت مقطوع', 'النت مقطوعه', 'ما فيه نت', 'مافيه نت', 'مافي نت', 'ما في نت', 'النت طافي', 'النت طايح', 'النت فاصل', 'بدون خدمه', 'ما فيه خدمه', 'مافيه خدمه', 'ما عندي نت', 'النت ما يشتغل', 'النت مو شغال', 'النت انقطع', 'الاشاره انقطعت', 'انقطعت الاشاره', 'راحت الاشاره', 'رجع الاشاره', 'no internet', 'no service']],
  ['no5g', ['ما يجيني 5g', 'ما فيه 5g', 'مافيه 5g', 'مافي 5g', 'ما يطلع 5g', 'ما يلقط 5g', 'ال5g ما', '5g ما يشتغل', 'ما يشبك 5g', 'no 5g']],
  ['lag', ['لاق', 'لاك', 'lag', 'البنق عالي', 'بنق عالي', 'بنقي عالي', 'البنق مرتفع', 'البنق يرتفع', 'تقطيع باللعب', 'يعلق باللعب', 'ارتفاع البنق', 'high ping']],
  ['drops', ['يقطع', 'تقطع', 'يفصل', 'يقطع علي', 'النت يقطع', 'النت يفصل', 'تقطيع', 'ينقطع', 'يطيح', 'مو ثابت', 'مب ثابت', 'غير ثابت', 'disconnect']],
  ['weak', ['الشبكه ضعيفه', 'شبكه ضعيفه', 'الشبكه ضعيف', 'الاشاره ضعيفه', 'اشاره ضعيفه', 'اشارتي ضعيفه', 'النت ضعيف', 'ضعيف', 'ضعيفه', 'ضعف', 'قو الاشاره', 'قوي الاشاره', 'weak signal']],
  ['slow', ['النت بطيء', 'بطيء', 'بطي', 'بطيءه', 'ثقيل', 'السرعه ضعيفه', 'السرعه بطيءه', 'سرعتي ضعيفه', 'السرعه نازله', 'يحمل ببطء', 'سرعني', 'slow']],
  ['hot', ['الراوتر حار', 'الراوتر سخن', 'يسخن', 'حار مره', 'الراوتر يحتر']],
];
const PW = PROBLEM_WORDS.map(([id, ws]) => [id, ws.map(normalize)] as const);

const hasWord = (t: string, w: string) => {
  const e = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:\\s|\\s(?:و|ب|ف|ل|ال|وال|بال))${e}`).test(t);
};

export function matchProblem(text: string): { id: ProblemId; score: number } | null {
  const t = ` ${normalize(text)} `;
  let best: { id: ProblemId; score: number } | null = null;
  for (const [id, ws] of PW) for (const w of ws) {
    if (w && hasWord(t, w) && (!best || w.length > best.score)) best = { id, score: w.length };
  }
  return best;
}

// ═══ أسئلة وأجوبة ═══
export interface Faq { id: string; words: string[]; a: string; problem?: ProblemId; chips?: ActionId[] }
export const FAQ: Faq[] = [
  { id: 'fear', words: ['اخاف', 'خايف', 'يخرب الراوتر', 'هل يضر', 'يضر الراوتر', 'امان', 'مضمون', 'لو انقطع', 'لو انقطعت'],
    a: 'لا تخاف. قبل أي تجربة تردد أو برج أحفظ إعدادك، ولو طاحت الإشارة أو صار أسوأ أرجّعه بنفسي وأتأكد إنه رجع. ولو طلعت من التطبيق في النص، افتحه وهو يكمّل الإرجاع.' },
  { id: 'night', words: ['بالليل', 'وقت الذروه', 'العصر بطيء', 'المغرب بطيء', 'الليل', 'الزحمه'],
    a: 'بالليل البرج يصير مزحوم، والسرعة تتقسّم على الكل حتى لو إشارتك قوية. اللي يفيد: برج أو تردد أقل زحمة — نجرّبها ونقيس في نفس وقت المشكلة.', problem: 'slow' },
  { id: 'place', words: ['وين احط الراوتر', 'مكان الراوتر', 'افضل مكان', 'وين اخلي الراوتر'],
    a: 'جنب شباك جهة البرج، مرتفع عن الأرض، وبعيد عن الحديد والمرايا والتلفزيون. فرق متر واحد أحياناً يغيّر كل شي — حرّكه وأنا أقيس لك.', problem: 'weak' },
  { id: 'rsrp', words: ['وش يعني rsrp', 'rsrp يعني', 'وش rsrp', 'وش هو rsrp', 'يعني القوه'],
    a: 'RSRP هي قوة إشارة البرج. ‎-80 وأعلى ممتاز، ‎-95 جيد، ‎-105 ضعيف، وتحت ‎-115 صعب. كل ما قرب الرقم من الصفر كان أقوى.' },
  { id: 'sinr', words: ['وش يعني sinr', 'sinr يعني', 'وش sinr', 'وش هو sinr', 'يعني الصفاء', 'يعني النقاء'],
    a: 'SINR هو صفاء الإشارة من التشويش، وهو أهم من القوة للسرعة. فوق 20 ممتاز، 10 جيد، تحت 5 مشوّش، والسالب يعني تداخل قوي.' },
  { id: 'lock', words: ['وش يعني تثبيت', 'تثبيت البرج يعني', 'وش فايده التثبيت', 'وش يسوي التثبيت', 'هل التثبيت'],
    a: 'التثبيت يخلّي الراوتر يمسك برج أو تردد معيّن بدل ما يتنقّل لحاله. يفيد لما برجك مزحوم أو الراوتر يختار الأضعف، وتقدر تفكّه بأي وقت من «رجّع الإشارة».', chips: ['best_tower', 'best_band'] },
  { id: 'speedping', words: ['الفرق بين السرعه والبنق', 'السرعه والبنق', 'وش يعني البنق', 'وش البنق يعني'],
    a: 'السرعة كم تحمّل بالثانية، والبنق كم ياخذ الرد يرجع لك. التحميل والمشاهدة يحتاجون سرعة، والألعاب تحتاج بنق منخفض وثابت.', chips: ['ping_now', 'open_speed'] },
  { id: 'g5', words: ['الفرق بين 4g و5g', '4g و5g', 'افضل 4g ولا 5g', '5g ولا 4g', '4g او 5g'],
    a: '5G أسرع إذا كان قوي وصافي. لو 5G عندك ضعيف، 4G المدموج ممكن يكون أثبت وأحسن للألعاب. نقيس الاثنين ونشوف.', problem: 'no5g' },
  { id: 'dns', words: ['dns', 'دي ان اس'],
    a: 'تغيير DNS ممكن يسرّع فتح المواقع شوي، بس ما يزيد سرعة التحميل ولا ينزّل بنق اللعبة نفسها.' },
];
const FQ = FAQ.map(f => ({ f, ws: f.words.map(normalize) }));
export function matchFaq(text: string): { faq: Faq; score: number } | null {
  const t = ` ${normalize(text)} `;
  let best: { faq: Faq; score: number } | null = null;
  for (const { f, ws } of FQ) for (const w of ws) if (hasWord(t, w) && (!best || w.length > best.score)) best = { faq: f, score: w.length };
  return best;
}

export type Heard = { kind: 'problem'; id: ProblemId } | { kind: 'faq'; faq: Faq } | { kind: 'action'; id: ActionId } | null;
/** سؤال ← جواب · شكوى ← خطوات · أمر صريح («أفضل برج») ← ينفّذ */
export function understand(text: string): Heard {
  const p = matchProblem(text), q = matchFaq(text), a = matchIntent(text);
  const asks = /(^|\s)(وش يعني|ليش|هل|وش الفرق|الفرق|وين|كيف|اخاف|خايف|لو)(\s|$)/.test(normalize(text));
  if (q && (asks || q.score >= Math.max(p?.score ?? 0, a?.score ?? 0))) return { kind: 'faq', faq: q.faq };
  // أمر صريح أطول بوضوح من الشكوى («أعد تشغيل الراوتر لأنه يقطع»)
  if (p && !(a && a.score > p.score + 5)) return { kind: 'problem', id: p.id };
  if (a) return { kind: 'action', id: a.action };
  return null;
}

// ═══ الخطوات ═══
export type StepKind = 'do' | PlanKey | 'reboot' | 'free' | 'open';
export type GuideStatus = 'wait' | 'now' | 'run' | 'better' | 'same' | 'done' | 'skip' | 'fail';
export interface GuideStep {
  id: string; kind: StepKind; title: string;
  why: string;
  /** خطوات يدوية صغيرة */
  how?: string[];
  /** كم ينقطع النت */
  cut?: string;
  /** التطمين — بس لو صحيح لهالخطوة */
  calm?: string;
  btn: string;
  route?: string;
  /** خطوة واي فاي: نقارن رد الراوتر والبنق — إشارة البرج ما لها دخل */
  wifi?: boolean;
}
export interface Reading {
  rsrp?: number; sinr?: number; nrRsrp?: number; nrSinr?: number; ping?: number; jitter?: number; game?: number;
  /** أسرع رد من الراوتر لجوالك (ms) */
  lan?: number;
}
export interface GuideCtx {
  level: PlanLevel;
  m: Reading;
  wifi?: { lossPct: number; min: number; samples: number } | null;
  tempC?: number;
  nrAvailable?: boolean;
  plan: PilotPlan | null;
  can: { reboot: boolean; free: boolean; bands: boolean; /** يرجّع نفس الإعداد بالضبط (restoreLockState) */ restore: boolean };
}
export interface Guide { problem: ProblemId; say: string[]; steps: GuideStep[]; notes: string[] }

const CALM_LOCK = 'إعدادك أحفظه قبل ما نبدأ. لو طاحت الإشارة أو صار أسوأ، أرجّعه بنفسي وأنت مرتاح.';
/** راوتر ما يكتب نفس الإعداد السابق: الرجوع = فك التثبيت، فما نقول «أرجّع إعدادك» */
const CALM_FREED = 'لو طاحت الإشارة، أفك التثبيت بنفسي والراوتر يلقط أقوى برج لحاله.';
const CALM_WIFI = 'قناتك الأصلية محفوظة. لو الجديدة ما كانت أنظف، أرجّعها بنفسي.';
const CALM_DO = 'ما نغيّر شي في الراوتر. أنت تسوي وأنا أقيس قبل وبعد.';
const CALM_REBOOT = 'إعداداتك ما تتغيّر، والراوتر يرجع يشتغل لحاله.';
const CALM_FREE = 'اسم الواي فاي وكلمته ما يتغيّرون، والراوتر يلقط أقوى برج لحاله.';

const n0 = (v: number) => `\u200E${Math.round(v)}`;
const wifiBad = (w: GuideCtx['wifi']) => !!w && w.samples > 0 && (w.lossPct >= 20 || w.min > 60);

const place = (): GuideStep => ({
  id: 'place', kind: 'do', title: 'غيّر مكان الراوتر',
  why: 'مكان الراوتر هو أكبر فرق لما الإشارة ضعيفة، ومجاني.',
  how: ['قرّبه من شباك، وارفعه عن الأرض', 'بعّده عن الحديد والتلفزيون والمرايا', 'انتظر نص دقيقة بعد ما تحطه'],
  calm: CALM_DO, btn: 'حطّيته، قِس الحين',
});
const near = (): GuideStep => ({
  id: 'near', kind: 'do', title: 'قرّب من الراوتر وجرّب',
  why: 'نعرف هل المشكلة من الواي فاي أو من الشبكة نفسها.',
  how: ['قف جنب الراوتر بمترين', 'لو عندك شبكتين، اختر اللي فيها 5GHz'],
  calm: CALM_DO, btn: 'أنا جنبه، قِس الحين', wifi: true,
});
const cool = (): GuideStep => ({
  id: 'cool', kind: 'do', title: 'برّد الراوتر',
  why: 'الحرارة العالية تخلّي الراوتر يبطّئ نفسه ويقطع.',
  how: ['بعّده عن الشمس والأجهزة الحارة', 'خلّ حوله فراغ من كل الجهات', 'انتظر ٥ دقايق'],
  calm: CALM_DO, btn: 'سوّيتها، قِس الحين',
});
const sim = (): GuideStep => ({
  id: 'sim', kind: 'do', title: 'تأكد من الشريحة والباقة',
  why: 'لو الباقة خلصت أو الشريحة تحركت، ما يفيد أي إعداد.',
  how: ['شف رصيد الباقة من تطبيق شركتك', 'طفّ الراوتر، طلّع الشريحة ورجّعها، وشغّله'],
  btn: 'سوّيتها، شيك الحين',
});
const reboot = (): GuideStep => ({
  id: 'reboot', kind: 'reboot', title: 'أعد تشغيل الراوتر',
  why: 'يصفّي التعليق ويخلّي الراوتر يسجّل بالشبكة من جديد.',
  cut: 'النت ينقطع دقيقتين تقريباً', calm: CALM_REBOOT, btn: 'أعد التشغيل',
});
const free = (): GuideStep => ({
  id: 'free', kind: 'free', title: 'رجّع الإشارة',
  why: 'أفك تثبيت الأبراج والترددات، لأن التثبيت على برج طافي يقطع النت.',
  cut: 'ياخذ من دقيقة إلى ٤ دقايق، وممكن الراوتر يعيد التشغيل', calm: CALM_FREE, btn: 'رجّعها',
});
const open = (id: string, title: string, why: string, route: string, btn: string): GuideStep => ({ id, kind: 'open', title, why, route, btn });

const PILOT: Record<PlanKey, { title: string; btn: string; calm: string }> = {
  tower: { title: 'أجرّب الأبراج حولك', btn: 'ابدأ', calm: CALM_LOCK },
  band: { title: 'أجرّب الترددات وأختار الأفضل', btn: 'ابدأ', calm: CALM_LOCK },
  wifi: { title: 'أنظّف قناة الواي فاي', btn: 'ابدأ', calm: CALM_WIFI },
};

/** تشخيص بسيط + خطوات مرتّبة (الأسهل والأقل انقطاعاً أول) */
export function buildGuide(problem: ProblemId, c: GuideCtx): Guide {
  const { m, level, plan } = c;
  const notes: string[] = [];
  const steps: GuideStep[] = [];
  const say: string[] = [];
  const bad = wifiBad(c.wifi);
  const main = m.rsrp ?? m.nrRsrp, clean = m.rsrp !== undefined ? m.sinr : m.nrSinr;

  /** تردد/برج/قناة من خطة «الضبط الشامل» — اللي ما ننصح فيها نقول ليش بدل ما نجرّبها عالفاضي */
  const pilot = (k: PlanKey) => {
    const it = plan?.items.find(i => i.key === k);
    if (!it) return;
    if (!it.on) { notes.push(it.why); return; }
    steps.push({ id: k, kind: k, title: PILOT[k].title, why: it.why, cut: it.cut, calm: k !== 'wifi' && !c.can.restore ? CALM_FREED : PILOT[k].calm, btn: PILOT[k].btn });
  };
  const hot = c.tempC !== undefined && c.tempC >= 70;
  const nums = main === undefined ? '' : clean === undefined ? `القوة ${n0(main)}` : `القوة ${n0(main)} والصفاء ${n0(clean)}`;

  if (hot && problem !== 'hot') { say.push(`راوترك حار (${n0(c.tempC!)}°)، وهذا لحاله يبطّئ النت ويقطعه.`); steps.push(cool()); }

  switch (problem) {
    case 'weak':
      if (level === 'good') {
        say.push(`إشارة البرج عندك قوية (${nums}). يعني الضعف غالباً من الواي فاي بين جوالك والراوتر، مو من الشبكة.`);
        steps.push(near()); pilot('wifi'); pilot('tower');
      } else {
        say.push(level === 'weak' ? `فعلاً إشارتك ضعيفة (${nums}). نقوّيها خطوة خطوة.` : `إشارتك متوسطة (${nums})، وفيه مجال نحسّنها.`);
        if ((clean ?? 99) < 5) say.push('وفيه تشويش على الإشارة، فتغيير البرج أو التردد ممكن يفرق.');
        steps.push(place()); pilot('tower'); pilot('band');
      }
      break;
    case 'slow':
      if (bad) say.push('الراوتر يتأخر يرد على جوالك، فالبطء غالباً من الواي فاي.');
      else if (level === 'good') say.push(`الإشارة قوية (${nums})، فالبطء غالباً من زحمة البرج أو جهاز ياكل النت.`);
      else say.push(level === 'weak' ? `الإشارة ضعيفة (${nums})، وهي أقرب سبب للبطء.` : `الإشارة متوسطة (${nums})، وهي أقرب سبب للبطء.`);
      if (bad) { steps.push(near()); pilot('wifi'); }
      steps.push(open('devices', 'شف مين ياكل النت', 'جهاز واحد يحمّل ممكن ياخذ السرعة كلها.', 'device', 'افتح الأجهزة'));
      if (level !== 'good') steps.push(place());
      pilot('band'); pilot('tower'); if (!bad) pilot('wifi');
      break;
    case 'drops':
      say.push(level === 'weak' ? `إشارتك ضعيفة (${nums})، والضعيفة تطيح وترجع.` : level === 'good' ? `الإشارة الحين قوية (${nums}). نشوف وش يخليها تطيح.` : `الإشارة الحين متوسطة (${nums}). نشوف وش يخليها تطيح.`);
      if (bad) say.push('ولاحظت إن الواي فاي نفسه يضيّع ردود، فممكن يكون هو السبب.');
      if (bad) { steps.push(near()); pilot('wifi'); }
      if (level === 'weak') steps.push(place());
      if (c.can.reboot) steps.push(reboot());
      pilot('tower'); if (!bad) pilot('wifi');
      break;
    case 'lag':
      if (m.ping !== undefined) say.push(m.jitter !== undefined ? `بنقك الحين ${n0(m.ping)}ms والتذبذب ${n0(m.jitter)}ms.` : `بنقك الحين ${n0(m.ping)}ms.`,
        m.ping < 60 && (m.jitter ?? 0) < 12 ? 'الرقم زين الحين، فاللاق ممكن من الواي فاي أو وقت الزحمة.' : 'ننزّله خطوة خطوة.');
      else say.push('ما قدرت أقيس البنق الحين، نبدأ من الأسهل.');
      steps.push({ ...near(), id: 'cable', title: 'قرّب من الراوتر أو استخدم كيبل', why: 'الواي فاي البعيد أكثر سبب للتذبذب وقت اللعب.' });
      pilot('wifi'); pilot('tower');
      steps.push(open('ping', 'اختر أقل بنق للعبتك', 'يقيس على سيرفر لعبتك نفسها ويرجّع إعدادك لو ما تحسّن.', 'ping', 'افتح مُحسّن الألعاب'));
      break;
    case 'wifi':
      say.push(bad ? 'صح، الراوتر يتأخر يرد على جوالك. المشكلة من الواي فاي مو من الشبكة.' : 'الواي فاي من مكانك الحين زين. جرّب الخطوات وأنت في المكان اللي يضعف فيه.');
      steps.push({ ...place(), title: 'حط الراوتر بوسط البيت', wifi: true, why: 'الجدران والمسافة تضعف الواي فاي أكثر من أي شي.', how: ['مكان مرتفع ومفتوح، مو داخل دولاب', 'انتظر نص دقيقة بعد ما تحطه'] });
      steps.push(near()); pilot('wifi');
      if (c.can.reboot) steps.push(reboot());
      break;
    case 'no5g':
      if (m.nrRsrp !== undefined) say.push(`5G شغّال عندك الحين (القوة ${n0(m.nrRsrp)}). بعض الراوترات تطفيه وقت الراحة وترجّعه مع التحميل.`);
      else if (c.nrAvailable) say.push('برجك فيه 5G بس مو نشط الحين. غالباً يشتغل أول ما تحمّل شي كبير، أو باقتك ما تدعمه.');
      else say.push('الراوتر ما يشوف 5G من مكانه الحين. إما التغطية بعيدة أو المكان يحجبها.');
      steps.push(open('speed', 'شغّل اختبار السرعة', 'التحميل يصحّي 5G لو كان نايم.', 'speed', 'افتح الاختبار'));
      if (m.nrRsrp === undefined) {
        steps.push(place(), { ...sim(), id: 'sim5g', title: 'تأكد إن باقتك تدعم 5G', why: 'بعض الباقات والشرايح القديمة 4G بس.', how: ['شف تفاصيل باقتك من تطبيق شركتك'], btn: 'تأكدت، شيك الحين' });
        if (c.can.bands) steps.push(open('bands', 'افحص ترددات 5G', 'نتأكد إن ترددات 5G مو مقفولة في الراوتر.', 'bands', 'افتح الترددات'));
      }
      break;
    case 'hot':
      if (c.tempC === undefined) say.push('راوترك ما يعطيني قراءة الحرارة. حط يدك عليه: لو ما تتحمّلها، فهو حار.');
      else say.push(hot ? `فعلاً حار: ${n0(c.tempC)}°. نبرّده قبل أي شي ثاني.` : `الحرارة ${n0(c.tempC)}°، وهذا طبيعي. الخطوة هذي وقاية.`);
      steps.push(cool()); if (c.can.reboot && hot) steps.push(reboot());
      break;
    case 'dead':
      say.push('وصلت للراوتر، بس هو مو ماسك شبكة. لا تشيل هم، نرجّعها بالترتيب.');
      if (c.can.free) steps.push(free());
      if (c.can.reboot) steps.push(reboot());
      steps.push(sim());
      break;
  }
  return { problem, say, steps, notes: [...new Set(notes)] };
}

// ═══ قبل وبعد ═══
export interface Row { label: string; unit: string; b: number; a: number; v: 'better' | 'worse' | 'same' }
const ROWS: { k: keyof Reading; label: string; unit: string; min: number; low?: boolean }[] = [
  { k: 'rsrp', label: 'قوة 4G', unit: 'dBm', min: 3 },
  { k: 'sinr', label: 'صفاء 4G', unit: 'dB', min: 3 },
  { k: 'nrRsrp', label: 'قوة 5G', unit: 'dBm', min: 3 },
  { k: 'lan', label: 'رد الراوتر', unit: 'ms', min: 8, low: true },
  { k: 'ping', label: 'البنق', unit: 'ms', min: 8, low: true },
  { k: 'jitter', label: 'التذبذب', unit: 'ms', min: 5, low: true },
];
/** فرق صغير = تذبذب عادي، ما نسميه تحسّن */
export function compare(b: Reading | undefined, a: Reading | undefined, wifi = false): { verdict: 'better' | 'same' | 'worse'; rows: Row[] } {
  const rows: Row[] = [];
  for (const r of ROWS) {
    if (wifi !== (r.k === 'lan') && !(r.k === 'ping' || r.k === 'jitter')) continue;
    const x = b?.[r.k], y = a?.[r.k];
    if (x === undefined || y === undefined) continue;
    const th = r.low ? Math.max(r.min, x * 0.15) : r.min, d = r.low ? x - y : y - x;
    rows.push({ label: r.label, unit: r.unit, b: x, a: y, v: Math.abs(d) < th ? 'same' : d > 0 ? 'better' : 'worse' });
  }
  const up = rows.filter(r => r.v === 'better').length, down = rows.filter(r => r.v === 'worse').length;
  return { verdict: up > down ? 'better' : down > up ? 'worse' : 'same', rows };
}

/** نص الخطوة اليدوية بعد القياس */
export function doResult(v: 'better' | 'same' | 'worse', stepId: string, last = false): string {
  if (v === 'better' && (stepId === 'near' || stepId === 'cable')) return 'تحسّن وأنت قريب ✓ يعني السبب من الواي فاي والمسافة، مو من الشبكة.';
  if (v === 'better') return 'تحسّن ✓ خلّه على كذا.';
  if (v === 'worse') return stepId === 'place' ? 'الأرقام نزلت. رجّعه مكانه الأول، كان أفضل.' : 'الأرقام نزلت شوي. ممكن زحمة لحظية، نكمّل.';
  return last ? 'ما فرقت كثير.' : 'ما فرقت كثير. عادي، نروح للي بعدها.';
}
