/**
 * اكتشاف الراوترات المعدّلة والبرامج اللي تفيدنا فيها (طلب حسن ٢٦ ديسمبر) — قراءة بس.
 * المصدر: قائمة صفحة OpenWrt نفسها (‎/admin/menu — JSON فيه كل البرامج المركّبة) من ملفات أعضاء:
 *   NoobWRT 1223-0920 · eSimIRAQ 1129-2312 · x28 1225-0806 · GL-X3000 1216-0359 (بدون إضافات) · Pro7 1223-1839 (قائمة HTML).
 * برامج الـ VPN والبروكسي والملفات ما نعرضها ولا نرسلها — تخص العضو وما نحتاجها.
 * بدون react-native — ينختبر في node.
 */
export interface ModTool { key: string; name: string; what: string; /** Bandly يستفيد منها الحين */ used: boolean }
export interface ModInfo {
  kind: 'openwrt' | 'srt-mod' | 'hidden-luci';
  tools: ModTool[];
  /** برامج ما نعرفها (مسارها في القائمة) — توصلنا عشان نشوف وش نقدر نضيف */
  other: string[];
}

/** صفحات OpenWrt الأصلية (قسم/صفحة) — مو إضافة */
const STOCK = new Set(('status/overview status/routes status/routesj status/iptables status/nftables status/logs status/syslog status/dmesg status/processes '
  + 'status/channel_analysis status/realtime status/index system/system system/admin system/startup system/crontab system/mounts system/leds system/flash system/reboot '
  + 'system/opkg system/package-manager network/network network/wireless network/dhcp network/dns network/hosts network/routes network/firewall network/diagnostics '
  + 'network/switch network/vlan').split(' '));
const PRIVATE = /passwall|v2ray|xray|nikki|clash|ssr|shadowsocks|sing-?box|mihomo|vpn|wireguard|tailscale|zerotier|openconnect|tor\b|frp|qbittorrent|transmission|aria2|samba|nfs|filemanager|diskman|minidisk|hd_idle|ttyd|terminal|ddns|cloudflare|telephony|voice|sms/i;

const TOOLS: (ModTool & { rx: RegExp })[] = [
  { key: 'qmodem', rx: /qmodem/i, name: 'QModem', what: 'الإشارة والأبراج والترددات وتثبيت الخلية', used: true },
  { key: '5gmodem', rx: /5gmodem|modem5g/i, name: '5G Modem', what: 'الإشارة والأبراج والحرارة وتثبيت الخلية', used: true },
  { key: 'bandix', rx: /bandix/i, name: 'Bandix', what: 'مين يستهلك أكثر من الأجهزة', used: true },
  { key: 'pci', rx: /auto-pci-cell/i, name: 'Auto PCI Cell', what: 'اختيار الخلية تلقائي', used: false },
  { key: 'ttl', rx: /^ttl\/|\bttl\b/i, name: 'TTL', what: 'قيمة TTL', used: true },
  { key: 'sqm', rx: /network\/sqm/i, name: 'SQM', what: 'تقليل البنق وقت التحميل', used: false },
  { key: 'speed', rx: /netspeedtest|speedtest/i, name: 'NetSpeedTest', what: 'اختبار السرعة من الراوتر نفسه', used: false },
  { key: 'nlbw', rx: /nlbw/i, name: 'Bandwidth Monitor', what: 'الاستهلاك الشهري لكل جهاز', used: false },
  { key: 'mwan', rx: /mwan3/i, name: 'MultiWAN', what: 'دمج أو تبديل بين خطين نت', used: false },
  { key: 'adblock', rx: /adguard|adblock/i, name: 'AdBlock', what: 'حجب الإعلانات من الراوتر', used: false },
  { key: 'watchcat', rx: /watchcat/i, name: 'Watchcat', what: 'يعيد الاتصال لو النت فصل', used: false },
  { key: 'wol', rx: /\bwol\b/i, name: 'Wake on LAN', what: 'تشغيل الكمبيوتر عن بعد', used: false },
  { key: 'led', rx: /-led\b/i, name: 'LED', what: 'التحكم بأنوار الراوتر', used: false },
  { key: 'at', rx: /at_command|sendat/i, name: 'AT', what: 'أوامر المودم', used: false },
];
const strip = ({ rx: _rx, ...t }: ModTool & { rx: RegExp }): ModTool => t;

/** من مسارات القائمة («modem/5gmodem») */
function build(paths: string[], unknown: boolean): ModInfo {
  const set = [...new Set(paths.filter(p => /^[\w.-]{2,30}\/[\w.-]{2,40}$/.test(p)))];
  const tools = TOOLS.filter(t => set.some(p => t.rx.test(p))).map(strip)
    // تغيير TTL عندنا لصفحة Pro7 بس (نموذجها معروف)
    .map(t => (t.key === 'ttl' && unknown ? { ...t, used: false } : t));
  const other = unknown ? set.filter(p => !STOCK.has(p) && !PRIVATE.test(p) && !TOOLS.some(t => t.rx.test(p))).slice(0, 15) : [];
  return { kind: 'openwrt', tools, other };
}

/** OpenWrt الحديث: ‎/admin/menu */
export function modsFromMenu(text: string): ModInfo | null {
  let j: any;
  try { j = JSON.parse(text); } catch { return null; }
  const admin = j?.children?.admin?.children;
  if (!admin || typeof admin !== 'object') return null;
  const paths: string[] = [];
  for (const [sec, v] of Object.entries<any>(admin)) {
    for (const [k, x] of Object.entries<any>(v?.children ?? {})) if (x?.title) paths.push(`${sec}/${k}`);
  }
  return build(paths, true);
}

/** OpenWrt القديم (قائمة HTML): واجهات الشركات صفحاتها كثيرة وأصلية ← نعرض البرامج المعروفة بس */
export function modsFromHtml(html: string): ModInfo {
  const paths: string[] = [];
  for (const m of (html ?? '').matchAll(/href=["'][^"']*\/admin\/([\w.-]+\/[\w.-]+)/g)) paths.push(m[1]);
  return build(paths, false);
}

/** SRT858M بالواجهة المعدّلة */
export function srtMod(at: boolean): ModInfo {
  return { kind: 'srt-mod', other: [], tools: [
    { key: 'health', name: 'مراقب الحرارة', what: 'حرارة الراوتر والمودم', used: true },
    { key: 'cells', name: 'الأبراج وتثبيت الخلية', what: 'الأبراج حولك وتثبيت خلية محددة', used: at },
  ] };
}

export const isLuciLogin = (html: string) => /name=["']?luci_password/i.test(html ?? '');

/** سطر الإحصائية */
export function modLine(m: ModInfo): string {
  return [`${m.tools.map(t => t.key + (t.used ? '✓' : '')).join(',') || '—'}`, ...(m.other.length ? [`غير معروف: ${m.other.join(',')}`] : [])].join(' · ');
}
