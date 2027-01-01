/**
 * «مزايا تجريبية» (٢٨ نوفمبر — قرار حسن: «سوّ كل الميزات المكتشفة حتى لو بدون تجربة حقيقية، ولو طلع خطأ يظهر لنا ونصلحه»).
 * الشاشة عامة: كل درايفر يعرض اللي لقيناه في كود صفحته (getLabs) — تشغيل/إطفاء · خيارات · زر · قراءة.
 * أي فشل ← reportError(`lab-<id>`) باسم الأمر ورد الراوتر (data/errors.jsonl + تقرير) عشان نصلحه بالمسار الصحيح.
 * كل أمر من خلال routerWrite (قفل الراوتر — ما يتداخل مع المراقبة أو أمر ثاني).
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet } from 'react-native';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, useFocusEffect, Stack } from 'expo-router';
import { SavedRouter, getRouter, setPassword } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { reportError, sendSupportReport, diagText } from '../../src/services/errors';
import { devLab, UNLOCK_TEST_ID } from '../../src/utils/devLab';
import { UNLOCK_STEPS } from '../../src/drivers/zte/cellUnlockTest';
import { LabForm } from '../../src/ui/LabForm';
import { isNoChange } from '../../src/drivers/noChange';
import { forgetRejected } from '../../src/utils/savedPassGuard';
import { tr } from '../../src/i18n';
import { progress } from '../../src/ui/Progress';
import type { LabItem } from '../../src/drivers/types';
import type { ModInfo } from '../../src/drivers/mods';
import { ModCard } from '../../src/ui/ModCard';
import { savedMods } from '../../src/services/modScan';
import { fixesFor, reportVariant, markFail, markOk, noticesFor, ackNotice } from '../../src/services/labFix';
import type { FixedNotice } from '../../src/utils/labFixCore';
import { C, tBg } from '../../src/ui/theme';

export default function LabsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [items, setItems] = useState<LabItem[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [model, setModel] = useState('');
  const [mods, setMods] = useState<ModInfo | null>(null);
  const [fixed, setFixed] = useState<FixedNotice[]>([]);
  /** إعدادات صفحة الراوتر كاملة (Green Packet) — الأقسام مسكّرة وتنفتح بالضغط */
  const [full, setFull] = useState(false);
  const [openG, setOpenG] = useState<string | null>(null);

  const load = useCallback(async (r: SavedRouter) => {
    try {
      const { l, m, x, f } = await withSession(r, async d => ({
        f: !!d.labsAreSettings,
        x: d.getMods ? await d.getMods().catch(() => null) : null,
        l: d.getLabs ? await d.getLabs() : [],
        m: d.getDeviceDetails ? await d.getDeviceDetails().then(x => String(x.model ?? '')).catch(() => '') : '',
      }), false);
      setItems(l);
      setFull(f);
      setModel(m);
      const md = x ?? await savedMods(r.id);
      setMods(md && (md.kind === 'hidden-luci' || md.tools.length || md.other.length) ? md : null);
      setFixed(await noticesFor(r.id, r.driverId));
      setErr('');
    } catch (e: any) {
      setItems([]);
      setErr(e?.message ?? 'ما قدرنا نقرأ الراوتر');
      reportError('lab-list', e, r);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive) return;
      if (!r) { setErr('الراوتر غير موجود'); setItems([]); return; }
      setInfo(r);
      await load(r);
    })();
    return () => { alive = false; };
  }, [id, load]));

  const run = async (it: LabItem, value?: string) => {
    if (!info || busy) return;
    const go = async () => {
      setBusy(it.id);
      setNote(n => ({ ...n, [it.id]: { ok: true, msg: 'نطبّق…' } }));
      // تجربة المطوّر الطويلة: نافذة خطوات (الشاشة ما تنطفي) + تقرير كامل بالنتيجة
      const test = it.id === UNLOCK_TEST_ID;
      const track = test ? progress.start(it.title, UNLOCK_STEPS, 420) : null;
      if (track) {
        devLab.onStep = i => track.step(i);
        devLab.onNote = (m, x) => { track.note(m); if (x) track.extend(x); };
      }
      const finish = (msg: string) => {
        if (!track) return;
        devLab.onStep = undefined;
        devLab.onNote = undefined;
        track.end();
        Alert.alert(it.title, msg.split('\n')[0]);
        sendSupportReport(UNLOCK_TEST_ID, diagText(`${UNLOCK_TEST_ID}: ${msg}`, info), info)
          .then(sent => { if (!sent) reportError(UNLOCK_TEST_ID, new Error(msg), info); }).catch(() => {});
      };
      try {
        // الصيغة اللي نجحت عند أعضاء بنفس الراوتر أول (الإصلاح الذاتي — live-server/labfix.py)
        const prefer = (await fixesFor(info.driverId, model))[it.id.split(':')[0]];
        const res = await routerWrite(info, d => {
          if (!d.runLab) throw new Error('راوترك ما فيه هالميزة');
          return d.runLab(it.id, value, prefer);
        }, { label: it.title });
        const r = typeof res === 'object' && res ? res : { msg: res || undefined };
        if ('variant' in r && r.variant) reportVariant(info.driverId, model, it.id, r.variant);
        if ('savePassword' in r && r.savePassword) { await setPassword(info.id, r.savePassword); forgetRejected(info.host); }
        if ('url' in r && r.url) await Linking.openURL(r.url);
        markOk(info.id, info.driverId, it.id);
        setNote(n => ({ ...n, [it.id]: { ok: true, msg: r.msg || 'تم' } }));
        finish(r.msg || 'تم');
      } catch (e: any) {
        const m = String(e?.message ?? e);
        finish(m);
        // رفضناه قبل ما نرسل شي (خانة ناقصة…) — مو خطأ في الميزة ولا ينرسل
        if (isNoChange(e)) { setNote(n => ({ ...n, [it.id]: { ok: false, msg: m } })); return; }
        setNote(n => ({ ...n, [it.id]: { ok: false, msg: m + ' — وصلنا الخطأ ونصلحه' } }));
        markFail(info.id, info.driverId, it.id);
        reportError(`lab-${it.id.split(':')[0]}`, new Error(`${it.cmd ?? it.id}${value !== undefined && it.kind !== 'form' ? '=' + value : ''} · ${m}`), info);
      } finally {
        setBusy(null);
        await load(info);
      }
    };
    if (it.confirm) Alert.alert(it.title, it.confirm, [{ text: 'إلغاء', style: 'cancel' }, { text: 'كمّل', onPress: go }]);
    else go();
  };

  const groups: [string, LabItem[]][] = [];
  for (const it of items ?? []) {
    const g = groups.find(x => x[0] === it.group);
    if (g) g[1].push(it); else groups.push([it.group, [it]]);
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      {full && <Stack.Screen options={{ title: tr('كل إعدادات الراوتر') }} />}
      <View style={[s.banner, { backgroundColor: tBg('#fff6e8') }]}>
        <Text style={s.bannerTitle}>{full ? 'كل إعدادات الراوتر' : 'مزايا تجريبية 🧪'}</Text>
        {full ? <Text style={s.bannerTxt}>نفس إعدادات صفحة راوترك، واضغط أي قسم يفتح. لسا تجريبية: كل تغيير نقراه بعدها ونتأكد، ولو ما مشى الخطأ يوصلنا ونصلحه.</Text> : <Text style={s.bannerTxt}>ميزات لقيناها في صفحة راوترك نفسه وأضفناها قبل ما تنجرّب على كل الموديلات. لو وحدة ما مشت، الخطأ يوصلنا تلقائي ونصلحها.</Text>}
      </View>

      {fixed.map(f => (
        <View key={f.key} style={[s.banner, { backgroundColor: tBg('#e8f8f0') }]}>
          <Text style={s.bannerTitle}>انصلحت — جرّبها ✅</Text>
          <Text style={s.bannerTxt}>{f.note}</Text>
          <Pressable onPress={() => { ackNotice(f.key); setFixed(x => x.filter(y => y.key !== f.key)); }} accessibilityRole="button" style={[s.btn, { alignSelf: 'flex-start', marginTop: 8 }]}>
            <Text style={s.btnTxt}>تمام</Text>
          </Pressable>
        </View>
      ))}

      {!!mods && <ModCard info={mods} />}

      {items === null && <ActivityIndicator style={{ marginTop: 30 }} color={C.blue} />}
      {!!err && <Text style={s.err}>{err}</Text>}
      {items !== null && !items.length && !err && !mods && <Text style={s.empty}>ما لقينا مزايا تجريبية لراوترك للحين.</Text>}

      {groups.map(([g, list]) => (
        <View key={g} style={s.card}>
          {full ? (
            <Pressable onPress={() => setOpenG(x => (x === g ? null : g))} accessibilityRole="button" accessibilityState={{ expanded: openG === g }} style={s.head}>
              <Text style={s.headTxt}>{g}</Text>
              <Text style={s.headSign}>{openG === g ? '−' : '+'}</Text>
            </Pressable>
          ) : <Text style={s.group}>{g}</Text>}
          {(!full || openG === g) && list.map(it => {
            const n = note[it.id];
            const on = it.value === '1';
            return (
              <View key={it.id} style={s.item}>
                <View style={s.row}>
                  <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    <Text style={s.title}>{it.title}</Text>
                    {!!it.desc && <Text style={s.desc}>{it.desc}</Text>}
                  </View>
                  {busy === it.id && <ActivityIndicator color={C.blue} style={{ marginLeft: 8 }} />}
                  {it.kind === 'toggle' && busy !== it.id && (
                    <Pressable onPress={() => run(it, on ? '0' : '1')} accessibilityRole="switch" accessibilityState={{ checked: on }}
                      style={[s.switch, { backgroundColor: on ? C.blue : C.track }]}>
                      <View style={[s.knob, on ? { left: 22 } : { left: 2 }]} />
                    </Pressable>
                  )}
                  {it.kind === 'action' && busy !== it.id && (
                    <Pressable onPress={() => run(it)} accessibilityRole="button" style={s.btn}><Text style={s.btnTxt}>{it.btn ?? 'شغّل'}</Text></Pressable>
                  )}
                </View>
                {it.kind === 'form' && <LabForm item={it} disabled={!!busy} onSubmit={v => run(it, v)} />}
                {it.kind === 'choice' && (
                  <View style={s.opts}>
                    {(it.options ?? []).map(o => {
                      const sel = it.value === o.value;
                      return (
                        <Pressable key={o.value} disabled={!!busy} onPress={() => run(it, o.value)} accessibilityRole="button"
                          style={[s.opt, sel && { backgroundColor: C.blue, borderColor: C.blue }]}>
                          <Text style={[s.optTxt, sel && { color: '#fff' }]}>{o.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {!!it.rows?.length && (
                  <View style={s.rows}>
                    {it.rows.map((r, i) => (
                      <View key={i} style={s.kv}>
                        <Text style={s.kvV} numberOfLines={1}>{r.value}</Text>
                        <Text style={s.kvK} numberOfLines={1}>{r.label}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {!!n && <Text style={[s.note, { color: n.ok ? '#12b76a' : '#e5484d' }]}>{n.msg}</Text>}
              </View>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  banner: { borderRadius: 16, padding: 14, marginBottom: 14 },
  bannerTitle: { fontSize: 16, fontWeight: '800', color: C.text, textAlign: 'right' },
  bannerTxt: { fontSize: 13, color: C.sub, textAlign: 'right', marginTop: 4, lineHeight: 20 },
  err: { color: '#e5484d', textAlign: 'center', marginTop: 16 },
  empty: { color: C.sub, textAlign: 'center', marginTop: 24 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.cardBorder, padding: 14, marginBottom: 12 },
  group: { fontSize: 13, fontWeight: '800', color: C.blue, textAlign: 'right', marginBottom: 6 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  headTxt: { fontSize: 15, fontWeight: '800', color: C.text, textAlign: 'right', flexShrink: 1 },
  headSign: { fontSize: 22, fontWeight: '700', color: C.blue, paddingHorizontal: 6 },
  item: { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  title: { fontSize: 15, fontWeight: '700', color: C.text, textAlign: 'right' },
  desc: { fontSize: 12, color: C.sub, textAlign: 'right', marginTop: 2, lineHeight: 18 },
  switch: { width: 46, height: 26, borderRadius: 13 },
  knob: { position: 'absolute', top: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  btn: { backgroundColor: C.blue, borderRadius: 999, paddingHorizontal: 16, minHeight: 36, justifyContent: 'center' },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: 13 },
  opts: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  opt: { borderWidth: 1, borderColor: C.cardBorder, borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  optTxt: { fontSize: 13, color: C.text, fontWeight: '600' },
  rows: { marginTop: 8, backgroundColor: C.rowBg, borderRadius: 10, padding: 8 },
  kv: { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8, paddingVertical: 2 },
  kvK: { fontSize: 12, color: C.sub, flexShrink: 1 },
  kvV: { fontSize: 12, color: C.text, fontWeight: '600', flexShrink: 1 },
  note: { fontSize: 12, textAlign: 'right', marginTop: 6 },
});
