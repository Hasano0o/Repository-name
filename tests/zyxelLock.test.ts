/** زيكسل FWA505 — تثبيت الخلية/الفحص/eSIM (٢٦ ديسمبر): الأوامر والحقول من app.js لراوترات أعضاء */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zxLock, zxUnlock, zxLocksOut, zxLockFlags, zxLockRead, zxLockRestore, zxScanCells, zxLockLabs, zxRunLockLab, ZxLockIo } from '../src/drivers/zyxel/lock';

const ALL = zxLockFlags({ supportPciLock: true, supportPciLockNr: true, supportQscan: true, supportESIM: true });
function fake(data: Record<string, any>, ignorePut = false) {
  const log: string[] = [];
  const io: ZxLockIo = {
    get: async oid => (data[oid] ? JSON.parse(JSON.stringify(data[oid])) : null),
    send: async (m, oid, b) => { log.push(`${m} ${oid}`); if (!(ignorePut && m === 'PUT')) data[oid] = { ...data[oid], ...(b as any) }; },
    wait: async () => {},
  };
  return { io, log, data };
}
const empty = () => ({ LK_Enable: false, LK_ConnectionMode: 'x', LK_NumberOfPCILocked: 0, LK_LockedList: [] as any[] });
const nrOff = () => ({ PCI_Enable: false, RFCN: 0, BAND: 0, PCI: 0, SCS: 15 });

test('الأعلام: بدونها ما يطلع شي', () => {
  assert.deepEqual(zxLockFlags({}), { lte: false, nr: false, scan: false, esim: false });
  assert.deepEqual(zxLockFlags({ supportPciLock: false, supportQscan: true }), { lte: false, nr: false, scan: true, esim: false });
});

test('4G: قائمة فاضية ← POST صف ثم PUT، وبعدها فك', async () => {
  const r = fake({ cellwan_lock: empty(), cellwan_nr_lock: nrOff() });
  await zxLock(r.io, ALL, { tech: 'LTE', pci: '120', arfcn: '1850' }, 'NR5G-NSA');
  assert.deepEqual(r.log, ['POST cellwan_lock', 'PUT cellwan_lock']);
  assert.deepEqual(r.data.cellwan_lock.LK_LockedList, [{ PhyCellID: 120, RFCN: 1850 }]);
  assert.equal(r.data.cellwan_lock.LK_ConnectionMode, 'x');
  assert.deepEqual(zxLocksOut(r.data.cellwan_lock, r.data.cellwan_nr_lock), [{ tech: 'LTE', pci: '120', arfcn: '1850', band: 3 }]);
  await zxLock(r.io, ALL, { tech: 'LTE', pci: '120', arfcn: '1850' }, '');   // نفسه ← ما نرسل
  assert.equal(r.log.length, 2);
  await zxUnlock(r.io, ALL, 'LTE');
  assert.equal(r.data.cellwan_lock.LK_Enable, false);
});

test('4G: الراوتر ما سجّل ← خطأ والتثبيت مو شغّال', async () => {
  const r = fake({ cellwan_lock: { ...empty(), LK_LockedList: [{ PhyCellID: 5, RFCN: 300 }] } }, true);
  await assert.rejects(zxLock(r.io, ALL, { tech: 'LTE', pci: '120', arfcn: '1850' }, ''), /رجّعنا/);
  assert.equal(r.data.cellwan_lock.LK_Enable, false);
});

test('ما نرسل شي: قائمة من عدة خلايا، أرقام ناقصة، 5G بدون SA، SCS غير معروف', async () => {
  const two = { ...empty(), LK_LockedList: [{ PhyCellID: 5, RFCN: 300 }, { PhyCellID: 6, RFCN: 300 }] };
  const r = fake({ cellwan_lock: two, cellwan_nr_lock: nrOff() });
  await assert.rejects(zxLock(r.io, ALL, { tech: 'LTE', pci: '1', arfcn: '1850' }, ''));
  await assert.rejects(zxLock(r.io, ALL, { tech: 'LTE', pci: '900', arfcn: '1850' }, ''));
  await assert.rejects(zxLock(r.io, ALL, { tech: 'LTE', pci: '1' }, ''));
  await assert.rejects(zxLock(r.io, ALL, { tech: 'NR', pci: '1', arfcn: '647424', band: 78 }, 'NR5G-NSA'), /SA/);
  await assert.rejects(zxLock(r.io, ALL, { tech: 'NR', pci: '1', arfcn: '513000', band: 41 }, 'NR5G-SA'), /SCS/);
  await assert.rejects(zxLock(r.io, { ...ALL, nr: false }, { tech: 'NR', pci: '1', arfcn: '647424', band: 78 }, 'NR5G-SA'));
  assert.deepEqual(r.log, []);
});

test('5G SA: الجسم مثل الصفحة، واللقطة ترجّع', async () => {
  const r = fake({ cellwan_lock: empty(), cellwan_nr_lock: nrOff() });
  const snap = await zxLockRead(r.io, ALL);
  await zxLock(r.io, ALL, { tech: 'NR', pci: '700', arfcn: '647424', band: 78 }, 'NR5G-SA');
  assert.deepEqual(r.data.cellwan_nr_lock, { PCI_Enable: true, RFCN: 647424, BAND: 78, PCI: 700, SCS: 30 });
  await zxLock(r.io, ALL, { tech: 'LTE', pci: '120', arfcn: '1850' }, '');
  assert.deepEqual(await zxLockRestore(r.io, snap), []);
  assert.equal(r.data.cellwan_nr_lock.PCI_Enable, false);
  assert.equal(r.data.cellwan_lock.LK_Enable, false);
});

test('اللقطة ترجّع خلية 4G السابقة', async () => {
  const r = fake({ cellwan_lock: { ...empty(), LK_Enable: true, LK_LockedList: [{ PhyCellID: 5, RFCN: 300 }] }, cellwan_nr_lock: nrOff() });
  const snap = await zxLockRead(r.io, ALL);
  await zxLock(r.io, ALL, { tech: 'LTE', pci: '120', arfcn: '1850' }, '');
  assert.deepEqual(await zxLockRestore(r.io, snap), []);
  assert.deepEqual(r.data.cellwan_lock.LK_LockedList, [{ PhyCellID: 5, RFCN: 300 }]);
});

test('الفحص: خليتك أول، وخلايا شركتك بس', () => {
  const q = { Enable: false, qList: [
    { ACT: 'LTE', MCC: 420, MNC: 1, PhyCellID: 120, RFCN: 1850, RSRP: -90, RSRQ: -10 },
    { ACT: 'LTE', MCC: 420, MNC: 1, PhyCellID: 121, RFCN: 300, RSRP: -95, RSRQ: 0 },
    { ACT: 'LTE', MCC: 420, MNC: 4, PhyCellID: 9, RFCN: 1300, RSRP: -80, RSRQ: -9 },
    { ACT: 'NR5G', MCC: 420, MNC: 1, PhyCellID: 700, RFCN: 647424, RSRP: -99, RSRQ: -11 }] };
  const l = zxScanCells(q, { pci: '120', earfcn: '1850', band: 'B3', rsrp: -88 } as any);
  assert.deepEqual(l.map(c => [c.kind, c.tech, c.pci, c.band]), [['serving', 'LTE', '120', 3], ['neighbor', 'LTE', '121', 1], ['neighbor', 'NR', '700', 78]]);
  assert.equal(l[1].rsrq, undefined);
  assert.equal(zxScanCells({ ...q, Enable: true }, null).length, 0);
});

test('المزايا: الفحص و eSIM', async () => {
  const r = fake({ cellwan_esim: { LpaEnable: true, Eid: 'x', ActivationCode: '', NumberOfEsimProfileList: 2, Status: 'Done',
    profileList: [{ Enable: true, Nickname: 'A' }, { Enable: false, SPN: 'B' }, { Enable: false }] } });
  const l = await zxLockLabs(r.io, ALL);
  assert.deepEqual(l.map(x => x.id), ['qscan', 'esim-lpa', 'esim']);
  assert.equal(l[2].value, '1');
  assert.deepEqual(l[2].options!.map(o => o.label), ['بدون', 'A', 'B']);
  await zxRunLockLab(r.io, 'esim', '2');
  assert.deepEqual(r.data.cellwan_esim_profile, { Index: 2, Profile_Enable: true });
  await zxRunLockLab(r.io, 'qscan');
  assert.deepEqual(r.data.cellwan_qscan, { Enable: true });
  assert.equal(await zxRunLockLab(r.io, 'natt', '1'), undefined);
});
