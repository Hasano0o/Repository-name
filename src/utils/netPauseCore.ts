/**
 * «إيقاف النت» للعائلة (١٩ ديسمبر ٢٠٢٦ — طلب حسن: وقت الحجب وأوقات الصلوات، يدوي، لكل راوتر يحظر الأجهزة) — منطق صافي.
 * الإيقاف = blockDevice (نفس «وضع المباراة»). المواعيد تذكير بالجوال وضغطة وحدة — مو حجب تلقائي:
 * الراوتر ما ينتظر التطبيق، والجوال ممكن يكون برا البيت أو النظام مانع الخلفية.
 */
export interface Pause { mac: string; name: string; /** 0 = لين أرجّعه بنفسي */ until: number }
export interface PauseState { list: Pause[]; notifs: { id: string; until: number }[]; /** الدخول انرفض ← ما نحاول لحالنا قبل هالوقت (عشان ما ينقفل حساب الراوتر) */ hold?: number }
export const AUTH_FAIL = /(كلمة المرور|كلمة السر|جلسة|محاولات كثيرة|تسجيل الدخول|10800[1267])/;
export interface Slot { id: string; name: string; /** HH:MM بتوقيت الجوال */ time: string; mins: number; on: boolean }

export const DURATIONS = [15, 20, 30, 45, 60, 0];
/** أوقات مبدئية مطفية — العضو يعدّلها حسب مدينته (ما نحسبها فما ندّعي إنها دقيقة) */
export const DEFAULT_SLOTS: Slot[] = [
  { id: 'fajr', name: 'صلاة الفجر', time: '05:15', mins: 30, on: false },
  { id: 'dhuhr', name: 'صلاة الظهر', time: '12:00', mins: 30, on: false },
  { id: 'asr', name: 'صلاة العصر', time: '15:15', mins: 30, on: false },
  { id: 'maghrib', name: 'صلاة المغرب', time: '17:45', mins: 30, on: false },
  { id: 'isha', name: 'صلاة العشاء', time: '19:15', mins: 30, on: false },
  { id: 'sleep', name: 'النوم', time: '22:00', mins: 0, on: false },
];

const DAY = 1440;
export const toMin = (t: string): number => { const m = /^(\d{1,2}):(\d{2})$/.exec(t); return m ? (Number(m[1]) * 60 + Number(m[2])) % DAY : 0; };
export const fromMin = (n: number): string => { const x = ((n % DAY) + DAY) % DAY; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
export const shiftTime = (t: string, by: number): string => fromMin(toMin(t) + by);
export const clock12 = (t: string): string => { const n = toMin(t), h = Math.floor(n / 60); return `${h % 12 || 12}:${String(n % 60).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };

/** المحفوظ + الافتراضي (لو انضاف موعد جديد بتحديث) */
export function mergeSlots(saved: unknown): Slot[] {
  const by = new Map((Array.isArray(saved) ? saved : []).filter(x => x && typeof x.id === 'string').map((x: Slot) => [x.id, x]));
  return DEFAULT_SLOTS.map(d => {
    const s = by.get(d.id);
    return s ? { ...d, time: /^\d{2}:\d{2}$/.test(s.time) ? s.time : d.time, mins: DURATIONS.includes(s.mins) ? s.mins : d.mins, on: !!s.on } : d;
  });
}

/** الموعد اللي وقته الحين: من بدايته لين تخلص مدته (المفتوح: ساعة) */
export function dueSlot(slots: Slot[], now: Date): Slot | undefined {
  const n = now.getHours() * 60 + now.getMinutes();
  return slots.find(s => s.on && (n - toMin(s.time) + DAY) % DAY < (s.mins || 60));
}

export const expired = (l: Pause[], now: number): Pause[] => l.filter(p => p.until > 0 && p.until <= now);
/** نضيف/نمدّد، والجهاز يطلع مرة وحدة */
export const addPauses = (l: Pause[], add: Pause[]): Pause[] => [...l.filter(p => !add.some(a => a.mac === p.mac)), ...add];

/** الأجهزة اللي نقدر نوقفها: مو جوالك، ومو محظور من قبل (لو سجّلناه برجّعه وإحنا ما حظرناه) */
export function pausable<T extends { mac: string }>(want: T[], blocked: string[], mine: Pause[], self?: string): { ok: T[]; skipped: T[] } {
  const ok: T[] = [], skipped: T[] = [];
  for (const d of want) {
    const already = blocked.includes(d.mac) && !mine.some(p => p.mac === d.mac);
    (already || (!!self && d.mac === self) ? skipped : ok).push(d);
  }
  return { ok, skipped };
}
