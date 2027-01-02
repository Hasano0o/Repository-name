/**
 * كود صفحة من واجهة الراوتر للرسيفر — مرة وحدة لكل راوتر ولكل صفحة (٢٧ نوفمبر، H158-381):
 * هواوي Vue تحمّل صفحاتها (diagnosis · devicemanagement …) بعد الدخول بس، فما توصلنا في «مو مدعوم؟».
 * لما ميزة ترفض (مثل بنق الراوتر 100006) نسحب كود صفحتها بجلستنا ونرسله تقرير (data/reports — ما يروح لتليجرام)
 * عشان نشوف الطلب الصحيح بدل ما نخمّن. قراءة بس — ما نرسل أي أمر للراوتر.
 * - كود الصفحة نفسه ما فيه بيانات العضو (نفس ملفات الراوتر لكل الناس)
 * - «تم» تنحفظ بس لو وصل التقرير — لو فشل نعيد المرة الجاية
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SavedRouter } from '../store/routers';
import { withSession } from '../store/sessions';
import { sendSupportReport } from './errors';

const k = (id: string, name: string) => `bandly.pageChunk.${id}.${name}`;
const running = new Set<string>();
/** السيرفر يقبل لين ٢٠٠ ألف حرف للتقرير */
const MAX = 190_000;

/** يرجّع true لو انرسل الحين (عشان الشاشة تقول «وصلتنا التفاصيل») */
export async function sendPageChunkOnce(r: SavedRouter, name: string, reason: string): Promise<boolean> {
  const key = k(r.id, name);
  if (running.has(key)) return false;
  running.add(key);
  try {
    if (await AsyncStorage.getItem(key)) return false;
    const code = await withSession(r, async d => (d.getPageChunk ? d.getPageChunk(name) : null), false).catch(() => null);
    // رد قصير = خطأ أو صفحة مو موجودة — ما نرسل ونجرّب المرة الجاية
    if (!code || code.length < (name.startsWith('api-') ? 2 : 300)) return false;
    const text = [`صفحة: ${name}`, `السبب: ${reason}`, `driver: ${r.driverName ?? ''}`, `الحجم: ${code.length}`, '', code.slice(0, MAX)].join('\n');
    if (await sendSupportReport(`page-${name}`, text, r)) {
      await AsyncStorage.setItem(key, String(Date.now()));
      return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    running.delete(key);
  }
}

/**
 * صفحات هواوي فيها ميزات مدفونة (تقرير hidden_features ٢٨ نوفمبر) — نسحب كودها مرة لكل راوتر عشان نشوف
 * الطلبات بالضبط قبل ما نضيفها: التشخيص بضغطة · وضع الألعاب · الإحصائيات وحد الاستهلاك · تسريع التطبيقات ·
 * حماية الأطفال · إدارة الأجهزة · الواي فاي المتقدم · بنق الدوري · تثبيت البرج.
 * + معلومات الخلية (٣٠ نوفمبر): ترتيب خانات device/seccellinfo (وين SINR الثانوي) من صفحة الراوتر نفسها. قراءة ملفات JS بس.
 */
export const HUAWEI_HARVEST = ['onekey', 'higame', 'statistic', 'appacceleration', 'childrenprotect', 'devicemanagement', 'wifiadvanced', 'pingpolling', 'celllock', 'cellinformation', 'urlfilter', 'firewallswitch',
  // ١ يناير ٢٠٢٧ (H168-383): فتح منفذ · آي بي ثابت · التحديث التلقائي — وصلتنا وانضافت في ports.ts؛ نبقيها لموديلات ثانية يختلف كودها
  'virtualserver', 'dhcp', 'upgrade',
  // ٢ يناير ٢٠٢٧ (حسن: راوتر CPE 5 بشريحة زين ماسك أبراج stc): اختيار الشبكة يدوي/تلقائي ومفتاح التجوال — نحتاج أمرها الصحيح قبل ما نضيفها
  'mobilesearch', 'mobileconnection'];
/** هواوي واي فاي BE3: صفحة القناة (wlanadvance) + ردود قراءة الراديو — عشان نضيف تغيير القناة بأمر صفحته */
export const HWWIFI_HARVEST = ['wlanadvance', 'common', 'api-wlanradio', 'api-aichanoptinfo'];
/** STC Aurora: صفحات ما وصلتنا (وضع الشبكة · DNS · جدار الحماية…) — عشان نضيفها بأوامر صفحته بدون تخمين */
export const AURORA_PAGES = ['api-features', 'api-netset', 'set_network', 'set_dhcp', 'firewall_dmz', 'firewall_upnp', 'firewall_url', 'firewall_pf', 'set_parental', 'set_status', 'set_location', 'set_ping', 'set_diagnosis'];
export async function harvestPagesOnce(r: SavedRouter): Promise<void> {
  if (r.driverId === 'aurora') {
    for (const p of AURORA_PAGES) await sendPageChunkOnce(r, p, 'ميزات ناقصة').catch(() => false);
    return;
  }
  if (r.driverId === 'hwwifi') {
    for (const p of HWWIFI_HARVEST) await sendPageChunkOnce(r, p, 'قناة الواي فاي').catch(() => false);
    return;
  }
  if (!/^huawei/.test(r.driverId ?? '')) return;
  for (const p of HUAWEI_HARVEST) {
    await sendPageChunkOnce(r, p, 'ميزات مدفونة').catch(() => false);
  }
}
