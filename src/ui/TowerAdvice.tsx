/** بطاقة «وش أسوي؟» — المنطق في utils/towerAdvice.ts · الشكل: تصميم حسن ٢٨ ديسمبر */
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable } from '../i18n/rn';
import type { Advice, AdviceAction } from '../utils/towerAdvice';
import { Glow, K, PG, Tile } from './PageKit';
import { MapArt } from './TowerArt';
import { sheet } from '../i18n';

type G2 = [string, string];
const TONE: Record<Advice['tone'], { tile: G2; btn: G2; line: string }> = {
  ok: { tile: ['#22c56a', '#0a7a3c'], btn: ['#12a04a', '#0a7a3c'], line: '#7df0ae' },
  try: { tile: ['#ffc53d', '#f08a10'], btn: ['#ffb01f', '#d96a00'], line: '#ffdf8a' },
  warn: { tile: ['#ff9d3d', '#d8480a'], btn: ['#f58a1f', '#c8460a'], line: '#ffc08a' },
};

export function TowerAdvice({ advice, busy, onAction }: { advice: Advice; busy: boolean; onAction: (a: AdviceAction) => void }) {
  const t = TONE[advice.tone];
  const a = advice.action;
  return (
    <Glow>
      <View style={s.row}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={s.top}>
            <Tile size={34} colors={t.tile}><PG n="star" size={20} color="#fff" fill="#fff" /></Tile>
            <Text style={s.kicker}>وش أسوي؟</Text>
          </View>
          <Text style={s.title}>{advice.title}</Text>
          <Text style={s.why}>{advice.why}</Text>
        </View>
        <MapArt w={112} />
      </View>
      {!!a && (
        <Pressable accessibilityRole="button" accessibilityLabel={a.label} disabled={busy} onPress={() => onAction(a)} style={({ pressed }) => (busy || pressed) && { opacity: 0.6 }}>
          <LinearGradient colors={t.btn} style={[s.btn, { borderColor: t.line }]}>
            <PG n="target" size={20} color="#fff" />
            <Text style={s.btnTxt}>{a.label}</Text>
          </LinearGradient>
        </Pressable>
      )}
    </Glow>
  );
}

const s = sheet({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  kicker: { color: K.sub, fontSize: 13.5, lineHeight: 21, fontWeight: '700', textAlign: 'right' },
  title: { color: K.text, fontSize: 17, fontWeight: '800', textAlign: 'right', lineHeight: 26 },
  why: { color: K.sub, fontSize: 12.5, fontWeight: '500', textAlign: 'right', lineHeight: 20 },
  btn: { minHeight: 47, borderRadius: 999, borderWidth: 1.2, flexDirection: 'row-reverse', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnTxt: { color: '#fff', fontSize: 15.5, lineHeight: 24, fontWeight: '800', flexShrink: 1 },
});
