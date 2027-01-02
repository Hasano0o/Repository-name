/** Tozed (zlt-tozed) — تحليل صافي من كود الصفحة: util.js · frequency.js · apn_setting.js · port_forward.js */
import type { PortRule } from '../types';

export type TzWifi = Record<string, any>;

/** decodeMessage في util.js: كل ٤ خانات hex = حرف، و0009/0000 تنشال */
export function tzHex(s: string): string {
  const t = s.trim();
  if (!t || t.length % 4 || !/^[0-9a-f]+$/i.test(t)) return s;
  return t.replace(/.{4}/g, h => (/^000[09]$/.test(h) ? '' : String.fromCharCode(parseInt(h, 16))));
}
/** "26,12,31,20,05,01,+3" ← "2026-12-31 20:05" */
export function tzSmsDate(d: string): string {
  const p = d.split(/[,;]/);
  return p.length < 5 ? d : `20${p[0].padStart(2, '0')}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')} ${p[3].padStart(2, '0')}:${p[4].padStart(2, '0')}`;
}
/** بايت لكل ٨ ترددات من الأصغر (٨ بايت على الأقل — s=8 في الصفحة) */
export function tzBandList(bands: number[], max: number): string {
  const n = Math.max(8, Math.ceil(max / 8)), out = new Array(n).fill(0);
  for (const b of bands) out[(b - 1) >> 3] |= 1 << ((b - 1) & 7);
  return out.join(',');
}
/** zeact: بدون ترددات ١–٢٥ = 0 · معها = 1 · ومعها شي من ٣٣–٤٣ = 2 */
export function tzZeact(bands: number[]): number {
  return !bands.some(b => b <= 25) ? 0 : bands.some(b => b >= 33 && b <= 43) ? 2 : 1;
}
/** «الاسم($)apn($)…($)auth($)مستخدم($)كلمة($)pdp…» */
export function tzApn(raw: unknown): { name: string; apn: string; auth: string; user: string; pass: string; pdp: string } | null {
  const p = String(raw ?? '').split('($)');
  if (p.length < 8 || !p[0]) return null;
  return { name: p[0], apn: p[1], auth: p[4].toLowerCase(), user: p[5], pass: p[6], pdp: p[7] || 'IP' };
}
/** «ip,من,إلى,بروتوكول,وصف» — البروتوكول رقم (transProtocol): 1 TCP · 2 UDP · 3 الاثنين */
export function tzPort(raw: unknown): Omit<PortRule, 'on'> | null {
  const p = String(raw ?? '').split(',');
  const from = parseInt(p[1] ?? '', 10), to = parseInt(p[2] ?? '', 10);
  if (p.length < 4 || !p[0] || !from || !to) return null;
  return { ip: p[0], from, to, proto: /^(1|TCP)$/i.test(p[3]) ? 'tcp' : /^(2|UDP)$/i.test(p[3]) ? 'udp' : 'both', name: p[4] ?? '' };
}
/** أسباب إن الشبكة ما تطلع أو ما يدخلها جهاز جديد — من إعدادات الراوتر نفسها */
export function tzWhyHidden(w: TzWifi, channel?: string, acl?: string, connected?: number): string[] {
  const out: string[] = [], max = parseInt(w.MAX_Access_num, 10);
  if (String(w.wifi_cur_state) === '0') out.push('الواي فاي طافي في الراوتر');
  if (String(w.HideSSID) === '1') out.push('الشبكة مخفية — شغّل «إظهار اسم الشبكة» تحت');
  if (/^1[2-4]$/.test(channel ?? '')) out.push(`القناة ${channel} ما تشوفها بعض الجوالات — غيّرها لـ 1 أو 6 أو 11 من مركز التحكم`);
  if (acl === '1') out.push('الراوتر ما يقبل إلا أجهزة محددة — افتحها تحت');
  if (connected !== undefined && max > 0 && connected >= max) out.push('اكتمل عدد الأجهزة — زوّده تحت');
  return out;
}
