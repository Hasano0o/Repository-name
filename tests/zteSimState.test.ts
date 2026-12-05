/** حالة شريحة ZTE من modem_main_state */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zteSimState } from '../src/drivers/zte/simState';

test('القيم المعروفة من service.js', () => {
  assert.equal(zteSimState('modem_sim_undetected'), 'absent');
  assert.equal(zteSimState('modem_sim_destroy'), 'absent');
  assert.equal(zteSimState('modem_waitpin'), 'pin');
  assert.equal(zteSimState('modem_waitpuk'), 'puk');
  assert.equal(zteSimState('modem_imsi_waitnck'), 'nck');
});

test('سليمة أو ما نعرف ← بدون حالة', () => {
  assert.equal(zteSimState('modem_init_complete'), undefined);
  assert.equal(zteSimState(''), undefined);
  assert.equal(zteSimState(undefined), undefined);
});
