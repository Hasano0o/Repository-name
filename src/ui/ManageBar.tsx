/**
 * «إدارة الراوتر» — تعديل وحذف في بطاقة وحدة (تصميم حسن ٢٥ ديسمبر، صورة):
 * يمين الأزرار (تعديل أزرق · حذف أحمر) | العنوان وتحته الوصف | فاصل | رسمة راوتر بأنتنتين غامقة وواي فاي.
 */
import Svg, { Path, Rect, Circle, Ellipse, Defs, LinearGradient as SvgGrad, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet } from '../i18n';
import { C, isDark, tBg, tBd, tFg } from './theme';
import { FONT } from './fonts';

const BLUE = isDark ? '#7eb0ff' : '#1552d6', RED = isDark ? '#ff8a8a' : '#dc1420';

function PenIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path d="M20.5 12.5V19a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 19V6A2.5 2.5 0 0 1 5 3.5h6.5" stroke={BLUE} strokeWidth={2.4} strokeLinecap="round" />
      <Path d="M18.6 2.6a2 2 0 0 1 2.8 2.8L12.2 14.6 8.2 15.8l1.2-4z" stroke={BLUE} strokeWidth={2.2} strokeLinejoin="round" />
      <Path d="M16.6 4.6l2.8 2.8" stroke={BLUE} strokeWidth={2} />
    </Svg>
  );
}
function BinIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path d="M2.5 6h19" stroke={RED} strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M8.5 5.5V3.8A1.3 1.3 0 0 1 9.8 2.5h4.4a1.3 1.3 0 0 1 1.3 1.3v1.7" stroke={RED} strokeWidth={2.2} />
      <Path d="M4.6 8h14.8l-.9 12a2 2 0 0 1-2 1.9h-9a2 2 0 0 1-2-1.9z" fill={RED} fillOpacity={0.45} stroke={RED} strokeWidth={2.2} strokeLinejoin="round" />
      <Path d="M9.6 11.5v7M14.4 11.5v7" stroke={RED} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}
function Art({ w }: { w: number }) {
  const wifi = isDark ? '#4d8bff' : '#1467ea';
  return (
    <Svg width={w} height={w * 0.79} viewBox="0 0 92 73">
      <Defs>
        <SvgGrad id="mbBody" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#f6f7fb" /><Stop offset="0.65" stopColor="#e8ebf3" /><Stop offset="1" stopColor="#c5cbda" /></SvgGrad>
        <SvgGrad id="mbAnt" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={isDark ? '#8f9bb5' : '#5d6880'} /><Stop offset="1" stopColor={isDark ? '#5b6780' : '#323b50'} /></SvgGrad>
      </Defs>
      <Ellipse cx={46} cy={69.5} rx={41} ry={3} fill={isDark ? '#00000066' : '#1e2f6b22'} />
      <Rect x={6} y={3} width={6} height={45} rx={3} fill="url(#mbAnt)" transform="rotate(-7 9 46)" />
      <Rect x={80} y={3} width={6} height={45} rx={3} fill="url(#mbAnt)" transform="rotate(7 83 46)" />
      <Path d="M28 14a26 26 0 0 1 36 0" stroke={wifi} strokeWidth={5} strokeLinecap="round" fill="none" />
      <Path d="M34 21.5a17 17 0 0 1 24 0" stroke={wifi} strokeWidth={4.6} strokeLinecap="round" fill="none" />
      <Path d="M39.7 28.3a9 9 0 0 1 12.6 0" stroke={wifi} strokeWidth={4.2} strokeLinecap="round" fill="none" />
      <Circle cx={46} cy={35} r={3.6} fill={wifi} />
      <Path d="M8 44h76a5 5 0 0 1 4.9 4.2L91 62a4 4 0 0 1-4 4.6H5A4 4 0 0 1 1 62l2.1-13.8A5 5 0 0 1 8 44z" fill="url(#mbBody)" />
      <Path d="M1.2 63.5h89.600a4 4 0 0 1-3.8 4.8H5a4 4 0 0 1-3.8-4.8z" fill="#59647c" />
      {[14, 20, 26, 66, 72, 78].map((x, i) => <Ellipse key={x} cx={x} cy={55} rx={2} ry={1.5} fill="#62b4ff" opacity={i % 3 === 1 ? 1 : 0.6} />)}
    </Svg>
  );
}

export function ManageBar({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <View style={s.bar}>
      <Pressable onPress={onEdit} hitSlop={6} accessibilityRole="button" accessibilityLabel="تعديل الراوتر"
        style={({ pressed }) => [s.btn, s.edit, pressed && { opacity: 0.75 }]}>
        <PenIcon />
        <Text style={[s.btnTxt, { color: BLUE }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>تعديل</Text>
      </Pressable>
      <Pressable onPress={onDelete} hitSlop={6} accessibilityRole="button" accessibilityLabel="حذف الراوتر من التطبيق"
        style={({ pressed }) => [s.btn, s.del, pressed && { opacity: 0.75 }]}>
        <BinIcon />
        <Text style={[s.btnTxt, { color: RED }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>حذف</Text>
      </Pressable>
      <View style={s.mid}>
        <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>إدارة الراوتر</Text>
        <Text style={s.sub} numberOfLines={2} maxFontSizeMultiplier={1.15}>تعديل بيانات الراوتر أو حذفه</Text>
      </View>
      <View style={s.div} />
      <Art w={48} />
    </View>
  );
}

const s = sheet({
  bar: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 4, borderRadius: 20, borderWidth: 1, borderColor: tBd('#d9ddf3'), backgroundColor: tBg('#f3f3fd'),
    paddingHorizontal: 9, paddingVertical: 11, shadowColor: '#2b3a80', shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  btn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 13, borderWidth: 1.3, height: 40, paddingHorizontal: 9 },
  edit: { borderColor: BLUE, backgroundColor: tBg('#e9f1ff') },
  del: { borderColor: RED, backgroundColor: tBg('#ffe6e6') },
  btnTxt: { fontFamily: FONT.bold, fontSize: 13 },
  mid: { flex: 1, minWidth: 0, alignItems: 'stretch', paddingRight: 2 },
  title: { color: tFg('#0a3596'), fontFamily: FONT.bold, fontSize: 15, textAlign: 'right' },
  sub: { color: C.sub, fontFamily: FONT.medium, fontSize: 10.5, lineHeight: 15, textAlign: 'right' },
  div: { width: 1.2, height: 28, borderRadius: 1, backgroundColor: tBd('#c9cdec') },
});
