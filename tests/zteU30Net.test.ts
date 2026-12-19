/** U30 Pro: قراءة الإشارة من حقول صفحته (js/adm/network_info.js — ملف عضو ١٩ ديسمبر). القيم مصطنعة، الأسماء والقواعد من الصفحة. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { u30Battery, u30Carriers, u30NetBrief, u30Signal } from '../src/drivers/zte/u30net';
import { parseZteCa } from '../src/utils/normalize';

const LTE = {
  network_type: 'LTE', Lte_ca_status: 'on', Nr_ca_status: '', network_lac_code: '77',
  Lte_bands: '7', Lte_fcn: '3350', Lte_pci: '120', Lte_bands_widths: '20000', Lte_cell_id: '1234567',
  lte_rsrp: '-95', lte_rsrq: '-11', Lte_snr: '12.5', lte_rssi: '-64',
  Lte_s_cell_bands: '20,3', Lte_s_cell_bands_widths: '10000,15000', lte_pci_scc: '121,122', lte_fcn_scc: '6300,1650',
  Nr_bands: '78', nr_rsrp: '-90',
};

test('LTE: الأساسي والثانوي، و5G القديم ما يطلع', () => {
  const s = u30Signal(LTE)!;
  assert.deepEqual([s.rsrp, s.rsrq, s.sinr, s.rssi, s.pci, s.earfcn, s.cellId, s.tac], [-95, -11, 12.5, -64, '120', '3350', '1234567', '77']);
  assert.equal(s.nrBand, undefined);
  assert.equal(s.band, '20MHz@3350(B7) + 10MHz@6300(B20) + 15MHz@1650(B3)');
  assert.deepEqual(parseZteCa(s.band).map(c => [c.role, c.band, c.bandwidth]), [['PCC', 7, 20], ['SCC', 20, 10], ['SCC', 3, 15]]);
  assert.equal(u30Carriers(LTE)[1].pci, '121');
});
test('الدمج طافي ← الأساسي بس', () => assert.equal(u30Carriers({ ...LTE, Lte_ca_status: 'off' }).length, 1));
test('ENDC و SA', () => {
  const nr = { Nr_fcn: '636666', Nr_pci: '691', Nr_band_widths: '100000', nr_rsrq: '-10', Nr_snr: '20' };
  const e = u30Signal({ ...LTE, ...nr, network_type: 'ENDC' })!;
  assert.deepEqual([e.rsrp, e.nrRsrp, e.nrBand, e.nrPci, e.nrArfcn, e.nrDlBandwidth, e.nrSinr], [-95, -90, 'n78', '691', '636666', '100', 20]);
  const sa = { ...LTE, ...nr, network_type: 'SA' };
  assert.equal(u30Signal(sa)!.rsrp, undefined);
  assert.deepEqual(u30Carriers(sa).map(c => [c.tech, c.role]), [['NR', 'PCC']]);
});
test('قيم بدون قراءة، والموجب بالسالب (signalFormat)', () => {
  const s = u30Signal({ ...LTE, lte_rsrp: '-32768', lte_rssi: '64', lte_rsrq: '' })!;
  assert.deepEqual([s.rsrp, s.rssi, s.rsrq], [undefined, -64, undefined]);
});
test('متداخلة داخل network_information، وفاضية ← null', () => {
  const { network_type, Lte_ca_status, ...inner } = LTE;
  assert.equal(u30Signal({ network_type, Lte_ca_status, network_information: JSON.stringify(inner) })!.rsrp, -95);
  assert.equal(u30Signal({ network_type: 'LTE', network_information: '' }), null);
  assert.equal(u30Signal({ ...LTE, network_type: 'NO_SERVICE' }), null);
});
test('التقرير بدون رقم الخلية والمنطقة', () => assert.equal(/1234567|lac/.test(u30NetBrief(LTE)), false));
test('البطارية', () => {
  assert.deepEqual(u30Battery({ battery_vol_percent: '57', battery_charging: '1' }), { percent: 57, charging: true });
  assert.equal(u30Battery({ battery_vol_percent: '' }), null);
});
