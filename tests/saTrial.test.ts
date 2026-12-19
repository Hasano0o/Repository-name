import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netWatch, saFailText } from '../src/utils/saTrial';

test('مرفوض دقيقة ورا بعض ← نوقف؛ ولو تغيّرت الحالة يبدأ العد من جديد', () => {
  let t = 1000;
  const w = netWatch(() => t);
  w.see('NO_SERVICE'); t += 90_000; assert.equal(w.giveUp(), false);
  w.see('LIMITED_SERVICE_SA'); t += 40_000; w.see('NO_SERVICE'); w.see('LIMITED_SERVICE_SA'); t += 40_000;
  assert.equal(w.giveUp(), false);
  t += 20_000; assert.equal(w.giveUp(), true); assert.equal(w.refused(), true);
});
test('الرسالة تقول السبب الحقيقي', () => {
  assert.match(saFailText({ verdict: 'noconn', reason: 'offline', refused: true }).body, /الشبكة ما سمحت/);
  assert.match(saFailText({ verdict: 'noconn', reason: 'offline' }).body, /ما لقى برج/);
  assert.match(saFailText({ verdict: 'worse' }).body, /اشتغل عندك/);
  assert.match(saFailText({ verdict: 'noconn', restoreNote: 'ملاحظة' }).body, /ملاحظة$/);
});
