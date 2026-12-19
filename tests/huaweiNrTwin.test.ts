/** عضو ١٩ ديسمبر: الراوتر 3 نواقل والتطبيق 4 — n77 انعد مرتين (663334 مركز الناقل = 660768 قناة المزامنة) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carriersFrom } from '../src/drivers/huawei/carriers';

const sig = { band: '20MHz@1850(B3)', pci: '81', rsrp: -83, rsrq: -10, sinr: 2, nrBand: 'n77', nrArfcn: 'DL:663334 UL:663334', nrDlBandwidth: '100MHz', nrRsrp: -87, nrRsrq: -11, nrSinr: 8 };
const sec = (l: string) => `<response><nrseccell_list>${l}</nrseccell_list></response>`;
const A = '660768,77,100,122,-87,-11,-63,8', B = '647424,77,100,122,-86,-10,-62,9';

test('4 ← 3 نواقل، 220MHz، مثل صفحة المودم', () => {
  const c = carriersFrom('', sig, sec(`${A};${B}`));
  assert.deepEqual(c.map(x => [x.band, x.arfcn, x.pci]), [[3, '1850', '81'], [77, '660768', '122'], [77, '647424', '122']]);
  assert.equal(c.reduce((a, x) => a + (x.bandwidth ?? 0), 0), 220);
});
test('ناقلين فعليين متجاورين (100MHz بينهم) يبقون اثنين', () =>
  assert.equal(carriersFrom('', sig, sec('656667,77,100,122,-87,-11,-63,8')).length, 3));
test('PCI مختلف أو باند مختلف ← ما ندمج', () => {
  assert.equal(carriersFrom('', { ...sig, nrPci: '5' }, sec(A)).length, 3);
  assert.equal(carriersFrom('', sig, sec(A.replace(',77,', ',78,'))).length, 3);
});
