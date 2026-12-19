import { test } from 'node:test';
import assert from 'node:assert/strict';
import { knownHuawei } from '../src/utils/knownHuawei';

test('knownHuawei: موديل هواوي مدعوم ← اسمه، وغيره null', () => {
  assert.equal(knownHuawei('HUAWEI Model:H122-373'), 'H122-373');
  assert.equal(knownHuawei('Zain_H122_0000'), 'H122');
  assert.equal(knownHuawei('h155-381'), 'H155-381');
  assert.equal(knownHuawei('هواوي 5G CPE Pro 2'), '5G CPE Pro 2');
  for (const x of ['', 'OPPO 5G CPE Pro 2', 'TP-Link MR600', 'ZTE H188A', 'ZTE MH1221', 'H1220', 'FiberHome LG6851F', 'Huawei WS7206'])
    assert.equal(knownHuawei(x), null, x);
});
