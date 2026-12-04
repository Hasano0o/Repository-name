/**
 * WIS 5G CPE (superos) — كل ميزات صفحاته (AUTH ٣ ديسمبر، طلب حسن ٤ ديسمبر «ابحث عن كل ميزات الراوتر واضفها»).
 * كل رابط وحقل هنا من كود الصفحة نفسها:
 *  • admin/lte/network: network_config_save/0/{net_mode, enable(int), net_monitor(int), slot(int), nat_type, ippt, switch_card(int)}
 *      nat_type: 0 Symmetric · 1 Port Restricted Cone · 2 Full Cone · 3 IP Restricted Cone · ippt: 0 Router · 1 Bridge
 *  • admin/network/network: XHR.poll(dhcplease_status) ← st[0][i] {hostname, ipaddr, macaddr, expires} · _lan_dhcp_tab
 *  • admin/status: XHR.poll(admin/status/bandwidth_status/bridge0) (LuCI: [[ts, rxb, rxp, txb, txp], …])
 *  • admin/tools: diag_<ping|traceroute|nslookup><6?>/<addr> · pingwdg_config_save/{enabled, ipaddr, delay, period, count, action 0|1|2}
 *  • admin/lte/apn: _dial_config_list (profile_name/user/apn — الكلمة ما نعرضها)
 * ما أضفنا (يعطب الجهاز أو يفتح ثغرة): lte_dev_imei · system/reset · رفع فيرموير · action_telnet · password_change.
 */
import type { LabItem, ConnectedDevice } from '../types';
import type { WisConfig } from './wis';

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();
const int = (v: unknown, d: number) => { const x = parseInt(s(v), 10); return Number.isFinite(x) ? x : d; };
const pathJson = (v: unknown) => JSON.stringify(v).replace(/"/g, '%22').replace(/\{/g, '%7B').replace(/\}/g, '%7D').replace(/ /g, '%20');

/** network_config_save بكل الحقول الحالية + التغيير (نفس ما ترسله الصفحة — أي خانة ناقصة ممكن تقلب Bridge لـ Router) */
export function wisCfgPath(root: string, cfg: WisConfig, patch: Record<string, unknown>): string {
  const body: Record<string, unknown> = {
    net_mode: s(cfg.net_mode) || 'Auto', enable: int(cfg.enable, 1), net_monitor: int(cfg.net_monitor, 1),
    slot: int(cfg.slot, 1), nat_type: s(cfg.nat_type) || '0',
  };
  if (cfg.ippt !== undefined) body.ippt = s(cfg.ippt);
  if (cfg.switch_card !== undefined) body.switch_card = int(cfg.switch_card, 0);
  for (const [k, v] of Object.entries(patch)) body[k] = v;
  return `${root}/admin/lte/network_config_save/0/${pathJson(body)}`;
}

export const WIS_NAT = [
  { value: '0', label: 'Symmetric (الافتراضي)' }, { value: '1', label: 'Port Restricted Cone' },
  { value: '2', label: 'Full Cone (الأفضل للألعاب)' }, { value: '3', label: 'IP Restricted Cone' },
];

/** «var <name> = JSON.parse('…');» في الصفحة */
export function pageJson(html: string, name: string): any {
  const m = html.match(new RegExp(`var\\s+${name}\\s*=\\s*JSON\\.parse\\('((?:[^'\\\\]|\\\\.)*)'\\)`));
  if (!m) return null;
  try { return JSON.parse(m[1].replace(/\\'/g, "'")); } catch { return null; }
}

/** dhcplease_status ← st[0] = عقود IPv4 */
export function wisLeases(text: string): ConnectedDevice[] {
  let j: any;
  try { j = JSON.parse(text); } catch { return []; }
  const list: any[] = Array.isArray(j) ? (Array.isArray(j[0]) ? j[0] : j) : Array.isArray(j?.leases) ? j.leases : [];
  const out: ConnectedDevice[] = [];
  for (const l of list) {
    const mac = s(l?.macaddr).toUpperCase();
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) continue;
    const name = s(l?.hostname);
    out.push({ mac, ip: s(l?.ipaddr) || undefined, name: name && name !== '*' && name !== '?' ? name : undefined });
  }
  return out;
}

/** bandwidth_status: [[ts, rxb, rxp, txb, txp], …] تراكمي ← السرعة من آخر عيّنتين (بايت/ث) */
export function wisRate(text: string): { down: number; up: number } | null {
  let j: any;
  try { j = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(j) || j.length < 2) return null;
  const a = j[j.length - 2], b = j[j.length - 1];
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  const dt = Number(b[0]) - Number(a[0]);
  if (!(dt > 0)) return null;
  const rate = (x: number, y: number) => Math.max(0, (y - x) / dt);
  return { down: rate(Number(a[1]), Number(b[1])), up: rate(Number(a[3]), Number(b[3])) };
}

export interface WisWdg { enabled: boolean; ipaddr: string; delay: string; period: string; count: string; action: string }
export function wisWdg(toolsHtml: string): WisWdg | null {
  const list = pageJson(toolsHtml, 'pingwdg_config_list2');
  if (!Array.isArray(list)) return null;
  const c = list.find(x => s(x?.enabled) === '1') ?? list[0];
  if (!c) return { enabled: false, ipaddr: '', delay: '', period: '', count: '', action: '0' };
  return { enabled: s(c.enabled) === '1', ipaddr: s(c.ipaddr), delay: s(c.delay), period: s(c.period), count: s(c.count), action: s(c.action) || '0' };
}
/** القيم الافتراضية لو ما فيه إعداد قبل: ٨.٨.٨.٨ كل دقيقة، ٥ فشل ورا بعض، وبعد ٥ دقايق من التشغيل */
export function wisWdgPath(root: string, cur: WisWdg | null, choice: string): string {
  const on = choice !== 'off';
  const body = {
    enabled: on ? '1' : '0',
    ipaddr: cur?.ipaddr || '8.8.8.8', delay: cur?.delay || '300', period: cur?.period || '60', count: cur?.count || '5',
    action: on ? choice : (cur?.action || '0'),
  };
  return `${root}/admin/tools/pingwdg_config_save/${pathJson(body)}`;
}
export const wisPingPath = (root: string, addr: string) => `${root}/admin/tools/diag_ping/${encodeURIComponent(addr)}`;

/** ملخص ping (busybox): «5 packets transmitted, 5 packets received, 0% packet loss» + «min/avg/max = 20.1/25.3/30.2 ms» */
export function pingSummary(out: string): string {
  const loss = out.match(/(\d+)%\s*packet loss/)?.[1];
  const avg = out.match(/min\/avg\/max[^=]*=\s*[\d.]+\/([\d.]+)\//)?.[1];
  if (loss === undefined) return out.trim().split('\n').slice(-3).join('\n') || 'ما رجع رد من الراوتر';
  return `فقد ${loss}%${avg ? ` · متوسط ${Math.round(Number(avg))} ms` : ''}`;
}

const yes = (v: unknown) => s(v) === '1';
const fmtUp = (sec?: number) => {
  if (!sec || sec <= 0) return '';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} يوم ${h} ساعة` : h ? `${h} ساعة ${m} دقيقة` : `${m} دقيقة`;
};

export function wisLabItems(o: { cfg: WisConfig | null; uptime?: number; wdg: WisWdg | null; lan: any; apn: any }): LabItem[] {
  const out: LabItem[] = [];
  const c = o.cfg;
  if (c) {
    out.push({
      id: 'wis-data', group: 'الشريحة', kind: 'toggle', title: 'بيانات الشريحة', value: yes(c.enable) ? '1' : '0',
      desc: 'تشغيل/إيقاف اتصال الشريحة بالنت (Mobile data).', cmd: 'network_config_save enable',
      confirm: 'لو طفّيته ينقطع النت عن البيت لين ترجع تشغّله من هنا (وأنت على واي فاي الراوتر).',
    });
    out.push({
      id: 'wis-monitor', group: 'الشريحة', kind: 'toggle', title: 'مراقبة الاتصال', value: yes(c.net_monitor) ? '1' : '0',
      desc: 'خيار «Network Monitor» في صفحة الراوتر — يتابع اتصال الشريحة.', cmd: 'network_config_save net_monitor',
    });
    out.push({
      id: 'wis-nat', group: 'الشريحة', kind: 'choice', title: 'نوع NAT', value: s(c.nat_type) || '0', options: WIS_NAT,
      desc: 'Full Cone يفتح الاتصال للألعاب والمكالمات (NAT مفتوح). يطبّق بعد ثواني.', cmd: 'network_config_save nat_type',
      confirm: 'ممكن ينقطع النت ثواني وقت الحفظ.',
    });
    out.push({
      id: 'wis-mode-info', group: 'الشريحة', kind: 'info', title: 'وضع الجهاز',
      rows: [
        { label: 'الوضع', value: s(c.ippt) === '1' ? 'Bridge (الآي بي يروح للراوتر اللي وراه)' : s(c.ippt) === '0' ? 'Router' : '—' },
        { label: 'منفذ الشريحة', value: s(c.slot) || '—' },
        ...(o.uptime ? [{ label: 'شغال من', value: fmtUp(o.uptime) }] : []),
      ],
      desc: 'تغيير Router/Bridge ما نسويه من التطبيق — يقطع الشبكة اللي وراه. غيّره من صفحة الراوتر لو تبي.',
    });
  }
  const w = o.wdg;
  out.push({
    id: 'wis-wdg', group: 'حارس النت', kind: 'choice', title: 'لو النت طاح',
    value: !w || !w.enabled ? 'off' : w.action === '2' ? '2' : w.action === '1' ? '1' : 'off',
    options: [{ value: 'off', label: 'لا تسوي شي' }, { value: '1', label: 'أعد تشغيل الشبكة' }, { value: '2', label: 'أعد تشغيل الراوتر' }],
    desc: `Ping Watchdog: الراوتر يبنق ${w?.ipaddr || '8.8.8.8'} كل ${w?.period || '60'} ث، ولو فشل ${w?.count || '5'} مرات ورا بعض يسوي اللي تختاره (يبدأ بعد ${w?.delay || '300'} ث من التشغيل).`,
    cmd: 'pingwdg_config_save',
  });
  out.push({ id: 'wis-ping', group: 'أدوات', kind: 'action', title: 'بنق من الراوتر (8.8.8.8)', desc: 'يقيس النت من الراوتر نفسه — بدون الواي فاي.', cmd: 'diag_ping' });
  const lan = o.lan;
  if (lan && typeof lan === 'object') {
    out.push({
      id: 'wis-lan', group: 'أدوات', kind: 'info', title: 'الشبكة المحلية',
      rows: [
        { label: 'الراوتر', value: s(lan.gateway) || '—' },
        { label: 'DHCP', value: s(lan.enable) === '0' ? 'طافي' : `${s(lan.start_ip)} – ${s(lan.end_ip)}` },
        { label: 'DNS', value: [s(lan.dns1), s(lan.dns2)].filter(Boolean).join(' · ') || '—' },
      ],
    });
  }
  if (Array.isArray(o.apn) && o.apn.length) {
    out.push({
      id: 'wis-apn', group: 'أدوات', kind: 'info', title: 'APN',
      rows: o.apn.map((p: any) => ({ label: s(p?.profile_name) || '—', value: `${s(p?.apn) || 'تلقائي'}${s(p?.enable) === '1' ? ' ✓' : ''}` })),
    });
  }
  return out;
}
