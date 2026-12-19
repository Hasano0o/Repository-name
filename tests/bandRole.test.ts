import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveRoles } from '../src/utils/bandRole';

const C = (tech: 'LTE' | 'NR', band: number, role: 'PCC' | 'SCC') => ({ tech, band, role });

test('4G + 5G: أساسي لكل تقنية والباقي ثانوي', () => {
  assert.deepEqual(
    liveRoles([C('LTE', 3, 'PCC'), C('LTE', 1, 'SCC'), C('LTE', 28, 'SCC'), C('NR', 78, 'SCC'), C('NR', 40, 'SCC')], [3], [78, 40]),
    { 'LTE:3': 'lteMain', 'LTE:1': 'lteSec', 'LTE:28': 'lteSec', 'NR:78': 'nrMain', 'NR:40': 'nrSec' });
});

test('5G لحاله (SA): الأساسي 5G، وما فيه علامة 4G', () => {
  assert.deepEqual(liveRoles([C('NR', 40, 'SCC'), C('NR', 78, 'PCC')], [], [78, 40]), { 'NR:78': 'nrMain', 'NR:40': 'nrSec' });
});

test('بدون نواقل: من الإشارة، وأكثر من 5G ما نخمّن', () => {
  assert.deepEqual(liveRoles([], [3, 1], [78]), { 'LTE:3': 'lteMain', 'LTE:1': 'lteSec', 'NR:78': 'nrMain' });
  assert.deepEqual(liveRoles([], [], [78, 40]), {});
});

test('نفس التردد أساسي وثانوي (دمج داخلي) ← أساسي', () => {
  assert.deepEqual(liveRoles([C('LTE', 3, 'PCC'), C('LTE', 3, 'SCC')], [3], []), { 'LTE:3': 'lteMain' });
});

test('ما فيه اتصال ← بدون علامات', () => {
  assert.deepEqual(liveRoles([], [], []), {});
});
