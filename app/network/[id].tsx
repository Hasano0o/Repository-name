import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { ApnProfile, DnsConfig } from '../../src/drivers/types';
import { isDark } from '../../src/ui/theme';
import { Icon } from '../../src/ui/Icon';
import { Skeleton, ErrorCard } from '../../src/ui/States';
import { Chip, Chips, Field, Glow, Head, Hint, K, MainBtn, PG, SoftBtn, Tile, WarnBar, WavePage } from '../../src/ui/PageKit';
import { OrangeCloud, Warn } from '../../src/ui/SceneKit';
import { FONT } from '../../src/ui/fonts';
import { ltr } from '../../src/ui/deck';
import { TowerIcon } from '../../src/ui/ReadingsHero';

import { sheet } from '../../src/i18n';
const AUTH: { value: string; label: string }[] = [
  { value: '0', label: 'بدون' },
  { value: '1', label: 'PAP' },
  { value: '2', label: 'CHAP' },
  { value: '3', label: 'تلقائي' },
];

const PRESETS: { name: string; p: string; s: string; note: string }[] = [
  { name: 'Cloudflare', p: '1.1.1.1', s: '1.0.0.1', note: 'الأسرع عادةً' },
  { name: 'Google', p: '8.8.8.8', s: '8.8.4.4', note: 'الأكثر استقراراً' },
  { name: 'Quad9', p: '9.9.9.9', s: '149.112.112.112', note: 'يحجب المواقع الخبيثة' },
];

const isIp = (v: string) =>
  /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(v.trim()) &&
  v.trim().split('.').every(n => +n >= 0 && +n <= 255);

export default function NetworkSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const [apnOk, setApnOk] = useState(false);
  /** الراوتر يبدّل الملف النشط؟ (Green Packet: تعديل بس ← الضغط يختار الملف اللي تعدّله) */
  const [canSwitch, setCanSwitch] = useState(true);
  const [editIdx, setEditIdx] = useState<string | null>(null);
  const [dnsOk, setDnsOk] = useState(false);
  const [profiles, setProfiles] = useState<ApnProfile[]>([]);
  const [dns, setDns] = useState<DnsConfig | null>(null);

  const [apn, setApn] = useState('');
  const [pname, setPname] = useState('');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [auth, setAuth] = useState('0');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const fill = (c: ApnProfile) => {
    setApn(c.apn); setPname(c.name);
    setUser(c.username ?? ''); setPass(''); setAuth(c.authMode ?? '0');
  };

  const load = useCallback(async (r: SavedRouter) => {
    setError('');
    try {
      const res = await withSession(r, async d => ({
        apnOk: !!d.getApnProfiles,
        canSwitch: !!d.selectApn,
        dnsOk: !!d.getDns,
        profiles: d.getApnProfiles ? await d.getApnProfiles().catch(() => [] as ApnProfile[]) : [],
        dns: d.getDns ? await d.getDns().catch(() => null) : null,
      }));
      if (!alive.current) return;
      setApnOk(res.apnOk);
      setCanSwitch(res.canSwitch);
      setEditIdx(null);
      setDnsOk(res.dnsOk);
      setProfiles(res.profiles);
      setDns(res.dns);
      const cur = res.profiles.find(x => x.current) ?? res.profiles[0];
      if (cur) fill(cur);
      if (res.dns?.manual) { setP1(res.dns.primary ?? ''); setP2(res.dns.secondary ?? ''); }
    } catch (e: any) {
      if (alive.current) setError(e?.message ?? String(e));
    }
  }, []);

  useEffect(() => {
    (async () => {
      const r = await getRouter(id);
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      await load(r);
      if (alive.current) setLoading(false);
    })();
  }, [id, load]);

  const current = profiles.find(x => x.index === editIdx) ?? profiles.find(x => x.current) ?? profiles[0];
  const dirtyApn = !!current && (apn.trim() !== current.apn || pname.trim() !== current.name ||
    user.trim() !== (current.username ?? '') || pass.length > 0 || auth !== (current.authMode ?? '0'));

  const saveApn = () => {
    if (!info || !current) return;
    const a = apn.trim();
    if (!a) { Alert.alert('ناقص', 'اكتب اسم APN'); return; }
    Alert.alert(
      'تغيير APN',
      `بنغيّر ملف الاتصال إلى "${a}".\n\nسيُقطع الإنترنت لحظات حتى يعيد الراوتر الاتصال. إذا كان APN غلط ما بيتصل — ترجع تعدّله من نفس الشاشة لأن اتصالك بالراوتر عبر الواي فاي ما ينقطع.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حفظ', onPress: async () => {
            setBusy('apn'); setError('');
            try {
              await withSession(info, d => d.setApn!({
                index: current.index, name: pname.trim() || a, apn: a,
                username: user.trim(), password: pass, authMode: auth,
              }), false);
              await new Promise(r => setTimeout(r, 2500));
              await load(info);
              if (alive.current) { setPass(''); Alert.alert('تم', 'انحفظ APN الجديد'); }
            } catch (e: any) {
              if (alive.current) setError(e?.message ?? String(e));
            } finally {
              if (alive.current) setBusy('');
            }
          },
        },
      ],
    );
  };

  const pickProfile = (p: ApnProfile) => {
    if (!info || busy) return;
    if (!canSwitch) { setEditIdx(p.index); fill(p); return; }
    if (p.current) return;
    Alert.alert('تبديل ملف الاتصال', `بنخلي "${p.name}" هو الملف النشط. الإنترنت بينقطع لحظات.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تبديل', onPress: async () => {
          setBusy('apn'); setError('');
          try {
            await withSession(info, d => d.selectApn!(p.index), false);
            await new Promise(r => setTimeout(r, 2500));
            await load(info);
          } catch (e: any) {
            if (alive.current) setError(e?.message ?? String(e));
          } finally {
            if (alive.current) setBusy('');
          }
        },
      },
    ]);
  };

  const applyDns = (manual: boolean, a = p1, b = p2) => {
    if (!info) return;
    if (manual && !isIp(a)) { Alert.alert('عنوان غير صحيح', 'اكتب عنوان DNS رئيسي صحيح مثل 1.1.1.1'); return; }
    if (manual && b.trim() && !isIp(b)) { Alert.alert('عنوان غير صحيح', 'العنوان الاحتياطي غير صحيح'); return; }
    Alert.alert(
      manual ? 'تغيير DNS' : 'رجوع للتلقائي',
      manual
        ? dns?.cutsNet ? `بنخلي الراوتر يستخدم ${a}${b.trim() ? ' و' + b.trim() : ''}.\n\nالنت ينقطع حوالي دقيقة. لو ما رجع نرجّع إعدادك لحاله.`
        : `بنخلي أجهزتك تستخدم ${a}${b.trim() ? ' و' + b.trim() : ''}.\n\nيصير مفعولها لما يعيد كل جهاز الاتصال بالواي فاي.`
        : dns?.cutsNet ? 'بنرجّع DNS الخاص بالمشغّل. النت ينقطع حوالي دقيقة.' : 'بنرجّع الراوتر يوزّع DNS الخاص بالمشغّل.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: manual ? 'تطبيق' : 'رجوع', onPress: async () => {
            setBusy('dns'); setError('');
            try {
              await routerWrite(info, d => d.setDns!({
                manual, primary: a.trim(), secondary: b.trim() || undefined,
              }), { label: 'تغيير DNS' });
              await load(info);
              if (alive.current) Alert.alert('تم', manual ? 'انحفظ DNS الجديد' : 'رجعنا للتلقائي');
            } catch (e: any) {
              if (alive.current) setError(e?.message ?? String(e));
            } finally {
              if (alive.current) setBusy('');
            }
          },
        },
      ],
    );
  };

  const locked = !!busy;

  const custom = !!dns?.manual && !PRESETS.some(x => x.p === dns.primary);

  return (
    <WavePage title="إعدادات الشبكة" sub="ضبط APN وDNS للاتصال بالإنترنت" art="tower">
      {loading && <><Skeleton h={380} radius={22} /><Skeleton h={260} radius={22} /></>}
      {!!error && <ErrorCard message={error} onRetry={info ? () => load(info) : undefined} retrying={locked} />}

      {!loading && !!info && !apnOk && !dnsOk && !error && (
        <Glow><Head icon={<Icon name="settings" size={19} color="#fff" />} title="غير مدعوم" /><Hint>راوترك ما يدعم تغيير APN ولا DNS من التطبيق.</Hint></Glow>
      )}

      {/* ───── APN ───── */}
      {!loading && apnOk && (
        <Glow>
          <Head line={false} icon={<Icon name="router" size={19} color="#fff" />} title="ملف الاتصال (APN)" />
          <Hint>هو بوابة الاتصال بالشبكة. اختر ملف جاهز، أو عدّل البيانات لو الإنترنت ما يشتغل صح. القيمة الصحيحة من شركتك.</Hint>

          {profiles.map(p => (
            <Pressable key={p.index} onPress={() => pickProfile(p)} disabled={locked || (canSwitch && p.current)} accessibilityRole="radio" accessibilityState={{ checked: !!p.current, disabled: locked }} accessibilityLabel={p.name}
              style={({ pressed }) => pressed && { opacity: 0.75 }}>
              <LinearGradient colors={p.current ? K.pick : [K.inner, K.inner]} style={[s.prof, { borderColor: p.current ? K.pickLine : K.innerLine }]}>
                <RNView style={[s.radio, p.current && { backgroundColor: isDark ? '#a04cff' : '#1565f0', borderColor: isDark ? '#dba6ff' : '#9cc4ff' }]}>{p.current && <Icon name="check" size={14} color="#fff" stroke={3.6} />}</RNView>
                <RNView style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.profN} numberOfLines={1}>{ltr(p.name)}</Text>
                  <Text style={s.profS} numberOfLines={1}>{ltr(p.apn || '—')}</Text>
                </RNView>
                <RNView style={s.profI}><TowerIcon size={26} color={isDark ? '#e2d4ff' : '#4a2fd8'} /></RNView>
                <Icon name="chevron" size={17} color={K.sub} stroke={2.4} />
              </LinearGradient>
            </Pressable>
          ))}

          {!current ? <Hint center>ما قدرنا نقرا ملفات الاتصال من الراوتر</Hint> : current.readOnly ? (
            <WarnBar icon={<Icon name="lock" size={20} color={K.gold} />}>هذا الملف محمي من التعديل في الراوتر — تقدر تبدّل لملف آخر فقط.</WarnBar>
          ) : (
            <>
              {!canSwitch && profiles.length > 1 && <Hint>{`تعدّل الحين: ${current.name}`}</Hint>}
              {(canSwitch || current.name !== current.apn) && <Field label="اسم الملف" value={pname} onChange={setPname} placeholder="مثال: زين انترنت" />}
              <Field label="APN" value={apn} onChange={setApn} placeholder="مثال: zain" />
              <Field label="اسم المستخدم (اختياري)" value={user} onChange={setUser} placeholder="أدخل اسم المستخدم" />
              <Field label="كلمة المرور (اختياري)" value={pass} onChange={setPass} placeholder="أدخل كلمة المرور" secret />
              <Text style={s.label}>نوع التحقق</Text>
              <Chips>{AUTH.map(a => <Chip key={a.value} label={a.label} on={auth === a.value} disabled={locked} onPress={() => setAuth(a.value)} />)}</Chips>
              <MainBtn text="احفظ APN" icon={<PG n="save" size={21} color="#fff" />} onPress={saveApn} off={!dirtyApn || locked} busy={busy === 'apn'} />
            </>
          )}
        </Glow>
      )}

      {/* ───── DNS ───── */}
      {!loading && dnsOk && (
        <Glow>
          <Head line={false} icon={<Icon name="globe" size={20} color="#fff" />} title="خوادم DNS" />
          <Hint>يترجم أسماء المواقع لعناوين IP. الخادم الأسرع يفتح الصفحات أسرع، بس ما يزيد سرعة التحميل نفسها.</Hint>
          <View style={s.state}>
            <View style={[s.dot, { backgroundColor: dns?.manual ? K.violet : K.green }]} />
            <Text style={s.stateT}>{dns?.manual ? `الحين يدوي: ${ltr(`${dns.primary ?? '—'}${dns.secondary ? ' · ' + dns.secondary : ''}`)}` : 'الحين تلقائي (من شركتك)'}</Text>
          </View>

          <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
            {PRESETS.map(pr => {
              const on = !!dns?.manual && dns.primary === pr.p;
              return (
                <Pressable key={pr.name} disabled={locked} onPress={() => { setP1(pr.p); setP2(pr.s); applyDns(true, pr.p, pr.s); }} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: locked }} accessibilityLabel={`${pr.name} ${pr.p}`}
                  style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && { opacity: 0.75 }]}>
                  <LinearGradient colors={on ? (isDark ? ['#5a1a9c', '#260a5c'] : ['#e6dcff', '#f3eeff']) : [K.inner, K.inner]} style={[s.dns, { borderColor: on ? (isDark ? '#e27bff' : '#6a2fe0') : K.innerLine }]}>
                    {on && <RNView style={s.dnsOn}><Icon name="check" size={11} color="#fff" stroke={3.8} /></RNView>}
                    <RNView style={{ height: 34, justifyContent: 'center' }}>
                      {pr.name === 'Cloudflare' ? <OrangeCloud size={40} /> : <Tile size={32} colors={pr.name === 'Google' ? ['#3d8bff', '#1a5fe0'] : ['#c04cff', '#6a1fd8']}><Text style={s.dnsL} maxFontSizeMultiplier={1}>{pr.p[0]}</Text></Tile>}
                    </RNView>
                    <Text style={s.dnsN} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{pr.name}</Text>
                    <Text style={s.dnsI} numberOfLines={1}>{pr.p}</Text>
                    <Text style={s.dnsS} numberOfLines={2}>{pr.note}</Text>
                  </LinearGradient>
                </Pressable>
              );
            })}
          </View>

          <Field label="خادم DNS الأساسي" value={p1} onChange={setP1} placeholder="1.1.1.1" numeric icon={<PG n="server" size={20} color={K.violet} />} />
          <Field label="خادم DNS الاحتياطي" value={p2} onChange={setP2} placeholder="1.0.0.1" numeric icon={<PG n="server" size={20} color={K.violet} />} />
          {custom && <Hint color={K.violet}>تستخدم عناوين كتبتها بنفسك</Hint>}

          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            <MainBtn flex text="تطبيق" icon={<Icon name="check" size={20} color="#fff" stroke={3} />} onPress={() => applyDns(true)} off={locked} busy={busy === 'dns'} />
            <SoftBtn text="رجوع للتلقائي" icon={<Icon name="refresh" size={18} color={K.violet} stroke={2.3} />} onPress={() => applyDns(false)} off={!dns?.manual || locked} />
          </View>
        </Glow>
      )}

      {!loading && (apnOk || dnsOk) && (
        <WarnBar icon={<Warn size={26} />}>
          {dnsOk ? 'بعد تغيير DNS، افصل جوالك عن الواي فاي وأعد الاتصال عشان ياخذ الخادم الجديد. وتغيير APN يقطع النت لحظات.' : 'تغيير APN يقطع النت لحظات لين يعيد الراوتر الاتصال.'}
        </WarnBar>
      )}
    </WavePage>
  );
}

const s = sheet({
  prof: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1.4, paddingHorizontal: 13, paddingVertical: 8 },
  radio: { width: 25, height: 25, borderRadius: 13, borderWidth: 1.8, borderColor: isDark ? '#7d8cc8' : '#8d99c4', alignItems: 'center', justifyContent: 'center' },
  profN: { color: K.text, fontSize: 16, lineHeight: 24, fontWeight: '800', textAlign: 'left' },
  profS: { color: K.sub, fontSize: 12.5, lineHeight: 19, fontWeight: '600', textAlign: 'left' },
  profI: { width: 42, height: 42, borderRadius: 13, backgroundColor: isDark ? '#ffffff14' : '#ffffff', alignItems: 'center', justifyContent: 'center' },
  label: { color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  state: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  stateT: { color: K.text, fontWeight: '800', fontSize: 13, lineHeight: 20, textAlign: 'right', flexShrink: 1 },
  dns: { borderRadius: 16, borderWidth: 1.5, alignItems: 'center', paddingTop: 9, paddingBottom: 7, paddingHorizontal: 4, overflow: 'hidden' },
  dnsOn: { position: 'absolute', top: 0, right: 0, width: 26, height: 22, borderBottomLeftRadius: 12, backgroundColor: isDark ? '#b04cff' : '#5a22d8', alignItems: 'center', justifyContent: 'center' },
  dnsL: { color: '#fff', fontSize: 19, lineHeight: 25, fontFamily: FONT.numHeavy },
  dnsN: { color: K.text, fontSize: 14, lineHeight: 21, fontWeight: '800', marginTop: 3 },
  dnsI: { color: K.text, fontSize: 12, lineHeight: 17, fontFamily: FONT.numSemi },
  dnsS: { color: K.sub, fontSize: 10.5, lineHeight: 15, fontWeight: '600', textAlign: 'center', marginTop: 2 },
});
