/**
 * يحدّث ويدجت الشاشة الرئيسية (البناء ١.١.٣) بآخر قراءة — من صفحة الراوتر والمراقبة بالخلفية.
 * أندرويد: BandlyCell.setWidget (Kotlin RemoteViews) · آيفون: expo-widgets (src/widgets/SignalWidget.tsx).
 * النسخ القديمة (بدون المكتبات): ما يسوي شي وما يطيح.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { Signal } from '../drivers/types';
import { setAndroidWidget } from '../../modules/bandly-cell/src';
import { widgetProps, widgetChanged, WidgetProps } from '../utils/widgetProps';

let last: WidgetProps | null = null;
let lastAt = 0;
let iosWidget: { updateSnapshot(p: WidgetProps): void } | null | undefined;

function ios() {
  if (iosWidget !== undefined) return iosWidget;
  iosWidget = null;
  if (Platform.OS !== 'ios' || !requireOptionalNativeModule('ExpoWidgets')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    iosWidget = require('../widgets/SignalWidget').default;
  } catch { iosWidget = null; }
  return iosWidget;
}

export function pushWidget(sig: Signal | null | undefined, routerName: string, carrier?: string | null): void {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  const now = Date.now();
  const p = widgetProps(sig, routerName, carrier || undefined, new Date(now));
  if (!p || !widgetChanged(last, p, lastAt, now)) return;
  last = p; lastAt = now;
  try {
    if (Platform.OS === 'android') {
      const { empty: _e, ...data } = p;
      setAndroidWidget(data);
    } else {
      ios()?.updateSnapshot(p);
    }
  } catch {}
}
