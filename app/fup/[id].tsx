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
import { recordUsage, getUsageLog } from '../../src/store/usageLog';
import { summarize } from '../../src/utils/usageDays';
import { opKeyOf, opName } from '../../src/store/operator';
import { FupFact, FupReport, fmtMbps as fmt, fupFacts } from '../../src/utils/fupReport';
import { FupShare } from '../../src/ui/FupShare';
import { Icon } from '../../src/ui/Icon';
import { C, R, S, tBd, tBg } from '../../src/ui/theme';
import { FONT } from '../../src/ui/fonts';
import { sheet } from '../../src/i18n';

const COL: Record<FupVerdict, string> = { clear: '#12b76a', swing: '#12b76a', likely: '#e5484d', maybe: '#f79009', busy: '#f79009', signal: '#2f6bff', home: '#2f6bff', unsure: '#70799b' };
const SHORT: Record<FupVerdict, string> = { clear: 'طبيعي', swing: 'متذبذبة', likely: 'غالباً مقيّدة', maybe: 'احتمال', busy: 'زحمة', signal: 'إشارة', home: 'جهاز ثاني', unsure: 'غير واضح' };

/** قراءة وحدة من الراوتر: للحكم ولبطاقة «وضع الخط». اللي يفشل يرجع فاضي */
async function readLine(info: SavedRouter) {
  const st = await withSession(info, async d => ({
    tr: d.getTraffic ? await d.getTraffic().catch(() => null) : null,
    sig: d.getSignal ? await d.getSignal().catch(() => null) : null,
    car: d.getCarriers ? await d.getCarriers().catch(() => []) : [],
    net: d.getNetworkInfo ? await d.getNetworkInfo().catch(() => null) : null,
    use: d.getUsage ? await d.getUsage().catch(() => null) : null,
  })).catch(() => null);
  const sum = summarize((await recordUsage(info.id, st?.use)) ?? await getUsageLog(info.id), Date.now());
  const op = st?.net?.operator, today = sum.last7[6];
  const facts = fupFacts({ carrier: opName(opKeyOf(op)) || op, sig: st?.sig, todayBytes: today.known ? today.bytes : undefined, todayEst: today.est });
  return { st, facts };
}

export default function Fup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [running, setRunning] = useState(false);
  const [live, setLive] = useState(0);
  const [bars, setBars] = useState<number[]>([]);
  const [res, setRes] = useState<(FupResult & { avg: number; peak: number; at: number }) | null>(null);
  const [facts, setFacts] = useState<FupFact[]>([]);
  const [log, setLog] = useState<FupLog[]>([]);
  const [err, setErr] = useState('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    getRouter(id).then(r => {
      if (!alive.current) return;
      setInfo(r ?? null);
      if (r) readLine(r).then(x => { if (alive.current) setFacts(f => (f.length ? f : x.facts)); }).catch(() => {});
    });
    fupLog(id).then(l => { if (alive.current) setLog(l); });
    return () => { alive.current = false; };
  }, [id]);

  const run = useCallback(async () => {
    if (running || !info) return;
    setRunning(true); setErr(''); setRes(null); setLive(0); setBars([]);
    try {
      const { st, facts: ff } = await readLine(info);
      if (alive.current && ff.length) setFacts(ff);
      const past = await speedPast(id);
      const r = await steadyDownload(m => { if (alive.current) setLive(m); }, () => !alive.current);
      const j = judgeFup({
        down: r.mbps, avg: r.avg, peak: r.peak, rates: r.rates, now: Date.now(), log, past,
        expected: st?.sig ? expectedMbps(st.sig, st.car) : undefined,
        othersMbps: st?.tr ? (st.tr.downBytesPerSec * 8) / 1e6 : undefined,
      });
      if (!alive.current) return;
      setBars(r.rates);
      setRes({ ...j, avg: r.avg, peak: r.peak, at: Date.now() });
      setLog(await addFupLog(id, { at: Date.now(), avg: r.avg, peak: r.peak, down: r.mbps, cv: j.cv, flat: j.flat, verdict: j.verdict }));
      if (j.verdict !== 'home') await noteSpeed(id, r.mbps);
    } catch (e: any) {
      if (alive.current) setErr(e?.message ?? 'فشل الفحص');
    } finally {
      if (alive.current) setRunning(false);
    }
  }, [running, info, id, log]);

  const col = res ? COL[res.verdict] : C.blue;
  const top = Math.max(0.1, ...bars);
  const report: FupReport | null = res && { at: res.at, title: res.title, avg: res.avg, peak: res.peak, usual: res.usual, facts };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.lg, paddingBottom: 40, gap: 12 }}>
      <View style={s.card}>
        <Text style={s.title}>هل الشركة خفّضت سرعتك؟</Text>
        <Text style={s.sub}>بعض الباقات تبطّئ السرعة بعد حد الاستخدام العادل. نحمّل ٩ ثواني ونشوف هل السرعة لها سقف ثابت.</Text>
        {facts.length > 0 && (
          <View style={s.facts}>
            {facts.map(f => (
              <View key={f.k} style={s.fact}>
                <Text style={s.fk}>{f.k}</Text>
                <Text style={s.fv} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{f.v.replace(' dBm', '')}</Text>
              </View>
            ))}
          </View>
        )}
        {res ? (
          <View style={s.pair}>
            <View style={s.half}>
              <Text style={[s.big2, { color: col }]}>{fmt(res.avg)}</Text>
              <Text style={s.lbl}>المتوسط</Text>
            </View>
            <View style={s.sep} />
            <View style={s.half}>
              <Text style={[s.big2, { color: C.text }]}>{fmt(res.peak)}</Text>
              <Text style={s.lbl}>أعلى سرعة</Text>
            </View>
          </View>
        ) : (
          <View style={{ alignItems: 'center' }}>
            <Text style={[s.big, { color: C.text }]}>{fmt(live)}</Text>
          </View>
        )}
        <Text style={[s.lbl, { textAlign: 'center' }]}>Mbps</Text>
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
          {report && <FupShare report={report} rates={bars} color={col} />}
        </View>
      )}

      {log.length > 0 && (
        <View style={s.card}>
          <Text style={s.title}>آخر الفحوصات</Text>
          {log.slice(0, 8).map(l => {
            const d = new Date(l.at);
            return (
              <View key={l.at} style={s.row}>
                <Text style={s.num}>{fmt(l.avg ?? l.down)}</Text>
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
  facts: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  fact: { flexGrow: 1, flexBasis: '46%', minWidth: 0, backgroundColor: tBg(C.blue + '12'), borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, gap: 1 },
  fk: { color: C.sub, fontSize: 11.5, textAlign: 'right' },
  fv: { color: C.text, fontSize: 13.5, fontWeight: '800', textAlign: 'right' },
  pair: { flexDirection: 'row-reverse', alignItems: 'center' },
  half: { flex: 1, alignItems: 'center' },
  sep: { width: 1, height: 44, backgroundColor: C.cardBorder },
  big2: { fontSize: 38, lineHeight: 46, fontFamily: FONT.numHeavy },
  lbl: { color: C.sub, fontSize: 12.5, fontWeight: '700' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 56 },
  btn: { minHeight: 50, borderRadius: 16, backgroundColor: C.blue, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnTxt: { color: '#ffffff', fontSize: 15, fontWeight: '900' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 4 },
  num: { width: 54, color: C.text, fontSize: 15, fontFamily: FONT.numHeavy, textAlign: 'right' },
  date: { color: C.muted, fontSize: 11, fontFamily: FONT.num },
  note: { color: C.muted, fontSize: 11.5, textAlign: 'center', lineHeight: 18 },
});
