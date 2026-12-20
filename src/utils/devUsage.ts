/**
 * استهلاك كل جهاز: اليوم / ٧ أيام / ٣٠ يوم (٢٠ ديسمبر، طلب عضو AX6) — من عدّاد الراوتر التراكمي لكل جهاز.
 * نفس حساب «استهلاكك اليومي» (usageDays.ts) بس لكل MAC. منطق صافي — tests/devUsage.test.ts.
 * أول قراءة لأي جهاز = نقطة بداية، ما تنحسب استهلاك (ما نعرف متى صار).
 */
import { UsageLog, addReading, dayKey, emptyLog } from './usageDays';

export interface DevEntry { name?: string; log: UsageLog }
export interface DevUsageLog { since?: number; devs: Record<string, DevEntry> }
export interface DevReading { mac: string; name?: string; total: number }
export type UsagePeriod = 'day' | 'week' | 'month';

const DAY = 86_400_000;
/** الجوالات تبدّل MAC («عنوان خاص») ← ما نخلي السجل يكبر بلا حد */
const MAX_DEVS = 80;
export const PERIOD_DAYS: Record<UsagePeriod, number> = { day: 1, week: 7, month: 30 };

export const emptyDevLog = (): DevUsageLog => ({ devs: {} });

export function addDevReadings(log: DevUsageLog, list: DevReading[], at: number): DevUsageLog {
  if (!list.length) return log;
  const devs = { ...log.devs };
  for (const x of list) {
    if (!x.mac || !Number.isFinite(x.total) || x.total < 0) continue;
    const k = x.mac.toUpperCase();
    const old = devs[k];
    devs[k] = { name: x.name || old?.name, log: addReading(old?.log ?? emptyLog(), x.total, at) };
  }
  const keep = Object.entries(devs).sort((a, b) => (b[1].log.lastAt ?? 0) - (a[1].log.lastAt ?? 0)
    || (b[1].log.lastTotal ?? 0) - (a[1].log.lastTotal ?? 0)).slice(0, MAX_DEVS);
  return { since: log.since ?? at, devs: Object.fromEntries(keep) };
}

export interface DevRow { mac: string; name?: string; bytes: number; est: boolean }
export interface DevReport { rows: DevRow[]; sum: number; est: boolean; /** الفترة أطول من عمر السجل */ short: boolean }

export function devReport(log: DevUsageLog, period: UsagePeriod, now: number): DevReport {
  const n = PERIOD_DAYS[period];
  const keys: string[] = [];
  // من نص اليوم عشان تغيّر التوقيت ما يكرر يوم
  const noon = new Date(now); noon.setHours(12, 0, 0, 0);
  for (let i = 0; i < n; i++) keys.push(dayKey(noon.getTime() - i * DAY));
  const rows: DevRow[] = [];
  for (const [mac, d] of Object.entries(log.devs)) {
    let bytes = 0, est = false;
    for (const k of keys) { const x = d.log.days[k]; if (x) { bytes += x.bytes; est = est || !!x.est; } }
    if (bytes > 0) rows.push({ mac, name: d.name, bytes, est });
  }
  rows.sort((a, b) => b.bytes - a.bytes);
  return {
    rows, sum: rows.reduce((a, x) => a + x.bytes, 0), est: rows.some(x => x.est),
    short: log.since !== undefined && dayKey(log.since) > keys[keys.length - 1],
  };
}
