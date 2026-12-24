/**
 * «سجّل صفحة راوترك» — صفحة الراوتر الأصلية داخل Bandly، والتطبيق يسجّل طلباتها وردودها (١٢ ديسمبر — بناء 1.1.5).
 * المنطق والحذف في src/utils/pageRecorderCore.ts. الإرسال بنفس طريق «مو مدعوم؟» (sendRouterFiles ← /live-api/app/dump).
 * النسخ القديمة (بدون react-native-webview): المكتبة ما تنطلب أبداً ← رسالة «تحتاج آخر نسخة».
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, Platform, TurboModuleRegistry } from 'react-native';
import { Href, router, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, TextInput, Pressable, ScrollView } from '../src/i18n/rn';
import { sheet } from '../src/i18n';
import { Icon } from '../src/ui/Icon';
import { C, R, S, tBg, tFg } from '../src/ui/theme';
import { cleanHostInput, isLanHost } from '../src/utils/host';
import { sendRouterFiles } from '../src/services/routerDump';
import { guessModel, scanRouters } from '../src/services/routerScan';
import { INJECT_JS, RecEntry, addRec, buildRecFiles, isAtsBlocked, parseRecMessage } from '../src/utils/pageRecorderCore';

/** المكتبة موجودة في هالبناء؟ (الاستيراد نفسه يطيّح النسخ القديمة — getEnforcing) */
export function webviewAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  try { return TurboModuleRegistry.get('RNCWebViewModule') != null; } catch { return false; }
}

let WebViewCmp: any = null;
function loadWebView(): any {
  if (WebViewCmp) return WebViewCmp;
  try { WebViewCmp = require('react-native-webview').WebView; } catch { WebViewCmp = null; }
  return WebViewCmp;
}

const STORE = Platform.OS === 'ios' ? 'itms-apps://apps.apple.com/app/id6819877993' : 'market://details?id=com.hasan.bandly';

export default function RecordScreen() {
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ host?: string; model?: string }>();
  const given = typeof p.host === 'string' && isLanHost(p.host) ? p.host : '';
  const [host, setHostState] = useState(given);
  const [model, setModelState] = useState(typeof p.model === 'string' ? p.model.slice(0, 60) : '');
  // العنوان والموديل يتعبّون لحالهم (١٢ ديسمبر) — إلا لو كتبهم العضو بنفسه
  const hostTouched = useRef(!!given);
  const modelTouched = useRef(!!model);
  const setHost = (t: string) => { hostTouched.current = true; setHostState(t); };
  const setModel = (t: string) => { modelTouched.current = true; setModelState(t); };
  const [find, setFind] = useState<'search' | 'found' | 'none'>('search');
  const [hits, setHits] = useState<string[]>([]);
  const [scanTry, setScanTry] = useState(0);
  const findRef = useRef(find);
  findRef.current = find;
  const [started, setStarted] = useState(false);
  const [count, setCount] = useState(0);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { ok: boolean; sent: number }>(null);
  const [loadErr, setLoadErr] = useState('');
  /** الآيفون منع الصفحة (الراوتر يحوّل لاسمه بـ http، مثل my.5g.device) — known: اسم الموديل لو عندنا درايفر له */
  const [blocked, setBlocked] = useState<null | { known: string | null; checking: boolean }>(null);
  const list = useRef<RecEntry[]>([]);
  const seen = useRef(new Map<string, number>());
  const size = useRef({ n: 0 });
  const pw = useRef<string[]>([]);
  const web = useRef<any>(null);
  const avail = useMemo(webviewAvailable, []);
  const WV = avail && started ? loadWebView() : null;
  // my.5g.device وأمثاله ← عنوانه الرقمي (الآيفون يمنع http على الاسم)
  const clean = cleanHostInput(host);
  const url = clean !== host.replace(/^https?:\/\//, '').split('/')[0] ? `http://${clean}` : /^https?:\/\//.test(host) ? host : `http://${host}`;

  // يدوّر على الراوتر أول ما تنفتح الشاشة (والعنوان اللي جاي من «مو مدعوم؟» يتجرّب أول)
  useEffect(() => {
    let alive = true;
    setFind('search');
    (async () => {
      const list = await scanRouters(given || undefined).catch(() => [] as string[]);
      if (!alive) return;
      setHits(list);
      if (!list.length) { setFind('none'); return; }
      setFind('found');
      const h = hostTouched.current && host ? host : list[0];
      if (!hostTouched.current) setHostState(list[0]);
      if (!modelTouched.current) {
        const m = await guessModel(h);
        if (alive && m && !modelTouched.current) setModelState(m.slice(0, 60));
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanTry]);
  // ما لقينا ← يرجع من إعدادات الواي فاي متصل بالراوتر ← ندوّر من جديد
  useEffect(() => {
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active' && findRef.current === 'none' && !hostTouched.current) setScanTry(n => n + 1);
    });
    return () => sub.remove();
  }, []);
  const pickHit = (h: string) => {
    hostTouched.current = true; setHostState(h);
    if (!modelTouched.current) guessModel(h).then(m => { if (m && !modelTouched.current) setModelState(m.slice(0, 60)); });
  };

  const onBlocked = () => {
    setLoadErr('');
    setBlocked({ known: null, checking: true });
    guessModel(clean).catch(() => null).then(known => setBlocked({ known, checking: false }));
  };

  const onMessage = (ev: any) => {
    const m = parseRecMessage(String(ev?.nativeEvent?.data ?? ''));
    if (!m) return;
    for (const x of m.pw) if (!pw.current.includes(x)) pw.current.push(x);
    if (!addRec(list.current, seen.current, m.e, size.current)) setFull(true);
    setCount(list.current.length);
  };

  const send = async () => {
    if (busy || !list.current.length) return;
    setBusy(true);
    try {
      const files = buildRecFiles(list.current, seen.current, pw.current, { host, model: model.trim() || '?', app: String(Constants.expoConfig?.version ?? '') });
      const r = await sendRouterFiles(files, { model: `${model.trim() || 'راوتر'} (تسجيل الصفحة)`, host, skipped: [] });
      setDone({ ok: r.ok, sent: r.sent });
      if (r.ok) { pw.current = []; list.current = []; seen.current.clear(); }
    } catch {
      setDone({ ok: false, sent: 0 });
    } finally { setBusy(false); }
  };

  if (!avail) {
    return (
      <View style={[s.page, s.center, { flex: 1, backgroundColor: C.bg }]}>
        <View style={s.heroIcon}><Icon name="down" size={30} color={tFg('#ea580c')} /></View>
        <Text style={s.title}>تحتاج آخر نسخة من Bandly</Text>
        <Text style={s.sub}>تسجيل صفحة الراوتر يشتغل بس في النسخة الجديدة من المتجر. حدّث التطبيق وارجع لهالشاشة.</Text>
        {Platform.OS !== 'web' && (
          <Pressable style={s.btn} onPress={() => Linking.openURL(STORE).catch(() => {})} accessibilityRole="button">
            <Icon name="down" size={17} color={C.onAccent} /><Text style={s.btnTxt}>حدّث من المتجر</Text>
          </Pressable>
        )}
        <Pressable onPress={() => router.back()} style={s.link}><Text style={s.linkTxt}>رجوع</Text></Pressable>
      </View>
    );
  }

  if (done) {
    return (
      <View style={[s.page, s.center, { flex: 1, backgroundColor: C.bg }]}>
        <View style={s.doneIcon}><Icon name={done.ok ? 'check' : 'bell'} size={34} color={tFg(done.ok ? '#12b76a' : '#e5484d')} stroke={3} /></View>
        <Text style={s.title}>{done.ok ? 'وصل التسجيل ✓' : 'ما وصل التسجيل'}</Text>
        <Text style={s.sub}>{done.ok
          ? 'وصلت صفحات راوترك للمبرمج. نضيف جهازك ونعلن في القروب أول ما يجهز، ويوصلك تحديث بدون ما تسوي شي 🌹'
          : 'تأكد إن النت شغّال (اطلع من واي فاي الراوتر لو ما فيه نت) وجرّب مرة ثانية.'}</Text>
        {!done.ok && (
          <Pressable style={s.btn} onPress={() => { setDone(null); send(); }} accessibilityRole="button">
            <Icon name="send" size={17} color={C.onAccent} /><Text style={s.btnTxt}>أعد الإرسال</Text>
          </Pressable>
        )}
        <Pressable onPress={() => router.back()} style={s.link}><Text style={s.linkTxt}>رجوع</Text></Pressable>
      </View>
    );
  }

  if (!started || !WV) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.page, { paddingBottom: 24 }]} keyboardShouldPersistTaps="handled">
        <View style={s.hero}>
          <View style={s.heroIcon}><Icon name="globe" size={30} color={tFg('#ea580c')} /></View>
          <Text style={s.title}>سجّل صفحة راوترك</Text>
          <Text style={s.sub}>نفتح لك صفحة راوترك هنا. ادخل بكلمتك وتنقّل في صفحاتها، والتطبيق يسجّل كيف تشتغل الصفحة عشان نضيف جهازك بدقة.</Text>
        </View>
        <View style={s.card}>
          <Text style={s.lbl}>عنوان صفحة الراوتر</Text>
          <TextInput style={[s.input, { textAlign: 'left' }]} value={host} onChangeText={t => setHost(t.trim())} placeholder="192.168.x.1" placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={60} />
          {find === 'search' && (
            <View style={s.row}><ActivityIndicator size="small" color={tFg('#ea580c')} /><Text style={s.rowSub}>ندوّر على راوترك…</Text></View>
          )}
          {find === 'found' && (
            <Text style={[s.rowSub, { color: tFg('#12b76a') }]}>{hits.length > 1 ? 'لقينا أكثر من جهاز — اختر الراوتر اللي تبي تسجّله:' : 'لقينا راوترك وعبّينا العنوان ✓'}</Text>
          )}
          {find === 'found' && hits.length > 1 && (
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {hits.slice(0, 4).map(h => (
                <Pressable key={h} onPress={() => pickHit(h)} style={[s.chip, h === host && s.chipOn]} accessibilityRole="button">
                  <Text style={[s.chipTxt, h === host && { color: C.onAccent }]}>{h}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {find === 'none' && (
            <>
              <Text style={[s.rowSub, { color: tFg('#b45309') }]}>ما لقينا راوتر. تأكد إن جوالك متصل بواي فاي الراوتر، أو اكتب العنوان من الملصق تحته.</Text>
              <Pressable onPress={() => setScanTry(n => n + 1)} style={s.link} accessibilityRole="button"><Text style={s.linkTxt}>دوّر مرة ثانية</Text></Pressable>
            </>
          )}
          <Text style={s.lbl}>نوع الراوتر أو الموديل</Text>
          <TextInput style={s.input} value={model} onChangeText={setModel} placeholder="مثال: سلام HomeFi Max" placeholderTextColor={C.muted} maxLength={60} />
        </View>
        <View style={s.card}>
          <Text style={s.lbl}>وش تسوي بعد ما تنفتح الصفحة؟</Text>
          <Text style={s.rowSub}>١. سجّل دخولك بكلمة صفحة الراوتر.</Text>
          <Text style={s.rowSub}>٢. افتح صفحة الإشارة أو معلومات الجهاز، وصفحة الترددات والأبراج لو موجودة.</Text>
          <Text style={s.rowSub}>٣. اضغط «أرسل للمبرمج» تحت.</Text>
          <Text style={[s.rowSub, { color: tFg('#b45309') }]}>لا تضغط حفظ أو تطبيق أو إعادة تشغيل داخل الصفحة — التنقّل بس يكفي.</Text>
          <Text style={s.rowSub}>كلمتك تنحذف قبل الإرسال، ومعها أي رمز جلسة أو IMEI أو اسم الواي فاي.</Text>
        </View>
      </ScrollView>
      <View style={[s.bar, { paddingBottom: insets.bottom + 10 }]}>
        <Pressable style={[s.btn, !isLanHost(host.replace(/^https?:\/\//, '').split('/')[0]) && { opacity: 0.45 }]}
          disabled={!isLanHost(host.replace(/^https?:\/\//, '').split('/')[0])}
          onPress={() => { setLoadErr(''); setStarted(true); }} accessibilityRole="button">
          <Icon name="globe" size={17} color={C.onAccent} /><Text style={s.btnTxt}>افتح صفحة الراوتر</Text>
        </Pressable>
      </View>
      </View>
    );
  }

  if (blocked) {
    return (
      <View style={[s.page, s.center, { flex: 1, backgroundColor: C.bg }]}>
        <View style={s.heroIcon}><Icon name={blocked.known ? 'check' : 'globe'} size={30} color={tFg('#ea580c')} /></View>
        {blocked.checking ? (
          <><ActivityIndicator color={tFg('#ea580c')} /><Text style={s.sub}>نتعرّف على راوترك…</Text></>
        ) : blocked.known ? (
          <>
            <Text style={s.title}>راوترك معروف عندنا ✓</Text>
            <Text style={s.model}>{blocked.known}</Text>
            <Text style={s.sub}>ما يحتاج تسجّل صفحته. أضفه على طول واكتب كلمة صفحة الراوتر (Login Password) من الملصق، مو كلمة الواي فاي.</Text>
            <Pressable style={s.btn} onPress={() => router.replace({ pathname: '/add-router', params: { host: clean } } as Href)} accessibilityRole="button">
              <Icon name="plus" size={17} color={C.onAccent} /><Text style={s.btnTxt}>أضف راوترك</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={s.title}>الآيفون منع صفحة راوترك</Text>
            <Text style={s.sub}>صفحة راوترك تفتح باتصال غير مشفّر والآيفون يمنعه داخل التطبيق. ارجع وأرسل الطلب مع «أرفق فحص الراوتر»، أو سجّلها من جوال أندرويد.</Text>
          </>
        )}
        <Pressable onPress={() => { setBlocked(null); setStarted(false); }} style={s.link}><Text style={s.linkTxt}>رجوع</Text></Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <WV
        ref={web}
        source={{ uri: url }}
        style={{ flex: 1 }}
        originWhitelist={['*']}
        injectedJavaScriptBeforeContentLoaded={INJECT_JS}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
        injectedJavaScriptForMainFrameOnly={false}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled={false}
        incognito
        mixedContentMode="always"
        setSupportMultipleWindows={false}
        onError={(e: any) => isAtsBlocked(e?.nativeEvent) ? onBlocked() : setLoadErr(String(e?.nativeEvent?.description ?? 'ما انفتحت الصفحة'))}
        onHttpError={(e: any) => e?.nativeEvent?.statusCode >= 500 && setLoadErr(`الراوتر رد ${e.nativeEvent.statusCode}`)}
      />
      <View style={[s.bar, { paddingBottom: insets.bottom + 10 }]}>
        {!!loadErr && <Text style={[s.rowSub, { color: tFg('#e5484d') }]}>{loadErr} — تأكد إنك متصل بواي فاي الراوتر والعنوان صح.</Text>}
        {full && <Text style={[s.rowSub, { color: tFg('#b45309') }]}>التسجيل امتلأ — أرسله الحين.</Text>}
        <View style={s.row}>
          <Pressable style={[s.btn, { flex: 1 }, (!count || busy) && { opacity: 0.45 }]} disabled={!count || busy}
            onPress={() => Alert.alert('أرسل للمبرمج؟', 'لو ما فيه نت وأنت على واي فاي الراوتر، الإرسال يتأخر لين يرجع النت.', [
              { text: 'بعدين', style: 'cancel' }, { text: 'أرسل', onPress: send },
            ])} accessibilityRole="button">
            {busy ? <ActivityIndicator color={C.onAccent} /> : <Icon name="send" size={17} color={C.onAccent} />}
            <Text style={s.btnTxt}>{busy ? 'أرسل…' : `أرسل للمبرمج (${count})`}</Text>
          </Pressable>
          <Pressable style={s.iconBtn} onPress={() => web.current?.reload?.()} accessibilityRole="button" accessibilityLabel="تحديث الصفحة">
            <Icon name="refresh" size={19} color={C.text} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = sheet({
  page: { padding: S.lg, gap: S.md },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  hero: { alignItems: 'center', gap: 6, paddingVertical: 6 },
  heroIcon: { width: 64, height: 64, borderRadius: 22, backgroundColor: tBg('#ea580c1a'), alignItems: 'center', justifyContent: 'center' },
  doneIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: tBg('#12b76a1a'), alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 21, fontWeight: '900', textAlign: 'center' },
  model: { color: C.text, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  sub: { color: C.sub, fontSize: 13.5, textAlign: 'center', lineHeight: 21 },
  card: { backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: R.lg, padding: 14, gap: 8 },
  lbl: { color: C.text, fontWeight: '800', fontSize: 14, textAlign: 'right' },
  input: { backgroundColor: C.rowBg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, color: C.text, fontSize: 15, textAlign: 'right' },
  rowSub: { color: C.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  bar: { backgroundColor: C.card, borderTopWidth: 1, borderColor: C.cardBorder, paddingHorizontal: S.lg, paddingTop: 10, gap: 6 },
  btn: { alignSelf: 'stretch', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#ea580c', borderRadius: 16, paddingVertical: 14 },
  btnTxt: { color: C.onAccent, fontWeight: '900', fontSize: 15.5 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.rowBg },
  chipOn: { backgroundColor: '#ea580c' },
  chipTxt: { color: C.text, fontWeight: '800', fontSize: 13.5 },
  iconBtn: { width: 50, height: 50, borderRadius: 16, backgroundColor: C.rowBg, alignItems: 'center', justifyContent: 'center' },
  link: { alignItems: 'center', paddingVertical: 8 },
  linkTxt: { color: tFg('#2a9fd8'), fontWeight: '800', fontSize: 14 },
});
