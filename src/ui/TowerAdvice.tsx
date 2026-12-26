/** بطاقة «وش أسوي؟» — المنطق في utils/towerAdvice.ts */
import { View, Text, Pressable } from '../i18n/rn';
import type { Advice, AdviceAction } from '../utils/towerAdvice';
import { HP } from './TowersHero';
import { C, isDark } from './theme';
import { sheet } from '../i18n';

const TONE = {
  ok: { bg: HP.okBg, bd: HP.okBd, btn: '#15803d' },
  try: { bg: isDark ? 'rgba(98,141,254,0.14)' : '#eef3ff', bd: isDark ? 'rgba(98,141,254,0.38)' : '#c9d8ff', btn: '#2f6bff' },
  warn: { bg: HP.warnBg, bd: HP.warnBd, btn: '#b45309' },
} as const;

export function TowerAdvice({ advice, busy, onAction }: { advice: Advice; busy: boolean; onAction: (a: AdviceAction) => void }) {
  const t = TONE[advice.tone];
  const a = advice.action;
  return (
    <View style={[s.card, { backgroundColor: t.bg, borderColor: t.bd }]}>
      <Text style={s.kicker}>وش أسوي؟</Text>
      <View style={s.row}>
        <Text style={s.icon}>{advice.icon}</Text>
        <Text style={s.title}>{advice.title}</Text>
      </View>
      <Text style={s.why}>{advice.why}</Text>
      {!!a && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => onAction(a)}
          style={({ pressed }) => [s.btn, { backgroundColor: t.btn }, (busy || pressed) && { opacity: 0.6 }]}>
          <Text style={s.btnTxt}>{a.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = sheet({
  card: { borderRadius: 24, borderWidth: 1.5, padding: 16, gap: 8 },
  kicker: { color: C.sub, fontSize: 12.5, fontWeight: '800', textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  icon: { fontSize: 22 },
  title: { flex: 1, color: C.text, fontSize: 18, fontWeight: '900', textAlign: 'right', lineHeight: 27 },
  why: { color: C.text, opacity: 0.85, fontSize: 13.5, fontWeight: '600', textAlign: 'right', lineHeight: 21 },
  btn: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, marginTop: 4 },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '900' },
});
