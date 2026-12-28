/** «إيقاف النت» — التشغيل الفعلي (الراوتر والتنبيهات). المنطق utils/netPauseCore */
import * as Notifications from 'expo-notifications';
import { SavedRouter, listRouters } from '../store/routers';
import { routerWrite } from '../store/sessions';
import { getPauses, savePauses, getSlotNotifs, saveSlotNotifs } from '../store/netPause';
import { addPauses, AUTH_FAIL, expired, pausable, Pause, Slot, toMin } from '../utils/netPauseCore';
import { normMac } from '../utils/gameNet';
import { ensureAndroidChannel, hasNotifyPermission } from '../utils/notify';
import { tr } from '../i18n';
import { diag } from './diag';

const cancel = async (id: string) => { try { await Notifications.cancelScheduledNotificationAsync(id); } catch {} };
const short = (e: unknown) => String((e as any)?.message ?? e).slice(0, 90);

async function endNotif(until: number): Promise<string | undefined> {
  try {
    if (!(await hasNotifyPermission())) return undefined;
    await ensureAndroidChannel();
    return await Notifications.scheduleNotificationAsync({
      content: { title: tr('خلص وقت إيقاف النت'), body: tr('افتح Bandly وأنت على واي فاي الراوتر عشان يرجع النت للأجهزة'), sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(until) },
    });
  } catch { return undefined; }
}

/** يوقف الأجهزة المختارة. mins = 0 ← لين ترجّعها بنفسك */
export async function pauseNet(r: SavedRouter, want: { mac: string; name: string }[], mins: number, self?: string): Promise<{ ok: Pause[]; skipped: string[]; failed: string[]; why?: string; still: string[]; stillWhy?: string }> {
  const until = mins ? Date.now() + mins * 60_000 : 0;
  const ok: Pause[] = [], failed: string[] = [];
  let skipped: string[] = [], why: string | undefined, still: string[] = [], stillWhy: string | undefined;
  await routerWrite(r, async d => {
    if (!d.blockDevice) throw new Error('راوترك ما يسمح بإيقاف الأجهزة من التطبيق');
    const blocked = d.getBlockedDevices ? (await d.getBlockedDevices()).map(x => normMac(x.mac))
      : d.getDevices ? (await d.getDevices()).filter(x => x.blocked).map(x => normMac(x.mac)) : [];
    const cur = await getPauses(r.id);
    const p = pausable(want.map(x => ({ ...x, mac: normMac(x.mac) })), blocked, cur.list, self && normMac(self));
    skipped = p.skipped.map(x => x.name);
    for (const x of p.ok) {
      const rec = { mac: x.mac, name: x.name, until };
      const before = await getPauses(r.id);
      await savePauses(r.id, { ...before, list: addPauses(before.list, [rec]) });
      if (blocked.includes(x.mac)) { ok.push(rec); continue; } // موقوف منّا قبل ← نمدّد الوقت بس
      try { await d.blockDevice(x.mac, true, x.name); ok.push(rec); } catch (e) {
        // ممكن الأمر وصل والرد انقطع: نشيله من السجل بس لو تأكدنا إنه مو محظور
        why = short(e); failed.push(x.name);
        const now = d.getBlockedDevices ? await d.getBlockedDevices().catch(() => null) : null;
        if (now && !now.some(b => normMac(b.mac) === x.mac)) {
          const s = await getPauses(r.id);
          await savePauses(r.id, { ...s, list: s.list.filter(y => y.mac !== x.mac) });
        }
        diag(`[pause] block ✗ ${why}`);
      }
    }
    if (ok.length && d.blockCheck) {
      const on = await d.blockCheck(ok.map(x => x.mac)).catch(() => []);
      still = on.map(x => ok.find(o => o.mac === normMac(x.mac))?.name ?? x.mac); stillWhy = on[0]?.why;
    }
  }, { label: 'إيقاف النت' });
  if (ok.length && until) {
    const id = await endNotif(until);
    // مهمة الخلفية ترجّع النت لو الجوال على واي فاي الراوتر (النظام يقرر وقتها بالضبط)
    try { const m = await import('../tasks/monitor'); if (!(await m.isMonitorRegistered())) await m.startMonitor(15); } catch {}
    if (id) { const s = await getPauses(r.id); await savePauses(r.id, { ...s, notifs: [...s.notifs, { id, until }] }); }
  }
  return { ok, skipped, failed, why, still, stillWhy };
}

/** يرجّع النت للأجهزة المعطاة (من اللي وقّفناها بس). اللي فشل يبقى محفوظ للمرة الجاية */
export async function resumeNet(r: SavedRouter, macs: string[]): Promise<{ restored: number; left: number; why?: string }> {
  let restored = 0, left = 0, why: string | undefined;
  await routerWrite(r, async d => {
    if (!d.blockDevice) throw new Error('راوترك ما يسمح بإيقاف الأجهزة من التطبيق');
    for (const p of (await getPauses(r.id)).list.filter(x => macs.includes(x.mac))) {
      try {
        await d.blockDevice(p.mac, false, p.name);
        const s = await getPauses(r.id);
        await savePauses(r.id, { ...s, list: s.list.filter(x => x.mac !== p.mac) });
        restored++;
      } catch (e) { left++; why = short(e); diag(`[pause] unblock ✗ ${why}`); }
    }
  }, { label: 'رجوع النت' });
  const s = await getPauses(r.id);
  const gone = s.notifs.filter(n => !s.list.some(p => p.until === n.until));
  for (const n of gone) await cancel(n.id);
  if (gone.length && s.list.length) await savePauses(r.id, { ...s, notifs: s.notifs.filter(n => !gone.includes(n)) });
  return { restored, left, why };
}

let busy = false;
/** فتح التطبيق أو مهمة الخلفية: أي إيقاف خلص وقته ← يرجع النت */
export async function recoverPauses(): Promise<string | null> {
  if (busy) return null;
  busy = true;
  let n = 0;
  try {
    for (const r of await listRouters()) {
      const st = await getPauses(r.id);
      const due = expired(st.list, Date.now());
      if (!due.length || (st.hold && st.hold > Date.now())) continue;
      try { n += (await resumeNet(r, due.map(p => p.mac))).restored; } catch (e) {
        diag(`[pause] recover ✗ ${short(e)}`);
        if (AUTH_FAIL.test(String((e as any)?.message ?? e))) await savePauses(r.id, { ...(await getPauses(r.id)), hold: Date.now() + 60 * 60_000 }).catch(() => {});
      }
    }
  } finally { busy = false; }
  return n ? `خلص وقت الإيقاف، ورجع النت لـ ${n} ${n === 1 ? 'جهاز' : 'أجهزة'}` : null;
}

/** تذكير يومي لكل موعد شغّال. يرجّع false لو ما فيه إذن تنبيهات */
export async function scheduleSlots(slots: Slot[]): Promise<boolean> {
  for (const id of await getSlotNotifs()) await cancel(id);
  await saveSlotNotifs([]);
  const on = slots.filter(s => s.on);
  if (!on.length) return true;
  if (!(await hasNotifyPermission())) return false;
  await ensureAndroidChannel();
  const ids: string[] = [];
  for (const s of on) {
    const m = toMin(s.time);
    ids.push(await Notifications.scheduleNotificationAsync({
      content: { title: tr(`وقت ${s.name}`), body: tr('افتح Bandly ← العائلة عشان توقف النت عن الأجهزة'), sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: Math.floor(m / 60), minute: m % 60 },
    }));
    await saveSlotNotifs(ids);
  }
  return true;
}
