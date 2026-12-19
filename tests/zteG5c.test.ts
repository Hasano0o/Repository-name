/** خدمات ZTE G5C Ooredoo (zte/g5c.ts) — راوتر محاكى بنفس صيغ صفحته. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { g5cBlock, g5cBlocked, g5cLed, g5cSetLed, g5cLabs, g5cRunLab, g5cTimes } from '../src/drivers/zte/g5c';

const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 ? 1 : ms);

const ME = 'AA:AA:AA:AA:AA:01', KID = 'BB:BB:BB:BB:BB:02';
const devs = async () => [{ mac: ME, ip: '192.168.1.10', name: 'me' }, { mac: KID, ip: '192.168.1.11', name: 'kid' }];
function router(init: Record<string, string> = {}, save = true) {
  const st: Record<string, string> = {
    user_ip_addr: '192.168.1.10', systime_mode: 'sntp', led_night_mode_switch: '0', led_night_mode_start_time: '', led_night_mode_end_time: '',
    reboot_schedule_enable: '0', reboot_schedule_mode: '1', reboot_hour1: '3', reboot_min1: '15', reboot_hour2: '', reboot_min2: '', reboot_dow: '5', reboot_dod: '',
    reboot_timeframe_hours1: '2', reboot_timeframe_hours2: '2', ...init,
  };
  const acl: Record<string, string> = { AclMode: '0', WhiteMacList: 'CC:CC:CC:CC:CC:03;', WhiteNameList: 'tv;', BlackMacList: '', BlackNameList: '' };
  const acts: Record<string, string>[] = [];
  const io = {
    get: async (f: string[]) => Object.fromEntries(f.map(k => [k, st[k] ?? ''])),
    getRaw: async (k: string) => (k === 'queryDeviceAccessControlList' ? { ...acl } : null),
    act: async (b: Record<string, string>) => {
      acts.push(b);
      if (save) {
        const { goformId: id, ...v } = b;
        if (id === 'setDeviceAccessControlList') Object.assign(acl, v);
        else if (id === 'SET_DEVICE_LED' || id === 'FIX_TIME_REBOOT_SCHEDULE') Object.assign(st, v);
        else if (id === 'CHILD_MAC_RULE_ADD' || id === 'CHILD_MAC_RULE_UPDATE') st.child_mac_0 = v.child_mac_rule_info;
        else if (id === 'CHILD_MAC_RULE_CLEAR') st.child_mac_0 = '';
      }
      return '{"result":"success"}';
    },
  };
  return { io, st, acl, acts };
}

test('إيقاف جهاز: الصيغة زي الصفحة، البيضاء ما تنلمس، والرجوع يشيله', async () => {
  const r = router();
  await g5cBlock(r.io, devs, KID, true, 'kid');
  assert.deepEqual(r.acts[0], { goformId: 'setDeviceAccessControlList', AclMode: '2', WhiteMacList: 'CC:CC:CC:CC:CC:03;', BlackMacList: KID + ';', WhiteNameList: 'tv;', BlackNameList: 'kid;' });
  assert.equal((await g5cBlocked(r.io)).length, 1);
  await g5cBlock(r.io, devs, KID, false);
  assert.equal(r.acl.BlackMacList, '');
});

test('إيقاف جهاز: جوال العضو نفسه، ووضع «المسموح بس» ← بدون أي أمر', async () => {
  const r = router();
  await assert.rejects(g5cBlock(r.io, devs, ME, true), /هذا جوالك/);
  r.acl.AclMode = '1';
  await assert.rejects(g5cBlock(r.io, devs, KID, true), /المسموح بس/);
  assert.equal(r.acts.length, 0);
});

test('الراوتر قال success وما حفظ ← خطأ واضح مو «تم»', async () => {
  const r = router({}, false);
  await assert.rejects(g5cBlock(r.io, devs, KID, true), /ما حفظ/);
  await assert.rejects(g5cSetLed(r.io, true, '23:00', '06:00'), /ما حفظ/);
  await assert.rejects(g5cRunLab(r.io, devs, 'g5c-reboot', '1'), /ما حفظ/);
  await assert.rejects(g5cRunLab(r.io, devs, 'g5c-time:' + KID, 'n22'), /ما حفظ/);
});

test('لمبات الليل بحقول led_night_mode_*', async () => {
  const r = router();
  await g5cSetLed(r.io, true, '23:00', '06:00');
  assert.deepEqual(await g5cLed(r.io), { on: true, start: '23:00', end: '06:00' });
  assert.ok(!('night_mode_switch' in r.acts[0]));
  r.st.led_night_mode_switch = '';
  assert.equal(await g5cLed(r.io), undefined);
});

test('إعادة التشغيل المجدولة: أول تشغيل كل يوم ٤ الفجر، والإطفاء، وساعة غير مضبوطة توقف', async () => {
  const r = router();
  await g5cRunLab(r.io, devs, 'g5c-reboot', '1');
  assert.equal(r.st.reboot_schedule_mode, '2');
  assert.equal(r.st.reboot_dod, '1');
  assert.equal(r.st.reboot_hour2, '4');
  assert.equal(r.st.reboot_hour1, '3');
  await g5cRunLab(r.io, devs, 'g5c-reboot-days', '3');
  assert.equal(r.st.reboot_dod, '3');
  assert.equal(r.st.reboot_hour2, '4');
  await g5cRunLab(r.io, devs, 'g5c-reboot', '0');
  assert.equal(r.st.reboot_schedule_enable, '0');
  assert.equal(r.st.reboot_dod, '3');
  const b = router({ systime_mode: '' });
  await assert.rejects(g5cRunLab(b.io, devs, 'g5c-reboot', '1'), /ساعة الراوتر/);
  assert.equal(b.acts.length, 0);
});

test('وقت ممنوع: فترة تعدّي نص الليل = قاعدتين (ADD ثم UPDATE)، والمسح CLEAR، وقواعد العضو ما تنمسح بالغلط', async () => {
  const r = router();
  await g5cRunLab(r.io, devs, 'g5c-time:' + KID, 'n22');
  assert.deepEqual(r.acts.map(a => a.goformId), ['CHILD_MAC_RULE_ADD', 'CHILD_MAC_RULE_UPDATE']);
  assert.equal(r.acts[0].child_mac_rule_info, KID + ';0123456+22:00,23:59,1;');
  assert.equal(r.acts[1].child_mac_rule_info, KID + ';0123456+22:00,23:59,1;0123456+00:00,06:00,1;');
  const it = (await g5cLabs(r.io, devs)).find(x => x.id === 'g5c-time:' + KID);
  assert.equal(it?.value, 'n22');
  await g5cRunLab(r.io, devs, 'g5c-time:' + KID, 'off');
  assert.equal((await g5cTimes(r.io)).size, 0);
  await assert.rejects(g5cRunLab(r.io, devs, 'g5c-time:' + ME, 'n22'), /هذا جوالك/);
  r.st.child_mac_0 = KID + ';15+8:00,9:30,1;';
  const n = r.acts.length;
  await assert.rejects(g5cRunLab(r.io, devs, 'g5c-time:' + KID, 'n22'), /من صفحة الراوتر/);
  assert.equal(r.acts.length, n);
});
