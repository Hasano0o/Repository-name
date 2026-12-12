/**
 * عناصر تحكم الصيد: WarmthBar · TechSwitch · HuntTabs · SweepButton.
 */
import { useState } from 'react';
import { StyleSheet, View as RNView, Pressable, LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { View, Text } from '../../i18n/rn';
import { EN_MODE, tr } from '../../i18n';
import { Segmented, PressScale } from '../moments';
import { Icon, IconName } from '../Icon';
import { HP, NUM, ltr } from './palette';

// ═══ WarmthBar ═══

/** شريط بارد ← حار. فيزيائي: بارد يسار وحار يمين بكل اللغات (مثل القوس) */
export function WarmthBar({ warm }: { warm: number }) {
  const t = Math.max(0, Math.min(1, Number.isFinite(warm) ? warm : 0));
  return (
    <RNView accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(t * 100) }}>
      <RNView style={st.barWrap}>
        <LinearGradient colors={[HP.heat[0], HP.heat[2], HP.heat[4], HP.found]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={st.bar} />
        <RNView style={[st.knob, { left: `${t * 100}%` }]} />
      </RNView>
      <RNView style={st.barLbls}>
        <Text style={st.barLbl}>بارد</Text>
        <Text style={st.barLbl}>حار</Text>
      </RNView>
    </RNView>
  );
}

// ═══ TechSwitch ═══

export function TechSwitch({ value, onChange, nrAvailable = true }: {
  value: 'LTE' | 'NR'; onChange: (t: 'LTE' | 'NR') => void; nrAvailable?: boolean;
}) {
  const items = nrAvailable
    ? [{ key: 'LTE' as const, label: '4G' }, { key: 'NR' as const, label: '5G' }]
    : [{ key: 'LTE' as const, label: '4G' }];
  return (
    <View style={{ gap: 6 }}>
      <Segmented items={items} value={nrAvailable ? value : 'LTE'} onChange={onChange}
        tint={value === 'NR' && nrAvailable ? HP.accentStrong : HP.primaryStrong} />
      {!nrAvailable ? <Text style={st.note}>راوترك ما يعطي قراءة 5G</Text> : null}
    </View>
  );
}

// ═══ HuntTabs ═══

export interface HuntTab<K extends string> { key: K; label: string; icon: IconName; count?: number }

/**
 * تبويبات الصيد (البوصلة · القراءات · الأبراج) — بالعربي أول تبويب يمين.
 * لو كل تبويب أضيق من ١١٠ (جوال صغير/إنجليزي) الأيقونة تطلع فوق النص بدل ما ينقص الاسم.
 */
export function HuntTabs<K extends string>({ tabs, value, onChange }: { tabs: HuntTab<K>[]; value: K; onChange: (k: K) => void }) {
  const [w, setW] = useState(0);
  const stacked = w > 0 && w / Math.max(1, tabs.length) < 110;
  const onLay = (e: LayoutChangeEvent) => { const nw = Math.round(e.nativeEvent.layout.width); if (nw !== w) setW(nw); };
  return (
    <RNView onLayout={onLay} style={[st.tabs, { flexDirection: EN_MODE ? 'row' : 'row-reverse' }]} accessibilityRole="tablist">
      {tabs.map(t => {
        const on = t.key === value;
        return (
          <Pressable key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={[st.tab, on && st.tabOn, { flexDirection: stacked ? 'column' : EN_MODE ? 'row' : 'row-reverse', gap: stacked ? 2 : 6 }]}>
            <Icon name={t.icon} size={17} color={on ? HP.onPrimary : HP.primaryOnField} />
            <Text style={[st.tabTxt, NUM, on && { color: HP.onPrimary }]} numberOfLines={1}>
              {t.count === undefined ? t.label : `${tr(t.label)} (${t.count})`}
            </Text>
          </Pressable>
        );
      })}
    </RNView>
  );
}

// ═══ SweepButton ═══

export function SweepButton({ state, coverage = 0, found = 0, reason, onPress, onStop }: {
  state: 'idle' | 'running' | 'done' | 'disabled';
  coverage?: number;
  found?: number;
  /** سبب التعطيل */
  reason?: string;
  onPress?: () => void;
  onStop?: () => void;
}) {
  const pct = Math.round(Math.max(0, Math.min(1, coverage)) * 100);
  const r = 17, circ = 2 * Math.PI * r;
  const running = state === 'running';
  const label = state === 'running' ? `لف الجوال مع الأنتنا… ${ltr(`${pct}%`)}`
    : state === 'done' ? (found === 1 ? 'لقينا برج واحد' : `لقينا ${found} أبراج`)
      : 'اكتشف الأبراج تلقائياً';
  const bg = state === 'disabled' ? HP.fieldRaised : running ? HP.field : HP.primaryStrong;
  return (
    <View style={{ gap: 6 }}>
      <PressScale disabled={state === 'disabled'} onPress={running ? undefined : onPress} feedback={!running}
        style={[st.sweep, { flexDirection: EN_MODE ? 'row' : 'row-reverse', backgroundColor: bg, borderColor: running ? HP.accent : 'transparent' }]}>
        <RNView style={st.sweepIcon}>
          {running ? (
            <Svg width={40} height={40} viewBox="0 0 40 40" style={StyleSheet.absoluteFill}>
              <Circle cx={20} cy={20} r={r} stroke={HP.fieldLine} strokeWidth={3} fill="none" />
              <Circle cx={20} cy={20} r={r} stroke={HP.accent} strokeWidth={3} fill="none" strokeLinecap="round"
                strokeDasharray={`${circ} ${circ}`} strokeDashoffset={circ * (1 - pct / 100)} transform="rotate(-90 20 20)" />
            </Svg>
          ) : null}
          <Icon name={state === 'done' ? 'check' : 'tower'} size={20} color={state === 'disabled' ? HP.onFieldMuted : running ? HP.accentOnField : HP.onPrimary} />
        </RNView>
        <Text style={[st.sweepTxt, NUM, { color: state === 'disabled' ? HP.onFieldMuted : running ? HP.onField : HP.onPrimary }]} numberOfLines={1}>{label}</Text>
        {running && onStop ? (
          <Pressable onPress={onStop} hitSlop={8} accessibilityRole="button" accessibilityLabel="وقّف" style={st.stop}>
            <Text style={st.stopTxt}>وقّف</Text>
          </Pressable>
        ) : null}
      </PressScale>
      {state === 'disabled' && reason ? <Text style={st.note}>{reason}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  barWrap: { height: 14, justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4 },
  knob: {
    position: 'absolute', width: 18, height: 18, marginLeft: -9, borderRadius: 9,
    backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: HP.field,
  },
  barLbls: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  barLbl: { color: HP.onFieldSub, fontSize: 11, fontWeight: '700' },
  note: { color: HP.onFieldSub, fontSize: 12, fontWeight: '600', textAlign: 'center' },

  tabs: { backgroundColor: HP.field, borderRadius: 18, borderWidth: 1, borderColor: HP.fieldLine, padding: 4, gap: 4 },
  tab: { flex: 1, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, paddingVertical: 4 },
  tabOn: { backgroundColor: HP.primaryStrong },
  tabTxt: { color: HP.onField, fontSize: 14, fontWeight: '700' },

  sweep: {
    minHeight: 56, borderRadius: 18, borderWidth: 1.5, alignItems: 'center',
    paddingHorizontal: 12, gap: 10,
  },
  sweepIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sweepTxt: { flex: 1, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  stop: { minWidth: 56, minHeight: 36, borderRadius: 12, borderWidth: 1, borderColor: HP.fieldLine, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  stopTxt: { color: HP.onField, fontSize: 13, fontWeight: '700' },
});
