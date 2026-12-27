/**
 * بدائل View/Text/TextInput/Pressable/ScrollView:
 * بالعربي تمرّر كل شي مثل ما هو، وبالإنجليزي تترجم النص وتقلب الاتجاه (row-reverse ← row، يمين ← يسار).
 * كل ملفات التطبيق تستوردها من هنا بدل react-native.
 */
import { Children, forwardRef } from 'react';
import {
  View as RNView, Text as RNText, TextInput as RNTextInput, Pressable as RNPressable, ScrollView as RNScrollView,
} from 'react-native';
import { EN_MODE, fx, tr, edgeFix } from './index';
import { isDark } from '../ui/theme';

const AR = /[؀-ۿ]/;

function trChildren(children: any): any {
  if (typeof children === 'string') return tr(children);
  if (!Array.isArray(children)) return children;
  // كل الأجزاء نصوص/أرقام ← نترجمها كجملة وحدة (عشان «{n} قنوات» تنترجم صح)
  if (children.every(c => typeof c === 'string' || typeof c === 'number' || c == null || c === false)) {
    const joined = children.filter(c => c != null && c !== false).join('');
    if (!AR.test(joined)) return children;
    const t = tr(joined);
    if (t !== joined) return t;
  }
  return Children.map(children, c => (typeof c === 'string' ? tr(c) : c)) ?? children;
}

/**
 * أندرويد: adjustsFontSizeToFit بدون حد أدنى يصغّر النص لين ٤ نقاط لو ارتفاع السطر أكبر من مكانه (بانر «قسم الفنيين» ٢٨ ديسمبر).
 * من هنا كل نص له حد أدنى ٦٠٪ من حجمه.
 */
const MIN_FIT = 0.6;
const fit = (p: any) => (p.adjustsFontSizeToFit && p.minimumFontScale === undefined ? { minimumFontScale: MIN_FIT } : null);
function TextW(p: any) {
  return <RNText {...p} {...fit(p)} style={fx(p.style)}>{EN_MODE ? trChildren(p.children) : p.children}</RNText>;
}
function ViewW(p: any) {
  return <RNView {...p} style={edgeFix(EN_MODE ? fx(p.style) : p.style)} />;
}
function TextInputW(p: any) {
  return <RNTextInput {...p} style={fx(p.style)} placeholder={typeof p.placeholder === 'string' ? tr(p.placeholder) : p.placeholder} />;
}
function PressableW(p: any) {
  const st = p.style;
  const f = (x: any) => edgeFix(EN_MODE ? fx(x) : x);
  const style = typeof st === 'function' ? (s: any) => f(st(s)) : f(st);
  const a11y = EN_MODE && typeof p.accessibilityLabel === 'string' ? tr(p.accessibilityLabel) : p.accessibilityLabel;
  return <RNPressable {...p} style={style} accessibilityLabel={a11y} />;
}
// forwardRef: «كل المزايا» تنزل للقسم بـ scrollTo — بالإنجليزي كان الـ ref يضيع
const ScrollViewW = forwardRef<RNScrollView, any>(function ScrollViewW(p, ref) {
  return <RNScrollView ref={ref} {...p} style={fx(p.style)} contentContainerStyle={fx(p.contentContainerStyle)} />;
});

export const Text = TextW as unknown as typeof RNText;
export const View = (EN_MODE || isDark ? ViewW : RNView) as unknown as typeof RNView;
export const TextInput = (EN_MODE ? TextInputW : RNTextInput) as unknown as typeof RNTextInput;
export const Pressable = (EN_MODE || isDark ? PressableW : RNPressable) as unknown as typeof RNPressable;
export const ScrollView = (EN_MODE ? ScrollViewW : RNScrollView) as unknown as typeof RNScrollView;
// أنواع (useRef<View> وغيره)
export type Text = RNText;
export type View = RNView;
export type TextInput = RNTextInput;
export type ScrollView = RNScrollView;
