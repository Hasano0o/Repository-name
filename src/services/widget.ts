/**
 * يحدّث ويدجتات الشاشة الرئيسية (البناء ١.١.٣) بآخر قراءة — من صفحة الراوتر والمراقبة بالخلفية.
 * أندرويد: BandlyCell.setWidget (Kotlin RemoteViews — ٤ أحجام) · آيفون: expo-widgets (src/widgets/SignalWidget.tsx).
 * النسخ القديمة (بدون المكتبات): ما يسوي شي وما يطيح.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { Signal, Carrier } from '../drivers/types';
import { setAndroidWidget, androidWidgetSizes, lastWidgetError } from '../../modules/bandly-cell/src';
import { widgetArt, parseSizes, WidgetKind } from '../utils/widgetSvg';
import { widgetProps, widgetChanged, WidgetProps, dropNulls } from '../utils/widgetProps';
import { hasPro } from '../ui/proGate';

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
  } catch (e) { iosWidget = null; iosDiag(`require: ${String((e as Error)?.message ?? e).slice(0, 200)}`); }
  return iosWidget;
}

/**
 * ٧ ديسمبر (حسن: ويدجت الآيفون أسود بمجرد ما ينضاف، والمعاينة «افتح Bandly»): المعاينة تطلع لأن آيفون يعطي
 * قراءة فاضية لما ما فيه سجل، والأسود = سجل الويدجت فاضي ← التحديث ما انحفظ. expo-widgets يحفظ القراءة في
 * UserDefaults، وأي null فيها (r5/temp/rsrq…) يخلي الحفظ يفشل ← نشيل null قبل الإرسال، ونبلّغ مرة بالنتيجة.
 */
let iosDiagSent = false;
function iosDiag(msg: string) {
  if (iosDiagSent) return;
  iosDiagSent = true;
  void import('./errors').then(m => m.reportError('widget-ios', msg)).catch(() => {});
}
function pushIos(p: WidgetProps) {
  const w = ios() as (null | { updateSnapshot(p: WidgetProps): void; getTimeline?: () => Promise<unknown[]> });
  if (!w) return;
  try {
    w.updateSnapshot(dropNulls(p));
    if (!iosDiagSent && w.getTimeline) {
      // ١٢ ديسمبر: «ok» كان ينرسل كل فتحة (١٤٥ تقرير بليلة) ويمسح تقارير الأعضاء من الرسيفر ← الفشل بس
      w.getTimeline().then(t => { if (!Array.isArray(t) || !t.length) iosDiag(`empty · entries=${Array.isArray(t) ? 0 : '?'}`); }, e => iosDiag(`getTimeline: ${String(e?.message ?? e).slice(0, 200)}`));
    }
  } catch (e) {
    iosDiag(`updateSnapshot: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
  }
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
  if (!hasPro()) return; // Bandly Pro: الويدجت
  const now = Date.now();
  const temp = lastTemp && lastTemp.id === o.id && now - lastTemp.at < 3600_000 ? lastTemp.c : null;
  const p = widgetProps(sig, { ...o, temp }, new Date(now));
  if (!p) return;
  const sizes = Platform.OS === 'android' ? androidWidgetSizes() : null;
  const sizeKey = sizes ? JSON.stringify(sizes) : '';
  if (!widgetChanged(last, p, lastAt, now) && sizeKey === lastSizes) return;
  last = p; lastAt = now; lastSizes = sizeKey;
  try {
    if (Platform.OS === 'android') {
      const art = androidArt(p, sizes);
      const ok = setAndroidWidget({ data: JSON.stringify(p), ...art });
      if (sizes && !ok) diagOnce(ok, sizes, art); // يبلّغ بس لو فشل (٦ ديسمبر: تأكدنا إنه شغال)
    }
    else pushIos(p);
  } catch {}
}

/** ويدجت الأندرويد مرسوم من التطبيق (البناء ١.١.٤+ — utils/widgetSvg): تعديل التصميم يوصل بالتحديث عن بعد */
const ART_ON = true;
let lastSizes = '';
function androidArt(p: WidgetProps, sizes: Record<string, string> | null): Record<string, string | null> {
  if (!sizes) return {}; // نسخة قديمة — التصميم الأصلي
  const sz = parseSizes(sizes);
  const out: Record<string, string | null> = {};
  for (const k of ['hero', 'slim', 'duo', 'full'] as WidgetKind[]) {
    try { out[`art_${k}`] = ART_ON ? JSON.stringify(widgetArt(k, p, sz[k])) : null; } catch { out[`art_${k}`] = null; }
  }
  return out;
}

/**
 * تشخيص الويدجت المرسوم (٦ ديسمبر — حسن ثبّت 1.1.4 والويدجت ما تغيّر): مرة كل فتحة للتطبيق ←
 * errors.jsonl «widget-diag» (المقاسات · طول كل رسمة · نجح setWidget ولا وش الخطأ). بدون بيانات شخصية.
 */
let diagSent = false;
function diagOnce(ok: boolean, sizes: Record<string, string>, art: Record<string, string | null>) {
  if (diagSent) return;
  diagSent = true;
  const lens = Object.entries(art).map(([k, v]) => `${k.slice(4)}=${v ? v.length : 0}`).join(' ');
  const msg = `ok=${ok} · sizes=${JSON.stringify(sizes)} · art ${lens || 'none'} · on=${ART_ON}${ok ? '' : ` · err=${lastWidgetError() ?? '?'}`}`;
  void import('./errors').then(m => m.reportError('widget-diag', msg)).catch(() => {});
}
