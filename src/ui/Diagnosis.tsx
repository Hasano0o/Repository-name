import { useState } from 'react';
import { View, Text, Pressable } from '../i18n/rn';
import { Signal } from '../drivers/types';
import { linkHealth, HEALTH_COLOR } from '../utils/linkHealth';
import { loadLevel, LOAD_LABEL, LOAD_COLOR } from '../utils/congestion';
import { LinkHealthCard } from './LinkHealth';
import { CongestionCard, useLoadHistory } from './Congestion';
import Svg, { Circle, Path } from 'react-native-svg';
import { S, isDark } from './theme';
import { D, DeckCard } from './deck';
import { FONT } from './fonts';

import { sheet } from '../i18n';
/**
 * "التشخيص": ملخص سطر واحد (كفاءة · إرسال · مسارات · زحمة) — والتفاصيل تنفتح بضغطة.
 * يجمع بطاقتي صحة الوصلة وزحمة البرج بدل ما يكونون فوق بعض.
 */
export function DiagnosisCard({ routerId, signal, downBps }: { routerId: string; signal: Signal; downBps?: number }) {
  const [open, setOpen] = useState(false);
  const health = linkHealth(signal, 'LTE', downBps);
  const nrHealth = linkHealth(signal, 'NR', downBps);
  const hist = useLoadHistory(routerId, signal, downBps);
  const lv = hist.load !== undefined && !hist.own ? loadLevel(hist.load) : undefined;

  const chips: { label: string; value: string; color: string }[] = [
    ...health.map(h => ({
      label: h.key === 'efficiency' ? 'الكفاءة' : h.key === 'uplink' ? 'الإرسال' : 'المسارات',
      value: h.value.split(' · ')[0].replace(' من 23', ''),
      color: HEALTH_COLOR[h.level],
    })),
    // 5G: الكفاءة والإرسال بس (المسارات تزحم الصف)
    ...nrHealth.filter(h => h.key !== 'mimo').map(h => ({
      label: h.key === 'efficiency' ? 'الكفاءة 5G' : 'الإرسال 5G',
      value: h.value.split(' · ')[0].replace(' من 23', ''),
      color: HEALTH_COLOR[h.level],
    })),
  ];
  if (lv) chips.push({ label: 'زحمة البرج', value: LOAD_LABEL[lv], color: LOAD_COLOR[lv] });
  if (!chips.length) return null;

  // السطر المقفول: أهم شارة (الأسوأ أول) — الباقي ينعرض لما ينفتح
  const rank = (c: string) => (c === HEALTH_COLOR.poor ? 0 : c === HEALTH_COLOR.fair ? 1 : 2);
  const top = [...chips].sort((a, b) => rank(a.color) - rank(b.color))[0];
  const chip = (c: (typeof chips)[number]) => (
    <View key={c.label} style={[s.chip, { borderColor: c.color + '99', backgroundColor: c.color + (isDark ? '26' : '18') }]}>
      <Text style={s.chipLabel} numberOfLines={1}>{c.label}</Text>
      <Text style={[s.chipVal, { color: isDark ? '#ffffff' : c.color }]} numberOfLines={1}>{`\u2066${c.value}\u2069`}</Text>
    </View>
  );

  return (
    <DeckCard line={D.lineV} style={{ gap: 9 }}>
      <Pressable style={s.head} onPress={() => setOpen(o => !o)} hitSlop={6} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Svg width={24} height={24} viewBox="0 0 24 24"><Path d="M6 3H4v5a5 5 0 0 0 10 0V3h-2M9 13v2a5.5 5.5 0 0 0 11 0v-2" stroke={isDark ? '#4fa8ff' : '#4a45e8'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /><Circle cx={20} cy={11} r={2} stroke={isDark ? '#4fa8ff' : '#4a45e8'} strokeWidth={2} fill="none" /></Svg>
        <Text style={s.title}>التشخيص</Text>
        <View style={{ flexShrink: 1 }}>{!open && chip(top)}</View>
        <View style={{ flex: 1, height: 26 }}>
          {!open && <Svg width="100%" height={26} viewBox="0 0 60 26"><Path d="M0 13h20l4-4 4 4 4-11 5 21 4-13 3 3h16" stroke={isDark ? '#2f9bff' : '#8fbdf5'} strokeWidth={1.6} strokeLinejoin="round" fill="none" /></Svg>}
        </View>
        <View style={s.more}>
          <Text style={s.moreTxt}>{open ? 'إخفاء' : 'التفاصيل'}</Text>
          <Svg width={13} height={13} viewBox="0 0 24 24"><Path d={open ? 'M4 16l8-8 8 8' : 'M4 8l8 8 8-8'} stroke={isDark ? '#dfe5ff' : '#2a3fb0'} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
        </View>
      </Pressable>
      {open && <View style={s.chips}>{chips.map(chip)}</View>}
      {open && (
        <View style={{ gap: S.md, marginTop: S.sm }}>
          <LinkHealthCard items={health} title={nrHealth.length ? 'صحة الوصلة · 4G' : 'صحة الوصلة'} />
          {nrHealth.length > 0 && <LinkHealthCard items={nrHealth} title="صحة الوصلة · 5G" />}
          <CongestionCard routerId={routerId} signal={signal} downBps={downBps} history={hist} />
        </View>
      )}
    </DeckCard>
  );
}

const s = sheet({
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  title: { color: D.text, fontWeight: '800', fontSize: 14.5, lineHeight: 22 },
  more: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, minHeight: 34, borderRadius: 99, paddingHorizontal: 12, backgroundColor: isDark ? '#1a1f52' : '#e9edfc', borderWidth: 1, borderColor: isDark ? '#4a4aa8' : '#ccd4f5' },
  moreTxt: { color: isDark ? '#dfe5ff' : '#2a3fb0', fontWeight: '700', fontSize: 12.5, lineHeight: 19 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderWidth: 1.2, borderRadius: 99, minHeight: 30, paddingHorizontal: 10 },
  chipLabel: { color: D.sub, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  chipVal: { fontFamily: FONT.num, fontWeight: '700', fontSize: 12.5, lineHeight: 18 },
});
