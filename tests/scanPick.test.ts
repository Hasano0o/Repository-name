import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickScan } from '../src/utils/scanPick';

test('الأنتينا (شريحة) أولى من راوتر الواي فاي اللي وراها، والواي فاي خيار ثاني', () => {
  const be3 = { host: '192.168.3.1', label: 'هواوي واي فاي WUKUN-BE32', cell: false };
  const wis = { host: '192.168.225.1', label: 'WIS 5G CPE', cell: true };
  assert.deepEqual(pickScan([be3, wis]), { main: wis, other: be3 });
  assert.deepEqual(pickScan([be3]), { main: be3, other: undefined });
  assert.deepEqual(pickScan([wis]), { main: wis, other: undefined });
  assert.equal(pickScan([]), null);
  // راوترين شريحة ← الأول بس (نفس السابق)
  const zte = { host: '192.168.0.1', label: 'ZTE', cell: true };
  assert.deepEqual(pickScan([zte, wis]), { main: zte, other: undefined });
});
