import { isDark } from '../ui/theme';
import { Signal } from '../drivers/types';

import type { Level } from './signalCore';
export type { Level } from './signalCore';
export { signalScore, scoreLevel, overallLevel, connReading, connScore, connLevel } from './signalCore';

export const LEVEL_COLOR: Record<Level, string> = {
  excellent: '#12b76a', good: '#5ba644', fair: '#f79009', poor: '#e5484d', unknown: '#9aa1bd',
};
export const LEVEL_SOFT: Record<Level, string> = isDark
  ? { excellent: '#24493c', good: '#2c4630', fair: '#4d3e25', poor: '#4d2c33', unknown: '#333e54' }
  : { excellent: '#e8f8f0', good: '#eef7e8', fair: '#fff6e8', poor: '#ffeef0', unknown: '#f1f2f7' };
export const LEVEL_LABEL: Record<Level, string> = {
  excellent: 'ممتاز', good: 'جيد', fair: 'متوسط', poor: 'ضعيف', unknown: 'غير معروف',
};

const grade = (v: number | undefined, a: number, b: number, c: number): Level =>
  v === undefined ? 'unknown' : v >= a ? 'excellent' : v >= b ? 'good' : v >= c ? 'fair' : 'poor';

// ═══ مصدر واحد للتقييم في كل التطبيق ═══
// كل شاشة (الرئيسية، الأبراج، الأنتنا، التوجيه، التقرير...) تستخدم هذي الدوال فقط،
// عشان نفس الإشارة تاخذ نفس التقييم في كل مكان.

/** تقييم كل مؤشر لحاله (جداول LTE المعتمدة) */
export const rsrpLevel = (v?: number) => grade(v, -80, -90, -100);
export const rsrqLevel = (v?: number) => grade(v, -10, -15, -20);
export const sinrLevel = (v?: number) => grade(v, 20, 13, 0);
export const rssiLevel = (v?: number) => grade(v, -65, -75, -85);

export const nrBands = (b?: string) => parseBands(b).filter(x => x.startsWith('n'));

/**
 * الراوتر بلا شبكة (الأبراج طايحة): المودم يقول خدمة محدودة/لا خدمة، أو الاتصال مقطوع.
 * مثال حقيقي من ZTE: network_type = LIMITED_SERVICE_WCDMA والقراءات فاضية.
 */
export function isNoService(sig?: Signal | null, online?: boolean, mode?: string): boolean {
  const txt = `${sig?.network ?? ''} ${mode ?? ''}`;
  if (/LIMITED|NO[_ ]?SERVICE|NOSERVICE|EMERGENCY/i.test(txt)) return true;
  // فيه قراءة برج = الأبراج موجودة، حتى لو اتصال البيانات مقفل (مثلاً بيانات الراوتر طافية)
  if (sig && (sig.rsrp !== undefined || sig.nrRsrp !== undefined)) return false;
  return online === false;
}


/** ترددات 5G من حقل قد يجي بدون حرف n (مثل "78" أو "n78" أو "n41+n78") */
export function parseNrBands(nrBand?: string): string[] {
  if (!nrBand) return [];
  const found = [...String(nrBand).matchAll(/n?(\d+)/gi)].map(m => `n${m[1]}`);
  return [...new Set(found)];
}

export function parseBands(band?: string): string[] {
  if (!band) return [];
  const lte = [...band.matchAll(/\bB(\d+)/gi)].map(m => `B${m[1]}`);
  const nr = [...band.matchAll(/\bn(\d+)/gi)].map(m => `n${m[1]}`);
  const found = [...lte, ...nr];
  if (found.length) return [...new Set(found)];
  const t = band.trim();
  return /^\d+$/.test(t) ? [`B${t}`] : [];
}
