/**
 * «كاشف تقييد السرعة» (١٩ ديسمبر — طلب حسن): تنزيل ٩ ثواني ← هل السرعة لها سقف ثابت؟ الحكم في utils/fupCore.
 * قياس بس — ما نغيّر شي في الراوتر.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { steadyDownload } from '../../src/utils/speedtest';
import { expectedMbps } from '../../src/utils/loadProbe';
import { FupLog, FupResult, FupVerdict, judgeFup } from '../../src/utils/fupCore';
import { addFupLog, fupLog, noteSpeed, speedPast } from '../../src/store/speedPast';
import { Icon } from '../../src/ui/Icon';
import { C, R, S, tBd, tBg } from '../../src/ui/theme';
import { FONT } from '../../src/ui/fonts';
import { sheet } from '../../src/i18n';

const COL: Record<FupVerdict, string> = { clear: '#12b76a', likely: '#e5484d', maybe: '#f79009', busy: '#f79009', signal: '#2f6bff', home: '#2f6bff', unsure: '#70799b' };
const SHORT: Record<FupVerdict, string> = { clear: 'طبيعي', likely: 'غالباً مقيّدة', maybe: 'احتمال', busy: 'زحمة', signal: 'إشارة', home: 'جهاز ثاني', unsure: 'غير واضح' };
const fmt = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1));

export default function Fup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [running, setRunning] = useState(false);
  const [live, setLive] = useState(0);
  const [bars, setBars] = useState<number[]>([]);
  const [res, setRes] = useState<(FupResult & { down: number }) | null>(null);
  const [log, setLog] = useState<FupLog[]>([]);
  const [err, setErr] = useState('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    getRouter(id).then(r => { if (alive.current) setInfo(r ?? null); });
    fupLog(id).then(l => { if (alive.current) setLog(l); });
    return () => { alive.current = false; };
  }, [id]);

  const run = useCallback(async () => {
    if (running || !info) return;
    setRunning(true); setErr(''); setRes(null); setLive(0); setBars([]);
    try {
      const st = await withSession(info, async d => ({
        tr: d.getTraffic ? await d.getTraffic().catch(() => null) : null,
        sig: d.getSignal ? await d.getSignal().catch(() => null) : null,
        car: d.getCarriers ? await d.getCarriers().catch(() => []) : [],
      })).catch(() => null);
      const past = await speedPast(id);
      const r = await steadyDownload(m => { if (alive.current) setLive(m); }, () => !alive.current);
      const j = judgeFup({
        down: r.mbps, rates: r.rates, now: Date.now(), log, past,
        expected: st?.sig ? expectedMbps(st.sig, st.car) : undefined,
        othersMbps: st?.tr ? (st.tr.downBytesPerSec * 8) / 1e6 : undefined,
      });
      if (!alive.current) return;
      setBars(r.rates);
      setRes({ ...j, down: r.mbps });
      setLog(await addFupLog(id, { at: Date.now(), down: r.mbps, cv: j.cv, flat: j.flat, verdict: j.verdict }));
      if (j.verdict !== 'home') await noteSpeed(id, r.mbps);
    } catch (e: any) {
      if (alive.current) setErr(e?.message ?? 'فشل الفحص');
    } finally {
      if (alive.current) setRunning(false);
    }
  }, [running, info, id, log]);

  const col = res ? COL[res.verdict] : C.blue;
  const top = Math.max(0.1, ...bars);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.lg, paddingBottom: 40, gap: 12 }}>
      <View style={s.card}>
        <Text style={s.title}>هل الشركة خفّضت سرعتك؟</Text>
        <Text style={s.sub}>بعض الباقات تبطّئ السرعة بعد حد الاستخدام العادل. نحمّل ٩ ثواني ونشوف هل السرعة لها سقف ثابت.</Text>
        <View style={{ alignItems: 'center' }}>
          <Text style={[s.big, { color: res ? col : C.text }]}>{fmt(res ? res.down : live)}</Text>
          <Text style={s.sub}>Mbps</Text>
        </View>
        {bars.length > 0 && (
          <View style={s.bars} accessibilityLabel="السرعة كل ثانية">
            {bars.map((b, i) => <View key={i} style={{ flex: 1, height: Math.max(3, (b / top) * 54), borderRadius: 4, backgroundColor: col }} />)}
          </View>
        )}
        <Pressable onPress={run} disabled={running || !info} accessibilityRole="button" style={({ pressed }) => [s.btn, (pressed || running || !info) && { opacity: 0.75 }]}>
          {running ? <ActivityIndicator color="#ffffff" /> : <Icon name="speed" size={18} color="#ffffff" />}
          <Text style={s.btnTxt}>{running ? 'جاري الفحص…' : res ? 'افحص مرة ثانية' : 'ابدأ الفحص'}</Text>
        </Pressable>
        {!!err && <Text style={[s.sub, { color: '#e5484d' }]}>{err}</Text>}
      </View>

      {res && (
        <View style={[s.card, { borderColor: tBd(col + '66'), backgroundColor: tBg(col + '14') }]}>
          <Text style={[s.title, { color: col }]}>{res.title}</Text>
          <Text style={s.txt}>{res.why}</Text>
          {res.usual !== undefined && <Text style={s.sub}>{`المعتاد عندك ${fmt(res.usual)} Mbps`}</Text>}
          {res.steps.map(t => <Text key={t} style={s.txt}>{'• '}{t}</Text>)}
        </View>
      )}

      {log.length > 0 && (
        <View style={s.card}>
          <Text style={s.title}>آخر الفحوصات</Text>
          {log.slice(0, 8).map(l => {
            const d = new Date(l.at);
            return (
              <View key={l.at} style={s.row}>
                <Text style={s.num}>{fmt(l.down)}</Text>
                <Text style={[s.txt, { flex: 1, color: COL[l.verdict] }]} numberOfLines={1}>{SHORT[l.verdict]}</Text>
                <Text style={s.date}>{`${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`}</Text>
              </View>
            );
          })}
        </View>
      )}
      <Text style={s.note}>النتيجة تقدير، والشركة وحدها تأكدها. الفحص يستهلك ٦٠ ميقا تقريباً كحد أعلى، ولازم جوالك على واي فاي الراوتر.</Text>
    </ScrollView>
  );
}

const s = sheet({
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 14, gap: 10, borderWidth: 1, borderColor: C.cardBorder },
  title: { color: C.text, fontSize: 16, fontWeight: '900', textAlign: 'right' },
  sub: { color: C.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  txt: { color: C.text, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  big: { fontSize: 46, lineHeight: 54, fontFamily: FONT.numHeavy },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 56 },
  btn: { minHeight: 50, borderRadius: 16, backgroundColor: C.blue, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnTxt: { color: '#ffffff', fontSize: 15, fontWeight: '900' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 4 },
  num: { width: 54, color: C.text, fontSize: 15, fontFamily: FONT.numHeavy, textAlign: 'right' },
  date: { color: C.muted, fontSize: 11, fontFamily: FONT.num },
  note: { color: C.muted, fontSize: 11.5, textAlign: 'center', lineHeight: 18 },
});
