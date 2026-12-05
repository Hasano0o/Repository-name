import { useRef } from 'react';
import { Animated, PanResponder } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { ConnectedDevice } from '../drivers/types';
import { C } from './theme';
import { useDevNicks } from '../store/devNames';
import { nickOf } from '../utils/devNames';

import { sheet } from '../i18n';
const ACTION_W = 176;

export function deviceIcon(name = ''): string {
  const n = name.toLowerCase();
  if (/(playstation|ps4|ps5|xbox|nintendo)/.test(n)) return '🎮';
  if (/(\btv\b|bravia|roku|chromecast|firestick|shield|hisense|tcl)/.test(n)) return '📺';
  if (/(laptop|macbook|desktop|\bpc\b|windows|lenovo|dell|thinkpad|surface|asus|acer)/.test(n)) return '💻';
  if (/(iphone|ipad|redmi|xiaomi|poco|galaxy|samsung|sm-|huawei|honor|oppo|vivo|realme|pixel|oneplus|infinix|tecno|nokia|android|phone)/.test(n)) return '📱';
  if (/(^re\d|repeater|extender|mesh|router|tp-?link|deco)/.test(n)) return '📶';
  if (/(printer|epson|canon|brother)/.test(n)) return '🖨️';
  if (/(cam|ezviz|imou|dahua|hikvision)/.test(n)) return '📷';
  return '🔌';
}

export function DeviceRow({ device, onBlock, onLimit, onEdit, blockable }: {
  device: ConnectedDevice; onBlock: () => void; onLimit: () => void; onEdit?: () => void;
  /** الراوتر يدعم الحظر ← زر «حظر» ظاهر جنب القلم */
  blockable?: boolean;
}) {
  const nick = nickOf(useDevNicks(), device.mac);
  const tx = useRef(new Animated.Value(0)).current;
  const open = useRef(false);

  const snap = (to: number) => {
    open.current = to !== 0;
    Animated.spring(tx, { toValue: to, useNativeDriver: true, bounciness: 4 }).start();
  };

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_, g) => {
      const base = open.current ? ACTION_W : 0;
      tx.setValue(Math.max(0, Math.min(ACTION_W, base + g.dx)));
    },
    onPanResponderRelease: (_, g) => {
      const base = open.current ? ACTION_W : 0;
      snap(base + g.dx > ACTION_W / 2 ? ACTION_W : 0);
    },
    onPanResponderTerminate: () => snap(open.current ? ACTION_W : 0),
  })).current;

  return (
    <View style={s.wrap}>
      <View style={s.actions}>
        <Pressable style={[s.action, { backgroundColor: C.blueSoft }]} onPress={() => { snap(0); onLimit(); }}>
          <Text style={[s.actionText, { color: C.blue }]}>أولوية السرعة</Text>
        </Pressable>
        <Pressable style={[s.action, { backgroundColor: C.redSoft }]} onPress={() => { snap(0); onBlock(); }}>
          <Text style={[s.actionText, { color: C.red }]}>حظر</Text>
        </Pressable>
      </View>
      <Animated.View style={{ transform: [{ translateX: tx }] }} {...pan.panHandlers}>
        <Pressable style={s.row} onPress={() => (open.current ? snap(0) : onEdit?.())} disabled={!onEdit} accessibilityLabel="عدّل اسم الجهاز">
          {/* «حظر» ظاهر جنب القلم (ملاحظة عضو ٦ ديسمبر: ما عرف إنه بالسحب) — السحب باقي */}
          {!!blockable && <Pressable onPress={() => { snap(0); onBlock(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel="حظر الجهاز"
            style={({ pressed }) => [s.blockBtn, pressed && { opacity: 0.6 }]}>
            <Text style={s.blockTxt}>حظر</Text>
          </Pressable>}
          {!!onEdit && <Text style={s.edit}>✏️</Text>}
          <View style={s.info}>
            <Text style={s.name} numberOfLines={1}>{nick?.name || device.name || 'جهاز غير معروف'}</Text>
            <Text style={s.ip} numberOfLines={1}>{nick?.name && device.name ? `${device.name} · ` : ''}{device.ip || device.mac}</Text>
          </View>
          <View style={s.iconWrap}>
            <Text style={s.icon}>{nick?.icon || deviceIcon(device.name)}</Text>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const s = sheet({
  wrap: { borderRadius: 14, overflow: 'hidden' },
  actions: { position: 'absolute', left: 0, top: 0, bottom: 0, width: ACTION_W, flexDirection: 'row', gap: 6, padding: 6 },
  action: { flex: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.rowBg, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: C.cardBorder },
  info: { flex: 1 },
  name: { color: C.text, fontWeight: '700', fontSize: 15, textAlign: 'right' },
  ip: { color: C.sub, fontSize: 12, textAlign: 'right', marginTop: 2 },
  iconWrap: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 22 },
  edit: { fontSize: 14, opacity: 0.55 },
  blockBtn: { backgroundColor: C.redSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  blockTxt: { color: C.red, fontWeight: '700', fontSize: 12 },
});
