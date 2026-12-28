/**
 * Pro7 (LuCI bigtmt) — الأجهزة المتصلة وفلتر MAC، من صفحات AUTH ٢٣ ديسمبر ٢٠٢٦ (1223-1836):
 *  • admin/status/wifi?status=1 ← [{ssid, name, assoclist:{"1":{mac, sta_ip, sta_name, rssi}} | [] | ""}]
 *  • admin/status/lan?status=1  ← {leases:[{hostname, ipaddr, macaddr (ممكن بدون نقطتين)}], arplist:[{dest, mac, dev, reachable}]}
 *  • admin/system/security/security_mac: نموذج CBI (cbid.firewall.N.{name,time_rule,s_mac} + زر __add) وتحته جدول القواعد.
 *    الجدول كان فاضي في كل ملفاتنا ← زر الحذف نقرأه من صف الـ MAC نفسه في الصفحة الحية، ولو ما عرفناه ما نضغط شي.
 * ملف صافي (الاختبارات في Node).
 */
import type { ConnectedDevice } from '../types';
import { CbiForm, attrs, decodeHtml } from './cbi';

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();

/** أي شكل (aabbcc… · aa:bb · aa-bb) ← AA:BB:CC:DD:EE:FF، و'' لو مو MAC */
export function normMac(v: unknown): string {
  const h = s(v).replace(/[:-]/g, '').toUpperCase();
  return /^[0-9A-F]{12}$/.test(h) && !/^0+$/.test(h) ? h.match(/../g)!.join(':') : '';
}
const parse = (t: string): any => { try { return JSON.parse(t); } catch { return null; } };
const nm = (v: unknown) => { const x = s(v); return x && x !== '*' && x !== '?' ? x : undefined; };

/** الواي فاي (المتصل الحين) + الكيبل (عقد DHCP والراوتر يشوفه في ARP). ما قدرنا نعرف المتصل ← كل العقود */
export function pro7Devices(wifiText: string, lanText: string): ConnectedDevice[] {
  const wifi = parse(wifiText), lan = parse(lanText);
  if (!Array.isArray(wifi) && !Array.isArray(lan?.leases)) throw new Error('الراوتر ما عطانا قائمة الأجهزة');
  const leases = new Map<string, ConnectedDevice>();
  for (const l of Array.isArray(lan?.leases) ? lan.leases : []) {
    const mac = normMac(l?.macaddr);
    if (mac) leases.set(mac, { mac, ip: s(l?.ipaddr).split('/')[0] || undefined, name: nm(l?.hostname) });
  }
  const out = new Map<string, ConnectedDevice>();
  for (const net of Array.isArray(wifi) ? wifi : []) {
    const a = net?.assoclist;
    if (!a || typeof a !== 'object') continue;
    for (const c of Object.values(a) as any[]) {
      const mac = normMac(c?.mac);
      if (!mac) continue;
      const l = leases.get(mac);
      out.set(mac, { mac, ip: s(c?.sta_ip) || l?.ip, name: nm(c?.sta_name) ?? l?.name });
    }
  }
  const arp = Array.isArray(lan?.arplist) ? lan.arplist : null;
  const up = new Set((arp ?? []).filter((x: any) => x?.reachable).map((x: any) => normMac(x?.mac)));
  for (const [mac, l] of leases) if (!out.has(mac) && (!arp || !Array.isArray(wifi) || up.has(mac))) out.set(mac, l);
  return [...out.values()];
}

export interface MacRow { mac: string; name?: string; buttons: { name: string; value: string; hint: string }[] }

/** صفوف جدول القواعد: كل <tr> فيه MAC مع أزراره (submit بس) */
export function pro7MacRows(html: string): MacRow[] {
  const at = html.search(/id=["']cbi-table-table["']/);
  if (at < 0) return [];
  const end = html.indexOf('</table>', at);
  const rows: MacRow[] = [];
  for (const m of html.slice(at, end > 0 ? end : undefined).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const mac = normMac(m[1].match(/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/i)?.[0]);
    if (!mac) continue;
    const first = m[1].match(/<td\b[^>]*>([\s\S]*?)<\/td>/i)?.[1] ?? '';
    const buttons = [...m[1].matchAll(/<input\b[^>]*>/gi)].map(x => attrs(x[0]))
      .filter(a => (a.type ?? '').toLowerCase() === 'submit' && a.name && !('disabled' in a))
      .map(a => ({ name: a.name, value: a.value ?? '', hint: [a.class, a.value, a.title, a.alt, a.name].join(' ') }));
    rows.push({ mac, name: decodeHtml(first.replace(/<[^>]+>/g, ' ')).trim() || undefined, buttons });
  }
  return rows;
}

/** زر الحذف في الصف — لازم واحد بس وواضح إنه حذف (LuCI: cbi-*-remove / cbi.rts.* / Delete) */
export function pro7DelButton(row: MacRow): { name: string; value: string } | null {
  const del = row.buttons.filter(b => /remove|delete|\bdel\b|_del\b|cbi\.rts\.|حذف|删除/i.test(b.hint));
  return del.length === 1 ? { name: del[0].name, value: del[0].value } : null;
}

/** خانات «أضف قاعدة» — null لو الصفحة مختلفة */
export function pro7MacAdd(form: CbiForm): { name: string; mac: string; time?: string; add: { name: string; value: string } } | null {
  const one = (re: RegExp, submit = false) => {
    const f = form.fields.filter(x => re.test(x.name) && (x.type === 'submit') === submit && !x.disabled);
    return f.length === 1 ? f[0] : null;
  };
  const name = one(/^cbid\.firewall\.\w+\.name$/), mac = one(/^cbid\.firewall\.\w+\.s_mac$/), add = one(/^cbid\.firewall\.\w+\.__add$/, true);
  const time = one(/^cbid\.firewall\.\w+\.time_rule$/);
  if (!name || !mac || !add) return null;
  // «Always» = 0. خانة وقت بدون 0 ← صفحة ما نعرفها
  if (time && !time.options?.some(o => o.value === '0')) return null;
  return { name: name.name, mac: mac.name, time: time?.name, add: { name: add.name, value: add.value } };
}
