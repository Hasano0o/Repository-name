/**
 * صفحة البداية لمن ما أضاف راوتر (تصميم حسن ٢٨ ديسمبر ٢٠٢٦، ليلي ونهاري). عرض بس — الأزرار تجي من app/index.tsx.
 */
import { ReactNode } from 'react';
import { Platform, ScrollView, useWindowDimensions, View as RNView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { Icon } from './Icon';
import { K, Waves } from './PageKit';
import { TowerScene } from './TowerArt';
import { AskArt, BarsLogo, LockArt, PadArt, PhotoArt, RocketArt } from './WelcomeArt';
import { isDark } from './theme';

/** سهم «ادخل» — يتبع اتجاه اللغة */
export const Go = ({ size = 20, color = isDark ? '#fff' : '#1a35d0' }: { size?: number; color?: string }) => <Icon name={EN_MODE ? 'chevron' : 'back'} size={size} color={color} stroke={2.8} />;

export function WelcomeRow({ art, title, sub, onPress, right, children }: { art: ReactNode; title: string; sub?: string; onPress: () => void; right?: ReactNode; children?: ReactNode }) {
  return (
    <LinearGradient colors={isDark ? ['#8a6cff', '#2a3f98', '#3f6cf0'] : ['#ffffff', '#dbe6fb', '#ffffff']} style={s.edge}>
      <LinearGradient colors={isDark ? ['#0c1c58', '#060d34'] : ['#ffffff', '#f4f8ff']} style={s.rowIn}>
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [s.row, pressed && { opacity: 0.75 }]}>
          <View style={s.art}>{art}</View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.rowT}>{title}</Text>
            {!!sub && <Text style={s.rowS}>{sub}</Text>}
          </View>
          {right ?? <Go />}
        </Pressable>
        {children}
      </LinearGradient>
    </LinearGradient>
  );
}

export function WelcomeHome({ scan, onStart, onScan, onAdd, onDemo, onExplore, top, children }: {
  /** الجهاز يقدر يصوّر الملصق */
  scan: boolean; onStart: () => void; onScan: () => void; onAdd: () => void; onDemo: () => void; onExplore: () => void;
  /** سؤال اللغة أول مرة */ top?: ReactNode; /** «وش اللي موقفك؟» وروابط آخر الصفحة */ children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const base = isDark ? '#020617' : '#eaf1ff';
  const headH = insets.top + 150;
  const ios = Platform.OS === 'ios';
  return (
    <LinearGradient colors={isDark ? ['#020617', '#030a26', '#020617'] : ['#eaf1ff', '#f6f9ff', '#dfebff']} style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ minHeight: height, paddingBottom: insets.bottom }}>
        <RNView pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: headH }}>
          <Waves w={width} h={headH} navy={false} />
          <LinearGradient colors={[base + '00', base]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 46 }} />
        </RNView>
        <View style={[s.body, { paddingTop: insets.top + 14 }]}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center' }}>
            <TowerScene w={104} h={92} hills={false} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityRole="header">أهلاً بك في Bandly 👋</Text>
              <Text style={s.sub}>اتصل بواي فاي الراوتر واضغط «ابدأ»، ونلقى راوترك وتختبر السرعة والبنق على طول.</Text>
            </View>
          </View>
          {top}

          <Pressable onPress={onStart} accessibilityRole="button" accessibilityLabel="ابدأ الحين" style={({ pressed }) => pressed && { opacity: 0.88, transform: [{ scale: 0.99 }] }}>
            <LinearGradient colors={isDark ? ['#1fe0ff', '#3f6cff', '#d05cff'] : ['#1f8cff', '#2f56f0', '#8a45e0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.startEdge}>
              <LinearGradient colors={isDark ? ['#0a4ad8', '#2f22c8', '#7a22c8'] : ['#0a62ff', '#1f45f0', '#6a35d8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.2 }} style={s.start}>
                <RNView style={s.goC}><Icon name={EN_MODE ? 'chevron' : 'back'} size={22} color="#fff" stroke={2.8} /></RNView>
                <RNView style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.startT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>ابدأ الحين</Text>
                  <Text style={s.startS}>اتصل بواي فاي الراوتر وبس — بدون كلمة مرور</Text>
                </RNView>
                <RNView style={{ marginRight: -4, alignSelf: 'flex-end' }}><RocketArt w={100} /></RNView>
              </LinearGradient>
            </LinearGradient>
          </Pressable>

          {scan && (
            <WelcomeRow art={<PhotoArt w={56} />} title={ios ? '📷 صوّر رمز الملصق' : '📷 صوّر ملصق الراوتر'}
              sub={ios ? 'نقرأ الواي فاي من الرمز' : 'نقرأ العنوان وكلمة المرور ويسجّل الدخول'} onPress={onScan} />
          )}
          <WelcomeRow art={<LockArt w={62} />} title="✏️ أدخل كلمة المرور بنفسك"
            sub={scan ? 'ما فيه ملصق أو الكاميرا ما قرأته؟ اكتب عنوان الراوتر وكلمة المرور يدوياً' : 'اكتب عنوان الراوتر وكلمة المرور'} onPress={onAdd} />
          <WelcomeRow art={<PadArt w={64} />} title="🎮 جرّب بدون راوتر (Demo)" sub="راوتر تجريبي تشوف فيه كل مزايا التطبيق" onPress={onDemo} />

          <Pressable onPress={onExplore} accessibilityRole="button" accessibilityLabel="راوترك مو مدعوم؟ أرسل لنا ونضيفه" style={({ pressed }) => pressed && { opacity: 0.75 }}>
            <LinearGradient colors={isDark ? ['#3a220c', '#1f1318'] : ['#fff3e0', '#fff9f0']} style={s.un}>
              <AskArt w={36} />
              <Text style={s.unT}>راوترك مو مدعوم؟ أرسل لنا ونضيفه</Text>
              <Go size={18} color={isDark ? '#ffb84d' : '#b83a0a'} />
            </LinearGradient>
          </Pressable>
          {children}
        </View>
        <RNView style={{ flexGrow: 1, minHeight: 104, justifyContent: 'flex-end' }}>
          <RNView pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: -insets.bottom, height: 100 + insets.bottom, opacity: isDark ? 0.75 : 0.9 }}>
            <Waves w={width} h={100 + insets.bottom} navy={false} />
            <LinearGradient colors={[isDark ? '#020617' : '#e6efff', (isDark ? '#020617' : '#e6efff') + '00']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 40 }} />
          </RNView>
          <RNView style={[s.logo, { flexDirection: 'row' }]}><BarsLogo h={27} /><Text style={s.logoT} maxFontSizeMultiplier={1.1}>Bandly</Text></RNView>
        </RNView>
      </ScrollView>
    </LinearGradient>
  );
}

const s = sheet({
  body: { paddingHorizontal: 14, gap: 11, width: '100%', maxWidth: 620, alignSelf: 'center' },
  title: { color: K.text, fontSize: 23, lineHeight: 36, fontWeight: '800', textAlign: 'right' },
  sub: { color: isDark ? '#d6def8' : '#1f2a68', fontSize: 13.5, lineHeight: 22, fontWeight: '600', textAlign: 'right' },
  startEdge: { borderRadius: 42, padding: 2.2, marginTop: 6, shadowColor: isDark ? '#5a5cff' : '#1f45f0', shadowOpacity: isDark ? 0.8 : 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: isDark ? 0 : 6 }, elevation: isDark ? 0 : 5 },
  start: { borderRadius: 40, minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, overflow: 'hidden' },
  goC: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.8, borderColor: '#5fc8ff', backgroundColor: '#0a2a9c66', alignItems: 'center', justifyContent: 'center' },
  startT: { color: '#fff', fontSize: 24, lineHeight: 36, fontWeight: '800', textAlign: 'center' },
  startS: { color: '#e6edff', fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'center' },
  edge: { borderRadius: 22, padding: 1.3, shadowColor: isDark ? '#3a3cff' : '#2456b8', shadowOpacity: isDark ? 0.25 : 0.13, shadowRadius: 9, shadowOffset: { width: 0, height: isDark ? 0 : 4 }, elevation: isDark ? 0 : 2 },
  rowIn: { borderRadius: 20.7, overflow: 'hidden' },
  row: { minHeight: 76, flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 9 },
  art: { width: 64, alignItems: 'center', justifyContent: 'center' },
  rowT: { color: K.text, fontSize: 16, lineHeight: 25, fontWeight: '800', textAlign: 'right' },
  rowS: { color: isDark ? '#c9d3f5' : '#36407c', fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  un: { minHeight: 54, borderRadius: 20, borderWidth: 1.5, borderColor: isDark ? '#d98a1a' : '#ffbe6b', flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 7 },
  unT: { flex: 1, minWidth: 0, color: isDark ? '#ffb02e' : '#c4300a', fontSize: 15, lineHeight: 24, fontWeight: '800', textAlign: 'center' },
  logo: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 26 },
  logoT: { color: K.text, fontSize: 23, lineHeight: 32, fontWeight: '800' },
});
