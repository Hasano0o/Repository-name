/**
 * بصمة صفحة الراوتر «/» (العنوان + أسماء ملفاتها) — نعرف منها هل اللي يرد على العنوان لسا نفس الجهاز.
 * ٢٦ ديسمبر: الراوتر يعيد التشغيل والجوال يمسك واي فاي ثاني على نفس العنوان (192.168.0.1 / 192.168.1.1 …).
 * بدون كوكيز (omit): نفس الصفحة سواء داخلين أو لا، وما نلمس الجلسة.
 */
import { http } from './http';

export function sigOf(html: string): string | null {
  if (!/<(html|head|body|script|!doctype)/i.test(html)) return null;
  const title = (html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? '').trim().toLowerCase();
  const files = [...html.matchAll(/(?:src|href)\s*=\s*["']([^"'#]+)["']/gi)]
    // بدون الاستعلام وأي رقم/بصمة (?v=، ?random=، app.3fa9c1.js) — تتغيّر بين تحميل وتحميل
    .map(m => (m[1].split('?')[0].split('/').pop() ?? '').toLowerCase().replace(/[0-9a-f]{6,}/g, '').replace(/\d+/g, ''))
    .filter(Boolean);
  const uniq = [...new Set(files)].sort();
  return title || uniq.length ? `${title}|${uniq.join(',')}` : null;
}

/** null = ما قدرنا نقرأها أو ما فيها شي يميّزها ← ما نحكم */
export async function pageSig(host: string, ms = 3000): Promise<string | null> {
  try {
    const h = host.replace(/\/+$/, '');
    const r = await http(`${/^https?:/i.test(h) ? h : 'http://' + h}/`, { method: 'GET', credentials: 'omit' } as RequestInit, ms);
    return r.status >= 500 ? null : sigOf(await r.text());
  } catch { return null; }
}
