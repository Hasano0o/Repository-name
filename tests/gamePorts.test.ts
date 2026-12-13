/** «منافذ ألعابك الرسمية» (src/utils/gamePorts.ts) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORT_SETS, forwardList, portCount, hasHugeRange, copyLines, orderFor, portsAdvice } from '../src/utils/gamePorts';

const OFFICIAL = ['playstation.com', 'support.microsoft.com', 'support.activision.com', 'epicgames.com', 'help.roblox.com'];

test('كل قائمة فيها منافذ لها رابط رسمي من الشركة نفسها', () => {
  for (const p of PORT_SETS) {
    const has = p.tcp.length + p.udp.length + (p.any ?? []).length > 0;
    if (p.mode === 'none') { assert.equal(has, false, p.id); continue; }
    assert.ok(has, p.id);
    assert.ok(OFFICIAL.some(d => p.src.startsWith('https://') && p.src.includes(d)), `${p.id}: ${p.src}`);
  }
});

test('المعرّفات فريدة والمنافذ صيغتها صحيحة', () => {
  assert.equal(new Set(PORT_SETS.map(p => p.id)).size, PORT_SETS.length);
  for (const p of PORT_SETS) for (const x of [...p.tcp, ...p.udp, ...(p.any ?? [])]) {
    const m = x.match(/^(\d+)(?:-(\d+))?$/);
    assert.ok(m, `${p.id}: ${x}`);
    assert.ok(+m![1] > 0 && +(m![2] ?? m![1]) <= 65535 && +(m![2] ?? m![1]) >= +m![1], `${p.id}: ${x}`);
  }
});

test('80 و443 و53 ما تنحوّل لجهاز اللعب', () => {
  const psn = forwardList(PORT_SETS.find(p => p.id === 'psn')!);
  assert.deepEqual(psn.tcp, ['3478-3480']);
  const xb = forwardList(PORT_SETS.find(p => p.id === 'xbox')!);
  assert.deepEqual(xb.tcp, ['3074']);
  assert.ok(!xb.udp.includes('53'));
});

test('العد والمدى الكبير', () => {
  assert.equal(portCount(['3478-3480', '3074']), 4);
  assert.ok(hasHugeRange(PORT_SETS.find(p => p.id === 'roblox')!));
  assert.ok(!hasHugeRange(PORT_SETS.find(p => p.id === 'cod-ps')!));
});

test('نص النسخ', () => {
  const t = copyLines(PORT_SETS.find(p => p.id === 'cod-ps')!);
  assert.match(t, /TCP: 3478-3480/);
  assert.match(t, /UDP: 3074,3478-3479/);
  assert.match(t, /activision/);
});

test('لعبة العضو أول', () => {
  assert.equal(orderFor('cod')[0].game, 'cod');
  assert.equal(orderFor('freefire')[0].id, 'mobile-br');
  assert.equal(orderFor(null).length, PORT_SETS.length);
});

test('الإرشاد حسب NAT', () => {
  const cod = PORT_SETS.find(p => p.id === 'cod-ps')!;
  assert.equal(portsAdvice(cod, 'cgnat').tone, 'warn');
  assert.equal(portsAdvice(cod, 'public').tone, 'good');
  assert.equal(portsAdvice(cod).tone, 'info');
  assert.equal(portsAdvice(PORT_SETS.find(p => p.id === 'mobile-br')!, 'cgnat').tone, 'info');
});
