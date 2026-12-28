import React from 'react';
import { EN_MODE, tr } from '../i18n';
import { PixelRatio, Platform, Text, TextInput, StyleSheet } from 'react-native';

/**
 * عرض مريح لنص داخل زر أو حبة: بعض جوالات أندرويد تقيس الخط العريض أضيق من حقيقته بشعرة فتطيح آخر كلمة
 * («تطبيق الحظر على …» عند حسن ٢٨ ديسمبر). زيادة بسيطة بالعرض تمنعها، ومع flexShrink ما يطلع برا الزر.
 */
export const fitW = (text: string, size: number) => Math.ceil((tr(text).length * size * (EN_MODE ? 0.6 : 0.52) + 8) * PixelRatio.getFontScale());

export const FONT = {
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
  /** للأرقام والرموز (‎-84، B3، n78) — Rubik أوضح وأنظف من خط العربي في الأحجام الكبيرة */
  num: 'Rubik_700Bold',
  numHeavy: 'Rubik_800ExtraBold',
  numSemi: 'Rubik_600SemiBold',
};

const familyFor = (weight?: string | number): string => {
  const w = typeof weight === 'string' ? parseInt(weight, 10) : weight;
  if (weight === 'bold' || (w && w >= 700)) return FONT.bold;
  if (w && w >= 600) return FONT.semibold;
  if (w && w >= 500) return FONT.medium;
  return FONT.regular;
};

let applied = false;

/** يفرض الخط العربي على كل نص في التطبيق بدون تعديل كل شاشة */
export function applyGlobalFont() {
  if (applied) return;
  applied = true;
  for (const Comp of [Text, TextInput] as any[]) {
    const orig = Comp.render;
    if (typeof orig !== 'function') continue;
    Comp.render = function (...args: any[]) {
      const el = orig.apply(this, args);
      // الويب (نسخة الويندوز): النص المتداخل يرجع عنصر DOM مباشر وستايله كائن CSS —
      // مصفوفة ستايل عليه تكسر الصفحة، فنضيف الخط للكائن نفسه
      if (Platform.OS === 'web' && typeof el?.type === 'string') {
        const st = el.props?.style;
        if (st && typeof st === 'object' && !Array.isArray(st) && !st.fontFamily) {
          return React.cloneElement(el, { style: { ...st, fontFamily: familyFor(st.fontWeight) } });
        }
        return el;
      }
      const flat = StyleSheet.flatten(el.props.style) || {};
      const family = familyFor((flat as any).fontWeight);
      return React.cloneElement(el, {
        style: [{ fontFamily: family }, el.props.style],
      });
    };
  }
}
