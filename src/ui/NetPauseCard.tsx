/** بطاقة «إيقاف النت» في العائلة: الأجهزة · المدة · أوقف الحين · الموقوف الحين · مواعيد الصلوات والنوم (تذكير) */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Switch } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet } from '../i18n';
import type { ConnectedDevice } from '../drivers/types';
import type { SavedRouter } from '../store/routers';
import { getPauses, getPicked, getSlots, savePicked, saveSlots } from '../store/netPause';
import { pauseNet, recoverPauses, resumeNet, scheduleSlots } from '../services/netPause';
import { selfLanIp } from '../services/selfIp';
import { reportError } from '../services/errors';
import { clock12, DURATIONS, dueSlot, expired, Pause, shiftTime, Slot } from '../utils/netPauseCore';
import { isSelf, normMac } from '../utils/gameNet';
import { requestNotifyPermission } from '../utils/notify';
import { haptic } from '../utils/haptic';
import { FONT } from './fonts';
import { Icon } from './Icon';
import { CardTitle, K, LVL, TechBtn, TechCard } from './TechKit';

const durText = (m: number) => (m ? `${m} دقيقة` : 'لين أرجّعه');

export function NetPauseCard({ info, devs, nameOf, onChange }: {
  info: SavedRouter; devs: ConnectedDevice[]; nameOf: (mac: string) => string; onChange: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [mins, setMins] = useState(30);
  const [list, setList] = useState<Pause[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selfIp, setSelfIp] = useState<string | undefined>();
  const [now, setNow] = useState(Date.now());
  const alive = useRef(true);
  const trying = useRef(0);
  const slotT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const slotQ = useRef<Promise<void>>(Promise.resolve());

  const reload = useCallback(async () => {
    const s = await getPauses(info.id);
    if (alive.current) { setList(s.list); setNow(Date.now()); }
    return s.list;
  }, [info.id]);

  useEffect(() => {
    alive.current = true;
    reload();
    getPicked(info.id).then(p => alive.current && setPicked(p));
    getSlots().then(x => alive.current && setSlots(x));
    selfLanIp(info.host).then(ip => alive.current && setSelfIp(ip)).catch(() => {});
    // خلص الوقت والشاشة مفتوحة ← يرجع النت (محاولة كل دقيقة لو الراوتر ما رد)
    const tick = async () => {
      setNow(Date.now());
      const l = await reload();
      if (!expired(l, Date.now()).length || Date.now() - trying.current < 60_000) return;
      trying.current = Date.now();
      const msg = await recoverPauses();
      if (msg && alive.current) { await reload(); onChange(); }
    };
    const t = setInterval(tick, 15_000);
    const sub = AppState.addEventListener('change', st => { if (st === 'active') tick(); });
    return () => { alive.current = false; clearInterval(t); sub.remove(); };
  }, [info.id, info.host, reload, onChange]);

  const mine = (d: ConnectedDevice) => isSelf({ mac: d.mac, name: d.name ?? '', ip: d.ip }, selfIp);
  const free = devs.filter(d => !d.blocked && !list.some(p => p.mac === normMac(d.mac)));
  const chosen = free.filter(d => picked.includes(normMac(d.mac)) && !mine(d));
  const toggle = (mac: string) => setPicked(p => {
    const n = p.includes(mac) ? p.filter(x => x !== mac) : [...p, mac];
    savePicked(info.id, n);
    return n;
  });

  const start = (m: number) => {
    if (!chosen.length) { Alert.alert('اختر الأجهزة', 'اختر جهاز واحد على الأقل من القائمة.'); return; }
    const names = chosen.map(d => nameOf(d.mac)).join('، ');
    const self = selfIp ? '' : '\n\nما قدرنا نعرف جوالك من القائمة. تأكد إنه مو منهم، لأنك لو وقّفته ما تقدر ترجّع النت منه.';
    const end = m ? 'لما يخلص الوقت افتح Bandly وأنت على واي فاي الراوتر عشان يرجع النت.' : 'النت يبقى موقوف لين ترجّعه من هنا.';
    Alert.alert('إيقاف النت؟', `${names}\n${durText(m)}\n\n${end}${self}`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'أوقف النت', style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          if (m) await requestNotifyPermission();
          const res = await pauseNet(info, chosen.map(d => ({ mac: d.mac, name: nameOf(d.mac) })), m, devs.find(mine)?.mac);
          if (res.failed.length || res.skipped.length) {
            Alert.alert(res.ok.length ? 'انوقف بعضها' : 'ما انوقف النت', [
              res.failed.length ? `ما انوقف: ${res.failed.join('، ')}${res.why ? `\n${res.why}` : ''}` : '',
              res.skipped.length ? `محظور من قبل فما تغيّر: ${res.skipped.join('، ')}` : '',
            ].filter(Boolean).join('\n\n'));
          } else haptic.success();
          if (res.failed.length) reportError('net-pause', res.why ?? 'failed', info);
        } catch (e: any) {
          reportError('net-pause', e, info);
          Alert.alert('ما انوقف النت', e?.message ?? String(e));
        } finally { if (alive.current) { setBusy(false); await reload(); onChange(); } }
      } }]);
  };
  const resume = async (macs: string[]) => {
    setBusy(true);
    try {
      const r = await resumeNet(info, macs);
      if (r.left) throw new Error(r.why || 'الراوتر ما رد');
      haptic.success();
    } catch (e: any) {
      reportError('net-pause', e, info);
      Alert.alert('ما رجع النت', `${e?.message ?? e}\n\nجرّب مرة ثانية، أو ألغِ الحظر من صفحة الأجهزة.`);
    } finally { if (alive.current) { setBusy(false); await reload(); onChange(); } }
  };

  const setSlot = async (id: string, patch: Partial<Slot>) => {
    const next = slots.map(x => (x.id === id ? { ...x, ...patch } : x));
    setSlots(next);
    if (patch.on && !(await requestNotifyPermission())) {
      Alert.alert('التنبيهات مقفلة', 'الموعد انحفظ، بس التذكير ما يوصلك لين تسمح بتنبيهات Bandly من إعدادات الجوال.');
    }
    // ضغطات ورا بعض على − / + ← نجدول مرة وحدة لما يوقف
    clearTimeout(slotT.current);
    slotT.current = setTimeout(() => {
      slotQ.current = slotQ.current.then(async () => { await saveSlots(next); await scheduleSlots(next); }).catch(e => { reportError('net-pause', e, info); });
    }, 500);
  };

  const due = dueSlot(slots, new Date(now));
  const left = (p: Pause) => (!p.until ? 'لين ترجّعه' : p.until <= now ? 'خلص الوقت' : `باقي ${Math.ceil((p.until - now) / 60_000)} دقيقة`);

  return (
    <TechCard>
      <CardTitle icon="clock" text="إيقاف النت" />
      <Text style={s.desc}>يوقف النت كامل عن الجهاز وقت الصلاة أو النوم أو المذاكرة، ويرجع بعد المدة.</Text>

      {list.length > 0 && (
        <View style={s.active}>
          <Text style={s.lbl}>موقوف الحين</Text>
          {list.map(p => (
            <View key={p.mac} style={s.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.name} numberOfLines={1}>{p.name || p.mac}</Text>
                <Text style={[s.small, p.until > 0 && p.until <= now && { color: LVL.poor.c }]}>{left(p)}</Text>
              </View>
              <TechBtn text="رجّع النت" icon="wifi" kind="line" flex={false} busy={busy} onPress={() => resume([p.mac])} />
            </View>
          ))}
          {list.length > 1 && <TechBtn text="رجّع النت للكل" icon="wifi" flex={false} busy={busy} onPress={() => resume(list.map(p => p.mac))} />}
        </View>
      )}

      <Text style={s.lbl}>الأجهزة</Text>
      {!free.length && <Text style={s.desc}>ما فيه أجهزة متصلة نقدر نوقفها.</Text>}
      {free.map(d => {
        const mac = normMac(d.mac), me = mine(d), on = !me && picked.includes(mac);
        return (
          <Pressable key={mac} onPress={() => toggle(mac)} disabled={me || busy} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: me }} accessibilityLabel={nameOf(d.mac)}
            style={[s.dev, on && s.devOn, me && { opacity: 0.55 }]}>
            <View style={[s.box, on && s.boxOn]}>{on && <Icon name="check" size={13} color="#ffffff" stroke={3} />}</View>
            <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>{nameOf(d.mac)}</Text>
            {me ? <Text style={s.small}>جوالك</Text> : !!d.ip && <Text style={s.ip}>{d.ip}</Text>}
          </Pressable>
        );
      })}

      <Text style={s.lbl}>المدة</Text>
      <View style={s.chips}>
        {DURATIONS.map(m => (
          <Pressable key={m} onPress={() => setMins(m)} accessibilityRole="button" accessibilityState={{ selected: mins === m }} style={[s.chip, mins === m && s.chipOn]}>
            <Text style={[s.chipT, mins === m && { color: '#ffffff' }]}>{durText(m)}</Text>
          </Pressable>
        ))}
      </View>
      {due && <View style={s.due}><Text style={s.dueT}>{due.id === 'sleep' ? '🌙' : '🕌'} {`وقت ${due.name} الحين`}</Text><TechBtn text={`أوقف ${durText(due.mins)}`} flex={false} busy={busy} onPress={() => start(due.mins)} /></View>}
      <TechBtn text={busy ? 'جاري التطبيق…' : 'أوقف النت الحين'} icon="power" flex={false} busy={busy} onPress={() => start(mins)} />

      <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.more}>
        <Text style={[s.lbl, { flex: 1 }]}>مواعيد الصلوات والنوم</Text>
        <Text style={s.small}>{open ? '▲' : '▼'}</Text>
      </Pressable>
      {open && (
        <>
          <Text style={s.desc}>اضبط الوقت حسب مدينتك. يوصلك تذكير كل يوم، وتوقف النت بضغطة.</Text>
          {slots.map(x => (
            <View key={x.id} style={s.slot}>
              <View style={s.row}>
                <Text style={[s.name, { flex: 1 }]}>{x.name}</Text>
                <Switch value={x.on} accessibilityLabel={x.name} onValueChange={on => setSlot(x.id, { on })}
                  trackColor={{ true: '#7C5CFF', false: '#a3add6' }} thumbColor="#ffffff" ios_backgroundColor="#a3add6" {...({ activeThumbColor: '#ffffff' } as object)} />
              </View>
              <View style={s.row}>
                <Pressable onPress={() => setSlot(x.id, { time: shiftTime(x.time, -5) })} accessibilityRole="button" accessibilityLabel="قدّم ٥ دقايق" style={s.step}><Text style={s.stepT}>−</Text></Pressable>
                <Text style={s.time}>{clock12(x.time)}</Text>
                <Pressable onPress={() => setSlot(x.id, { time: shiftTime(x.time, 5) })} accessibilityRole="button" accessibilityLabel="أخّر ٥ دقايق" style={s.step}><Text style={s.stepT}>+</Text></Pressable>
                <Pressable onPress={() => setSlot(x.id, { mins: DURATIONS[(DURATIONS.indexOf(x.mins) + 1) % DURATIONS.length] })} accessibilityRole="button" accessibilityLabel="غيّر المدة" style={[s.chip, { flexGrow: 1 }]}>
                  <Text style={s.chipT} numberOfLines={1}>{durText(x.mins)}</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </>
      )}
    </TechCard>
  );
}

const s = sheet({
  desc: { color: K.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  lbl: { color: K.text, fontSize: 13, fontWeight: '800', textAlign: 'right' },
  active: { backgroundColor: K.inner, borderRadius: 16, borderWidth: 1.5, borderColor: K.violet, padding: 10, gap: 8 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  name: { color: K.text, fontSize: 14, fontWeight: '800', textAlign: 'right' },
  small: { color: K.sub, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  ip: { color: K.sub, fontSize: 11, fontFamily: FONT.numSemi },
  dev: { minHeight: 48, flexDirection: 'row-reverse', alignItems: 'center', gap: 10, backgroundColor: K.inner, borderRadius: 14, borderWidth: 1.5, borderColor: K.line, paddingHorizontal: 12 },
  devOn: { borderColor: K.violet },
  box: { width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: K.sub, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: '#7C5CFF', borderColor: '#7C5CFF' },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, flexGrow: 1, flexBasis: '28%', alignItems: 'center', justifyContent: 'center', backgroundColor: K.inner, borderRadius: 14, borderWidth: 1.5, borderColor: K.line, paddingHorizontal: 8 },
  chipOn: { backgroundColor: '#5b2eff', borderColor: '#5b2eff' },
  chipT: { color: K.text, fontSize: 12.5, fontWeight: '800' },
  due: { backgroundColor: K.soft, borderRadius: 14, padding: 10, gap: 8 },
  dueT: { color: K.text, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  more: { minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: K.line, paddingTop: 6 },
  slot: { backgroundColor: K.inner, borderRadius: 14, borderWidth: 1.5, borderColor: K.line, padding: 10, gap: 8 },
  step: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: K.soft },
  stepT: { color: K.text, fontSize: 20, fontWeight: '800' },
  time: { color: K.text, fontSize: 15, fontWeight: '800', minWidth: 78, textAlign: 'center' },
});
