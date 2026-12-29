import { ReactNode, useState } from 'react';
import { View, Text, Pressable } from '../i18n/rn';
import { ConnectedDevice, WifiKind } from '../drivers/types';
import { Icon } from './Icon';
import { K, PG } from './PageKit';
import { devGlyph, SG } from './SceneKit';
import { isDark } from './theme';
import { useDevNicks } from '../store/devNames';
import { nickOf } from '../utils/devNames';

import { sheet } from '../i18n';

export function deviceIcon(name = ''): string {
  const n = name.toLowerCase();
  if (/(playstation|بلايستيشن|سوني|ps4|ps5|xbox|nintendo)/.test(n)) return '🎮';
  if (/(\btv\b|bravia|roku|chromecast|firestick|shield|hisense|tcl)/.test(n)) return '📺';
  if (/(laptop|macbook|desktop|\bpc\b|windows|lenovo|dell|thinkpad|surface|asus|acer)/.test(n)) return '💻';
  if (/(iphone|ipad|redmi|xiaomi|poco|galaxy|samsung|sm-|huawei|honor|oppo|vivo|realme|pixel|oneplus|infinix|tecno|nokia|android|phone)/.test(n)) return '📱';
  if (/(^re\d|repeater|extender|mesh|router|tp-?link|deco)/.test(n)) return '📶';
  if (/(printer|epson|canon|brother)/.test(n)) return '🖨️';
  if (/(cam|ezviz|imou|dahua|hikvision)/.test(n)) return '📷';
  return '🔌';
}

/** أيقونة خطية حسب اسم الجهاز — والأيقونة اللي اختارها العضو تغلبها */
export function DevIcon({ name, size = 21 }: { name?: string; size?: number }) {
  const c = isDark ? '#5fd0ff' : '#1f55e8', n = name ?? '';
  if (deviceIcon(n) === '🎮') return <Icon name="game" size={size + 2} color={c} />;
  if (deviceIcon(n) === '📱') return <SG n="phone" size={size} color={c} />;
  return <SG n={devGlyph(n)} size={size} color={c} />;
}

/**
 * صف جهاز متصل (تصميم حسن ٢٨ ديسمبر): الضغط يفتح تحته ٣ أزرار واضحة — سمّه · أولوية السرعة · حظر.
 * قبل كانت الأولوية بالسحب وما كل عضو عرفها (ملاحظة ٦ ديسمبر).
 */
export function DeviceRow({ device, onBlock, onLimit, onEdit, blockable }: {
  device: ConnectedDevice; onBlock: () => void; onLimit: () => void; onEdit: () => void;
  /** الراوتر يدعم الحظر */
  blockable?: boolean;
}) {
  const nick = nickOf(useDevNicks(), device.mac);
  const [open, setOpen] = useState(false);
  const Act = ({ icon, label, onPress, red, wide }: { icon: ReactNode; label: string; onPress: () => void; red?: boolean; wide?: boolean }) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.act, red && s.actRed, wide && { flex: 1.6 }, pressed && { opacity: 0.6 }]}>
      {icon}
      <Text style={[s.actT, red && { color: K.red }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[s.wrap, open && { borderColor: K.pickLine }]}>
      <Pressable onPress={() => setOpen(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={nick?.name || device.name || 'جهاز غير معروف'}
        style={({ pressed }) => [s.row, pressed && { opacity: 0.75 }]}>
        <View style={s.icon}>{nick?.icon ? <Text style={{ fontSize: 19 }}>{nick.icon}</Text> : <DevIcon name={device.name} />}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={1}>{nick?.name || device.name || 'جهاز غير معروف'}</Text>
          <View style={s.sub}>
            {!!device.wifi && <View style={[s.band, BAND[device.wifi]]}><Text style={[s.bandT, { color: BAND[device.wifi].color }]} maxFontSizeMultiplier={1.1}>{WIFI_LABEL[device.wifi]}</Text></View>}
            <Text style={s.ip} numberOfLines={1}>{nick?.name && device.name && nick.name !== device.name ? `${device.name} · ` : ''}{device.ip || device.mac}</Text>
          </View>
        </View>
        <View style={s.on}><Text style={s.onT} maxFontSizeMultiplier={1.1}>متصل</Text></View>
        <View style={open && { transform: [{ rotate: '180deg' }] }}><PG n="chevD" size={19} color={K.sub} w={2.3} /></View>
      </Pressable>
      {open && (
        <View style={s.acts}>
          <Act icon={<PG n="pen" size={16} color={K.violet} />} label="الاسم" onPress={onEdit} />
          <Act wide icon={<Icon name="speed" size={16} color={K.blue} />} label="أولوية السرعة" onPress={onLimit} />
          {!!blockable && <Act red icon={<PG n="block" size={16} color={K.red} />} label="حظر" onPress={onBlock} />}
        </View>
      )}
    </View>
  );
}

/** نوع الشبكة اللي الجهاز عليها — يطلع بس لو الراوتر نفسه يعطيه */
const WIFI_LABEL: Record<WifiKind, string> = { '2.4': '2.4GHz', '5': '5GHz', '6': '6GHz', wired: 'كيبل' };
const BAND: Record<WifiKind, { backgroundColor: string; color: string }> = isDark
  ? { '2.4': { backgroundColor: '#4a3208', color: '#ffd487' }, '5': { backgroundColor: '#123a7a', color: '#a9d0ff' }, '6': { backgroundColor: '#3a1f78', color: '#d6c2ff' }, wired: { backgroundColor: '#27345c', color: '#cbd6f5' } }
  : { '2.4': { backgroundColor: '#ffedc9', color: '#7a4a00' }, '5': { backgroundColor: '#d9e7ff', color: '#1746b8' }, '6': { backgroundColor: '#eadfff', color: '#5526b0' }, wired: { backgroundColor: '#e3e8f4', color: '#38456b' } };

const s = sheet({
  wrap: { borderRadius: 16, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, overflow: 'hidden' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, paddingHorizontal: 9, paddingVertical: 6 },
  icon: { width: 42, height: 38, borderRadius: 13, backgroundColor: isDark ? '#241a72' : '#dde6fd', alignItems: 'center', justifyContent: 'center' },
  name: { color: K.text, fontWeight: '800', fontSize: 14, lineHeight: 21, textAlign: 'right' },
  sub: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  band: { borderRadius: 7, paddingHorizontal: 6 },
  bandT: { fontSize: 10.5, lineHeight: 16, fontWeight: '800' },
  ip: { flexShrink: 1, minWidth: 0, color: K.sub, fontSize: 11.5, lineHeight: 17, textAlign: 'right' },
  on: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 2, backgroundColor: isDark ? '#0a5a3a' : '#c9f5d9' },
  onT: { color: isDark ? '#a8ffcf' : '#0a6a30', fontSize: 11.5, lineHeight: 18, fontWeight: '800' },
  acts: { flexDirection: 'row-reverse', gap: 7, paddingHorizontal: 9, paddingBottom: 9, paddingTop: 2 },
  act: { flex: 1, minWidth: 0, minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: K.innerLine, backgroundColor: isDark ? '#07123a' : '#ffffff', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 5 },
  actRed: { borderColor: isDark ? '#7a2a48' : '#f5b5c0', backgroundColor: isDark ? '#35102c' : '#fff0f2' },
  actT: { color: K.text, fontSize: 12.5, lineHeight: 19, fontWeight: '800', flexShrink: 1 },
});
