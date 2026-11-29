/** زيكسل NR5103E/V2 — مزايا تجريبية + APN (٢٩ نوفمبر): الأوامر والحقول من app.js للموديلين */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlmns, zxLabs, zxRunLab, ZxLabIo } from '../src/drivers/zyxel/labs';
import { zxApns, zxApnPayload } from '../src/drivers/zyxel/ca';

function fakeIo(data: Record<string, any[]>) {
  const puts: { oid: string; body: any }[] = [];
  let wl = 0;
  const io: ZxLabIo = {
    list: async (oid, q) => data[q?.Index !== undefined ? `${oid}#${q.Index}` : oid] ?? [],
    put: async (oid, body) => { puts.push({ oid, body }); },
    wlCheck: async () => { wl++; },
  };
  return { io, puts, wl: () => wl };
}

test('parsePlmns: نفس networkScanTableContent', () => {
  const l = parsePlmns('2_STC_LTE_42001,1_Zain_NR5G_42004');
  assert.equal(l.length, 2);
  assert.deepEqual(l[1], { raw: '1_Zain_NR5G_42004', status: '1', name: 'Zain', type: 'NR5G', plmn: '42004' });
  assert.deepEqual(parsePlmns(''), []);
});

test('zxLabs: يعرض اللي يرجّعه الراوتر بس', async () => {
  const { io } = fakeIo({
    cellwan_plmn: [{ INTF_Available_Networks: '2_STC_LTE_42001,3_Mobily_LTE_42003', INTF_Network_Requested: '' }],
    cellwan_sim: [{ USIM_Status: 'DEVST_SIM_RDY', USIM_PIN_Protection: false, USIM_PIN_RemainingAttempts: 3 }],
    cellular: [{ Bdg_Enable: true, Bdg_ByteEnable: true, Bdg_ByteValue: 100, Bdg_ByteMode: 'DownUp', Bdg_ResetDay: 5 }],
    'wifi_others#1': [{ wlTxPwrPcnt: 100 }],
    lanadv: [{ UPnPEnable: true, NATTEnable: false }],
    nat_conf: [{ SIP_ALG: true, NAT_ALG: false, DMZHost: '' }],
    paren_ctl: [{ PrentalCtlEnable: true }, { Index: 2, Name: 'الأطفال', pcpEnable: false, MACAddressList: 'aa,bb' }],
  });
  const l = await zxLabs(io);
  const ids = l.map(x => x.id);
  for (const id of ['plmn-list', 'plmn-scan', 'plmn', 'sim', 'budget', 'budget-reset', 'natt', 'alg:NAT_ALG', 'alg:SIP_ALG', 'txpwr:2.4', 'pc:2']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('txpwr:5') && !ids.includes('psru') && !ids.includes('qos'));
  const plmn = l.find(x => x.id === 'plmn')!;
  assert.equal(plmn.value, 'auto');
  assert.deepEqual(plmn.options!.map(o => o.value), ['auto', '2_STC_LTE_42001']); // الممنوعة (3) ما تطلع
  assert.equal(l.find(x => x.id === 'pc:2')!.title, 'الأطفال');
});

test('zxRunLab: الأجسام مثل الصفحة', async () => {
  const f = fakeIo({
    cellwan_plmn: [{ INTF_Available_Networks: 'x', INTF_Network_Requested: '' }],
    cellwan_wait_state: [{ WAIT_STATE_PLMN: '' }],
    lanadv: [{ UPnPEnable: true, NATTEnable: false }],
    nat_conf: [{ NAT_ALG: true, SIP_ALG: true, RTSP_ALG: false, PPTP_ALG: true, IPSEC_ALG: true, DMZHost: '' }],
    'wifi_others#5': [{ wlTxPwrPcnt: 100, wlMode: 'ax' }],
    qos: [{ Enable: false, UpRate: 0, DownRate: 0 }],
    wifi_easy_mesh: [{ EasyMeshEnable: false, Controller_mode: 0, BH_band: 1, CurRole: 1 }],
    cellwan_psru: [{ Passthru_Enable: false, Passthru_Mode: 'Dynamic', Passthru_MacAddr: '' }],
  });
  await zxRunLab(f.io, 'plmn-scan');
  assert.deepEqual(f.puts.splice(0), [
    { oid: 'cellwan_wait_state', body: { WAIT_STATE_PLMN: 'SCANNING' } },
    { oid: 'cellwan_plmn', body: { INTF_Available_Networks: 'x', INTF_Network_Requested: '' } },
  ]);
  await zxRunLab(f.io, 'plmn', '2_STC_LTE_42001');
  assert.equal(f.puts[1].body.INTF_Network_Requested, '2_STC_LTE_42001');
  assert.equal(f.puts[0].body.WAIT_STATE_PLMN, 'SETTING');
  f.puts.splice(0);
  await zxRunLab(f.io, 'plmn', 'auto');
  assert.equal(f.puts[1].body.INTF_Network_Requested, '');
  f.puts.splice(0);
  await zxRunLab(f.io, 'budget-reset');
  assert.deepEqual(f.puts.pop(), { oid: 'cellular', body: { ResetNow: true } });
  await zxRunLab(f.io, 'natt', '1');
  assert.deepEqual(f.puts.pop(), { oid: 'lanadv', body: { UPnPEnable: true, NATTEnable: true } });
  await zxRunLab(f.io, 'alg:SIP_ALG', '0');
  const alg = f.puts.pop()!.body;
  assert.equal(alg.SIP_ALG, false); assert.equal(alg.Sip, false); assert.equal(alg.Nat, true); assert.equal(alg.Rtsp, false);
  await zxRunLab(f.io, 'txpwr:5', '50');
  assert.deepEqual(f.puts.pop(), { oid: 'wifi_others', body: { wlTxPwrPcnt: 50, wlMode: 'ax', Index: 5 } });
  assert.equal(f.wl(), 1);
  await assert.rejects(zxRunLab(f.io, 'txpwr:2.4', '200'));
  await zxRunLab(f.io, 'qos', '1');
  assert.equal(f.puts.pop()!.body.Enable, true);
  await zxRunLab(f.io, 'mesh', '1');
  assert.deepEqual(f.puts.pop(), { oid: 'wifi_easy_mesh', body: { EasyMeshEnable: true, Controller_mode: 0, BH_band: 1 } });
  await zxRunLab(f.io, 'pc:3', '1');
  assert.deepEqual(f.puts.pop(), { oid: 'paren_ctl', body: { Index: 3, pcpEnable: true } });
  await zxRunLab(f.io, 'psru', '1');
  assert.equal(f.puts.pop()!.body.Passthru_Enable, true);
  await assert.rejects(zxRunLab(f.io, 'unknown'));
});

test('zxRunLab: NAT-T بدون UPnP يوقف قبل الإرسال', async () => {
  const f = fakeIo({ lanadv: [{ UPnPEnable: false, NATTEnable: false }] });
  await assert.rejects(zxRunLab(f.io, 'natt', '1'), /UPnP/);
  assert.equal(f.puts.length, 0);
});

test('zxApns / zxApnPayload', () => {
  const list = [{ Index: 1, AP_Enable: true, AP_ManualAPN: false, AP_APN: 'jawalnet.com.sa', AP_Username: '', AP_Auth_Type: 'None', AP_PDP_Type: 'IPv4' }];
  const a = zxApns(list);
  assert.deepEqual([a[0].index, a[0].apn, a[0].current], ['1', 'jawalnet.com.sa', true]);
  const b = zxApnPayload(list, { index: '1', apn: ' zain ', authMode: 'chap' })!;
  assert.deepEqual([b.AP_APN, b.AP_ManualAPN, b.AP_Auth_Type, b.Index, 'AP_Password' in b], ['zain', true, 'CHAP', 1, false]);
  assert.equal(zxApnPayload(list, { index: '9', apn: 'x' }), null);
});
