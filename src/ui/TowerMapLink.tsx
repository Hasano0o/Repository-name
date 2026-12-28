/**
 * «📍 وين برجي على الخريطة؟» — يفتح خريطة CellMapper لشركة الشريحة على مدينة العضو،
 * ويعطيه رقم موقع البرج (eNB) ينسخه ويبحث فيه (CellMapper ما يسمح برابط لبرج محدد).
 */
import { Alert, Linking, Share } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { Signal } from '../drivers/types';
import { SavedRouter } from '../store/routers';
import { withSession } from '../store/sessions';
import { getCity } from '../services/stats';
import { carrierOf } from '../utils/recharge';
import { enbOf, cellMapperUrl, SaCarrier, CARRIER_NAME } from '../utils/towerMap';
import Svg, { Circle, Path } from 'react-native-svg';
import { isDark } from './theme';
import { FONT } from './fonts';
import { TowerIcon } from './ReadingsHero';
import { sheet } from '../i18n';
import { QuickTile } from './QuickTile';
import { HP } from './TowersHero';

export function TowerMapLink({ router, signal, tile }: { router: SavedRouter; signal: Signal | null; tile?: boolean }) {
  const enb = enbOf(signal);
  if (!enb) return null;

  const open = (carrier: SaCarrier, city: string) => {
    const where = city && city !== '-' ? city : 'السعودية';
    Alert.alert(
      'وين برجي؟',
      `رقم موقع برجك (eNB): ${enb}\n\nبنفتح خريطة ${CARRIER_NAME[carrier]} في CellMapper على ${where}. عشان يطلع برجك بالضبط: Menu ← Search ← Tower Search واكتب الرقم.\n\nالخريطة يعبّيها مستخدمين، فممكن برجك ما يكون مسجّل فيها.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'انسخ الرقم', onPress: () => Share.share({ message: String(enb) }).catch(() => {}) },
        { text: 'افتح الخريطة', onPress: () => Linking.openURL(cellMapperUrl(carrier, city)).catch(() => {}) },
      ],
    );
  };

  const press = async () => {
    const [net, city] = await Promise.all([
      withSession(router, async d => (d.getNetworkInfo ? d.getNetworkInfo() : null)).catch(() => null),
      getCity().catch(() => ''),
    ]);
    const c = carrierOf(net?.operator) as SaCarrier | null;
    if (c) { open(c, city); return; }
    // ما عرفنا الشركة من الراوتر ← يختارها
    Alert.alert('وش شركة الشريحة؟', 'عشان نفتح خريطة أبراجها.', [
      { text: 'STC', onPress: () => open('stc', city) },
      { text: 'موبايلي', onPress: () => open('mobily', city) },
      { text: 'زين', onPress: () => open('zain', city) },
    ]);
  };

  if (tile) return <QuickTile icon={<TowerIcon size={27} color={HP.cyan} />} color={HP.cyan} title="برجك على الخريطة" sub={`eNB ${enb}`} onPress={press} />;

  return (
    <Pressable onPress={press} accessibilityRole="button" style={({ pressed }) => [s.row, pressed && { opacity: 0.85 }]}>
      <Svg width={19} height={22} viewBox="0 0 20 24"><Path d="M10 1a8.5 8.5 0 0 0-8.5 8.5C1.5 15.5 10 23 10 23s8.5-7.5 8.5-13.5A8.5 8.5 0 0 0 10 1z" fill="#f02347" /><Circle cx={10} cy={9.5} r={3.2} fill="#fff" /></Svg>
      <Text style={s.txt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>وين برجي على الخريطة؟</Text>
      <View style={s.div} />
      <TowerIcon color={GREEN} size={19} />
      <Text style={s.enb} numberOfLines={1}>{`\u2066eNB ${enb}\u2069`}</Text>
    </Pressable>
  );
}

const GREEN = isDark ? '#3fe37e' : '#0b8a3e';
const s = sheet({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minHeight: 46, backgroundColor: isDark ? '#0a3522' : '#e2fbe9', borderColor: isDark ? '#1f9a52' : '#b0ebc3', borderWidth: 1.2, borderRadius: 14, paddingHorizontal: 12 },
  txt: { flex: 1, color: isDark ? '#ffffff' : '#0b6b32', fontSize: 13.5, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  div: { width: 1, height: 20, backgroundColor: GREEN, opacity: 0.5 },
  enb: { color: isDark ? '#ffffff' : '#0b6b32', fontSize: 13.5, lineHeight: 19, fontFamily: FONT.num },
});
