/**
 * «إعداداتي الممتازة» في صفحة الراوتر (١٢ ديسمبر — طلب حسن): الترددات والأبراج اللي ثبتت ممتازة ٣٠ دقيقة
 * تنحفظ لحالها (services/bestLocks)، والعضو يرجّعها بضغطة «رجّعه» — نكتبها ونقرأ الراوتر بعدها ونتأكد.
 * قبل أول حفظ تطلع سطر تعريف صغير (١٣ ديسمبر).
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { useFocusEffect } from 'expo-router';
import type { SavedRouter } from '../store/routers';
import { getBestLocks, getBestPending } from '../store/bestLocks';
import { restoreBest, deleteBest, checkBest, canSaveBest } from '../services/bestLocks';
import { TAG_TEXT, HOLD_MS, type BestLock, type BestPending } from '../utils/bestLocksCore';
import { C, tBg, tBd, tFg } from './theme';
import { sheet } from '../i18n';

const ago = (t: number) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60_000));
  if (m < 60) return `قبل ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `قبل ${h} ساعة`;
  return `قبل ${Math.round(h / 24)} يوم`;
};

export function BestLocksCard({ r, onApplied }: { r: SavedRouter; onApplied?: () => void }) {
  const [list, setList] = useState<BestLock[]>([]);
  const [pend, setPend] = useState<BestPending | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const [l, p] = await Promise.all([getBestLocks(r.id), getBestPending(r.id)]);
    setList(l.filter(b => b.state.driver === r.driverId));
    setPend(p && p.state.driver === r.driverId ? p : null);
  }, [r]);
  // الصفحة مفتوحة ← نفحص كل ٥ دقايق (كان ينتظر مهمة الخلفية، وهي طافية عند أغلب الأعضاء)
  useFocusEffect(useCallback(() => {
    load().catch(() => {});
    const go = () => { checkBest(r).then(ch => (ch ? load() : undefined)).catch(() => {}); };
    const first = setTimeout(go, 15_000);
    const iv = setInterval(go, 5 * 60_000);
    return () => { clearTimeout(first); clearInterval(iv); };
  }, [load, r]));

  // ١٣ ديسمبر (حسن: «وين ألقاها؟»): تبان دايماً — قبل أول حفظ سطر صغير يعرّف العضو مكانها
  if (!canSaveBest(r)) return null;
  if (!list.length && !pend) {
    return (
      <View style={[s.card, s.empty, { backgroundColor: tBg('#fff8e6'), borderColor: tBd('#f3d27a') }]}>
        <Text style={s.emptyIcon}>⭐</Text>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={s.title}>إعداداتي الممتازة</Text>
          <Text style={s.hint}>ثبّت تردد أو برج، ولو بقت إشارته جيدة ٣٠ دقيقة ينحفظ هنا لحاله وترجّعه بضغطة</Text>
        </View>
      </View>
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

  return (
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
    </View>
  );
}

const s = sheet({
  card: { borderRadius: 16, borderWidth: 1, padding: 12, marginBottom: 12 },
  head: { alignItems: 'flex-end', marginBottom: 6 },
  title: { fontSize: 15, fontWeight: '800', color: C.text, textAlign: 'right' },
  hint: { fontSize: 11, color: C.sub, textAlign: 'right', marginTop: 1 },
  pend: { borderRadius: 10, padding: 8, marginBottom: 6 },
  pendTxt: { fontSize: 12, color: C.text, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderTopWidth: 1, paddingTop: 8, marginTop: 6 },
  info: { flex: 1, alignItems: 'flex-end' },
  label: { fontSize: 13, fontWeight: '800', color: C.text, textAlign: 'right' },
  sum: { fontSize: 11, color: C.sub, textAlign: 'right', marginTop: 1 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  chip: { fontSize: 10, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  when: { fontSize: 10, color: C.sub, textAlign: 'right', marginTop: 3 },
  btns: { alignItems: 'center', gap: 4 },
  go: { backgroundColor: '#e39a00', borderRadius: 12, minWidth: 64, height: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  goTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  del: { width: 36, height: 28, alignItems: 'center', justifyContent: 'center' },
  delTxt: { fontSize: 13, color: C.sub },
  status: { fontSize: 11, color: C.sub, textAlign: 'right', marginTop: 6 },
  empty: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10 },
  emptyIcon: { fontSize: 22 },
});
