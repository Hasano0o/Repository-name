/**
 * اهتزاز أدق (expo-haptics — بناء ١.١.٣) مع رجوع لاهتزاز النظام في النسخ القديمة.
 * tick = لمسة خفيفة (كل خطوة) · warm = أقوى (قربت) · success = لقيناها.
 */
import { Platform, Vibration } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

let H: any;
function mod(): any {
  if (H !== undefined) return H;
  H = null;
  if (!requireOptionalNativeModule('ExpoHaptics')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  try { H = require('expo-haptics'); } catch { H = null; }
  return H;
}
const and = Platform.OS === 'android';

export const haptic = {
  tick() {
    const m = mod();
    if (m) { m.selectionAsync().catch(() => {}); return; }
    Vibration.vibrate(and ? 20 : 10);
  },
  warm(strong = false) {
    const m = mod();
    if (m) { m.impactAsync(strong ? m.ImpactFeedbackStyle.Heavy : m.ImpactFeedbackStyle.Medium).catch(() => {}); return; }
    Vibration.vibrate(and ? (strong ? 45 : 30) : 10);
  },
  success() {
    const m = mod();
    if (m) { m.notificationAsync(m.NotificationFeedbackType.Success).catch(() => {}); return; }
    Vibration.vibrate(and ? [0, 70, 90, 70] : 400);
  },
};
