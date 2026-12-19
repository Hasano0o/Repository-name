/**
 * ZTE G5C نسخة Ooredoo — خدمات من كود صفحته نفسها (ملف عضو ١٩ ديسمبر ٢٠٢٦، BD_ORDTNG5CV1.0.0B07).
 * مفتوحة لهالموديل بس (profile.g5cPage). كل كتابة بعدها قراءة تتأكد.
 *
 *  إيقاف جهاز (wifi/station_info.js): قراءة queryDeviceAccessControlList ← AclMode/BlackMacList/…
 *    كتابة setDeviceAccessControlList AclMode "2" + القوائم (كل عنصر ينتهي بـ «;»)، الحد ٣٢، والقائمة البيضاء ما نلمسها
 *  لمبات الليل (adm/sleep_protection_mode.js): SET_DEVICE_LED بحقول led_night_mode_* (غير حقول MU5001)
 *  إعادة تشغيل مجدولة (adm/restart.js): FIX_TIME_REBOOT_SCHEDULE — القاعدة "2" = كل كم يوم (reboot_dod + reboot_hour2)
 *  أوقات ممنوعة لجهاز (wifi/station_info.js): «MAC;أيام+HH:MM,HH:MM,1;…» — أول قاعدة ADD وبعدها UPDATE، والمسح CLEAR.
 *    البداية لازم قبل النهاية ← فترة تعدّي نص الليل = قاعدتين. القراءة child_mac_0…9
 */
import type { LabItem, RouterExtras } from '../types';
import { noChange } from '../noChange';

export interface G5cIo {
  get(fields: string[]): Promise<Record<string, string>>;
  getRaw(field: string): Promise<Record<string, unknown> | null>;
  act(body: Record<string, string>): Promise<string>;
}
export interface G5cDevice { mac: string; ip?: string; name?: string }

const ok = (o: string) => /success/i.test(o);
const fail = (what: string, out: string) => new Error(`الراوتر رفض ${what} (${(out || 'بدون رد').replace(/\s+/g, ' ').slice(0, 60)})`);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const cut = (v: unknown) => { const a = String(v ?? '').split(';'); if (a[a.length - 1] === '') a.pop(); return a; };
const join = (a: string[]) => a.map(x => x + ';').join('');
const hhmm = (v: string | undefined, def: string) => {
  const m = /^(\d{1,2}):(\d{1,2})/.exec(v ?? '');
  return m ? `${m[1].padStart(2, '0')}:${m[2].padStart(2, '0')}` : def;
};
/** الراوتر يحدّث القراءة بعد لحظة من «success» */
async function settle(check: () => Promise<boolean>): Promise<boolean> {
  for (let i = 0; i < 5; i++) {
    if (await check().catch(() => false)) return true;
    await sleep(1500);
  }
  return false;
}

// ─── إيقاف جهاز ───
async function acl(io: G5cIo) {
  const r = await io.getRaw('queryDeviceAccessControlList');
  if (!r || r.AclMode === undefined || r.BlackMacList === undefined) throw noChange('الراوتر ما أعطانا قائمة الأجهزة الموقوفة — ما غيّرنا شي.');
  const names = cut(r.BlackNameList);
  return {
    mode: String(r.AclMode), white: String(r.WhiteMacList ?? ''), whiteNames: String(r.WhiteNameList ?? ''),
    list: cut(r.BlackMacList).filter(Boolean).map((mac, i) => ({ mac: mac.toUpperCase(), name: names[i] ?? '' })),
  };
}
export async function g5cBlocked(io: G5cIo) {
  const f = await acl(io);
  return f.mode === '2' ? f.list : [];
}
export async function g5cBlock(io: G5cIo, devices: () => Promise<G5cDevice[]>, mac: string, block: boolean, name = ''): Promise<void> {
  const f = await acl(io);
  if (f.mode === '1') throw noChange('فلتر الواي فاي في راوترك على «المسموح بس» — غيّره من صفحة الراوتر أول. ما غيّرنا شي.');
  const target = mac.toUpperCase();
  if (f.mode === '2' && f.list.some(x => x.mac === target) === block) return;
  // القائمة المحفوظة تبقى زي ما هي حتى لو الفلتر طافي: لو فيها أجهزة والفلتر طافي، تشغيله يوقفها كلها ← ننظّفها
  let list = (f.mode === '2' ? f.list : []).filter(x => x.mac !== target);
  if (block) {
    await notMe(io, devices, target);
    if (list.length >= 31) throw noChange('وصلت حد الأجهزة الموقوفة في الراوتر.');
    list = [...list, { mac: target, name: (name || target).replace(/[;,]/g, ' ').slice(0, 32) }];
  }
  const out = await io.act({
    goformId: 'setDeviceAccessControlList', AclMode: '2', WhiteMacList: f.white, BlackMacList: join(list.map(x => x.mac)),
    WhiteNameList: f.whiteNames, BlackNameList: join(list.map(x => x.name || x.mac)),
  });
  if (!ok(out)) throw fail(block ? 'إيقاف الجهاز' : 'رجوع الجهاز', out);
  if (!await settle(async () => (await g5cBlocked(io)).some(x => x.mac === target) === block)) {
    throw new Error(block ? 'الراوتر ما حفظ إيقاف الجهاز' : 'الراوتر ما رجّع النت للجهاز');
  }
}
async function notMe(io: G5cIo, devices: () => Promise<G5cDevice[]>, mac: string): Promise<void> {
  const ip = (await io.get(['user_ip_addr'])).user_ip_addr;
  const me = ip ? (await devices()).find(d => d.ip === ip) : undefined;
  if (me && me.mac.toUpperCase() === mac) throw noChange('هذا جوالك — ما نقدر نوقفه وأنت متصل منه.');
}

// ─── لمبات الليل ───
export async function g5cLed(io: G5cIo): Promise<RouterExtras['ledNight']> {
  const r = await io.get(['led_night_mode_switch', 'led_night_mode_start_time', 'led_night_mode_end_time']).catch(() => ({} as Record<string, string>));
  if (r.led_night_mode_switch !== '0' && r.led_night_mode_switch !== '1') return undefined;
  return { on: r.led_night_mode_switch === '1', start: hhmm(r.led_night_mode_start_time, '22:00'), end: hhmm(r.led_night_mode_end_time, '07:00') };
}
export async function g5cSetLed(io: G5cIo, on: boolean, start: string, end: string): Promise<void> {
  const body: Record<string, string> = { goformId: 'SET_DEVICE_LED', led_night_mode_switch: on ? '1' : '0' };
  if (on) Object.assign(body, { led_night_mode_start_time: hhmm(start, '22:00'), led_night_mode_end_time: hhmm(end, '07:00'), night_mode_close_all_led: '1' });
  const out = await io.act(body);
  if (!ok(out)) throw fail('وضع الليل', out);
  if (!await settle(async () => (await g5cLed(io))?.on === on)) throw new Error('الراوتر قبل الأمر بس ما حفظ وضع الليل');
}

// ─── إعادة تشغيل مجدولة ───
const RB = ['reboot_schedule_enable', 'reboot_schedule_mode', 'reboot_hour1', 'reboot_min1', 'reboot_hour2', 'reboot_min2',
  'reboot_timeframe_hours1', 'reboot_timeframe_hours2', 'reboot_dow', 'reboot_dod'];
const n0 = (v?: string) => { const n = parseInt(v ?? '', 10); return String(Number.isFinite(n) ? n : 0); };
export async function g5cSetReboot(io: G5cIo, ch: { on?: boolean; days?: string; hour?: string }): Promise<void> {
  const t = await io.get(['systime_mode', 'sntp_syn_done', 'nitz_sync_flag']);
  if (!/^(sntp|nitz|manual)$/.test(t.systime_mode ?? '') && t.sntp_syn_done !== '1' && t.nitz_sync_flag !== '1') {
    throw noChange('ساعة الراوتر ما انضبطت للحين — انتظر شوي بعد التشغيل وجرّب. ما غيّرنا شي.');
  }
  const r = await io.get(RB);
  if (r.reboot_schedule_enable !== '0' && r.reboot_schedule_enable !== '1') throw noChange('الراوتر ما أعطانا جدول إعادة التشغيل — ما غيّرنا شي.');
  const on = ch.on ?? r.reboot_schedule_enable === '1';
  // أول تشغيل من التطبيق (ما فيه قاعدة «كل كم يوم») ← كل يوم ٤ الفجر
  const ours = r.reboot_schedule_mode === '2' && Number(r.reboot_dod) >= 1;
  const days = ch.days ?? (ours ? n0(r.reboot_dod) : '1');
  const hour = ch.hour ?? (ours ? n0(r.reboot_hour2) : '4');
  const out = await io.act({
    goformId: 'FIX_TIME_REBOOT_SCHEDULE', reboot_schedule_enable: on ? '1' : '0',
    // الإطفاء يترك قاعدته مثل ما هي
    reboot_schedule_mode: on ? '2' : r.reboot_schedule_mode || '2',
    reboot_hour1: n0(r.reboot_hour1), reboot_min1: n0(r.reboot_min1),
    reboot_hour2: on ? hour : n0(r.reboot_hour2), reboot_min2: on ? '0' : n0(r.reboot_min2),
    reboot_timeframe_hours1: n0(r.reboot_timeframe_hours1), reboot_timeframe_hours2: n0(r.reboot_timeframe_hours2),
    reboot_dow: n0(r.reboot_dow), reboot_dod: on ? days : r.reboot_dod || '1',
  });
  if (!ok(out)) throw fail('جدولة إعادة التشغيل', out);
  const good = await settle(async () => {
    const a = await io.get(RB);
    return a.reboot_schedule_enable === (on ? '1' : '0') && (!on || (a.reboot_schedule_mode === '2' && n0(a.reboot_dod) === days && n0(a.reboot_hour2) === hour));
  });
  if (!good) throw new Error('الراوتر قبل الأمر بس ما حفظ الجدول');
}

// ─── أوقات ممنوعة لجهاز ───
const ALL = '0123456';
const night = (a: string, b: string) => [`${ALL}+${a},23:59,1`, `${ALL}+00:00,${b},1`];
export const G5C_TIMES: Record<string, { label: string; rules: string[] }> = {
  off: { label: 'بدون', rules: [] },
  n22: { label: '١٠ م – ٦ ص', rules: night('22:00', '06:00') },
  n00: { label: '١٢ – ٦ ص', rules: [`${ALL}+00:00,06:00,1`] },
};
/** «7:5» و«07:05» نفس الوقت — الراوتر ممكن يرجّعها بدون أصفار */
const normRule = (x: string) => {
  const m = /^(\d+)\+(\d+):(\d+),(\d+):(\d+),(\d)$/.exec(x.trim());
  if (!m) return x.trim();
  const p = (v: string) => v.padStart(2, '0');
  return `${[...m[1]].sort().join('')}+${p(m[2])}:${p(m[3])},${p(m[4])}:${p(m[5])},${m[6]}`;
};
export async function g5cTimes(io: G5cIo): Promise<Map<string, string[]>> {
  const keys = Array.from({ length: 10 }, (_, i) => 'child_mac_' + i);
  const r = await io.get(keys);
  const out = new Map<string, string[]>();
  for (const k of keys) {
    const [mac, ...rules] = cut(r[k]);
    if (mac) out.set(mac.toUpperCase(), rules.filter(Boolean).map(normRule));
  }
  return out;
}
export const g5cTimeKey = (rules: string[] | undefined): string =>
  Object.keys(G5C_TIMES).find(k => [...G5C_TIMES[k].rules].sort().join('|') === [...(rules ?? [])].sort().join('|')) ?? 'custom';
export async function g5cSetTime(io: G5cIo, devices: () => Promise<G5cDevice[]>, mac: string, key: string): Promise<void> {
  const want = G5C_TIMES[key]?.rules;
  if (!want) throw noChange('اختيار غير معروف — ما غيّرنا شي.');
  const target = mac.toUpperCase();
  const all = await g5cTimes(io);
  const cur = all.get(target) ?? [];
  if (g5cTimeKey(cur) === key) return;
  if (want.length) {
    await notMe(io, devices, target);
    if (g5cTimeKey(cur) === 'custom') throw noChange('هالجهاز عليه أوقات من صفحة الراوتر — اختر «بدون» أول لو تبي تبدّلها. ما غيّرنا شي.');
    if (!all.has(target) && all.size >= 10) throw noChange('وصلت الحد: ١٠ أجهزة عليها أوقات.');
  }
  const say = (o: string) => { if (!ok(o)) throw fail('أوقات الجهاز', o); };
  if (!want.length) say(await io.act({ goformId: 'CHILD_MAC_RULE_CLEAR', mac_addr: target }));
  else {
    if (!cur.length) say(await io.act({ goformId: 'CHILD_MAC_RULE_ADD', child_mac_rule_info: `${target};${want[0]};` }));
    if (cur.length || want.length > 1) say(await io.act({ goformId: 'CHILD_MAC_RULE_UPDATE', mac_addr: target, child_mac_rule_info: `${target};${join(want)}` }));
  }
  if (!await settle(async () => g5cTimeKey((await g5cTimes(io)).get(target)) === key)) throw new Error('الراوتر قبل الأمر بس ما حفظ أوقات الجهاز');
}

// ─── بطاقات «مزايا تجريبية» ───
export async function g5cLabs(io: G5cIo, devices: () => Promise<G5cDevice[]>): Promise<LabItem[]> {
  const out: LabItem[] = [];
  const r = await io.get(RB).catch(() => ({} as Record<string, string>));
  if (r.reboot_schedule_enable === '0' || r.reboot_schedule_enable === '1') {
    const on = r.reboot_schedule_enable === '1';
    const g = 'إعادة تشغيل مجدولة';
    out.push({ id: 'g5c-reboot', group: g, kind: 'toggle', cmd: 'FIX_TIME_REBOOT_SCHEDULE', value: on ? '1' : '0',
      title: 'الراوتر يعيد تشغيل نفسه', desc: 'من الراوتر نفسه — تشتغل حتى لو جوالك بعيد. النت يفصل وقتها كم دقيقة.' });
    if (on) {
      const ours = r.reboot_schedule_mode === '2';
      out.push({ id: 'g5c-reboot-days', group: g, kind: 'choice', cmd: 'FIX_TIME_REBOOT_SCHEDULE', title: 'كل كم يوم', value: ours ? n0(r.reboot_dod) : undefined,
        options: [{ value: '1', label: 'كل يوم' }, { value: '3', label: 'كل ٣ أيام' }, { value: '7', label: 'كل أسبوع' }] });
      out.push({ id: 'g5c-reboot-hour', group: g, kind: 'choice', cmd: 'FIX_TIME_REBOOT_SCHEDULE', title: 'الوقت', value: ours ? n0(r.reboot_hour2) : undefined,
        options: [{ value: '0', label: '١٢–٢ ص' }, { value: '2', label: '٢–٤ ص' }, { value: '4', label: '٤–٦ ص' }, { value: '14', label: '٢–٤ م' }] });
    }
  }
  const times = await g5cTimes(io).catch(() => null);
  if (times) {
    for (const d of (await devices().catch(() => [])).slice(0, 20)) {
      const mac = d.mac.toUpperCase();
      const key = g5cTimeKey(times.get(mac));
      out.push({ id: 'g5c-time:' + mac, group: 'وقت ممنوع لكل جهاز (يومياً)', kind: 'choice', cmd: 'CHILD_MAC_RULE_ADD',
        title: d.name || mac, desc: key === 'custom' ? 'عليه أوقات من صفحة الراوتر' : d.name ? mac : undefined, value: key,
        options: Object.entries(G5C_TIMES).map(([value, t]) => ({ value, label: t.label })) });
    }
  }
  return out;
}
export async function g5cRunLab(io: G5cIo, devices: () => Promise<G5cDevice[]>, id: string, value = ''): Promise<string | null> {
  if (id === 'g5c-reboot') { await g5cSetReboot(io, { on: value === '1' }); return 'تم'; }
  if (id === 'g5c-reboot-days' && /^(1|3|7)$/.test(value)) { await g5cSetReboot(io, { on: true, days: value }); return 'تم'; }
  if (id === 'g5c-reboot-hour' && /^(0|2|4|14)$/.test(value)) { await g5cSetReboot(io, { on: true, hour: value }); return 'تم'; }
  if (id.startsWith('g5c-time:')) { await g5cSetTime(io, devices, id.slice(9), value); return 'تم'; }
  return null;
}
