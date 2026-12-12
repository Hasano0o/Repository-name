/**
 * «مختبر الصيد» — معرض Bandly UI Kit لتوجيه الأنتنا وصيد الإشارة واكتشاف الأبراج (src/ui/hunt).
 * مخفي: من «مختبر الحركات» (٥ ضغطات على «نسخة التطبيق») ← «مختبر الصيد».
 * كل الأرقام هنا تجريبية (src/ui/hunt/demo.ts) — ما فيه أي قراءة من الراوتر ولا حساس حقيقي.
 * الشاشات الحقيقية (صيد الإشارة / توجيه الأنتنا) ما انلمست.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, View, Text } from '../src/i18n/rn';
import { tr } from '../src/i18n';
import { C, S, T } from '../src/ui/theme';
import { ElasticSlider, Toggle, StepTrack } from '../src/ui/moments';
import { signalScore } from '../src/utils/signal';
import { binStats, diff, norm, stageOf, turnOf } from '../src/utils/huntCore';
import {
  CompassDial, InstrumentCard, SignalArc, SignalReadout, HeroReading, GuidanceBanner, WarmthBar, TechSwitch,
  HuntTabs, SweepButton, HuntHeader, TargetCellChip, TargetCard, TowerListItem, FoundCard, HuntStateCard, DemoNotice, HP,
} from '../src/ui/hunt';
import type { HuntStateKind } from '../src/ui/hunt';
import { DEMO, DEMO_TOWERS, demoBins } from '../src/ui/hunt/demo';

type Tab = 'compass' | 'readings' | 'towers';
const STATES: HuntStateKind[] = ['loading', 'nomod', 'nosensor', 'calibrate', 'nosignal', 'nolocation', 'nocells'];

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.secTitle}>{title}</Text>
      {hint ? <Text style={s.secHint}>{hint}</Text> : null}
      <View style={{ gap: S.md, marginTop: S.sm }}>{children}</View>
    </View>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={s.ctlRow}>
      <Text style={s.ctlLbl}>{label}</Text>
      {children}
    </View>
  );
}

export default function HuntKitScreen() {
  const insets = useSafeAreaInsets();
  // ═══ عناصر التحكم (كلها تجريبية) ═══
  const [heading, setHeading] = useState(DEMO.heading);
  const [target, setTarget] = useState(DEMO.target);
  const [rsrp, setRsrp] = useState(DEMO.rsrp);
  const [auto, setAuto] = useState(false);
  const [stable, setStable] = useState(false);
  const [partial, setPartial] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [coverage, setCoverage] = useState(0);
  const [tech, setTech] = useState<'LTE' | 'NR'>('NR');
  const [tab, setTab] = useState<Tab>('compass');
  const [play, setPlay] = useState(0);
  const best = useRef(DEMO.rsrp);
  best.current = Math.max(best.current, rsrp);

  // لف تلقائي — يحاكي حساس البوصلة (١٠ مرات بالثانية)
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setHeading(h => norm(h + 3)), 100);
    return () => clearInterval(t);
  }, [auto]);
  // المسح التجريبي
  useEffect(() => {
    if (!sweeping) return;
    const t = setInterval(() => setCoverage(c => {
      const n = Math.min(1, c + 0.02);
      if (n >= 1) setSweeping(false);
      return n;
    }), 150);
    return () => clearInterval(t);
  }, [sweeping]);

  const bins = useMemo(() => demoBins(target, partial ? 0.45 : 1, norm(target - 80)), [target, partial]);
  const delta = diff(target, heading);
  const stage = stageOf(delta, { stable });
  const turn = turnOf(delta);
  const { min, max } = binStats(bins);
  const here = bins[Math.round(norm(heading) / 15) % 24];
  const warm = here === null || max - min < 1 ? 0 : (here - min) / (max - min);
  const pct = Math.round(signalScore({ rsrp, sinr: DEMO.sinr, rsrq: DEMO.rsrq }) * 100);
  const bestPct = Math.round(signalScore({ rsrp: best.current, sinr: DEMO.sinr, rsrq: DEMO.rsrq }) * 100);
  const sweepState = sweeping ? 'running' : coverage >= 1 ? 'done' : 'idle';
  const statusTone = stage === 'found' ? 'found' : stage === 'hot' || stage === 'warm' ? 'warm' : 'idle';
  const statusTxt = stage === 'found' ? 'لقيناه' : stage === 'hot' ? 'حار' : stage === 'warm' ? 'دافي' : 'يمسح';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: tr('مختبر الصيد') }} />
      <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: insets.bottom + 48 }}>
        <DemoNotice />

        {/* ═══ التحكم ═══ */}
        <Section title="جرّب" hint="حرّك الاتجاه وشف البوصلة والتوجيه يتغيّرون — كله محاكاة">
          <ElasticSlider label={tr('اتجاه الجوال')} value={Math.round(heading)} onChange={v => setHeading(v)} min={0} max={359} unit="°" />
          <ElasticSlider label={tr('اتجاه الهدف')} value={target} onChange={setTarget} min={0} max={359} unit="°" tint={HP.accentStrong} />
          <ElasticSlider label="RSRP" value={rsrp} onChange={setRsrp} min={-125} max={-65} unit=" dBm" tint={HP.foundText} />
          <Row label="لف تلقائي (يحاكي الحساس)"><Toggle value={auto} onChange={setAuto} /></Row>
          <Row label="قراءتين ثابتة (يسمح «لقيناه»)"><Toggle value={stable} onChange={setStable} /></Row>
          <Row label="نص دورة بس (خانات فاضية)"><Toggle value={partial} onChange={setPartial} /></Row>
        </Section>

        {/* ═══ معاينة صيد الإشارة ═══ */}
        <Section title="معاينة: صيد الإشارة" hint="ترتيب مقترح — الشاشة الحقيقية ما تغيّرت">
          <HuntHeader title="صيد الإشارة" sub="اكتشف اتجاه أقوى إشارة وأقرب برج" icon="target"
            status={{ text: statusTxt, tone: statusTone }} muted={false} onToggleMute={() => {}} />
          <HuntTabs<Tab> value={tab} onChange={setTab} tabs={[
            { key: 'compass', label: 'البوصلة', icon: 'compass' },
            { key: 'readings', label: 'القراءات', icon: 'bands' },
            { key: 'towers', label: 'الأبراج', icon: 'tower', count: DEMO_TOWERS.length },
          ]} />
          {tab === 'compass' && (
            <>
              <InstrumentCard glow={stage === 'found' ? 'found' : 'primary'}>
                <CompassDial heading={heading} bins={bins} stage={stage}
                  target={{ bearing: target, source: 'sweep' }} towers={DEMO_TOWERS}
                  sweep={{ running: sweeping, coverage }} />
                <View style={{ marginTop: S.md }}><WarmthBar warm={warm} /></View>
              </InstrumentCard>
              <GuidanceBanner stage={stage} turn={turn} degrees={Math.abs(delta)} targetDeg={target} onReset={() => setHeading(DEMO.heading)} />
              <SignalReadout rsrp={rsrp} sinr={DEMO.sinr} rsrq={DEMO.rsrq} />
              <SweepButton state={sweepState} coverage={coverage} found={DEMO_TOWERS.length}
                onPress={() => { setCoverage(0); setSweeping(true); }} onStop={() => setSweeping(false)} />
            </>
          )}
          {tab === 'readings' && (
            <InstrumentCard>
              <TechSwitch value={tech} onChange={setTech} />
              <View style={{ height: S.lg }} />
              <HeroReading value={rsrp} label="قوة الإشارة" tech={tech} trend={rsrp > DEMO.rsrp ? 'up' : rsrp < DEMO.rsrp ? 'down' : 'flat'} />
              <View style={{ height: S.lg }} />
              <SignalReadout rsrp={rsrp} sinr={DEMO.sinr} rsrq={DEMO.rsrq} />
            </InstrumentCard>
          )}
          {tab === 'towers' && (
            <View style={{ gap: S.sm }}>
              <TowerListItem enb={DEMO.enb} pci={DEMO.pci} band={DEMO.bandName} km={1.8} bearing={118} colorIndex={1} reach="serving" />
              <TowerListItem enb={40922} pci="88" band="700 · يوصل بعيد" km={6.4} bearing={236} colorIndex={0} reach="heard" onAction={() => {}} />
              <TowerListItem enb={41230} km={14} bearing={332} colorIndex={2} reach="far" onAction={() => {}} />
            </View>
          )}
        </Section>

        {/* ═══ معاينة توجيه الأنتنا ═══ */}
        <Section title="معاينة: توجيه الأنتنا" hint="العدّاد = جودة الاتصال (نفس حسبة صفحة الراوتر signalScore)">
          <HuntHeader title="توجيه الأنتنا" sub="وجّه الأنتنا لأفضل إشارة وثبّتها على الخلية" icon="antenna" />
          <InstrumentCard glow={stage === 'found' ? 'found' : 'primary'}>
            <SignalArc value={pct} best={bestPct} min={0} max={100} ends={['0%', '100%']}>
              <Text style={s.arcLbl}>جودة الإشارة</Text>
              <Text style={[s.arcVal, { color: pct >= 60 ? HP.foundOnField : pct >= 40 ? HP.warnOnField : HP.errorOnField }]}
                maxFontSizeMultiplier={1.3}>{`${pct}%`}</Text>
            </SignalArc>
          </InstrumentCard>
          <TargetCard pci={DEMO.pci} enb={DEMO.enb} band={DEMO.band} bandName={DEMO.bandName} tech={tech} />
          <GuidanceBanner stage={stage} turn={turn} degrees={Math.abs(delta)} targetDeg={target} />
          <SignalReadout rsrp={rsrp} sinr={DEMO.sinr} rsrq={DEMO.rsrq} />
          <StepTrack done={stage === 'found' ? 2 : stage === 'hot' ? 1 : 0} steps={['قراءة الإشارة', 'تحديد أفضل اتجاه', 'الضبط والتثبيت']} tint={HP.found} />
        </Section>

        {/* ═══ كل الحالات ═══ */}
        <Section title="التوجيه — كل المراحل">
          <GuidanceBanner stage="waiting" />
          <GuidanceBanner stage="cold" />
          <GuidanceBanner stage="warm" turn="left" degrees={47} targetDeg={40} />
          <GuidanceBanner stage="hot" turn="right" degrees={18} targetDeg={150} />
          <GuidanceBanner stage="found" />
          <GuidanceBanner stage="lost" />
          <GuidanceBanner stage="error" />
        </Section>

        <Section title="قائمة الأبراج" hint="متصل الحين · يوصل راوترك (ثبّت) · بعيد (صيد)">
          <TowerListItem enb={DEMO.enb} pci={DEMO.pci} band={DEMO.bandName} km={1.8} bearing={118} colorIndex={1} reach="serving" />
          <TowerListItem enb={40922} pci="88" band="700 · يوصل بعيد" km={6.4} bearing={236} colorIndex={0} reach="heard" onAction={() => {}} />
          <TowerListItem enb={41230} km={0.4} bearing={332} colorIndex={2} reach="far" onAction={() => {}} />
        </Section>

        <Section title="القراءة الكبيرة">
          <InstrumentCard style={{ gap: S.md }}>
            <HeroReading value={rsrp} label="قوة الإشارة" tech={tech} trend={rsrp > DEMO.rsrp ? 'up' : rsrp < DEMO.rsrp ? 'down' : 'flat'} />
            <HeroReading label="قوة الإشارة" />
          </InstrumentCard>
        </Section>

        <Section title="لقيناه">
          <FoundCard deg={target} start={{ rsrp: -104 }} now={{ rsrp }} play={play}
            onSave={() => setPlay(p => p + 1)} onRetry={() => setPlay(p => p + 1)} />
        </Section>

        <Section title="الخلية المستهدفة (PCI)">
          <InstrumentCard style={{ gap: S.sm }}>
            <TargetCellChip state="idle" onEdit={() => {}} />
            <TargetCellChip state="watching" pci="217" onEdit={() => {}} onClear={() => {}} />
            <TargetCellChip state="neighbour" pci="217" onEdit={() => {}} onClear={() => {}} />
            <TargetCellChip state="serving" pci="217" enb={40417} onEdit={() => {}} onClear={() => {}} />
          </InstrumentCard>
        </Section>

        <Section title="اكتشاف الأبراج — الزر">
          <InstrumentCard style={{ gap: S.sm }}>
            <SweepButton state="idle" onPress={() => {}} />
            <SweepButton state="running" coverage={0.4} onStop={() => {}} />
            <SweepButton state="done" found={3} onPress={() => {}} />
            <SweepButton state="disabled" reason="ننتظر قراءة الراوتر" />
          </InstrumentCard>
        </Section>

        <Section title="القوس المقطّع" hint="بدون قراءة · ضعيف · قوي">
          <InstrumentCard style={{ gap: S.lg }}>
            <SignalArc ends={['-120', '-70']}><Text style={s.arcLbl}>ما فيه قراءة</Text></SignalArc>
            <SignalArc value={-112} best={-104} ends={['-120', '-70']}><HeroReading value={-112} /></SignalArc>
            <SignalArc value={-78} best={-76} ends={['-120', '-70']}><HeroReading value={-78} /></SignalArc>
          </InstrumentCard>
        </Section>

        <Section title="4G / 5G">
          <InstrumentCard style={{ gap: S.md }}>
            <TechSwitch value={tech} onChange={setTech} />
            <TechSwitch value="LTE" onChange={() => {}} nrAvailable={false} />
          </InstrumentCard>
        </Section>

        <Section title="البوصلة بدون بيانات" hint="أول ما تفتح — ما مرّينا على أي اتجاه">
          <InstrumentCard>
            <CompassDial heading={0} />
          </InstrumentCard>
        </Section>

        <Section title="الحالات الخاصة">
          {STATES.map(k => <HuntStateCard key={k} kind={k} onAction={() => {}} />)}
        </Section>

        <Section title="مربعات مضغوطة (جوال صغير)">
          <SignalReadout rsrp={-118} sinr={-3} rsrq={-19} compact />
          <SignalReadout compact />
        </Section>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 2 },
  secTitle: { color: C.text, fontSize: T.h2, fontWeight: '800', textAlign: 'right' },
  secHint: { color: C.sub, fontSize: T.label, fontWeight: '600', textAlign: 'right' },
  ctlRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: S.md, minHeight: 44 },
  ctlLbl: { color: C.text, fontSize: T.body, fontWeight: '600', flex: 1, textAlign: 'right' },
  arcLbl: { color: HP.onFieldSub, fontSize: 14, fontWeight: '700' },
  arcVal: { fontSize: 46, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
