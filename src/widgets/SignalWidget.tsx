/**
 * ويدجت آيفون «إشارة راوترك» (expo-widgets، البناء ١.١.٣ — تصميم حسن ٥ ديسمبر، نفس أحجام الأندرويد):
 * صغير = بطاقة الإشارة · متوسط = 4G و5G · كبير = تفاصيل متقدمة · شاشة القفل = الشريط.
 * آبل ما تسمح للويدجت يكلّم الراوتر ← آخر قراءة قراها التطبيق (src/services/widget.ts ← utils/widgetProps.ts).
 * ⚠️ قواعد expo-widgets: الدالة تبدأ بـ 'widget'، بدون hooks ولا imports داخلها ولا قيم من خارجها
 * (الثوابت والدوال المساعدة داخلها). ينحمّل بـ require داخل try على iOS بس — النسخ القديمة ما تطيح.
 */
import { Text, VStack, HStack, ZStack, Spacer, Image, Capsule, Circle } from '@expo/ui/swift-ui';
import { font, foregroundStyle, containerBackground, lineLimit, minimumScaleFactor, padding, frame, background, cornerRadius, offset, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { WidgetProps } from '../utils/widgetProps';

const SignalWidget = (p: WidgetProps, env: WidgetEnvironment) => {
  'widget';
  const LVL = ['#DC2626', '#D97706', '#16A34A', '#0891B2'];
  const HERO: any = { type: 'linearGradient', colors: ['#0A2A9C', '#1F4FE0', '#5B3BD6'], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } };
  const G5: any = { type: 'linearGradient', colors: ['#1E6BFF', '#1A3A9E'], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } };
  const G4: any = { type: 'linearGradient', colors: ['#7B4DE8', '#2E2A8A'], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } };
  const LIGHT: any = { type: 'linearGradient', colors: ['#E9EEFF', '#F7F9FF'], startPoint: { x: 0, y: 0 }, endPoint: { x: 0, y: 1 } };
  const TRACK: any = { type: 'linearGradient', colors: ['#F87171', '#FB923C', '#FACC15', '#4ADE80', '#22D3EE'], startPoint: { x: 0, y: 0.5 }, endPoint: { x: 1, y: 0.5 } };
  const url = p && p.id ? `bandly://router/${p.id}` : 'bandly://';

  const bar = (pos: number, w: number) => (
    <ZStack alignment="leading" modifiers={[frame({ width: w, height: 12 })]}>
      <Capsule modifiers={[foregroundStyle(TRACK), frame({ width: w, height: 6 })]} />
      <Circle modifiers={[foregroundStyle('#ffffff'), frame({ width: 12, height: 12 }), offset({ x: Math.max(0, Math.min(w - 12, pos * w - 6)) })]} />
    </ZStack>
  );
  const chip = (t: string, bg: string) => (
    <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle('#ffffff'), padding({ horizontal: 8, vertical: 2 }), background(bg), cornerRadius(10), lineLimit(1)]}>{t}</Text>
  );
  const card = (r: WidgetProps['r4'], tech: string, g: any) => (
    <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 10 }), frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'topLeading' }), background(g), cornerRadius(16)]}>
      <HStack><Spacer />{chip(r && r.band ? `${tech} · ${r.band}` : tech, '#2E7BFF')}</HStack>
      <HStack alignment="bottom" spacing={3}>
        <Text modifiers={[font({ size: 24, weight: 'bold', design: 'rounded' }), foregroundStyle('#ffffff'), minimumScaleFactor(0.6), lineLimit(1)]}>{r && r.rsrp != null ? String(r.rsrp) : '—'}</Text>
        {r ? <Text modifiers={[font({ size: 11 }), foregroundStyle('#DCE3FF')]}>dBm</Text> : null}
      </HStack>
      {r ? bar(typeof r.pos === 'number' ? r.pos : 0, 120) : null}
      <Text modifiers={[font({ size: 10 }), foregroundStyle('#E5EDFF'), lineLimit(1)]}>
        {r ? [r.sinr != null ? `SINR ${r.sinr}` : '', r.rsrq != null ? `RSRQ ${r.rsrq}` : ''].filter(Boolean).join(' • ') : tech === '5G' ? '5G ما شبك' : 'ما فيه قراءة'}
      </Text>
    </VStack>
  );

  // ٦ ديسمبر (حسن: الكبير أسود والمتوسط «undefined»): قبل أول قراءة الويدجت يوصله props فاضي {} (المعاينة + أول ما ينضاف)
  // ← نعامله «ما فيه قراءة»، وأي خانة ناقصة لها قيمة بديلة — خطأ واحد في الدالة يخلي الويدجت أسود.
  if (!p || p.empty || typeof p.tech !== 'string' || typeof p.rsrp === 'undefined') {
    return (
      <VStack spacing={6} modifiers={[containerBackground(HERO, 'widget'), widgetURL('bandly://')]}>
        <Text modifiers={[font({ size: 16, weight: 'bold' }), foregroundStyle('#ffffff')]}>Bandly</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle('#DCE3FF'), lineLimit(3)]}>افتح Bandly مرة عشان تطلع قراءة راوترك هنا</Text>
      </VStack>
    );
  }

  const carrier = p.carrier || '—';
  const at = p.at || '';
  const meta = at ? `${carrier} · ${at}` : carrier;
  const bands = Array.isArray(p.bands) ? p.bands : [];
  const pos = typeof p.pos === 'number' && p.pos >= 0 ? p.pos : 0;
  const level = typeof p.level === 'number' ? Math.max(0, Math.min(3, p.level)) : 0;
  const verdict = p.verdict || '';
  const ca = typeof p.sub === 'string' ? p.sub : '';

  // شاشة القفل — الشريط
  if (env.widgetFamily === 'accessoryRectangular' || env.widgetFamily === 'accessoryInline') {
    return (
      <VStack alignment="leading" spacing={2} modifiers={[widgetURL(url)]}>
        <Text modifiers={[font({ size: 13, weight: 'bold' })]}>{`Bandly · ${carrier}`}</Text>
        <Text modifiers={[font({ size: 13 }), lineLimit(1)]}>{[p.r4 ? `${p.r4.band} ${p.r4.rsrp}` : '', p.r5 ? `${p.r5.band} ${p.r5.rsrp}` : ''].filter(Boolean).join(' · ')}</Text>
        <Text modifiers={[font({ size: 12 })]}>{verdict}</Text>
      </VStack>
    );
  }

  // صغير — بطاقة الإشارة
  if (env.widgetFamily === 'systemSmall') {
    return (
      <VStack alignment="leading" spacing={6} modifiers={[containerBackground(HERO, 'widget'), widgetURL(url)]}>
        <HStack>
          {chip(`⚡ ${p.tech}`, '#33FFFFFF')}
          <Spacer />
          <Image systemName="antenna.radiowaves.left.and.right" modifiers={[foregroundStyle('#ffffff'), font({ size: 16 })]} />
        </HStack>
        <HStack alignment="bottom" spacing={3}>
          <Text modifiers={[font({ size: 34, weight: 'bold', design: 'rounded' }), foregroundStyle('#ffffff'), minimumScaleFactor(0.6), lineLimit(1)]}>{p.rsrp}</Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle('#DCE3FF')]}>dBm</Text>
        </HStack>
        {bar(pos, 120)}
        <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle('#ffffff'), padding({ horizontal: 8, vertical: 2 }), background(LVL[level]), cornerRadius(10), lineLimit(1)]}>{`✓ ${verdict}`}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 10 }), foregroundStyle('#C7D2FE'), lineLimit(1)]}>{meta}</Text>
      </VStack>
    );
  }

  const cards = (
    <HStack spacing={8}>
      {card(p.r5, '5G', G5)}
      {card(p.r4, '4G', G4)}
    </HStack>
  );

  // متوسط — 4G و5G
  if (env.widgetFamily === 'systemMedium') {
    return (
      <VStack spacing={6} modifiers={[containerBackground(LIGHT, 'widget'), widgetURL(url)]}>
        {cards}
        {/* ٦ ديسمبر (حسن): حالة الدمج تحت البطاقتين يسار · الشركة والوقت يمين */}
        <HStack>
          <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle(ca.startsWith('دمج') ? '#1D4ED8' : '#70799B'), lineLimit(1), minimumScaleFactor(0.7)]}>{ca || 'Bandly'}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 11 }), foregroundStyle('#70799B'), lineLimit(1)]}>{meta}</Text>
        </HStack>
      </VStack>
    );
  }

  // كبير — تفاصيل متقدمة
  const tileBg = (k: string) => (k === 'p' ? '#1E3A8A' : k === 's' ? '#F59E0B' : '#8B5CF6');
  return (
    <VStack spacing={8} modifiers={[containerBackground(LIGHT, 'widget'), widgetURL(url)]}>
      <HStack>
        <Text modifiers={[font({ size: 12 }), foregroundStyle('#1E2D4D')]}>{p.connected ? '🟢 متصل الآن' : '🔴 منقطع'}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 18, weight: 'heavy' }), foregroundStyle('#0F1B3D')]}>Bandly</Text>
      </HStack>
      <HStack>
        <Spacer />
        <Text modifiers={[font({ size: 11 }), foregroundStyle('#70799B'), lineLimit(1)]}>{[p.name, carrier, at].filter(Boolean).join(' · ')}</Text>
      </HStack>
      {cards}
      <HStack spacing={6}>
        <VStack spacing={1} modifiers={[frame({ maxWidth: 9999, height: 44 }), background('#1E2A5A'), cornerRadius(14)]}>
          <Text modifiers={[font({ size: 9 }), foregroundStyle('#ffffff')]}>درجة الحرارة</Text>
          <Text modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle('#ffffff')]}>{p.temp ? `${p.temp}°C` : '—'}</Text>
        </VStack>
        {bands.map((b, i) => (
          <VStack key={i} spacing={1} modifiers={[frame({ maxWidth: 9999, height: 44 }), background(tileBg(b.kind)), cornerRadius(14)]}>
            <Text modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle('#ffffff')]}>{b.label}</Text>
            <Text modifiers={[font({ size: 9 }), foregroundStyle('#ffffff')]}>{b.kind === 'p' ? 'الأساسي' : b.kind === 's' ? 'الثانوي' : '5G'}</Text>
          </VStack>
        ))}
      </HStack>
    </VStack>
  );
};

export default createWidget<WidgetProps>('BandlySignal', SignalWidget);
