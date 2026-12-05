/** «شارك قراءتي» */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareRows, shareText, verdictOf, SHARE_LINKS } from '../src/utils/shareReading';

test('الحكم: نفس حدود بطاقة الإشارة (‎-80/‎-90/‎-100)', () => {
  assert.equal(verdictOf(-80).verdict, 'ممتازة');
  assert.equal(verdictOf(-81).verdict, 'جيدة');
  assert.equal(verdictOf(-95).verdict, 'متوسطة');
  assert.equal(verdictOf(-112).verdict, 'ضعيفة');
});

test('الصفوف: 4G و 5G بس لو فيه قراءة، والتردد بصيغة B/n', () => {
  const r = shareRows({ band: '3', rsrp: -90, sinr: 12, nrBand: '78', nrRsrp: -84, nrSinr: 18 });
  assert.deepEqual(r.map(x => `${x.tech} ${x.band}`), ['4G B3', '5G n78']);
  assert.equal(shareRows({ band: 'B1', rsrp: -100, nrRsrp: 0 }).length, 1);
  assert.equal(shareRows(null).length, 0);
});

test('النص: فيه الشركة والقراءة وروابط المتجرين', () => {
  const t = shareText(shareRows({ band: 'B3', rsrp: -78, sinr: 16 }), 'STC');
  assert.match(t, /قراءة راوتري — STC/);
  assert.match(t, /4G B3 · RSRP -78 · SINR 16 · ممتازة/);
  assert.ok(t.includes(SHARE_LINKS.ios) && t.includes(SHARE_LINKS.android));
});
