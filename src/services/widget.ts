/**
 * يحدّث ويدجتات الشاشة الرئيسية (البناء ١.١.٣) بآخر قراءة — من صفحة الراوتر والمراقبة بالخلفية.
 * أندرويد: BandlyCell.setWidget (Kotlin RemoteViews — ٤ أحجام) · آيفون: expo-widgets (src/widgets/SignalWidget.tsx).
 * النسخ القديمة (بدون المكتبات): ما يسوي شي وما يطيح.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { Signal, Carrier } from '../drivers/types';
import { setAndroidWidget } from '../../modules/bandly-cell/src';
import { widgetProps, widgetChanged, WidgetProps } from '../utils/widgetProps';

let last: WidgetProps | null = null;
let lastAt = 0;
let lastTemp: { id: string; c: number; at: number } | null = null;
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

/** أعلى حرارة قريتها (TempCard / المراقبة) — تطلع في «تفاصيل متقدمة» لين ساعة */
export function noteWidgetTemp(routerId: string, max: number) {
  if (max > 0) lastTemp = { id: routerId, c: max, at: Date.now() };
}

export function pushWidget(
  sig: Signal | null | undefined,
  o: { id: string; name: string; carrier?: string | null; carriers?: Carrier[] | null; connected?: boolean },
): void {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  const now = Date.now();
  const temp = lastTemp && lastTemp.id === o.id && now - lastTemp.at < 3600_000 ? lastTemp.c : null;
  const p = widgetProps(sig, { ...o, temp }, new Date(now));
  if (!p || !widgetChanged(last, p, lastAt, now)) return;
  last = p; lastAt = now;
  try {
    if (Platform.OS === 'android') setAndroidWidget({ data: JSON.stringify(p) });
    else ios()?.updateSnapshot(p);
  } catch {}
}
