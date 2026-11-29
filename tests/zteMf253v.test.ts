/**
 * ZTE MF253V (4G، Ooredoo الجزائر — FULL ١٧ نوفمبر + شكوى عضو ٢٩ نوفمبر): صفحته ما فيها تثبيت ترددات ←
 * ملف موديل لحاله: 4G، بدون 5G، BAND_SELECT محجوب برسالة واضحة قبل ما ينرسل، ووضع الشبكة مسموح.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identifyZte, MODELS } from '../src/drivers/models';

test('MF253V: من wa_inner_version / hardware_version', () => {
  const p = identifyZte('BD_ENROMF253VV1.0.0B05', 'WEB_ROMMF253VV1.0.0B03', 'MF253V-1.0.0');
  assert.equal(p.id, 'mf253v');
  assert.equal(p.tech, '4G');
  assert.equal(p.nrLock, false);
  assert.equal(p.writeUnverified, true);
  assert.ok(p.writeAllow?.includes('SET_BEARER_PREFERENCE'));
  assert.ok(!p.writeAllow?.includes('BAND_SELECT'));
  assert.match(p.blockMsg ?? '', /ما يسمح بتثبيت الترددات/);
});

test('MF253V: ما يغيّر تعرّف باقي ZTE', () => {
  assert.equal(identifyZte('BD_STCMU5001V1.0.2B04').id, MODELS.mu5001.id);
  assert.equal(identifyZte('MC801A1_Elisa1_B06').id, MODELS.mc801a.id);
  assert.equal(identifyZte('', '', 'MF295N').id, 'vortex-m49');
});
