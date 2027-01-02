/**
 * أسفل الرئيسية — مرتّب في ثلاث كتل بدل سبع بطاقات:
 *  ١) أربع مربعات: وضع الفني · مو مدعوم؟ · ادعُ ربعك · حلول المشاكل
 *  ٢) الإعدادات: المظهر · اللغة · نسخة التطبيق (كلها في بطاقة وحدة)
 *  ٣) تواصل مع المطوّر: العنوان وتحته صف الأيقونات (آخر شي)
 */
import { ReactNode, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Alert, Platform, StyleSheet } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import Svg, { Circle, Path } from 'react-native-svg';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { D, DeckCard } from './deck';
import { router, Href } from 'expo-router';
import { Icon, IconName } from './Icon';
import { P } from './Pro';
import { setTextSize, TEXT_SIZE } from './textSize';
import { TEXT_SIZES } from '../utils/textScaleCore';
import { THEME_PREF, ThemePref, setThemePref, tBg, isDark } from './theme';
import { desktop } from '../desktop/bridge';
import { invite } from './InviteCard';
import { sheet, LANG, Lang, setLang, EN_MODE } from '../i18n';
import { diagText, sendSupportReport, reportError } from '../services/errors';
import { sendAfterLoginPages } from '../services/authDump';
import { isUnlocked, setUnlocked } from '../assistant/store';

// ═══ ١) المربعات ═══
function PeopleIcon({ c = '#ffffff' }: { c?: string }) {
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
      <Circle cx={9} cy={8} r={3.4} fill={c} />
      <Path d="M2.6 19.5c.6-3.4 3.2-5.4 6.4-5.4s5.8 2 6.4 5.4" fill={c} />
      <Circle cx={17.2} cy={9} r={2.6} fill={c} opacity={0.7} />
      <Path d="M15.6 14.4c2.8-.3 5.2 1.4 5.8 4.6" stroke={c} strokeOpacity={0.7} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function Tile({ title, sub, color, icon, onPress }: { title: string; sub: string; color: string; icon: (c: string) => ReactNode; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && s.pressed]}>
      <DeckCard line={isDark ? color + '66' : D.line} style={s.tile}>
        <View style={[s.tileIcon, { backgroundColor: color + (isDark ? '2b' : '1c') }]}>{icon(color)}</View>
        <Text style={s.tileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
        <Text style={s.tileSub} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{sub}</Text>
      </DeckCard>
    </Pressable>
  );
}

// ═══ ٢) التواصل ═══
const PHONE = '0562294460';
const PHONE_INTL = '966562294460';
const EMAIL = 'ko.1416@hotmail.com';
export const WAYS: { id: string; label: string; icon: IconName; color: string; line?: string; url: string }[] = [
  { id: 'wa', label: 'واتساب', icon: 'sms', color: '#25a35a', url: `https://wa.me/${PHONE_INTL}` },
  { id: 'tg', label: 'تليجرام', icon: 'send', color: '#2a9fd8', url: 'https://t.me/hasa_n20' },
  { id: 'call', label: 'اتصال', icon: 'call', color: '#2f6bff', url: `tel:${PHONE}` },
  { id: 'mail', label: 'إيميل', icon: 'mail', color: '#e07a3a', url: `mailto:${EMAIL}?subject=${encodeURIComponent('Bandly')}` },
  // أسود تيك توك يضيع على كحلي الداكن ← حد خفيف حول الدائرة
  { id: 'tiktok', label: 'تيك توك', icon: 'tiktok', color: '#0b0b0f', line: isDark ? '#ffffff55' : undefined, url: 'https://www.tiktok.com/@hasano0o' },
];
export const openWay = (url: string) =>
  Linking.openURL(url).catch(() => Alert.alert('ما قدرنا نفتحه', `تواصل معنا على ${PHONE} أو ${EMAIL}`));

// ═══ ٣) الإعدادات ═══
function Row({ icon, tint, label, value, children, onLabelPress }: {
  icon: IconName; tint: string; label: string; value: string; children: ReactNode; onLabelPress?: () => void;
}) {
  return (
    <View style={s.row}>
      <View style={[s.rowIcon, { backgroundColor: tBg(tint + '22') }]}><Icon name={icon} size={17} color={tint} stroke={2.2} /></View>
      <Pressable style={s.rowTxt} onPress={onLabelPress} disabled={!onLabelPress} accessible={!!onLabelPress}>
        <Text style={s.rowLabel}>{label}</Text>
        <Text style={s.rowValue} numberOfLines={1}>{value}</Text>
      </Pressable>
      {children}
    </View>
  );
}

/** أزرار مجمّعة (segmented) */
function Seg<T extends string>({ items, value, onPick }: {
  items: { id: T; icon?: IconName; text?: string; a11y: string }[]; value: T; onPick: (v: T) => void;
}) {
  return (
    <View style={s.seg}>
      {items.map(it => {
        const on = it.id === value;
        return (
          <Pressable key={it.id} onPress={() => !on && onPick(it.id)} accessibilityLabel={it.a11y} hitSlop={3}
            style={({ pressed }) => [s.segBtn, on && s.segOn, pressed && { opacity: 0.7 }]}>
            {it.icon
              ? <Icon name={it.icon} size={16} color={on ? SEG_ON : D.sub} stroke={2.2} />
              : <Text style={[s.segTxt, on && { color: SEG_ON }]}>{it.text}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

/** مقاسات حرف A في اختيار حجم الخط (رسمة ← ما تتأثر بالحجم نفسه) */
const AA = [10, 13, 16.5, 20];
const SEG_ON = isDark ? '#1d3fc4' : '#ffffff';
const THEMES: { id: ThemePref; icon: IconName; a11y: string }[] = [
  { id: 'light', icon: 'sun', a11y: 'فاتح' },
  { id: 'dark', icon: 'moon', a11y: 'داكن' },
  { id: 'system', icon: 'phone', a11y: 'حسب الجوال' },
];
const LANGS: { id: Lang; text: string; a11y: string }[] = [
  { id: 'ar', text: 'ع', a11y: 'عربي' },
  { id: 'en', text: 'EN', a11y: 'English' },
];

const when = (d: Date | null) => {
  if (!d) return '—';
  return d.toLocaleString(EN_MODE ? 'en-GB' : 'ar-SA', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' });
};

/** زر التشخيص: يرسل آخر ما صار بين التطبيق والراوتر للمطوّر (بدون كلمات سر ولا بيانات شخصية) */
export function DiagRow() {
  const [st, setSt] = useState<'' | 'busy' | 'ok' | 'fail'>('');
  const [note, setNote] = useState('');
  const send = async () => {
    setSt('busy');
    setNote('');
    const ok = await sendSupportReport('diag', diagText('تشخيص يدوي من المستخدم'));
    // راوتر يحتاج صفحات بعد الدخول (FiberHome الجديد) ← نسحبها ونرسلها مع التشخيص
    if (ok) {
      try { const n = await sendAfterLoginPages(m => setNote(m)); setNote(n ?? ''); } catch { setNote(''); }
    }
    setSt(ok ? 'ok' : 'fail');
  };
  return (
    <Row icon="report" tint="#8b5cf6" label="أرسل تشخيص للمطوّر"
      value={st === 'busy' && note ? note : st === 'ok' ? `✓ وصل للمطوّر${note ? ` · ${note}` : ''}` : st === 'fail' ? 'ما وصل — تأكد من النت' : 'عندك مشكلة؟ أرسلها بضغطة'}>
      <Pressable style={[s.mini, st === 'busy' && { opacity: 0.5 }]} onPress={send} disabled={st === 'busy' || st === 'ok'}>
        {st === 'busy' ? <ActivityIndicator size="small" color={P.blue} /> : <Text style={s.miniTxt}>{st === 'ok' ? '✓' : 'أرسل'}</Text>}
      </Pressable>
    </Row>
  );
}

/** ليش فشل التحقق؟ expo-updates يخفي السبب («Failed to check for update») ← نسأل سيرفرنا مباشرة: يرد وبكم ث، أو ما يوصل (٢٨ ديسمبر) */
async function otaProbe(): Promise<{ ok: boolean; text: string }> {
  const ctrl = new AbortController(), t0 = Date.now();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch('https://has-host.com/ota/manifest', {
      signal: ctrl.signal,
      headers: { 'expo-platform': Platform.OS, 'expo-runtime-version': String(Updates.runtimeVersion ?? ''), 'expo-protocol-version': '1' },
    });
    return { ok: r.ok, text: `probe ${r.status} ${Date.now() - t0}ms` };
  } catch (e: any) {
    return { ok: false, text: `probe fail ${Date.now() - t0}ms (${String(e?.message ?? e).slice(0, 60)})` };
  } finally { clearTimeout(t); }
}

export function VersionRow() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [ready, setReady] = useState(false);
  // ٥ ضغطات على «نسخة التطبيق» خلال ٤ ثواني ← يخفي/يظهر «الأوامر السريعة» في صفحة الراوتر (على نفس الجهاز)
  const taps = useRef<number[]>([]);
  const secretTap = async () => {
    const now = Date.now();
    taps.current = [...taps.current.filter(t => now - t < 4000), now];
    if (taps.current.length < 5) return;
    taps.current = [];
    const on = !(await isUnlocked());
    await setUnlocked(on);
    Alert.alert(on ? 'المساعد ظهر' : 'المساعد اختفى', on ? 'تلقاها في «كل المزايا».' : 'رجع مخفي. اضغط ٥ مرات مرة ثانية لو تبيه.', [
      { text: 'مختبر الحركات', onPress: () => router.push('/moments' as any) },
      { text: 'تمام' },
    ]);
  };

  if (desktop) {
    return (
      <Row icon="refresh" tint="#12a07a" label="نسخة التطبيق" value={`Windows ${desktop.version ?? ''}`}>
        {desktop.checkUpdate && (
          <Pressable style={s.mini} onPress={() => desktop?.checkUpdate?.()}><Text style={s.miniTxt}>تحقق</Text></Pressable>
        )}
      </Row>
    );
  }
  if (!Updates.isEnabled) return null;

  const version = Updates.isEmbeddedLaunch ? 'النسخة الأصلية' : `تحديث ${Constants.expoConfig?.version ?? ''} (${when(Updates.createdAt)})`;
  const check = async () => {
    setBusy(true); setMsg('');
    try {
      // أول طلب يفشل كثير (الواي فاي توه صاحي أو السيرفر مشغول بالنشر) ← نعيد مرتين قبل ما نقول «ما قدرنا» (٢٨ ديسمبر)
      const again = async <T,>(f: () => Promise<T>): Promise<T> => {
        for (let i = 0; ; i++) {
          try { return await f(); } catch (e) {
            if (i >= 2) throw e;
            setMsg('الاتصال ضعيف، نعيد المحاولة...');
            await new Promise(ok => setTimeout(ok, i ? 8000 : 3000));
          }
        }
      };
      const r = await again(() => Updates.checkForUpdateAsync());
      if (!r.isAvailable) setMsg('✓ عندك آخر نسخة');
      else {
        setMsg('نحمّل التحديث...');
        await again(() => Updates.fetchUpdateAsync());
        setReady(true); setMsg('✓ التحديث جاهز');
      }
    } catch (e: any) {
      // ١١ ديسمبر (حسن + عضو): «Call to function 'ExpoUpdates…' has been rejected» والسبب الحقيقي في آخر الرسالة
      // (Caused by: …) — كان ينقص عند ٨٠ حرف. الحين: السبب بس على الشاشة + الرسالة كاملة تنحفظ وتنرسل للمطوّر.
      const full = String(e?.message ?? e).replace(/\s+/g, ' ').trim();
      const cause = full.match(/Caused by:?\s*(.+)$/i)?.[1] ?? full.replace(/^Call to function '[^']+' has been rejected\.?\s*/i, '');
      const probe = await otaProbe();
      const vague = /Failed to (check for|download new) update|undefined reason/i.test(full);
      setMsg(!vague ? `ما قدرنا نتحقق: ${(cause || full).slice(0, 140)}`
        : probe.ok ? 'ما اكتمل التحديث، جرّب مرة ثانية' : 'ما وصلنا لسيرفر التحديثات، جرّب بعد دقيقة');
      reportError('ota-check', `${probe.text} · ${full} · قناة ${Updates.channel ?? '؟'} · runtime ${Updates.runtimeVersion ?? '؟'} · ${Updates.isEmbeddedLaunch ? 'الأصلية' : 'تحديث ' + (Updates.updateId ?? '').slice(0, 8)}`).catch(() => {});
    } finally { setBusy(false); }
  };

  return (
    <>
      <Row icon="refresh" tint="#12a07a" label="نسخة التطبيق" value={msg || version} onLabelPress={secretTap}>
        {ready ? (
          <Pressable style={[s.mini, s.miniOn]} onPress={() => Updates.reloadAsync().catch(() => {})}>
            <Text style={[s.miniTxt, { color: '#fff' }]}>أعد التشغيل</Text>
          </Pressable>
        ) : (
          <Pressable style={[s.mini, busy && { opacity: 0.5 }]} onPress={check} disabled={busy}>
            {busy ? <ActivityIndicator size="small" color={P.blue} /> : <Text style={s.miniTxt}>تحقق</Text>}
          </Pressable>
        )}
      </Row>
      {Updates.isEmergencyLaunch && (
        <Text style={s.warn}>⚠️ آخر تحديث ما اشتغل، فرجعنا للنسخة الأصلية. اضغط «تحقق من التحديث»، ولو تكرر بلّغ المطوّر.</Text>
      )}
    </>
  );
}

export const APPSTORE_REVIEW = 'https://apps.apple.com/app/id6819877993?action=write-review';
/** Google Play (٤ ديسمبر — نفس حزمة ومفتاح الـ APK، فاللي مثبّت APK يحدّث من المتجر فوقها) */
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.hasan.bandly';
export const REVIEW_URL = Platform.OS === 'android' ? PLAY_URL : APPSTORE_REVIEW;

export function HomeFooter({ onExplore }: { onExplore: () => void }) {
  const themeLabel = THEMES.find(t => t.id === THEME_PREF)?.a11y ?? '';
  const back = <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="chevron" size={18} color={D.text} stroke={2.6} /></View>;
  return (
    <View style={{ gap: 12, marginTop: 2 }}>
      <View style={s.head}>
        <Svg width={20} height={20} viewBox="0 0 24 24"><Path d="M13.5 2L4.5 13.5h6L9.5 22l10-12.5h-6.5z" fill="#fdb528" stroke="#fdb528" strokeWidth={1.5} strokeLinejoin="round" /></Svg>
        <Text style={s.headTxt}>أدوات سريعة</Text>
      </View>
      {/* الجوال نفسه بدون راوتر (حسن ٢ يناير ٢٠٢٧) — الويندوز ما فيه شريحة */}
      {!desktop && (
        <Pressable onPress={() => router.push('/simcheck' as Href)} accessibilityRole="button" style={({ pressed }) => pressed && s.pressed}>
          <DeckCard line={D.lineV} style={s.rate}>
            <View style={[s.rowIcon, { backgroundColor: isDark ? '#0a5444' : '#c6f2dd' }]}><Icon name="phone" size={22} color={isDark ? '#4af0a8' : '#0a9058'} stroke={2.2} /></View>
            <View style={s.rowTxt}>
              <Text style={s.rowLabel}>فحص شريحتي</Text>
              <Text style={s.rowValue} numberOfLines={1}>شبكتك واللعب والمقاطع، بدون راوتر</Text>
            </View>
            {back}
          </DeckCard>
        </Pressable>
      )}
      <View style={s.tiles}>
        <Tile title="وضع الفني" sub="تحليل وتفاصيل" color={isDark ? '#22c8ff' : '#0b95e0'} icon={c => <Icon name="aim" size={24} color={c} stroke={2.4} />}
          onPress={() => (desktop?.openTech ? desktop.openTech() : router.push('/tech' as Href))} />
        <Tile title="مو مدعوم؟" sub="اطلب إضافة راوتر" color={isDark ? '#ffa040' : '#e8620a'} icon={c => <Icon name="compass" size={24} color={c} stroke={2.4} />} onPress={onExplore} />
        <Tile title="ادعُ صديقك" sub="شارك الرابط" color={isDark ? '#c165ff' : '#9333ea'} icon={c => <PeopleIcon c={c} />} onPress={invite} />
        <Tile title="حلول المشاكل" sub="وقروب الدعم" color={isDark ? '#ff5c8a' : '#e11d55'} icon={c => <Icon name="settings" size={24} color={c} stroke={2.4} />} onPress={() => openWay('https://t.me/BandlyHelp')} />
      </View>

      {/* تقييم في App Store / Google Play (الويندوز ما له متجر) */}
      {(Platform.OS === 'ios' || (Platform.OS === 'android' && !desktop)) && (
        <Pressable onPress={() => openWay(REVIEW_URL)} accessibilityRole="button" style={({ pressed }) => pressed && s.pressed}>
          <DeckCard line={D.lineV} style={s.rate}>
            <LinearGradient colors={isDark ? ['#2a1a5e', '#111b42'] : ['#ddd3fd', '#f3effe']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <View style={[s.rowIcon, { backgroundColor: isDark ? '#5a3a12' : '#ffe9bd' }]}>
              <Svg width={22} height={22} viewBox="0 0 24 24"><Path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" fill="#f7a81b" stroke="#f7a81b" strokeWidth={1.4} strokeLinejoin="round" /></Svg>
            </View>
            <View style={s.rowTxt}>
              <Text style={s.rowLabel}>قيّم Bandly</Text>
              <Text style={s.rowValue} numberOfLines={1}>{Platform.OS === 'android' ? 'شاركنا رأيك في Google Play' : 'شاركنا رأيك في App Store'}</Text>
            </View>
            {back}
          </DeckCard>
        </Pressable>
      )}

      {/* المظهر واللغة والتحديث ظاهرة في الرئيسية (طلب حسن ٢٩ نوفمبر) — وباقي الخيارات في شاشة الإعدادات */}
      <DeckCard style={s.card}>
        <Row icon="sun" tint="#f59e0b" label="المظهر" value={themeLabel}>
          <Seg items={THEMES} value={THEME_PREF} onPick={t => { setThemePref(t); }} />
        </Row>
        <View style={s.sep} />
        <Row icon="globe" tint="#2f6bff" label="اللغة" value={LANG === 'en' ? 'English' : 'العربية'}>
          <Seg items={LANGS} value={LANG} onPick={l => { setLang(l); }} />
        </Row>
        <View style={s.sep} />
        {/* طلب حسن ٢٨ ديسمبر: تكبير وتصغير الخط — نفس الحرف بأربع أحجام */}
        <Row icon="text" tint="#0d9488" label="حجم الخط" value={TEXT_SIZES.find(t => t.id === TEXT_SIZE)!.name}>
          <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel="حجم الخط">
            {TEXT_SIZES.map((t, i) => {
              const on = t.id === TEXT_SIZE;
              return (
                <Pressable key={t.id} onPress={() => { if (!on) setTextSize(t.id); }} hitSlop={3} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.name}
                  style={({ pressed }) => [s.segBtn, on && s.segOn, pressed && { opacity: 0.7 }]}>
                  <Svg width={AA[i]} height={AA[i]} viewBox="0 0 24 24"><Path d="M4 20L12 3l8 17M7 14.500h10" stroke={on ? SEG_ON : D.sub} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
                </Pressable>
              );
            })}
          </View>
        </Row>
        <View style={s.sep} />
        <DiagRow />
        {(desktop || Updates.isEnabled) && <View style={s.sep} />}
        <VersionRow />
      </DeckCard>

      {/* تواصل مع المطوّر — تحت بطاقة المظهر واللغة (ملاحظة الأعضاء ٥ ديسمبر) */}
      <DeckCard style={s.contact}>
        <View style={s.contactHead}>
          <View style={[s.rowIcon, { backgroundColor: isDark ? '#3a1f63' : '#f3e4fd' }]}>
            <Svg width={20} height={20} viewBox="0 0 24 24"><Path d="M4 14v-2a8 8 0 0 1 16 0v2M4 13h3v6H5a1 1 0 0 1-1-1zM20 13h-3v6h2a1 1 0 0 0 1-1zM19 19c0 2-2 2.5-5 2.5" stroke={isDark ? '#c58bff' : '#9333ea'} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
          </View>
          <View style={s.rowTxt}>
            <Text style={s.rowLabel} numberOfLines={1} adjustsFontSizeToFit>تواصل مع المطوّر</Text>
            <Text style={s.rowValue}>اقتراح أو مشكلة؟</Text>
          </View>
        </View>
        <View style={s.ways}>
          {WAYS.map(w => (
            <Pressable key={w.id} onPress={() => openWay(w.url)} accessibilityRole="button" accessibilityLabel={w.label} hitSlop={5}
              style={({ pressed }) => [s.way, { backgroundColor: w.color }, !!w.line && { borderWidth: 1, borderColor: w.line }, pressed && s.pressed]}>
              <Icon name={w.icon} size={17} color="#fff" stroke={2.2} />
            </Pressable>
          ))}
        </View>
      </DeckCard>
    </View>
  );
}

const s = sheet({
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  headTxt: { color: D.text, fontSize: 15.5, lineHeight: 23, fontWeight: '800' },
  tiles: { flexDirection: 'row-reverse', gap: 8 },
  tile: { alignItems: 'center', gap: 2, paddingVertical: 11, paddingHorizontal: 3 },
  tileIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginBottom: 3 },
  tileTitle: { color: D.text, fontSize: 12, lineHeight: 18, fontWeight: '800' },
  tileSub: { color: D.sub, fontSize: 10, lineHeight: 15, fontWeight: '500' },
  rate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, paddingHorizontal: 13, paddingVertical: 10 },

  card: { paddingHorizontal: 13, paddingVertical: 4, gap: 0 },
  // خمس أيقونات ما توسع جنب العنوان على ٣٤٠ ← صف تحته
  contact: { gap: 12, paddingHorizontal: 13, paddingVertical: 12 },
  contactHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  ways: { flexDirection: 'row-reverse', justifyContent: 'space-around' },
  way: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },

  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTxt: { flex: 1, minWidth: 0 },
  rowLabel: { color: D.text, fontSize: 13.5, fontWeight: '800', textAlign: 'right' },
  rowValue: { color: D.sub, fontSize: 11, fontWeight: '600', textAlign: 'right', marginTop: 1 },
  sep: { height: 1, backgroundColor: D.div, opacity: 0.45 },

  seg: { flexDirection: 'row-reverse', backgroundColor: isDark ? '#1b2450' : '#e3eaf8', borderRadius: 99, padding: 3, gap: 2 },
  segBtn: { minWidth: 36, height: 30, paddingHorizontal: 8, borderRadius: 99, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: isDark ? '#cdd8ff' : '#2f74f0' },
  segTxt: { color: P.sub, fontSize: 13, fontWeight: '800' },

  mini: { borderWidth: 1.2, borderColor: P.blue, borderRadius: 11, paddingVertical: 6, paddingHorizontal: 12, minWidth: 70, alignItems: 'center' },
  miniOn: { backgroundColor: P.blue },
  miniTxt: { color: P.blue, fontSize: 12, fontWeight: '800' },
  warn: { color: P.red, fontSize: 11.5, textAlign: 'right', lineHeight: 17, paddingBottom: 8 },
});
