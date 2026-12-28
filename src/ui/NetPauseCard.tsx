/** بطاقة «إيقاف النت» في العائلة: الأجهزة · المدة · أوقف الحين · الموقوف الحين · مواعيد الصلوات والنوم (تذكير) */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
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
import { isDark } from './theme';
import { Panel } from './LockDeck';
import { CardHead, devGlyph, FK as K, SceneBtn, SG, Toggle, VBox, VIOLET } from './SceneKit';

/** ليلي: بطاقة وحدة فيها كل شي · نهاري: بطاقة لكل قسم (مثل صور حسن) */
const Outer = isDark ? Panel : View;
const Part = isDark ? View : Panel;
const durText = (m: number) => (m ? `${m} دقيقة` : 'حتى أعيده');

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
          if (res.failed.length || res.skipped.length || res.still.length) {
            Alert.alert(res.still.length && !res.failed.length ? 'النت لسا شغال عنده' : res.ok.length ? 'انوقف بعضها' : 'ما انوقف النت', [
              res.failed.length ? `ما انوقف: ${res.failed.join('، ')}${res.why ? `\n${res.why}` : ''}` : '',
              res.still.length ? `${res.still.join('، ')}\n${res.stillWhy ?? ''}` : '',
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
    <>
      <Panel>
        <CardHead icon={<VBox size={42}><SG n="stopwatch" size={28} color="#fff" w={1.9} /></VBox>} title="إيقاف الإنترنت"
          sub="يوقف النت كامل عن الجهاز وقت الصلاة أو النوم أو المذاكرة، ويرجع بعد المدة." />
      </Panel>

      {list.length > 0 && (
        <Panel line={K.onLine} style={{ gap: 8 }}>
          <Text style={s.lbl}>موقوف الحين</Text>
          {list.map(p => (
            <View key={p.mac} style={s.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.name} numberOfLines={1}>{p.name || p.mac}</Text>
                <Text style={[s.small, p.until > 0 && p.until <= now && { color: K.poor }]}>{left(p)}</Text>
              </View>
              <Pressable onPress={() => resume([p.mac])} disabled={busy} accessibilityRole="button" style={[s.back, busy && { opacity: 0.5 }]}>
                <Icon name="wifi" size={15} color={VIOLET} stroke={2.4} /><Text style={s.backT}>رجّع النت</Text>
              </Pressable>
            </View>
          ))}
          {list.length > 1 && <SceneBtn text="رجّع النت للكل" height={40} busy={busy} icon={<Icon name="wifi" size={18} color="#fff" stroke={2.4} />} onPress={() => resume(list.map(p => p.mac))} />}
        </Panel>
      )}

      <Outer style={{ gap: 9 }}>
        <Part style={{ gap: isDark ? 6 : 0 }}>
          <View style={[s.row, { marginBottom: 5 }]}>
            <SG n="monitor" size={25} color={VIOLET} w={2} />
            <Text style={[s.head, { flex: 1 }]}>الأجهزة المتصلة</Text>
            <View style={s.count}><Text style={s.countT}>{free.length === 1 ? 'جهاز واحد' : `${free.length} أجهزة`}</Text></View>
          </View>
          {!free.length && <Text style={s.desc}>ما فيه أجهزة متصلة نقدر نوقفها.</Text>}
          {free.map((d, i) => {
            const mac = normMac(d.mac), me = mine(d), on = !me && picked.includes(mac), nm = nameOf(d.mac);
            return (
              <Pressable key={mac} onPress={() => toggle(mac)} disabled={me || busy} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: me }} accessibilityLabel={nm}
                style={[s.dev, !isDark && i < free.length - 1 && !on && s.devLine, on && s.devOn, me && { opacity: 0.55 }]}>
                <View style={[s.box, on && s.boxOn]}>{on && <Icon name="check" size={12} color="#ffffff" stroke={3.4} />}</View>
                <SG n={devGlyph(nm)} size={18} color={isDark ? '#ffffff' : '#2a2f78'} w={2} />
                <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>{nm}</Text>
                {me ? <Text style={s.small}>جوالك</Text> : !!d.ip && <Text style={s.ip}>{d.ip}</Text>}
                <SG n="router" size={17} color={VIOLET} w={2} />
              </Pressable>
            );
          })}
        </Part>

        {isDark && <View style={s.div} />}
        <Part style={{ gap: 8 }}>
          <View style={s.row}>
            <Icon name="clock" size={20} color={VIOLET} stroke={2.3} />
            <Text style={[s.head, { fontSize: 14 }]}>المدة</Text>
          </View>
          <View style={s.chips}>
            {DURATIONS.map(m => {
              const on = mins === m;
              return (
                <Pressable key={m} onPress={() => setMins(m)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
                  <Text style={[s.chipT, on && { color: '#ffffff' }]} numberOfLines={1}>{durText(m)}</Text>
                  {!m && <SG n="infinity" size={17} color={on ? '#fff' : VIOLET} w={2.2} />}
                </Pressable>
              );
            })}
          </View>
          {due && <View style={s.due}><Text style={s.dueT}>{due.id === 'sleep' ? '🌙' : '🕌'} {`وقت ${due.name} الحين`}</Text><SceneBtn text={`أوقف ${durText(due.mins)}`} height={40} busy={busy} onPress={() => start(due.mins)} /></View>}
          <SceneBtn text={busy ? 'جاري التطبيق…' : 'إيقاف الإنترنت عن الجهاز'} height={44} busy={busy} onPress={() => start(mins)}
            colors={isDark ? ['#a078ff', '#7a4af0', '#5a25d0'] : ['#a585f8', '#5a35f0', '#1a9cf0']} icon={<Icon name="power" size={21} color="#fff" stroke={2.3} />} />
        </Part>

        <Part style={isDark ? undefined : { paddingVertical: 8 }}>
          <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={[s.row, isDark && s.more]}>
            <SG n="calendar" size={21} color={VIOLET} w={2} />
            <Text style={[s.lbl, { flex: 1 }]}>مواعيد الصلوات والنوم</Text>
            <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}><Icon name="chevron" size={16} color={K.text} stroke={3} /></View>
          </Pressable>
          {open && (
            <View style={{ gap: 8, marginTop: 8 }}>
              <Text style={s.desc}>اضبط الوقت حسب مدينتك. يوصلك تذكير كل يوم، وتوقف النت بضغطة.</Text>
              {slots.map(x => (
                <View key={x.id} style={s.slot}>
                  <View style={s.row}>
                    <Text style={[s.name, { flex: 1 }]}>{x.name}</Text>
                    <Toggle on={x.on} label={x.name} onPress={() => setSlot(x.id, { on: !x.on })} />
                  </View>
                  <View style={s.row}>
                    <Pressable onPress={() => setSlot(x.id, { time: shiftTime(x.time, -5) })} accessibilityRole="button" accessibilityLabel="قدّم ٥ دقايق" style={s.step}><Text style={s.stepT}>−</Text></Pressable>
                    <Text style={s.time}>{clock12(x.time)}</Text>
                    <Pressable onPress={() => setSlot(x.id, { time: shiftTime(x.time, 5) })} accessibilityRole="button" accessibilityLabel="أخّر ٥ دقايق" style={s.step}><Text style={s.stepT}>+</Text></Pressable>
                    <Pressable onPress={() => setSlot(x.id, { mins: DURATIONS[(DURATIONS.indexOf(x.mins) + 1) % DURATIONS.length] })} accessibilityRole="button" accessibilityLabel="غيّر المدة" style={[s.chip, { flexGrow: 1, minHeight: 40 }]}>
                      <Text style={s.chipT} numberOfLines={1}>{durText(x.mins)}</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Part>
      </Outer>
    </>
  );
}

const s = sheet({
  desc: { color: K.sub, fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
  lbl: { color: K.text, fontSize: 13.5, lineHeight: 21, fontWeight: '800', textAlign: 'right' },
  head: { color: K.text, fontSize: 15.5, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  count: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 2, backgroundColor: isDark ? '#22306e' : '#d3defb' },
  countT: { color: isDark ? '#fff' : '#3a28c0', fontSize: 11.5, lineHeight: 18, fontWeight: '800' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  name: { color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  small: { color: K.sub, fontSize: 11.5, fontWeight: '700', textAlign: 'right' },
  ip: { color: K.text, fontSize: 11.5, fontFamily: FONT.numSemi },
  dev: { minHeight: 36, flexDirection: 'row-reverse', alignItems: 'center', gap: 9, borderRadius: isDark ? 11 : 0, borderWidth: isDark ? 1.2 : 0, borderColor: K.line, backgroundColor: isDark ? '#071238' : 'transparent', paddingHorizontal: 9 },
  devLine: { borderBottomWidth: 1, borderColor: '#c9d5f0' },
  devOn: { borderWidth: 1.6, borderRadius: isDark ? 11 : 18, borderColor: isDark ? '#c079ff' : '#7a40ee', backgroundColor: isDark ? '#2a1470' : '#ecdffc' },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.8, borderColor: isDark ? '#4a5a98' : '#7f8ab0', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: isDark ? '#a05cff' : '#6a30e0', borderColor: isDark ? '#a05cff' : '#6a30e0' },
  div: { height: 1, backgroundColor: isDark ? '#3a5ab0' : '#c9d5f0' },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 },
  chip: { minHeight: 36, flexGrow: 1, flexBasis: '30%', flexDirection: 'row-reverse', gap: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#101c50' : '#fbfcff', borderRadius: 14, borderWidth: 1.3, borderColor: isDark ? '#2a3c80' : '#c9d5f2', paddingHorizontal: 6 },
  chipOn: { backgroundColor: isDark ? '#4a1cb8' : '#6a30e0', borderColor: isDark ? '#c79bff' : '#6a30e0' },
  chipT: { color: K.text, fontSize: 12.5, lineHeight: 19, fontWeight: '800' },
  due: { backgroundColor: K.soft, borderRadius: 14, padding: 10, gap: 8 },
  dueT: { color: K.text, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  more: { minHeight: 38, borderRadius: 12, backgroundColor: '#16235e', paddingHorizontal: 11 },
  slot: { backgroundColor: K.inner, borderRadius: 14, borderWidth: 1.2, borderColor: K.line, padding: 10, gap: 8 },
  step: { width: 42, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: K.soft },
  stepT: { color: K.text, fontSize: 20, fontWeight: '800' },
  time: { color: K.text, fontSize: 15, fontWeight: '800', minWidth: 78, textAlign: 'center' },
  back: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1.4, borderColor: VIOLET, paddingHorizontal: 13, minHeight: 36 },
  backT: { color: VIOLET, fontSize: 12.5, lineHeight: 19, fontWeight: '800' },
});
