/**
 * «مختبر الحركات» — معرض مكتبة «لحظات Bandly» (src/ui/moments).
 * مخفي: ٥ ضغطات على «نسخة التطبيق» في الإعدادات ← «مختبر الحركات».
 * كل قطعة هنا بمثال من استخدامها الحقيقي في Bandly قبل ما نركّبها في الشاشات.
 */
import { useState } from 'react';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, View, Text, TextInput } from '../src/i18n/rn';
import { C, R, S, T } from '../src/ui/theme';
import { sheet } from '../src/i18n';
import {
  PressScale, toast, ToastHost, Segmented, Toggle, BreathRings, PulseDots, LiveDot,
  StepTrack, CountUp, Stepper, StarRating, ElasticSlider, SuccessCheck, useShake,
} from '../src/ui/moments';
import { Skeleton } from '../src/ui/States';
import { router } from 'expo-router';

function Box({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <View style={s.card}>
      <Text style={s.title}>{title}</Text>
      <Text style={s.hint}>{hint}</Text>
      <View style={{ marginTop: S.md, gap: S.md }}>{children}</View>
    </View>
  );
}

const BANDS = [{ key: 'all', label: 'الكل' }, { key: '4g', label: '4G' }, { key: '5g', label: '5G' }] as const;
type BandKey = typeof BANDS[number]['key'];
const STEPS = ['اتصل بالواي فاي', 'الدخول', 'القراءة', 'جاهز'];

export default function MomentsScreen() {
  const insets = useSafeAreaInsets();
  const [band, setBand] = useState<BandKey>('all');
  const [guard, setGuard] = useState(true);
  const [ca, setCa] = useState(false);
  const [step, setStep] = useState(1);
  const [rsrp, setRsrp] = useState(-92);
  const [gb, setGb] = useState(100);
  const [stars, setStars] = useState(0);
  const [fan, setFan] = useState(60);
  const [ok, setOk] = useState(0);
  const [pw, setPw] = useState('');
  const { style: shakeStyle, shake } = useShake();

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: insets.bottom + 40 }}>
        <Text style={s.lead}>حركات صغيرة نركّبها في Bandly — جرّب كل وحدة، وقل لي وين تبيها.</Text>
        {/* معرض Bandly UI Kit للصيد (١٢ ديسمبر) — مخفي مثل هالشاشة */}
        <PressScale style={[s.btn, { backgroundColor: C.blue, alignSelf: 'stretch' }]} onPress={() => router.push('/hunt-kit' as any)}>
          <Text style={s.btnTxt}>مختبر الصيد — البوصلة والتوجيه ›</Text>
        </PressScale>

        <Box title="إشعار سريع (Toast)" hint="بدل نافذة «تمام» — ينزل من فوق ويختفي لحاله">
          <View style={s.row}>
            <PressScale style={[s.btn, { backgroundColor: C.green }]} onPress={() => toast('تم تثبيت الخلية ✓', 'ok')}><Text style={s.btnTxt}>نجاح</Text></PressScale>
            <PressScale style={[s.btn, { backgroundColor: C.amber }]} onPress={() => toast('الراوتر يعيد التشغيل…', 'warn')}><Text style={s.btnTxt}>تنبيه</Text></PressScale>
            <PressScale style={[s.btn, { backgroundColor: C.red }]} onPress={() => toast('ما وصلنا للراوتر', 'err')}><Text style={s.btnTxt}>خطأ</Text></PressScale>
          </View>
        </Box>

        <Box title="اختيار بمؤشر ينزلق" hint="شاشة الترددات · الأبراج · الإحصائيات">
          <Segmented items={[...BANDS]} value={band} onChange={setBand} />
          <Text style={s.small}>{`المختار: ${band === 'all' ? 'الكل' : band.toUpperCase()}`}</Text>
        </Box>

        <Box title="مفتاح مطاطي" hint="الإعدادات · حارس التثبيت · حارس الدمج">
          <View style={s.line}><Text style={s.lbl}>حارس التثبيت</Text><Toggle value={guard} onChange={setGuard} /></View>
          <View style={s.line}><Text style={s.lbl}>حارس الدمج</Text><Toggle value={ca} onChange={setCa} tint={C.violet} /></View>
        </Box>

        <Box title="قراءة حيّة" hint="حلقات تتنفس وقت القراءة/البحث · نقاط بدل دائرة التحميل">
          <View style={[s.row, { justifyContent: 'space-around', alignItems: 'center' }]}>
            <BreathRings />
            <BreathRings color={C.violet} size={56} period={1800} />
            <PulseDots />
            <View style={[s.row, { alignItems: 'center', gap: 6 }]}><Text style={s.small}>مباشر</Text><LiveDot /></View>
          </View>
        </Box>

        <Box title="رقم يعدّ بنعومة" hint="RSRP · السرعة · العدّادات — بدل ما يقفز">
          <View style={s.center}>
            <CountUp value={rsrp} style={s.big} suffix=" dBm" />
          </View>
          <View style={s.row}>
            <PressScale style={s.btnGhost} onPress={() => setRsrp(-70 - Math.round(Math.random() * 45))}><Text style={s.ghostTxt}>قراءة جديدة</Text></PressScale>
          </View>
        </Box>

        <Box title="خطوات" hint="إضافة راوتر · تجهيز Bandly Pad · شاشة «طبّق»">
          <StepTrack steps={STEPS} done={step} />
          <View style={s.row}>
            <PressScale style={s.btnGhost} onPress={() => setStep(v => Math.max(0, v - 1))}><Text style={s.ghostTxt}>رجوع</Text></PressScale>
            <PressScale style={s.btnGhost} onPress={() => setStep(v => Math.min(STEPS.length, v + 1))}><Text style={s.ghostTxt}>التالي</Text></PressScale>
          </View>
        </Box>

        <Box title="عدّاد +/−" hint="حجم الباقة اليدوية · عدد الأجهزة">
          <Stepper value={gb} onChange={setGb} min={10} max={1000} step={10} unit="جيجا" />
        </Box>

        <Box title="شريط سحب مطاطي" hint="سرعة مروحة Bandly Pad · مدى الرادار · حد الاستهلاك">
          <ElasticSlider label="سرعة المروحة" value={fan} onChange={setFan} unit="٪" step={5} tint={C.cyan} />
        </Box>

        <Box title="نجوم تنط" hint="قيّم الفني · قيّم Bandly">
          <StarRating value={stars} onChange={setStars} />
        </Box>

        <Box title="تم ✓" hint="بعد تثبيت ناجح · حفظ الإعدادات · «لقيناها» في صيد الإشارة">
          <View style={s.center}><SuccessCheck play={ok} /></View>
          <View style={s.row}>
            <PressScale style={s.btnGhost} onPress={() => setOk(v => v + 1)}><Text style={s.ghostTxt}>أعدها</Text></PressScale>
          </View>
        </Box>

        <Box title="هزّة «غلط»" hint="كلمة الراوتر غلط في «إضافة راوتر» — اكتب أي شي واضغط دخول">
          <Animated.View style={shakeStyle}>
            <TextInput value={pw} onChangeText={setPw} placeholder="كلمة مرور الراوتر" placeholderTextColor={C.muted} style={s.input} secureTextEntry />
          </Animated.View>
          <View style={s.row}>
            <PressScale style={[s.btn, { backgroundColor: C.blue }]} onPress={() => { if (pw === 'admin') toast('دخلنا ✓', 'ok'); else shake(); }}><Text style={s.btnTxt}>دخول</Text></PressScale>
          </View>
        </Box>

        <Box title="هيكل التحميل" hint="موجود من قبل (Skeleton) — للمقارنة">
          <Skeleton h={16} w="70%" />
          <Skeleton h={46} radius={R.md} />
        </Box>

        <Box title="ضغطة ناعمة" hint="أي بطاقة أو زر — يصغر شوي ويهتز خفيف">
          <PressScale style={s.tile} onPress={() => toast('فتحنا الأبراج', 'info')}>
            <Text style={s.tileT}>📡 الأبراج</Text>
            <Text style={s.small}>اضغط وشوف الإحساس</Text>
          </PressScale>
        </Box>
      </ScrollView>
      <ToastHost top={insets.top > 30 ? 8 : 12} />
    </View>
  );
}

const s = sheet({
  lead: { color: C.sub, fontSize: T.body, textAlign: 'right', lineHeight: 22 },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, borderWidth: 1, borderColor: C.cardBorder },
  title: { color: C.text, fontSize: T.h2, fontWeight: '700', textAlign: 'right' },
  hint: { color: C.sub, fontSize: T.label, textAlign: 'right', marginTop: 2 },
  row: { flexDirection: 'row-reverse', gap: S.sm, flexWrap: 'wrap' },
  line: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  lbl: { color: C.text, fontSize: T.body, fontWeight: '600' },
  center: { alignItems: 'center', paddingVertical: S.sm },
  big: { color: C.text, fontSize: 40, fontWeight: '800' },
  small: { color: C.sub, fontSize: T.label, textAlign: 'right' },
  btn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: R.pill },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: T.body },
  btnGhost: { paddingVertical: 9, paddingHorizontal: 16, borderRadius: R.pill, backgroundColor: C.rowBg, borderWidth: 1, borderColor: C.lineSoft },
  ghostTxt: { color: C.blue, fontWeight: '700', fontSize: T.body },
  input: { backgroundColor: C.rowBg, borderRadius: R.md, paddingHorizontal: S.lg, paddingVertical: 12, color: C.text, fontSize: T.body, textAlign: 'right', borderWidth: 1, borderColor: C.lineSoft },
  tile: { backgroundColor: C.rowBg, borderRadius: R.md, padding: S.lg, gap: 4, alignItems: 'flex-end' },
  tileT: { color: C.text, fontSize: T.h2, fontWeight: '700' },
});
