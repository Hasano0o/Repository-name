import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTpNewUi, tpWifiModel } from '../src/utils/tplinkWifi';

test('isTpNewUi: صفحة C50 الجديدة نعم، القديمة وغيرها لا', () => {
  assert.ok(isTpNewUi('<script src="js/libs/tpEncrypt.new.js?t=39c302e0"></script><script src="js/su/frame1.js?t=39c302e0"></script>'));
  assert.ok(!isTpNewUi('<script src="../js/oid_str.js"></script><script src="../js/tpEncrypt.js"></script><script src="../js/lib.js"></script>'));
  assert.ok(!isTpNewUi('<script src="js/su/frame1.js"></script>'));
  assert.ok(!isTpNewUi(''));
});

test('tpWifiModel: موديلات الواي فاي بس — راوترات الشريحة null', () => {
  assert.equal(tpWifiModel('TP LINK Archer C50 1200'), 'Archer C50');
  assert.equal(tpWifiModel('tp-link archer ax55'), 'Archer AX55');
  assert.equal(tpWifiModel('TP-Link TL-WR840N'), 'TL-WR840N');
  for (const x of ['', 'Archer NX200', 'TP-Link Archer MR600', 'TL-MR100', 'TP-Link MR600', 'Archer AX50 5G', 'Huawei WR500', 'ZTE MC801A', 'Aurora C082_Pro'])
    assert.equal(tpWifiModel(x), null, x);
});
