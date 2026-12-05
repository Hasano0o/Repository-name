/**
 * ويدجت آيفون «إشارة راوترك» (expo-widgets، البناء ١.١.٣).
 * آبل ما تسمح للويدجت يكلّم الراوتر ← يعرض آخر قراءة قراها التطبيق (بالواجهة أو المراقبة بالخلفية) مع وقتها.
 * ⚠️ قواعد expo-widgets: الدالة تبدأ بـ 'widget'، بدون hooks ولا imports داخلها ولا قيم من خارجها
 * (الثوابت داخل الدالة). البيانات من src/services/widget.ts (updateSnapshot).
 * هالملف ما ينحمّل إلا بـ require داخل try على iOS — النسخ القديمة (بدون المكتبة) ما تطيح.
 */
import { Text, VStack, HStack, Spacer } from '@expo/ui/swift-ui';
import { font, foregroundStyle, containerBackground, lineLimit, minimumScaleFactor } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type SignalWidgetProps = {
  name: string; carrier: string; tech: string; band: string;
  rsrp: string; sinr: string; verdict: string; level: number; at: string; empty: boolean;
};

const SignalWidget = (p: SignalWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const LVL = ['#f87171', '#fbbf24', '#34d399', '#22d3ee'];
  const color = LVL[Math.max(0, Math.min(3, p.level || 0))];
  const small = env.widgetFamily === 'systemSmall';
  if (p.empty) {
    return (
      <VStack alignment="center" spacing={6} modifiers={[containerBackground('#0d1a30', 'widget')]}>
        <Text modifiers={[font({ size: 16, weight: 'bold' }), foregroundStyle('#628dfe')]}>Bandly</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle('#a5b4ce'), lineLimit(3)]}>افتح Bandly مرة عشان تطلع قراءة راوترك هنا</Text>
      </VStack>
    );
  }
  return (
    <VStack alignment="leading" spacing={small ? 4 : 6} modifiers={[containerBackground('#0d1a30', 'widget')]}>
      <HStack spacing={6}>
        <Text modifiers={[font({ size: 13, weight: 'heavy' }), foregroundStyle('#628dfe')]}>Bandly</Text>
        <Spacer />
        <Text modifiers={[font({ size: 11 }), foregroundStyle('#a5b4ce'), lineLimit(1)]}>{p.carrier}</Text>
      </HStack>
      <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#e5edff'), lineLimit(1)]}>{`${p.tech} ${p.band}`}</Text>
      <HStack spacing={4}>
        <Text modifiers={[font({ size: small ? 30 : 34, weight: 'bold', design: 'rounded' }), foregroundStyle('#ffffff'), minimumScaleFactor(0.6), lineLimit(1)]}>{p.rsrp}</Text>
        <Text modifiers={[font({ size: 11 }), foregroundStyle('#a5b4ce')]}>dBm</Text>
      </HStack>
      <HStack spacing={6}>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(color)]}>{p.verdict}</Text>
        {!small && <Text modifiers={[font({ size: 12 }), foregroundStyle('#a5b4ce')]}>{`SINR ${p.sinr}`}</Text>}
      </HStack>
      <Spacer />
      <Text modifiers={[font({ size: 10 }), foregroundStyle('#7d8db0'), lineLimit(1)]}>{`${p.name} · ${p.at}`}</Text>
    </VStack>
  );
};

export default createWidget<SignalWidgetProps>('BandlySignal', SignalWidget);
