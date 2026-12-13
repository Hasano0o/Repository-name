/**
 * شاشة الافتتاح الوطنية — تطلع كل ما ينفتح التطبيق (إقلاع جديد).
 * ١٣ ديسمبر (طلب حسن): صورة «وحدتنا قوتنا» بدل «وطننا عزنا وعزنا بوحدتنا»، على كامل الشاشة والعلم يرفرف.
 *
 * الصورة الأصلية مربعة تقريباً (1199×1312)، فركّبناها مرة وحدة على لوحة طولية 1080×2340 بنسبة الجوال
 * (assets/images/saudi-splash-bg.jpg): الصورة نفسها بالنص، والعلم يمتد فوق والأرض تحت من أطراف الصورة نفسها.
 * العلم مقصوص لحاله (saudi-splash-flag.webp — شفاف، وحوافه ناعمة) ومكانه في اللوحة FLAG_RECT.
 * الرفرفة: العلم شرائح طولية، كل شريحة تتحرك فوق/تحت بموجة ماشية من السارية للطرف (تكبر كل ما بعدنا عن السارية)
 * + ظل ولمعة على الطيّات (نفس صورة العلم ملوّنة أسود/أبيض). حواف العلم ثابتة (الشفافية) فما يبان أي فاصل.
 * كلها Animated بالـ native driver — توصل بالتحديث عن بعد بدون بناء.
 * ضغطة عليها تقفلها على طول. للإيقاف: SAUDI_INTRO_ON = false.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';

export const SAUDI_INTRO_ON = true;

const BG = require('../../assets/images/saudi-splash-bg.jpg');
const FLAG = require('../../assets/images/saudi-splash-flag.webp');
const CANVAS = { w: 1080, h: 2340 };
/** مكان طبقة العلم في اللوحة (من سكربت التركيب) */
const FLAG_RECT = { x: 0, y: 460, w: 1080, h: 626 };

const STRIPS = 30;
/** أقصى حركة فوق/تحت بنقاط اللوحة (عند طرف العلم) */
const AMP = 9;
/** طول الموجة بالشرائح */
const WAVE = 14;
const PERIOD_MS = 1500;
const SHOW_MS = 3800;
/** نقاط الدورة — كل ما كثرت صارت الحركة أنعم */
const STEPS = 12;

export function SaudiIntro() {
  const [show, setShow] = useState(SAUDI_INTRO_ON);
  const { width, height } = useWindowDimensions();
  const t = useRef(new Animated.Value(0)).current;
  const zoom = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(fade, { toValue: 0, duration: 380, useNativeDriver: true }).start(() => setShow(false));
  };

  useEffect(() => {
    if (!show) return;
    Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }).start();
    const wave = Animated.loop(Animated.timing(t, { toValue: 1, duration: PERIOD_MS, easing: Easing.linear, useNativeDriver: true }));
    wave.start();
    Animated.timing(zoom, { toValue: 1, duration: SHOW_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    const done = setTimeout(close, SHOW_MS);
    const safety = setTimeout(close, SHOW_MS + 2500); // لو الحركة علّقت لأي سبب
    return () => { wave.stop(); clearTimeout(done); clearTimeout(safety); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // اللوحة «cover» على الشاشة — نفس الحساب للخلفية وطبقة العلم عشان ينطبقون بالضبط
  const geo = useMemo(() => {
    const k = Math.max(width / CANVAS.w, height / CANVAS.h);
    const ox = (width - CANVAS.w * k) / 2, oy = (height - CANVAS.h * k) / 2;
    return { k, bg: { left: ox, top: oy, width: CANVAS.w * k, height: CANVAS.h * k },
      flag: { left: ox + FLAG_RECT.x * k, top: oy + FLAG_RECT.y * k, width: FLAG_RECT.w * k, height: FLAG_RECT.h * k } };
  }, [width, height]);

  const strips = useMemo(() => {
    const sw = geo.flag.width / STRIPS;
    const input = Array.from({ length: STEPS + 1 }, (_, j) => j / STEPS);
    return Array.from({ length: STRIPS }, (_, i) => {
      // السارية يسار: الحركة صفر عندها وتكبر للطرف
      const ramp = Math.pow((i + 0.5) / STRIPS, 0.85);
      const amp = AMP * geo.k * ramp;
      const ph = (-2 * Math.PI * i) / WAVE;
      const at = (j: number) => Math.sin(ph + 2 * Math.PI * (j / STEPS));
      return {
        i, sw,
        y: t.interpolate({ inputRange: input, outputRange: input.map((_, j) => amp * at(j)) }),
        // الطيّة النازلة أغمق والطالعة ألمع (مشتقة الموجة)
        dark: t.interpolate({ inputRange: input, outputRange: input.map((_, j) => Math.max(0, -Math.cos(ph + 2 * Math.PI * (j / STEPS))) * 0.26 * (0.4 + 0.6 * ramp)) }),
        lite: t.interpolate({ inputRange: input, outputRange: input.map((_, j) => Math.max(0, Math.cos(ph + 2 * Math.PI * (j / STEPS))) * 0.13 * (0.4 + 0.6 * ramp)) }),
      };
    });
  }, [geo, t]);

  if (!show) return null;

  const img = (i: number, sw: number) => ({ position: 'absolute' as const, left: -i * sw, top: 0, width: geo.flag.width, height: geo.flag.height });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, st.wrap, { opacity: fade }]}>
      <StatusBar style="light" />
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="وحدتنا قوتنا">
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] }) }] }]}>
          <Animated.Image source={BG} resizeMode="stretch" style={[st.abs, geo.bg]} fadeDuration={0} />
          <View pointerEvents="none" style={[st.abs, geo.flag]}>
            {strips.map(s => (
              <Animated.View key={s.i} style={[st.strip, { left: s.i * s.sw, width: s.sw + 1, height: geo.flag.height, transform: [{ translateY: s.y }] }]}>
                <Animated.Image source={FLAG} resizeMode="stretch" fadeDuration={0} style={img(s.i, s.sw)} />
                <Animated.Image source={FLAG} resizeMode="stretch" fadeDuration={0} style={[img(s.i, s.sw), { tintColor: '#000', opacity: s.dark }]} />
                <Animated.Image source={FLAG} resizeMode="stretch" fadeDuration={0} style={[img(s.i, s.sw), { tintColor: '#fff', opacity: s.lite }]} />
              </Animated.View>
            ))}
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  wrap: { backgroundColor: '#06142a', zIndex: 9999, elevation: 9999 },
  abs: { position: 'absolute' },
  strip: { position: 'absolute', top: 0, overflow: 'hidden' },
});
