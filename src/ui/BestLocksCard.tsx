/**
 * «إعداداتي الممتازة» في صفحة الراوتر (١٢ ديسمبر — طلب حسن): الترددات والأبراج اللي ثبتت ممتازة ١٠ دقايق
 * تنحفظ لحالها (services/bestLocks)، والعضو يرجّعها بضغطة «رجّعه» — نكتبها ونقرأ الراوتر بعدها ونتأكد.
 * قبل أول حفظ تطلع سطر تعريف صغير (١٣ ديسمبر).
 */
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Switch } from 'react-native';
import { View, Text, Pressable, TextInput } from '../i18n/rn';
import { useFocusEffect, router, type Href } from 'expo-router';
import type { SavedRouter } from '../store/routers';
import { getBestLocks, getBestPending, getFind, type BestFound } from '../store/bestLocks';
import { restoreBest, deleteBest, checkBest, canSaveBest, setBestPlace, saveCurrentBest } from '../services/bestLocks';
import { requirePro } from './proGate';
import { findBest, lockFound, lockAndSave, dismissFound, setAutoBest } from '../services/bestFind';
import { PLACES, TAG_TEXT, HOLD_MS, type BestLock, type BestPending } from '../utils/bestLocksCore';
import { C, isDark, tBg, tBd, tFg } from './theme';
import { CornerWave, NeonCard, StarStage } from './HomeArt';
import { Icon } from './Icon';
import { EN_MODE, sheet, tr } from '../i18n';

const ago = (t: number) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60_000));
  if (m < 60) return `قبل ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `قبل ${h} ساعة`;
  return `قبل ${Math.round(h / 24)} يوم`;
};

/** 📍 المكان: سطر صغير، وبالضغط تطلع الأماكن الجاهزة أو يكتب مكانه */
function PlacePick({ place, onPick }: { place?: string; onPick: (p?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [txt, setTxt] = useState('');
  const pick = (p?: string) => { setOpen(false); setTxt(''); onPick(p); };
  return (
    <View style={s.place}>
      <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button" hitSlop={6} style={[s.placeBtn, { backgroundColor: tBg('#e8efff') }]}>
        <Text style={[s.placeTxt, { color: tFg('#1d4fd8') }]} numberOfLines={1}>{place ? `📍 ${place}` : '📍 حدد المكان'}</Text>
      </Pressable>
      {open && (
        <View style={s.places}>
          {PLACES.map(p => (
            <Pressable key={p} onPress={() => pick(p)} accessibilityRole="button" style={[s.placeChip, { borderColor: tBd('#f3d27a') }, p === place ? { backgroundColor: tBg('#ffefc7') } : null]}>
              <Text style={s.placeTxt}>{p}</Text>
            </Pressable>
          ))}
          <TextInput value={txt} onChangeText={setTxt} onSubmitEditing={() => { if (txt.trim()) pick(txt.trim()); }} maxLength={20} returnKeyType="done"
            placeholder="مكان ثاني" placeholderTextColor={C.sub} style={[s.placeIn, { borderColor: tBd('#f3d27a') }]} />
          {!!txt.trim() && <Pressable onPress={() => pick(txt.trim())} accessibilityRole="button" style={s.placeSave}><Text style={s.goTxt}>حفظ</Text></Pressable>}
          {!!place && <Pressable onPress={() => pick(undefined)} accessibilityRole="button" style={s.placeChip}><Text style={s.placeTxt}>شيل المكان</Text></Pressable>}
        </View>
      )}
    </View>
  );
}

/** الصفحة مفتوحة ← نفحص كل دقيقتين (كان ينتظر مهمة الخلفية، وهي طافية عند أغلب الأعضاء).
 * يشتغل من صفحة الراوتر (الزر) ومن شاشة «إعداداتي الممتازة» — الفحص نفسه ما يتكرر (checking/running). */
function useBestWatch(r: SavedRouter, load: () => Promise<void>, onApplied?: () => void) {
  useFocusEffect(useCallback(() => {
    load().catch(() => {});
    let here = true;
    const go = async () => {
      if (AppState.currentState !== 'active') return;
      const a = await checkBest(r).catch(() => false);
      const b = await findBest(r, () => here && AppState.currentState === 'active').catch(() => false);
      if ((a || b) && here) { await load(); if (b) onApplied?.(); }
    };
    const first = setTimeout(go, 15_000);
    const iv = setInterval(go, 2 * 60_000);
    return () => { here = false; clearTimeout(first); clearInterval(iv); };
  }, [load, r]));
}

/** ٢١ ديسمبر (حسن: «ما أبغاها في الصفحة الرئيسية، زر فقط يحول لها»): سطر صغير في صفحة الراوتر يفتح شاشة الإعدادات */
export function BestLocksEntry({ r, onApplied, tint }: { r: SavedRouter; onApplied?: () => void; tint?: string }) {
  const [n, setN] = useState(0);
  const [found, setFound] = useState<BestFound | null>(null);
  const load = useCallback(async () => {
    const [l, f] = await Promise.all([getBestLocks(r.id), getFind(r.id)]);
    setN(l.filter(b => b.state.driver === r.driverId).length);
    setFound(f.found && !f.found.locked && Date.now() - f.found.at < 24 * 3600_000 ? f.found : null);
  }, [r]);
  useBestWatch(r, load, onApplied);
  if (!canSaveBest(r)) return null;
  const sub = found ? (found.grade === 'excellent' ? `لقينا لك تردد ممتاز: ${found.key}` : `لقينا لك تردد جيد: ${found.key}`) : n ? `${n} محفوظ — رجّعه بضغطة` : 'احفظ التثبيت اللي يعجبك وترجّعه بعدين';
  return <BestEntryView n={n} found={!!found} sub={sub} tint={tint} onPress={() => router.push(`/best/${r.id}` as Href)} />;
}

/** الشكل (تصميم حسن ٢٨ ديسمبر): نجمة على منصتها، وآخر كلمة بالعنوان ملوّنة */
export function BestEntryView({ n, found, sub, tint, onPress }: { n: number; found: boolean; sub: string; tint?: string; onPress: () => void }) {
  const title = tr('إعداداتي الممتازة'), cut = title.lastIndexOf(' ') + 1;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.85 }}>
      <NeonCard glow={found ? '#12b76a' : '#6a4bff'} tint={found ? undefined : tint} bg={<CornerWave />}
        edge={found ? ['#3ee08a', '#0a9d5c'] : isDark ? ['#2aa6ff', '#6a5cff', '#e05bff'] : ['#8fc0ff', '#a9b4ff', '#d3a6ff']}
        panel={isDark ? ['#06205c', '#070b34', '#1a0a4a'] : ['#ffffff', '#f7f8ff', '#f1ebff']}>
        <View style={s.eRow}>
          <StarStage w={54} />
          <View style={s.eTxt}>
            <Text style={s.eTitle} numberOfLines={1} maxFontSizeMultiplier={1.15}>{title.slice(0, cut)}<Text style={s.eHi}>{title.slice(cut)}</Text></Text>
            <Text style={[s.eSub, found && { color: isDark ? '#5ff0a8' : '#0a7d4f' }]} numberOfLines={2} maxFontSizeMultiplier={1.15}>{sub}</Text>
          </View>
          {(found || n > 0) && <Text style={[s.badge, { backgroundColor: found ? '#0a7d4f' : isDark ? '#7a35ea' : '#6d2fe0' }]}>{found ? 'جديد' : n}</Text>}
          <View style={s.eGo}><View style={{ transform: [{ rotate: EN_MODE ? '0deg' : '180deg' }] }}><Icon name="chevron" size={16} color={isDark ? '#ffffff' : '#3a1fa8'} stroke={3} /></View></View>
        </View>
      </NeonCard>
    </Pressable>
  );
}

export function BestLocksCard({ r, onApplied }: { r: SavedRouter; onApplied?: () => void }) {
  const [list, setList] = useState<BestLock[]>([]);
  const [pend, setPend] = useState<BestPending | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [found, setFound] = useState<BestFound | null>(null);
  const [auto, setAuto] = useState(false);

  const load = useCallback(async () => {
    const [l, p, f] = await Promise.all([getBestLocks(r.id), getBestPending(r.id), getFind(r.id)]);
    setList(l.filter(b => b.state.driver === r.driverId));
    setPend(p && p.state.driver === r.driverId ? p : null);
    setAuto(f.auto);
    // الاقتراح يوم واحد، و«ثبّتناه» يوم — بعدها معلومة قديمة
    setFound(f.found && Date.now() - f.found.at < 24 * 3600_000 ? f.found : null);
  }, [r]);
  useBestWatch(r, load, onApplied);

  // ١٣ ديسمبر (حسن: «وين ألقاها؟»): تبان دايماً — قبل أول حفظ سطر صغير يعرّف العضو مكانها
  if (!canSaveBest(r)) return null;

  const lockNow = async (b: BestFound) => {
    setBusy('find');
    try {
      const res = await lockFound(r, b);
      Alert.alert(res.ok ? 'تم ✓' : 'ما ثبت', res.msg);
      onApplied?.();
    } catch (e: any) {
      Alert.alert('ما ثبت', String(e?.message ?? e));
    } finally { setBusy(null); load().catch(() => {}); }
  };
  const lockSave = async (b: BestFound) => {
    setBusy('save');
    try {
      const res = await lockAndSave(r, b);
      Alert.alert(res.ok ? 'تم ✓' : 'ما انحفظ', res.msg);
      onApplied?.();
    } catch (e: any) {
      Alert.alert('ما انحفظ', String(e?.message ?? e));
    } finally { setBusy(null); load().catch(() => {}); }
  };
  // زر «احفظ إعدادي الحين»: يحفظ المثبّت الحين بضغطة (قبل كان ينتظر ١٠ دقايق لحاله والبطاقة فاضية)
  const saveNow = async () => {
    if (!requirePro('best')) return;
    setBusy('save');
    try {
      const res = await saveCurrentBest(r);
      const o = res.offer;
      if (o) {
        Alert.alert('راوترك على التلقائي', `أنت الحين على «${o.key}». نثبّته لك ونحفظه؟\nالنت يقطع ثواني، ولو طلع أضعف نرجّعك للتلقائي.`, [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'ثبّته واحفظه', onPress: () => { lockSave(o); } },
        ]);
        return;
      }
      Alert.alert(res.ok ? 'تم ✓' : 'ما انحفظ', res.msg);
    } catch (e: any) {
      Alert.alert('ما انحفظ', String(e?.message ?? e));
    } finally { setBusy(null); load().catch(() => {}); }
  };
  const saveBtn = (
    <Pressable onPress={saveNow} disabled={!!busy} accessibilityRole="button" style={[s.saveBtn, busy && busy !== 'save' ? { opacity: 0.5 } : null]}>
      {busy === 'save' ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.goTxt}>💾 احفظ إعدادي الحين</Text>}
    </Pressable>
  );
  const toggleAuto = (v: boolean) => {
    const set = () => { setAuto(v); setAutoBest(r, v).catch(() => {}); };
    if (!v) { set(); return; }
    Alert.alert('ثبّت الأفضل لحاله', 'لما نلقى أقوى تردد وصفحة الراوتر مفتوحة نثبّته لحاله. النت يقطع ثواني وقت التثبيت، ولو طلع أضعف نرجّع إعدادك.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'شغّله', onPress: set },
    ]);
  };

  const wrap = (card: ReactNode) => (
    <>
      {found && (
        <View style={[s.found, { backgroundColor: tBg('#e3f7ee'), borderColor: tBd('#7fd6ae') }]}>
          <View style={s.info}>
            <Text style={s.title}>{found.locked
              ? (found.grade === 'excellent' ? 'لقينا لك تردد ممتاز وثبّتناه ✓' : 'لقينا لك تردد جيد وثبّتناه ✓')
              : (found.grade === 'excellent' ? 'لقينا لك تردد ممتاز' : 'لقينا لك تردد جيد')}</Text>
            <Text style={s.label}>{found.key}</Text>
            <Text style={s.hint}>{found.of > 1 ? `الأقوى من ${found.of} تركيبات شفناها على راوترك` : 'إشارته ثابتة على راوترك من ١٠ دقايق وأكثر'}</Text>
            <View style={s.chips}>
              {found.sinr !== undefined && <Text style={[s.chip, { color: tFg('#0a7d4f'), backgroundColor: C.card }]}>SINR {Math.round(found.sinr)}</Text>}
              {found.rsrp !== undefined && <Text style={[s.chip, { color: tFg('#1d4fd8'), backgroundColor: C.card }]}>RSRP {Math.round(found.rsrp)}</Text>}
            </View>
          </View>
          <View style={s.btns}>
            {!found.locked && (
              <Pressable onPress={() => lockNow(found)} disabled={!!busy} accessibilityRole="button" style={[s.go, { backgroundColor: '#0a7d4f' }]}>
                {busy === 'find' ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.goTxt}>ثبّته</Text>}
              </Pressable>
            )}
            <Pressable onPress={() => { dismissFound(r).then(load).catch(() => {}); }} disabled={!!busy} accessibilityRole="button" accessibilityLabel="إخفاء" hitSlop={8} style={s.del}>
              <Text style={s.delTxt}>✕</Text>
            </Pressable>
          </View>
        </View>
      )}
      {card}
    </>
  );
  const autoRow = (
    <View style={[s.auto, { borderColor: tBd('#f0e2b8') }]}>
      <View style={s.info}>
        <Text style={s.label}>ثبّت الأفضل لحاله</Text>
        <Text style={s.hint}>نراقب ترددات راوترك ونثبّت الأقوى لما نلقاه</Text>
      </View>
      <Switch value={auto} onValueChange={toggleAuto} trackColor={{ true: '#e39a00', false: C.cardBorder }} accessibilityLabel="ثبّت الأفضل لحاله" />
    </View>
  );

  if (!list.length && !pend) {
    return wrap(
      <View style={[s.card, { backgroundColor: tBg('#fff8e6'), borderColor: tBd('#f3d27a') }]}>
       <View style={s.empty}>
        <Text style={s.emptyIcon}>⭐</Text>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={s.title}>إعداداتي الممتازة</Text>
          <Text style={s.hint}>ثبّت تردد أو برج يعجبك واضغط «احفظ إعدادي الحين» — بعدين ترجّعه بضغطة. ولو بقت إشارته جيدة ١٠ دقايق ينحفظ لحاله.</Text>
        </View>
       </View>
       {saveBtn}
       {autoRow}
      </View>,
    );
  }

  const restore = (b: BestLock) => {
    Alert.alert('رجّع الإعداد الممتاز', `بنرجّع «${b.label}»\n${b.state.summary}\n\nنقيس قبل وبعد، ولو طلع أضعف من اللي عندك الحين نرجّعك تلقائياً.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'رجّعه', onPress: async () => {
          setBusy(b.id); setStatus('');
          try {
            const res = await restoreBest(r, b, t => setStatus(t));
            Alert.alert(res.ok ? 'تم ✓' : 'ما رجع', res.msg);
            if (res.ok) onApplied?.();
          } catch (e: any) {
            Alert.alert('ما رجع', String(e?.message ?? e));
          } finally {
            setBusy(null); setStatus(''); load().catch(() => {});
          }
        },
      },
    ]);
  };
  const remove = (b: BestLock) => {
    Alert.alert('حذف الإعداد', `نحذف «${b.label}» من إعداداتك الممتازة؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'احذف', style: 'destructive', onPress: () => { deleteBest(r, b.id).then(load).catch(() => {}); } },
    ]);
  };

  const left = pend ? Math.max(1, Math.ceil((pend.at + HOLD_MS - Date.now()) / 60_000)) : 0;

  return wrap(
    <View style={[s.card, { backgroundColor: tBg('#fff8e6'), borderColor: tBd('#f3d27a') }]}>
      <View style={s.head}>
        <Text style={s.title}>⭐ إعداداتي الممتازة</Text>
        <Text style={s.hint}>تنحفظ لحالها لما إشارة التثبيت تثبت جيدة أو ممتازة</Text>
      </View>

      {pend && (
        <View style={[s.pend, { backgroundColor: tBg('#eef4ff') }]}>
          <Text style={s.pendTxt} numberOfLines={2}>
            {left > 0 && Date.now() - pend.at < HOLD_MS
              ? `نراقب «${pend.label}» — لو ثبتت إشارته جيدة ينحفظ بعد ${left} دقيقة`
              : `نراقب «${pend.label}» — ينحفظ مع الفحص الجاي لو بقت إشارته جيدة`}
          </Text>
          <PlacePick place={pend.place} onPick={p => { setBestPlace(r, null, p).then(load).catch(() => {}); }} />
        </View>
      )}

      {list.map(b => (
        <View key={b.id} style={[s.row, { borderColor: tBd('#f0e2b8') }]}>
          <View style={s.info}>
            <Text style={s.label} numberOfLines={1}>{b.label}</Text>
            <Text style={s.sum} numberOfLines={2}>{b.state.summary}</Text>
            <View style={s.chips}>
              {b.held.sinr !== undefined && <Text style={[s.chip, { color: tFg('#0a7d4f'), backgroundColor: tBg('#e3f7ee') }]}>SINR {Math.round(b.held.sinr)}</Text>}
              {b.held.rsrp !== undefined && <Text style={[s.chip, { color: tFg('#1d4fd8'), backgroundColor: tBg('#e8efff') }]}>RSRP {Math.round(b.held.rsrp)}</Text>}
              {b.held.pci ? <Text style={[s.chip, { color: C.sub, backgroundColor: tBg('#f1f1f4') }]}>خلية {b.held.pci}</Text> : null}
              {b.tags.map(t => <Text key={t} style={[s.chip, { color: tFg('#9a5b00'), backgroundColor: tBg('#ffefc7') }]}>{TAG_TEXT[t]}</Text>)}
            </View>
            <Text style={s.when}>{ago(b.at)}{b.uses ? ` · رجّعته ${b.uses} مرة` : ''}</Text>
            <PlacePick place={b.place} onPick={p => { setBestPlace(r, b.id, p).then(load).catch(() => {}); }} />
          </View>
          <View style={s.btns}>
            <Pressable onPress={() => restore(b)} disabled={!!busy} accessibilityRole="button" style={[s.go, busy && busy !== b.id ? { opacity: 0.5 } : null]}>
              {busy === b.id ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.goTxt}>رجّعه</Text>}
            </Pressable>
            <Pressable onPress={() => remove(b)} disabled={!!busy} accessibilityRole="button" accessibilityLabel="حذف" hitSlop={8} style={s.del}>
              <Text style={s.delTxt}>✕</Text>
            </Pressable>
          </View>
        </View>
      ))}
      {!!status && <Text style={s.status} numberOfLines={2}>{status}</Text>}
      {saveBtn}
      {autoRow}
    </View>,
  );
}

const s = sheet({
  card: { borderRadius: 16, borderWidth: 1, padding: 12, marginBottom: 12 },
  head: { alignItems: 'flex-end', marginBottom: 6 },
  title: { fontSize: 15, fontWeight: '800', color: C.text, textAlign: 'right' },
  hint: { fontSize: 11, color: C.sub, textAlign: 'right', marginTop: 1, alignSelf: 'stretch' },
  pend: { borderRadius: 10, padding: 8, marginBottom: 6 },
  pendTxt: { fontSize: 12, color: C.text, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderTopWidth: 1, paddingTop: 8, marginTop: 6 },
  info: { flex: 1, alignItems: 'flex-end' },
  label: { fontSize: 13, fontWeight: '800', color: C.text, textAlign: 'right' },
  sum: { fontSize: 11, color: C.sub, textAlign: 'right', marginTop: 1, alignSelf: 'stretch' },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  chip: { fontSize: 10, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  when: { fontSize: 10, color: C.sub, textAlign: 'right', marginTop: 3, alignSelf: 'stretch' },
  btns: { alignItems: 'center', gap: 4 },
  go: { backgroundColor: '#e39a00', borderRadius: 12, minWidth: 64, height: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  goTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  del: { width: 36, height: 28, alignItems: 'center', justifyContent: 'center' },
  delTxt: { fontSize: 13, color: C.sub },
  status: { fontSize: 11, color: C.sub, textAlign: 'right', marginTop: 6 },
  empty: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  found: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 16, borderWidth: 1, padding: 12, marginBottom: 8 },
  auto: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderTopWidth: 1, paddingTop: 8, marginTop: 10 },
  place: { alignItems: 'flex-end', marginTop: 6, alignSelf: 'stretch' },
  placeBtn: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  placeTxt: { fontSize: 12, fontWeight: '700', color: C.text },
  places: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  placeChip: { borderWidth: 1, borderColor: C.cardBorder, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  placeIn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, minWidth: 92, fontSize: 12, color: C.text, textAlign: 'right' },
  placeSave: { backgroundColor: '#e39a00', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  emptyIcon: { fontSize: 22 },
  eRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9 },
  eTxt: { flex: 1, minWidth: 0 },
  eTitle: { color: isDark ? '#ffffff' : '#150f5c', fontSize: 17, lineHeight: 27, fontWeight: '800', textAlign: 'right' },
  eHi: { color: isDark ? '#c295ff' : '#6d2fe0', fontWeight: '800' },
  eSub: { color: isDark ? '#d5dcf7' : '#3a4380', fontSize: 11.5, lineHeight: 18, fontWeight: '500', textAlign: 'right' },
  eGo: { width: 34, height: 38, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#0f1f55' : '#ffffff', borderColor: isDark ? '#35508f' : '#d3c8f5' },
  badge: { color: '#fff', fontSize: 11, fontWeight: '800', minWidth: 22, textAlign: 'center', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  saveBtn: { backgroundColor: '#e39a00', borderRadius: 12, height: 40, alignItems: 'center', justifyContent: 'center', marginTop: 10, paddingHorizontal: 12 },
});
