/**
 * لوحة الصيد الجاهزة حسب وضع التطبيق + ألوان المستويات.
 * المكونات تستورد HP من هنا (مو من tokens مباشرة) عشان الوضع يتحدد مرة وحدة مثل C.
 */
import { Platform } from 'react-native';
import type { TextStyle } from 'react-native';
import { isDark } from '../theme';
import { huntPalette } from './tokens';
import type { HuntStage as PaletteStage } from './tokens';
import type { Level } from '../../utils/signal';

export const HP = huntPalette(isDark);

/** لون مستوى القراءة (rsrpLevel/sinrLevel/rsrqLevel الموجودة) — على سطح الأداة */
export function levelOnField(l: Level): string {
  return l === 'excellent' || l === 'good' ? HP.foundOnField : l === 'fair' ? HP.warnOnField : l === 'poor' ? HP.errorOnField : HP.onFieldSub;
}

/** لون المرحلة على سطح الأداة */
export const stageColor = (s: PaletteStage) => HP.stage[s];

/**
 * رقم + وحدة داخل جملة عربية: نعزله اتجاه يسار←يمين (LRI…PDI) عشان ما يطلع «°20» أو «dB 11».
 * المترجم يطابق {0} بأي شي، فالأنماط تكون «لف يمين {0}» والقيمة ltr('20°').
 */
export const ltr = (s: string) => `\u2066${s}\u2069`;
/** «118°» معزول */
export const fmtDeg = (d: number) => ltr(`${Math.round(((d % 360) + 360) % 360)}°`);

/** خط نصوص svg — على الويب الافتراضي serif */
export const SVG_FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' : undefined;

/** أرقام ثابتة العرض (ما ترقص وهي تتغيّر) */
export const NUM: TextStyle = { fontVariant: ['tabular-nums'] };

/** ألوان الأبراج (نفس ARROW_COLORS في towerSweepCore) */
export { ARROW_COLORS as TOWER_COLORS } from '../../utils/towerSweepCore';
