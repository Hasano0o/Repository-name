/**
 * «منافذ ألعابك الرسمية» (١٣ ديسمبر — اقتراح عضو: «حط بورتات الألعاب المشهورة، من مواقعهم الرسمية»).
 * كل قائمة منقولة من صفحة الدعم الرسمية للشركة (`src`) — لا تضيف لعبة بدون رابط رسمي.
 * قراءة وإرشاد بس: التطبيق ما يكتب قواعد Port Forwarding في الراوتر (ما فيه درايفر عندنا له أمر مؤكد) —
 * المقترح: UPnP بضغطة (موجود) ← لو ما نفع، العضو يضيفها من صفحة راوتره بنفسه.
 * صافي بدون react-native — اختبارات tests/gamePorts.test.ts
 */
import type { NatKind } from './gameNet';

/** forward = تنفتح للجهاز (Port Forwarding) · allow = الشركة تقول «لا تحجبها» بس (جدار حماية، مو تحويل) · none = ما فيه منافذ رسمية */
export type PortMode = 'forward' | 'allow' | 'none';

export interface PortSet {
  id: string;
  /** اسم الزر */
  short: string;
  name: string;
  /** المنصة — سطر صغير */
  platform: string;
  emoji: string;
  mode: PortMode;
  tcp: string[];
  udp: string[];
  /** الشركة ما حددت البروتوكول (Epic) — «TCP و UDP» */
  any?: string[];
  /** منافذ في القائمة الرسمية بس ما تنحوّل لجهاز (تصفح/DNS — تخرّب لو انحوّلت) */
  skip?: string[];
  /** اسم المصدر + الرابط الرسمي */
  srcName: string;
  src: string;
  note?: string;
  /** معرّف «وش بتلعب؟» (games.ts) اللي تطلع له هالقائمة أول */
  game?: string;
}

const PSN_SRC = 'https://www.playstation.com/en-in/support/error-codes/ps5/ce-106444-9';
const XBOX_SRC = 'https://support.microsoft.com/en-us/help/4026770';
const COD_SRC = 'https://support.activision.com/content/atvi/support/web/en/articles/ports-used-for-call-of-duty-games.html';

export const PORT_SETS: PortSet[] = [
  {
    id: 'psn', short: 'بلايستيشن', name: 'بلايستيشن', platform: 'PS5 · PS4 — شبكة PSN', emoji: '🎮', mode: 'forward', game: 'console',
    tcp: ['80', '443', '3478-3480'], udp: ['3478', '3479', '49152-65535'], skip: ['80', '443'],
    srcName: 'دعم PlayStation', src: PSN_SRC,
    note: 'المدى 49152-65535 كبير — UPnP أفضل منه بكثير.',
  },
  {
    id: 'xbox', short: 'إكس بوكس', name: 'إكس بوكس', platform: 'Series X|S · One — شبكة Xbox', emoji: '🟩', mode: 'forward', game: 'console',
    tcp: ['53', '80', '3074'], udp: ['53', '88', '500', '3074', '3544', '4500'], skip: ['53', '80'],
    srcName: 'دعم Xbox', src: XBOX_SRC,
  },
  {
    id: 'cod-ps', short: 'كود · بلايستيشن', name: 'كول أوف ديوتي', platform: 'بلايستيشن — BO7 · BO6 · Warzone', emoji: '🎯', mode: 'forward', game: 'cod',
    tcp: ['3478-3480'], udp: ['3074', '3478-3479'],
    srcName: 'دعم Activision', src: COD_SRC,
  },
  {
    id: 'cod-xbox', short: 'كود · إكس بوكس', name: 'كول أوف ديوتي', platform: 'إكس بوكس — BO7 · BO6 · Warzone', emoji: '🎯', mode: 'forward', game: 'cod',
    tcp: ['3074'], udp: ['88', '500', '3074', '3544', '4500'],
    srcName: 'دعم Activision', src: COD_SRC,
  },
  {
    id: 'cod-pc', short: 'كود · كمبيوتر', name: 'كول أوف ديوتي', platform: 'كمبيوتر — BO7 · BO6 · Warzone', emoji: '🎯', mode: 'forward', game: 'cod',
    tcp: ['3074', '4000', '6112-6119', '20500', '20510', '27014-27050', '28960'],
    udp: ['3074', '3478', '4379-4380', '6112-6119', '20500', '20510', '27000-27031', '27036', '28960'],
    srcName: 'دعم Activision', src: COD_SRC,
  },
  {
    id: 'codm', short: 'كود موبايل', name: 'كود موبايل', platform: 'أندرويد · آيفون', emoji: '📱', mode: 'allow', game: 'cod',
    tcp: ['80', '443', '65010', '65050'], udp: ['7500-8000'],
    srcName: 'دعم Activision', src: COD_SRC,
    note: 'هذي منافذ اللعبة عشان ما تنحجب — الجوال يفتح اتصاله بنفسه، وتحويلها للجوال ما يفرق.',
  },
  {
    id: 'fortnite', short: 'فورتنايت', name: 'فورتنايت', platform: 'كل الأجهزة', emoji: '🏗️', mode: 'allow', game: 'fortnite',
    tcp: [], udp: [], any: ['80', '433', '443', '3478', '3479', '5060', '5062', '5222', '6250', '12000-65000'],
    srcName: 'دعم Epic Games', src: 'https://www.epicgames.com/help/c-202300000001639/c-202300000001735/how-to-unblock-ports-to-connect-to-the-epic-games-launcher-and-fortnite-a202300000017735',
    note: 'Epic تقول «لا تحجبها» (للمشكلة «Unable to Connect») — مو لازم تحوّلها. بالكونسول استخدم منافذ البلايستيشن/الإكس بوكس.',
  },
  {
    id: 'roblox', short: 'روبلوكس', name: 'روبلوكس', platform: 'كل الأجهزة', emoji: '🧱', mode: 'allow', game: 'roblox',
    tcp: [], udp: ['49152-65535'],
    srcName: 'دعم Roblox', src: 'https://en.help.roblox.com/hc/articles/203312880',
    note: 'اللعبة تختار منفذ مختلف كل جلسة — يكفي إن الراوتر ما يحجب UDP. شغّل UPnP بدل التحويل.',
  },
  {
    id: 'fc', short: 'كورة FC', name: 'كورة FC', platform: 'كونسول', emoji: '⚽', mode: 'none', game: 'fc',
    tcp: [], udp: [],
    srcName: 'EA ما نشرت قائمة', src: '',
    note: 'EA ما عندها قائمة منافذ رسمية لـ FC — على الكونسول استخدم منافذ البلايستيشن أو الإكس بوكس فوق.',
  },
  {
    id: 'mobile-br', short: 'ببجي وفري فاير', name: 'ببجي موبايل وفري فاير', platform: 'جوال', emoji: '🪂', mode: 'none', game: 'pubg',
    tcp: [], udp: [],
    srcName: 'ما فيه قائمة رسمية', src: '',
    note: 'ما فيه منافذ رسمية — اللعبة تتصل بالسيرفر بنفسها. فتح المنافذ ما يغيّر البنق، اللي يفرق: الإشارة وثبات البنق.',
  },
];

/** المنافذ اللي فعلاً تنكتب في قاعدة التحويل (بدون 80/443/53 وأمثالها) */
export function forwardList(p: PortSet): { tcp: string[]; udp: string[]; any: string[] } {
  const keep = (l: string[]) => l.filter(x => !(p.skip ?? []).includes(x));
  return { tcp: keep(p.tcp), udp: keep(p.udp), any: keep(p.any ?? []) };
}

/** عدد المنافذ (المدى ينحسب كله) */
export function portCount(list: string[]): number {
  let n = 0;
  for (const x of list) {
    const m = x.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a;
    n += b >= a ? b - a + 1 : 1;
  }
  return n;
}

/** مدى كبير (أكثر من ١٠٠٠ منفذ) — نقول له UPnP أحسن */
export const hasHugeRange = (p: PortSet) => [...p.tcp, ...p.udp, ...(p.any ?? [])].some(x => portCount([x]) > 1000);

/** نص النسخ — بنفس شكل خانات صفحات الراوترات (فواصل بدون مسافات) */
export function copyLines(p: PortSet): string {
  const f = forwardList(p);
  const lines = [`${p.name} — ${p.platform}`];
  if (f.tcp.length) lines.push(`TCP: ${f.tcp.join(',')}`);
  if (f.udp.length) lines.push(`UDP: ${f.udp.join(',')}`);
  if (f.any.length) lines.push(`TCP/UDP: ${f.any.join(',')}`);
  if (p.src) lines.push(`المصدر: ${p.src}`);
  return lines.join('\n');
}

/** القوائم مرتبة: لعبة العضو أول */
export function orderFor(gameId?: string | null): PortSet[] {
  const g = gameId === 'freefire' ? 'pubg' : gameId;
  if (!g) return PORT_SETS;
  return [...PORT_SETS.filter(p => p.game === g), ...PORT_SETS.filter(p => p.game !== g)];
}

/** هل التحويل بيفيده؟ حسب فحص NAT (لو ما فحص = undefined) */
export function portsAdvice(p: PortSet, nat?: NatKind): { tone: 'good' | 'warn' | 'info'; text: string } {
  if (p.mode === 'none') return { tone: 'info', text: p.note ?? '' };
  if (nat === 'cgnat') return { tone: 'warn', text: 'خطك آي بي مشترك (CGNAT) — فتح المنافذ في الراوتر ما بيوصل للعبة. اللي يفيدك: IPv6 أو آي بي عام من الشركة.' };
  if (p.mode === 'allow') return { tone: 'info', text: p.note ?? 'هذي منافذ «لا تحجبها» — غالباً ما تحتاج تحويل.' };
  if (nat === 'public') return { tone: 'good', text: 'عندك آي بي عام ✅ — التحويل بيفيد. جرّب UPnP أول، ولو بقى NAT مقيّد أضف المنافذ لآي بي جهاز اللعب.' };
  return { tone: 'info', text: 'افحص «NAT مفتوح؟» فوق أول — على أغلب خطوط الجوال الآي بي مشترك والتحويل ما يفيد.' };
}
