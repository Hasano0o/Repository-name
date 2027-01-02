/** 5G من شريحة الجوال: في NSA خلية 5G تجي «مو مسجّلة» */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nrStatus, servingNr } from '../src/drivers/device/nr';

const lte = { tech: 'LTE' as const, registered: true, rsrp: -95 };
const nr = (o = {}) => ({ tech: 'NR' as const, registered: false, rsrp: -90, ...o });

test('حالة 5G من نص النظام', () => {
  assert.equal(nrStatus('{domain=PS accessNetworkTechnology=LTE nrState=CONNECTED}'), 'on');
  assert.equal(nrStatus('{domain=PS accessNetworkTechnology=NR nrState=NONE}'), 'on');
  assert.equal(nrStatus('nrState=NOT_RESTRICTED'), 'near');
  assert.equal(nrStatus('accessNetworkTechnology=LTE nrState=NONE'), undefined);
  assert.equal(nrStatus(''), undefined);
});
test('NSA: الثانوية تنحسب لو 5G شغال', () => {
  const c = nr();
  assert.equal(servingNr([lte, c], 'on'), c);
});
test('5G مو شغال ← خلية 5G جار مو اتصالك', () => {
  assert.equal(servingNr([lte, nr()], 'near'), undefined);
  assert.equal(servingNr([lte, nr()], undefined), undefined);
});
test('أكثر من خلية 5G ← ما نخمّن أي وحدة', () => assert.equal(servingNr([lte, nr(), nr()], 'on'), undefined));
test('SA: المسجّلة أول دايماً', () => {
  const r = nr({ registered: true });
  assert.equal(servingNr([nr(), r], undefined), r);
});
