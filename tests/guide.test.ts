import { test } from 'node:test';
import assert from 'node:assert/strict';
import { understand, buildGuide, compare, PROBLEMS, ProblemId, GuideCtx } from '../src/assistant/guide';

const h = (s: string) => { const r = understand(s); return !r ? null : r.kind === 'faq' ? `faq:${r.faq.id}` : `${r.kind}:${r.id}`; };

test('المساعد يفهم الشكوى والسؤال والأمر', () => {
  const cases: [string, string][] = [
    ['الشبكة ضعيفة', 'problem:weak'], ['النت ضعيف عندي', 'problem:weak'], ['النت بطيء', 'problem:slow'], ['النت يقطع علي', 'problem:drops'],
    ['عندي لاق في ببجي', 'problem:lag'], ['الواي فاي ضعيف بالغرفة', 'problem:wifi'], ['مافيه نت', 'problem:dead'], ['انقطعت الإشارة', 'problem:dead'],
    ['ما يجيني 5G', 'problem:no5g'], ['الراوتر حار', 'problem:hot'],
    ['أخاف ينقطع النت', 'faq:fear'], ['وش يعني SINR', 'faq:sinr'], ['ليش النت بطيء بالليل', 'faq:night'], ['وين أحط الراوتر', 'faq:place'],
    ['أفضل برج', 'action:best_tower'], ['أعد تشغيل الراوتر لأنه يقطع', 'action:reboot'], ['كم البنق عندي', 'action:ping_now'], ['اضبط لي كل شي', 'action:autopilot'],
  ];
  for (const [s, want] of cases) assert.equal(h(s), want, s);
  assert.equal(h('قطة'), null);
});

const item = (key: 'band' | 'tower' | 'wifi', on = true) => ({ key, title: '', on, why: `why-${key}`, cut: 'cut', secs: 30 });
const ctx = (o: Partial<GuideCtx> = {}): GuideCtx => ({
  level: 'weak', m: { rsrp: -112, sinr: 2, ping: 90, jitter: 20 }, wifi: { lossPct: 0, min: 5, samples: 10 },
  plan: { level: 'weak', headline: '', facts: [], items: [item('band'), item('tower'), item('wifi')], skipped: [], tips: [], at: 0 },
  can: { reboot: true, free: true, bands: true, restore: true }, ...o,
});
const ids = (p: ProblemId, o?: Partial<GuideCtx>) => buildGuide(p, ctx(o)).steps.map(s => s.id);

test('ضعيفة: المكان أول ثم البرج ثم التردد — ولو الإشارة قوية نروح للواي فاي', () => {
  assert.deepEqual(ids('weak'), ['place', 'tower', 'band']);
  assert.equal(ids('weak', { level: 'good', m: { rsrp: -78, sinr: 22 } })[0], 'near');
});
test('اللي ما ننصح فيها ما تصير خطوة — نذكر السبب، والراوتر اللي ما يدعم ما تطلع له', () => {
  const g = buildGuide('weak', ctx({ plan: { ...ctx().plan!, items: [item('tower', false)] } }));
  assert.deepEqual(g.steps.map(s => s.id), ['place']);
  assert.deepEqual(g.notes, ['why-tower']);
  assert.deepEqual(ids('dead', { can: { reboot: false, free: false, bands: false, restore: false }, plan: null }), ['sim']);
});
test('التطمين بالإرجاع بس في الخطوات اللي ترجع فعلاً', () => {
  for (const p of Object.keys(PROBLEMS) as ProblemId[]) for (const s of buildGuide(p, ctx()).steps) {
    if (/أرجّع/.test(s.calm ?? '')) assert.ok(['band', 'tower', 'wifi'].includes(s.kind), `${p}/${s.id}`);
    if (['band', 'tower', 'wifi', 'reboot', 'free'].includes(s.kind)) assert.ok(s.cut && s.calm, `${p}/${s.id} لازم يقول كم ينقطع`);
  }
});
test('راوتر ما يرجّع نفس الإعداد ← ما نوعده فيه', () => {
  const s = buildGuide('weak', ctx({ can: { ...ctx().can, restore: false } })).steps.find(x => x.id === 'tower')!;
  assert.match(s.calm!, /أفك التثبيت/); assert.ok(!/أرجّعه/.test(s.calm!));
});
test('الحرارة العالية تتقدّم على كل شي', () => assert.equal(ids('slow', { tempC: 82 })[0], 'cool'));
test('قبل وبعد: الفرق الصغير مو تحسّن', () => {
  assert.equal(compare({ rsrp: -100, ping: 50 }, { rsrp: -99, ping: 48 }).verdict, 'same');
  assert.equal(compare({ rsrp: -110 }, { rsrp: -98 }).verdict, 'better');
  assert.equal(compare({ ping: 40, rsrp: -90 }, { ping: 120, rsrp: -90 }).verdict, 'worse');
  assert.equal(compare(undefined, { rsrp: -90 }).verdict, 'same');
});
