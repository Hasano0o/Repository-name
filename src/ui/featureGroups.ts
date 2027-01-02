/**
 * أقسام «كل المزايا» — مصدر واحد للصفحة ولبطاقة «كل المزايا» في صفحة الراوتر.
 * ٢٢ نوفمبر (تصميم حسن الثاني): لون لكل ميزة (أيقونات ناعمة) + أيقونة وحبة لكل قسم.
 * ما فيه قسم بميزة وحدة: «كاشف اللاق» في الإشارة، و«نسخ الإعدادات» و«باقتي» في الأجهزة والباقة.
 */
import type { SavedRouter } from '../store/routers';
import type { IconName } from './Icon';

export interface FeatItem { key: string; title: string; icon: IconName; color: string; /** أسماء ثانية للبحث */ find?: string; onPress: () => void }
export interface FeatGroup {
  key: string; title: string; short: string; chipIcon: IconName; color: string; band: [string, string];
  icon: IconName; hot?: boolean; items: FeatItem[];
}
export interface FeatFlags { bands?: boolean; carriers?: boolean; usage?: boolean; cellular?: boolean; optic?: boolean; reboot?: boolean; network?: boolean; ussd?: boolean; sms?: boolean; antenna?: boolean; control?: boolean; family?: boolean; cellLock?: boolean; /** «الأوامر السريعة» ظاهرة */ quick?: boolean }

/** درايفرات فيها «مزايا تجريبية» (getLabs) — ٢٨ نوفمبر */
export const LAB_DRIVERS = ['huawei-lte', 'zte', 'greenpacket', 'zyxel', 'luci', 'srt', 'inseego', 'netgear', 'tplink-deco', 'mikrotik'];

/** راوترات صفحتها فيها فلتر مواقع (urlBlocks) — الشاشة نفسها تتأكد من الموديل */
export const FAMILY_DRIVERS = ['huawei-lte', 'zte', 'srt', 'oppo', 'greenpacket', 'dlink', 'netgear', 'zte-reqproc', 'demo'];

export const CONTROL_DRIVERS = ['huawei-lte', 'zte', 'fiberhome', 'oppo', 'greenpacket', 'zyxel', 'tplink-su', 'demo'];

/** «مركز التحكم» يطلع بس لو الراوتر نفسه أعطانا الإعدادات (getExtras) */
export const CONTROL_IF_EXTRAS = ['zte-ng', 'hgont', 'zyxel', 'aurora', 'luci', 'mikrotik', 'miwifi', 'tplink-ax'];

const ORANGE = '#f97316', BLUE = '#2563eb', GREEN = '#16a34a', PURPLE = '#9333ea', PINK = '#e11d48', TEAL = '#0d9488', VIOLET = '#7c3aed', AMBER = '#d97706';

export function buildFeatureGroups(info: SavedRouter, f: FeatFlags | undefined, go: (path: string) => () => void, onReboot: () => void): FeatGroup[] {
  const cell = f?.cellular ?? true;
  /** زيكسل EX/DX بدون شريحة: صفحاتها مبنية على راوتر الشريحة */
  const zxWired = info.driverId === 'zyxel' && !cell;
  const rid = info.id;
  const notDevice = info.driverId !== 'device';
  const pick = (xs: (FeatItem | false | undefined)[]) => xs.filter((x): x is FeatItem => !!x);
  const groups: FeatGroup[] = [
    {
      key: 'hot', title: 'الأكثر طلباً', short: 'الأكثر طلباً', chipIcon: 'fire', color: '#f59e0b', band: ['#fde8c8', '#fff7ea'], icon: 'star', hot: true, items: pick([
        notDevice && cell && { key: 'newip', title: 'آي بي جديد', icon: 'refresh', color: ORANGE, onPress: go(`/newip/${rid}`) },
        ((!zxWired && CONTROL_DRIVERS.includes(info.driverId)) || !!f?.control) && { key: 'control', title: 'مركز التحكم', icon: 'settings', color: BLUE, onPress: go(`/control/${rid}`) },
        (FAMILY_DRIVERS.includes(info.driverId) || !!f?.family) && { key: 'family', title: 'العائلة', icon: 'lock', color: PINK, onPress: go(`/family/${rid}`) },
        cell && !!f?.bands && { key: 'autopilot', title: 'الضبط الشامل', icon: 'spark', color: VIOLET, onPress: go(`/autopilot/${rid}`) },
        cell && { key: 'finder', title: 'ولّف على كيفك', icon: 'trend', color: TEAL, find: 'أفضل إعداد افضل اعداد ولف best setup', onPress: go(`/finder/${rid}`) },
        { key: 'games', title: 'مُحسّن الألعاب', icon: 'game', color: PURPLE, find: 'تحسين الألعاب بنق', onPress: go(`/ping/${rid}`) },
        { key: 'speed', title: 'السرعة', icon: 'speed', color: GREEN, onPress: go(`/speed/${rid}`) },
        !cell && { key: 'planspeed', title: 'سرعتك وباقتك', icon: 'chart', color: TEAL, onPress: go(`/planspeed/${rid}`) },
        !cell && { key: 'wifiboost', title: 'سرّع واي فايك', icon: 'spark', color: ORANGE, onPress: go(`/wifiboost/${rid}`) },
        !cell && { key: 'rooms', title: 'الواي فاي بالغرف', icon: 'wifi', color: BLUE, onPress: go(`/rooms/${rid}`) },
        !!f?.quick && { key: 'quick', title: 'مساعد Bandly', icon: 'mic', color: TEAL, onPress: go(`/assistant/${rid}`) },
        !!f?.reboot && { key: 'reboot', title: 'إعادة التشغيل', icon: 'power', color: PURPLE, onPress: onReboot },
      ]),
    },
    {
      key: 'signal', title: 'الإشارة والأبراج', short: 'الإشارة', chipIcon: 'sliders', color: '#4f6bff', band: ['#e3e8ff', '#f4f6ff'], icon: 'antenna', items: pick([
        cell && { key: 'lock', title: 'الأبراج', icon: 'tower', color: GREEN, find: 'التثبيت', onPress: go(`/towers/${rid}`) },
        cell && !!f?.cellLock && { key: 'celllock', title: 'قفل الخلية', icon: 'lock', color: AMBER, find: 'قفل البرج تثبيت', onPress: go(`/celllock/${rid}`) },
        cell && !!f?.bands && { key: 'band', title: 'تغيير التردد', icon: 'layers', color: ORANGE, onPress: go(`/combo/${rid}`) },
        cell && f?.carriers !== false && { key: 'bandinfo', title: 'تفاصيل الترددات', icon: 'bands', color: AMBER, onPress: go(`/carriers/${rid}`) },
        cell && { key: 'hunt', title: 'صيد الإشارة', icon: 'aim', color: BLUE, onPress: go(`/hunt/${rid}`) },
        cell && { key: 'antenna', title: 'الأنتنا', icon: 'antenna', color: VIOLET, onPress: go(`/antenna/${rid}`) },
        cell && { key: 'places', title: 'الأماكن', icon: 'pin', color: GREEN, onPress: go(`/places/${rid}`) },
        cell && notDevice && { key: 'signalpro', title: 'وزن الإشارة', icon: 'aim', color: ORANGE, onPress: go(`/signalpro/${rid}`) },
        { key: 'details', title: 'التفاصيل', icon: 'trend', color: BLUE, find: 'تحليل الشبكة', onPress: go(`/details/${rid}`) },
        cell && { key: 'carriers', title: 'أفضل شركة', icon: 'globe', color: PURPLE, onPress: go('/carriers') },
        !cell && !!f?.optic && { key: 'fiber', title: 'حالة الفايبر', icon: 'spark', color: ORANGE, onPress: go(`/fiber/${rid}`) },
        (info.driverId === 'huawei-lte' || ((info.driverId === 'fiberhome' || info.driverId === 'srt') && !!f?.antenna)) &&
          { key: 'hwtools', title: info.driverId === 'huawei-lte' ? 'الأنتنا والباقة' : 'الأنتنا', icon: 'layers', color: AMBER, onPress: go(`/hwtools/${rid}`) },
        info.driverId === 'huawei-lte' && { key: 'devmode', title: 'خيارات المطوّر', icon: 'lock', color: BLUE, onPress: go(`/devmode/${rid}`) },
        !!f?.network && { key: 'network', title: 'شبكات APN', icon: 'globe', color: PINK, find: 'الشبكة DNS', onPress: go(`/network/${rid}`) },
        cell && { key: 'wifiboost', title: 'سرّع واي فايك', icon: 'spark', color: ORANGE, onPress: go(`/wifiboost/${rid}`) },
        cell && { key: 'rooms', title: 'الواي فاي بالغرف', icon: 'wifi', color: BLUE, onPress: go(`/rooms/${rid}`) },
        { key: 'lag', title: 'كاشف اللاق', icon: 'target', color: TEAL, onPress: go(`/lag/${rid}`) },
        { key: 'monitor', title: 'المراقبة', icon: 'bell', color: VIOLET, onPress: go('/monitor') },
        !zxWired && LAB_DRIVERS.includes(info.driverId) && { key: 'labs', title: info.driverId === 'greenpacket' ? 'كل إعدادات الراوتر' : 'مزايا تجريبية', icon: 'spark', color: AMBER, onPress: go(`/labs/${rid}`) },
      ]),
    },
    {
      key: 'devices', title: 'الأجهزة والباقة', short: 'الأجهزة', chipIcon: 'router', color: '#8b5cf6', band: ['#ede4ff', '#f7f3ff'], icon: 'wifi', items: pick([
        { key: 'devices', title: 'الأجهزة', icon: 'phone', color: GREEN, onPress: go(`/device/${rid}`) },
        cell && notDevice && { key: 'fup', title: 'تقييد السرعة', icon: 'speed', color: AMBER, onPress: go(`/fup/${rid}`) },
        { key: 'heavy', title: 'ضغط الشبكة', icon: 'down', color: PURPLE, onPress: go(`/heavy/${rid}`) },
        cell && (!!f?.ussd || !!f?.sms) && { key: 'recharge', title: 'اشحن رصيدك', icon: 'star', color: ORANGE, onPress: go(`/recharge/${rid}`) },
        notDevice && { key: 'wifi', title: 'شارك الواي فاي', icon: 'wifi', color: BLUE, onPress: go(`/wifi/${rid}`) },
        !!f?.sms && { key: 'sms', title: 'الرسائل', icon: 'sms', color: VIOLET, onPress: go(`/sms/${rid}`) },
        { key: 'profiles', title: 'نسخ الإعدادات', icon: 'folder', color: TEAL, find: 'ملفاتي', onPress: go(`/profiles/${rid}`) },
        cell && { key: 'tech', title: 'قسم الفنيين', icon: 'user', color: ORANGE, onPress: go(`/techhub?rid=${rid}`) },
        !!f?.usage && { key: 'plan', title: 'باقتي', icon: 'chart', color: AMBER, onPress: go(`/plan/${rid}`) },
      ]),
    },
  ];
  return groups.filter(g => g.items.length);
}

/**
 * اللي له زر ظاهر في صفحة الراوتر ← ما ينعرض مرة ثانية في «كل المزايا» لما تنفتح منها (حسن ٢٧ ديسمبر: كل خيار بأيقونة وحدة).
 * لو العضو أخفى الزر من «رتّب صفحتي» يرجع يطلع هنا. البحث يلقى الكل دايماً.
 */
export function onPageKeys(info: SavedRouter, f: FeatFlags | undefined, hidden: string[]): Set<string> {
  if (!f) return new Set();
  const off = (k: string) => hidden.includes(k);
  if (!f.cellular) return new Set(off('games') ? [] : ['games']);
  const keys = [
    ...(off('tools') ? [] : ['autopilot', 'reboot', 'finder', 'lock', 'bandinfo', 'family']),
    ...(off('combo') ? [] : ['band']), // زر التغيير داخل بطاقة «تردداتك الحين»
    ...(off('pro') ? [] : ['details', 'speed', 'games']),
    'tech', // بانر «قسم الفنيين»
  ].filter(k => !off(k));
  return new Set(f.quick ? [...keys, 'quick'] : keys); // المساعد زر عائم في الصفحة
}
export const withoutKeys = (gs: FeatGroup[], skip: Set<string>): FeatGroup[] =>
  gs.map(g => ({ ...g, items: g.items.filter(i => !skip.has(i.key)) })).filter(g => g.items.length);
