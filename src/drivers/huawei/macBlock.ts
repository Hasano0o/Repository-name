/**
 * حظر الأجهزة في هواوي (٢٨ ديسمبر ٢٠٢٦ — حسن: الجهاز «موقوف» والنت شغال عنده). دوال صافية من كود الصفحة (common.js + devicemanagement):
 *  • الكتابة على wlan/multi-macfilter-settings، والقراءة من ‎-ex: <enable> + <wifimacfilterstatus> (2 = سوداء) + <wifimacblacklist>.
 *  • الصفحة ترسل عنصر Ssid واحد (Index 0) فيه القائمة، وإحنا نرسل كل الشبكات ← لو ‎-ex يقول ما اشتغل نعيد بشكل الصفحة.
 *  • الفلتر على الواي فاي بس: جهاز بالكيبل أو ورا مقوّي ما ينحظر منه ← نشوف هل لسا متصل (system/HostInfo).
 */
import type { ConnectedDevice } from '../types';

const tag = (x: string, t: string) => x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1]?.trim();

/** حالة الجهاز في الفلتر الجديد. null = الموديل ما عنده هالمسار أو رد ما نعرفه */
export function hwExBlocked(xml: string, mac: string): boolean | null {
  const en = tag(xml, 'enable'), st = tag(xml, 'wifimacfilterstatus');
  if (en === undefined || st === undefined) return null;
  if (en !== '1' || st !== '2') return false;
  const black = [...xml.matchAll(/<wifimacblacklist>([\s\S]*?)<\/wifimacblacklist>/g)].map(m => m[1]).join(' ');
  return black.toUpperCase().includes(mac.toUpperCase());
}

/** نوع اتصال الجهاز من system/HostInfo (JSON) */
export function hwHostKind(text: string, mac: string): 'wired' | 'wifi' | null {
  let j: any;
  try { j = JSON.parse(text); } catch { return null; }
  const list: any[] = Array.isArray(j) ? j : [];
  const h = list.find(x => String(x?.MACAddress ?? '').toUpperCase() === mac.toUpperCase());
  if (!h) return null;
  return h.InterfaceType === 'Ethernet' ? 'wired' : 'wifi';
}

export const hwStillText = (kind: 'wired' | 'wifi' | null): string => (kind === 'wired'
  ? 'الراوتر حفظ الحظر، بس الجهاز داخل بالكيبل أو عن طريق جهاز موصّل بكيبل. حظر هواوي على الواي فاي بس.'
  : 'الراوتر حفظ الحظر، بس الجهاز لسا يظهر متصل. لو داخل من مقوّي واي فاي فحظر الراوتر ما يوصله: احظره من المقوّي نفسه.');

export type StillOn = { mac: string; why: string };
/** ننتظر الراوتر يفصلهم: ٣ قراءات بالكثير. يرجّع اللي لسا متصل */
export async function hwStillOn(macs: string[], io: { devices: () => Promise<ConnectedDevice[]>; hosts: () => Promise<string> }, wait: (ms: number) => Promise<void>): Promise<StillOn[]> {
  let left = macs.map(m => m.toUpperCase());
  for (let i = 0; i < 3 && left.length; i++) {
    await wait(4000);
    const d = await io.devices().catch(() => null);
    if (d) left = left.filter(m => d.some(x => x.mac.toUpperCase() === m)); else if (i === 2) return [];
  }
  if (!left.length) return [];
  const t = await io.hosts().catch(() => '');
  return left.map(mac => ({ mac, why: hwStillText(hwHostKind(t, mac)) }));
}
