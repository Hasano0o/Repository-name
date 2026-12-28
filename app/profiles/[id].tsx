import { useCallback, useState } from 'react';
import { ReactNode } from 'react';
import { Alert } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { BandConfig } from '../../src/drivers/types';
import { Profile, Role, ROLES, listProfiles, saveProfile, deleteProfile, profileSummary, setProfileRole } from '../../src/store/profiles';
import { isDark } from '../../src/ui/theme';
import { Icon, IconName } from '../../src/ui/Icon';
import { Field, Glow, Head, Hint, K, MainBtn, PG, Tile, WavePage } from '../../src/ui/PageKit';
import { FONT } from '../../src/ui/fonts';
import { ltr } from '../../src/ui/deck';
import { Skeleton } from '../../src/ui/States';
import { fmtTime } from '../../src/utils/format';

import { sheet } from '../../src/i18n';

const ROLE_ICON: Record<Role, ReactNode> = {
  game: <Icon name="game" size={24} color="#fff" />,
  watch: <PG n="clapper" size={22} color="#fff" />,
  meet: <PG n="briefcase" size={22} color="#fff" />,
};
const ROLE_G: Record<Role, [string, string]> = { game: ['#8a4bff', '#4a1fc0'], watch: ['#2f9cff', '#1450c8'], meet: ['#ffab2e', '#d06a08'] };

/** زر أعلى الصفحة يودي لأداة قريبة */
function Link({ icon, g, title, to }: { icon: IconName; g: [string, string]; title: string; to: string }) {
  return (
    <Pressable onPress={() => router.push(to as Href)} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [s.link, pressed && { opacity: 0.75 }]}>
      <Tile size={28} colors={g}><Icon name={icon} size={16} color="#fff" stroke={2.3} /></Tile>
      <Text style={s.linkT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{title}</Text>
    </Pressable>
  );
}
function Small({ text, onPress, off, solid, red }: { text: string; onPress: () => void; off?: boolean; solid?: boolean; red?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={off} hitSlop={5} accessibilityRole="button" accessibilityState={{ disabled: !!off }} accessibilityLabel={text}
      style={({ pressed }) => [s.small, solid && s.solid, red && s.red, off && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}>
      <Text style={[s.smallT, solid && { color: '#fff' }, red && { color: K.red }]} numberOfLines={1}>{text}</Text>
    </Pressable>
  );
}

export default function ProfilesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  const [items, setItems] = useState<Profile[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async (r: SavedRouter) => {
    const [c, list] = await Promise.all([
      withSession(r, async d => (d.getBandConfig ? d.getBandConfig() : null)).catch(() => null),
      listProfiles(r.id),
    ]);
    setCfg(c);
    setItems(list.sort((a, b) => b.createdAt - a.createdAt));
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive) return;
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      try { await reload(r); } catch (e: any) { setError(e?.message ?? String(e)); }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [id, reload]));

  const saveCurrent = async (role?: Role) => {
    if (!info || !cfg) return;
    const meta = role ? ROLES.find(r => r.id === role) : undefined;
    const title = meta ? `وضع ${meta.name}` : name.trim() || `ملف ${items.length + 1}`;
    setBusy(true); setError('');
    try {
      await saveProfile({
        routerId: info.id,
        name: title,
        bands: cfg.locked,
        nrBands: cfg.nrLocked,
        mode: cfg.mode,
        role,
      });
      setName('');
      await reload(info);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally { setBusy(false); }
  };

  const apply = (p: Profile) => {
    if (!info) return;
    Alert.alert('تطبيق الملف', `بنطبّق «${p.name}» — ${profileSummary(p)}`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'طبّق',
        onPress: async () => {
          setBusy(true); setError(''); setStatus('نطبّق الإعدادات...');
          try {
            const applied = await routerWrite(info, async d => {
              if (p.mode && d.setNetworkMode) { try { await d.setNetworkMode(p.mode); } catch {} }
              if (!d.setBand) return false;
              await d.setBand(p.bands, p.nrBands);
              return true;
            }, { label: `تطبيق «${p.name}»` });
            if (!applied) {
              Alert.alert('غير مدعوم', 'راوترك ما يدعم قفل الترددات، فما انطبق شي.');
              return;
            }
            setStatus('ننتظر الاتصال...');
            await new Promise(r => setTimeout(r, 6000));
            await reload(info);
            Alert.alert('تم', `طُبّق «${p.name}» بنجاح.`);
          } catch (e: any) {
            setError(e?.message ?? String(e));
          } finally { setBusy(false); setStatus(''); }
        },
      },
    ]);
  };

  const remove = (p: Profile) => {
    if (!info) return;
    Alert.alert('حذف', `تحذف «${p.name}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'احذف', style: 'destructive',
        onPress: async () => { await deleteProfile(info.id, p.id); await reload(info); },
      },
    ]);
  };

  const locked = !!cfg && cfg.locked.length + cfg.nrLocked.length > 0;
  const current = cfg
    ? (cfg.locked.length || cfg.nrLocked.length
        ? [...cfg.locked.map(b => 'B' + b), ...cfg.nrLocked.map(b => 'n' + b)].join(' · ')
        : 'بدون قفل — تلقائي')
    : 'غير متاح';

  return (
    <WavePage title="ملفاتي" sub="احفظ إعداداتك وبدّل بينها بضغطة" art="layers">
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        <Link icon="spark" g={['#8a4bff', '#4a1fc0']} title="التبديل حسب الوقت" to={`/auto/${id}`} />
        <Link icon="clock" g={['#ffb638', '#e08008']} title="سجل التجارب" to={`/trials/${id}`} />
      </View>
      {!!error && <Hint center color={K.red}>{error}</Hint>}
      {!!status && <Hint center>{status}</Hint>}
      {loading && <><Skeleton h={230} radius={22} /><Skeleton h={220} radius={22} /></>}

      {!loading && (
        <Glow>
          <Head icon={<Icon name="pin" size={19} color="#fff" />} title="الوضع الحالي" />
          <Text style={[s.big, locked && { fontFamily: FONT.num }]}>{locked ? ltr(current.replace(/ · /g, '\u00a0· ')) : current}</Text>
          {!!cfg?.mode && <Hint center>نمط الشبكة: {cfg.mode}</Hint>}
          <Field label="اسم الملف" value={name} onChange={setName} rtl placeholder="مثلاً: ألعاب، أو ليلي، أو مطر" />
          <MainBtn text="احفظ الوضع الحالي" icon={<PG n="bookmark" size={20} color="#fff" />} onPress={() => saveCurrent()} off={busy || !cfg} busy={busy} />
        </Glow>
      )}

      {!loading && (
        <Glow>
          <Head icon={<PG n="save" size={18} color="#fff" />} tile={['#ffb638', '#e08008']} title="الأوضاع المحفوظة" line={false} />
          <Hint>احفظ لكل استخدام أفضل إعداد له، وبدّل بينها بسهولة.</Hint>
          {ROLES.map(m => {
            const p = items.find(x => x.role === m.id);
            return (
              <View key={m.id} style={s.row}>
                <Tile size={42} colors={ROLE_G[m.id]}>{ROLE_ICON[m.id]}</Tile>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.rowT} numberOfLines={1}>{m.name}</Text>
                  <Text style={s.rowS} numberOfLines={2}>{p ? profileSummary(p) : m.hint}</Text>
                </View>
                <Small text={p ? 'حدّثه' : 'احفظ الحالي'} off={busy || !cfg}
                  onPress={() => Alert.alert(`${m.icon} وضع ${m.name}`, `نحفظ إعدادك الحالي (${current}) كوضع ${m.name}؟`, [
                    { text: 'إلغاء', style: 'cancel' },
                    { text: 'احفظ', onPress: () => saveCurrent(m.id) },
                  ])} />
                {!!p && <Small solid text="طبّق" off={busy} onPress={() => apply(p)} />}
              </View>
            );
          })}
        </Glow>
      )}

      {!loading && (
        <Glow>
          <Head icon={<Icon name="folder" size={19} color="#fff" />} tile={['#2f9cff', '#1450c8']} title={items.length ? `ملفاتي (${items.length})` : 'ملفاتي'} />
          {items.length === 0 && <Hint center>ما حفظت أي ملف بعد.</Hint>}
          {items.map(p => (
            <View key={p.id} style={[s.row, { flexDirection: 'column', alignItems: 'stretch', gap: 7 }]}>
              <View>
                <Text style={s.rowT}>{p.role ? `${ROLES.find(r => r.id === p.role)?.icon} ` : ''}{p.name}</Text>
                <Text style={s.rowS}>{profileSummary(p)} · {fmtTime(p.createdAt)}</Text>
              </View>
              <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
                <Small solid text="طبّق" off={busy} onPress={() => apply(p)} />
                <Small text="خلّه وضع" off={busy} onPress={() => info && Alert.alert('خلّه وضع', `تخلي «${p.name}» وضع بضغطة؟`, [
                  ...ROLES.map(m => ({ text: `${m.icon} ${m.name}`, onPress: async () => { await setProfileRole(info.id, p.id, m.id); await reload(info); } })),
                  { text: 'إلغاء', style: 'cancel' as const },
                ])} />
                <Small red text="حذف" off={busy} onPress={() => remove(p)} />
              </View>
            </View>
          ))}
        </Glow>
      )}
    </WavePage>
  );
}

const s = sheet({
  link: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 45, borderRadius: 999, borderWidth: 1.3, borderColor: isDark ? '#6a4bd8' : '#c3d0ec', backgroundColor: isDark ? '#0c1546' : '#ffffff', paddingHorizontal: 9 },
  linkT: { color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '800', flexShrink: 1 },
  big: { color: K.text, fontSize: 18, lineHeight: 29, fontWeight: '800', textAlign: 'center' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 16, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, padding: 9 },
  rowT: { color: K.text, fontWeight: '800', fontSize: 15, lineHeight: 23, textAlign: 'right' },
  rowS: { color: K.sub, fontSize: 12, lineHeight: 18, fontWeight: '500', textAlign: 'right' },
  small: { minHeight: 36, borderRadius: 12, borderWidth: 1.2, borderColor: isDark ? '#6a3cd0' : '#c9b4f8', backgroundColor: isDark ? '#2a1470' : '#ebe1ff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 13 },
  smallT: { color: isDark ? '#e0ccff' : '#5a22d0', fontWeight: '800', fontSize: 13, lineHeight: 20 },
  solid: { backgroundColor: isDark ? '#7a35f0' : '#1a62f0', borderColor: isDark ? '#c79bff' : '#1a62f0' },
  red: { backgroundColor: isDark ? '#35102c' : '#fff0f2', borderColor: isDark ? '#7a2a48' : '#f5b5c0' },
});
