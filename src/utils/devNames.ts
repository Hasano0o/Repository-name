/**
 * أسماء الأجهزة المتصلة اللي يكتبها العضو (اقتراح عضو ٥ ديسمبر: «يغيّر اسم الجهاز ويعدّل عليه»).
 * على الجوال بس، بالـ MAC (لكل الراوترات وكل العائلات) — ما نكتب شي في الراوتر.
 * منطق صافي هنا (اختبارات tests/devNames.test.ts) والتخزين في src/store/devNames.ts.
 */
export type DevNick = { name?: string; icon?: string };
export type DevNicks = Record<string, DevNick>;

export const NICK_MAX = 30;
export const NICK_ICONS = ['📱', '💻', '📺', '🎮', '📶', '🖨️', '📷', '⌚', '🔊', '🏠', '👦', '👧', '👨', '👩', '👴', '🔌'];

export function macKey(mac?: string): string {
  return (mac || '').trim().toUpperCase().replace(/-/g, ':');
}

/** تنظيف الاسم: مسافات زيادة، أسطر، وطول أقصى. */
export function cleanNick(s?: string): string {
  return (s || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, NICK_MAX);
}

/** يحدّث القائمة: اسم فاضي وأيقونة فاضية ← ينحذف الجهاز. */
export function setNick(all: DevNicks, mac: string, nick: DevNick | null): DevNicks {
  const k = macKey(mac);
  if (!k) return all;
  const out = { ...all };
  const name = cleanNick(nick?.name);
  const icon = nick?.icon && NICK_ICONS.includes(nick.icon) ? nick.icon : undefined;
  if (!name && !icon) delete out[k];
  else out[k] = { ...(name ? { name } : {}), ...(icon ? { icon } : {}) };
  return out;
}

/** خانة الاسم تفتح وفيها الاسم الحالي جاهز للتعديل (اقتراح عضو ٢٨ ديسمبر) — اسم العضو، وإلا اسم الراوتر. */
export function startName(nick: DevNick | undefined, routerName?: string): string {
  return nick?.name || cleanNick(routerName);
}
/** ما غيّر اسم الراوتر (اختار أيقونة بس مثلاً) ← ما نحفظه، عشان لو تغيّر في الراوتر يتحدث عنده. */
export function nameToSave(typed: string, routerName?: string): string | undefined {
  const n = cleanNick(typed);
  return n && n !== cleanNick(routerName) ? n : undefined;
}

export function nickOf(all: DevNicks, mac?: string): DevNick | undefined {
  const k = macKey(mac);
  return k ? all[k] : undefined;
}

/** الاسم اللي ينعرض: اسم العضو ← اسم الراوتر ← الآي بي/الماك. */
export function shownName(all: DevNicks, d: { mac?: string; name?: string; ip?: string }, fallback = ''): string {
  return nickOf(all, d.mac)?.name || d.name || fallback || d.ip || d.mac || '';
}

/** قراءة آمنة من التخزين. */
export function parseNicks(raw: string | null): DevNicks {
  if (!raw) return {};
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    let out: DevNicks = {};
    for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') out = setNick(out, k, v as DevNick);
    return out;
  } catch { return {}; }
}
