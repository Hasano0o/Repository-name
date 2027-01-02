/**
 * «وش الجديد» — نافذة تطلع مرة وحدة كل ما نزل جديد في ROUTER_NEWS (src/utils/routerNewsCore.ts).
 * ٥ ديسمبر (حسن: «أوضح ومرتب للكل» بدل بطاقة «جديد لراوترك» داخل صفحة الراوتر):
 *  - «للكل»: الجديد العام ('*') بأيقونة وعنوان وزر «جرّب».
 *  - «لراوترك»: قسم لكل راوتر محفوظ نزل لدرايفره شي جديد، وزر «افتحه».
 * إضافة جديد = سطر في ROUTER_NEWS (+ ترجمته) — النافذة تطلع لحالها للي ما شافه.
 * اللي ثبّت التطبيق لأول مرة ما تطلع له (يشوف كل شي جديد أصلاً).
 */
import { useEffect, useState } from 'react';
import { Modal, ScrollView, useWindowDimensions } from 'react-native';
import { SAUDI_INTRO_ON } from './SaudiIntro';
import { Pressable, Text, View } from '../i18n/rn';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Href } from 'expo-router';
import { listRouters } from '../store/routers';
import { DEMO_DRIVER_ID } from '../drivers/demo';
import { popupNews, PopupNews, NewsGo } from '../utils/routerNewsCore';
import { Icon, IconName } from './Icon';
import { FONT } from './fonts';
import { C, tBg, tFg } from './theme';
import { sheet } from '../i18n';
import { checkStoreUpdate } from '../services/storeUpdate';

const KEY = 'bandly.whatsnew.at';
const FIRST_KEY = 'bandly.firstSeen';
const COLORS: [string, string][] = [['#6366f1', '#3b2f8f'], ['#38bdf8', '#2563eb'], ['#fb923c', '#ea580c'], ['#34d399', '#059669'], ['#f472b6', '#c0389b']];

const route = (go: NewsGo | undefined, rid: string | null): string | null => {
  if (go === 'settings') return '/settings';
  if (go === 'pro') return '/pro';
  if (!rid || !go) return null;
  return go === 'router' ? `/router/${rid}` : go === 'device' || go === 'towers' || go === 'celllock' ? `/${go}/${rid}` : `/labs/${rid}`;
};

export function WhatsNew() {
  const [news, setNews] = useState<PopupNews | null>(null);
  const [rid, setRid] = useState<string | null>(null);
  const { height } = useWindowDimensions();

  useEffect(() => {
    (async () => {
      try {
        // نافذة «فيه تحديث في المتجر» أولى — ما يطلعون فوق بعض («وش الجديد» يطلع الفتحة الجاية)
        if (await checkStoreUpdate().catch(() => null)) return;
        const rs = (await listRouters().catch(() => [])).filter(r => r.driverId !== DEMO_DRIVER_ID);
        const p = popupNews(rs, await AsyncStorage.getItem(KEY), Date.now());
        if (!p.latest) return;
        if (!(await AsyncStorage.getItem(FIRST_KEY))) {
          await AsyncStorage.setItem(FIRST_KEY, p.latest);
          // مستخدم جديد تماماً (ما عنده راوترات ولا استخدم التطبيق قبل): ما نزعجه
          const old = rs.length > 0 || !!(await AsyncStorage.getItem('bandly.stats.lastDay'));
          if (!old) { await AsyncStorage.setItem(KEY, p.latest); return; }
        }
        setRid(rs[0]?.id ?? null);
        // شاشة «وطننا عزنا» تغطي أول ٣ ثواني — ننتظرها تخلص قبل النافذة
        if (SAUDI_INTRO_ON) await new Promise(r => setTimeout(r, 3500));
        setNews(p);
      } catch {}
    })();
  }, []);

  if (!news) return null;
  const close = () => {
    AsyncStorage.setItem(KEY, news.latest).catch(() => {});
    setNews(null);
  };
  const open = (to: string | null) => { close(); if (to) router.push(to as Href); };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={s.backdrop}>
        <View style={[s.card, { maxHeight: height * 0.86 }]}>
          <LinearGradient colors={['#1d2b64', '#3b2f8f']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.head}>
            <View style={s.ring} />
            <Text style={s.kicker}>تحديث جديد ✨</Text>
            <Text style={s.title}>وش الجديد في Bandly</Text>
          </LinearGradient>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.body}>
            {news.general.length > 0 && <Text style={s.sec}>للكل</Text>}
            {news.general.map((it, i) => {
              const to = route(it.go, rid);
              return (
                <Pressable key={it.text} disabled={!to} onPress={() => open(to)}
                  style={({ pressed }) => [s.item, pressed && { opacity: 0.8 }]}>
                  <LinearGradient colors={COLORS[i % COLORS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.icon}>
                    <Icon name={(it.icon ?? 'spark') as IconName} size={19} color="#fff" stroke={2.2} />
                  </LinearGradient>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={s.itTitle}>{it.title ?? it.text}</Text>
                    {!!it.title && <Text style={s.itText}>{it.text}</Text>}
                  </View>
                  {!!to && <Text style={s.try}>جرّب</Text>}
                </Pressable>
              );
            })}

            {news.routers.map(r => (
              <View key={r.id} style={s.rCard}>
                <View style={s.rHead}>
                  <View style={s.rIcon}><Icon name="router" size={17} color={tFg('#4f46e5')} stroke={2.2} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rKicker}>لراوترك</Text>
                    <Text style={s.rName} numberOfLines={1}>{r.name}</Text>
                  </View>
                  <Pressable onPress={() => open(`/router/${r.id}`)} hitSlop={6}
                    style={({ pressed }) => [pressed && { opacity: 0.7 }]}>
                    <Text style={s.try}>افتحه</Text>
                  </Pressable>
                </View>
                {r.items.map(n => (
                  <View key={n.text} style={s.row}>
                    <Text style={s.dot}>✓</Text>
                    <Text style={s.rowTxt}>{n.text}</Text>
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>

          <Pressable onPress={close} style={({ pressed }) => [s.ok, pressed && { opacity: 0.85 }]}>
            <Text style={s.okTxt}>تمام</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = sheet({
  backdrop: { flex: 1, backgroundColor: 'rgba(8,12,30,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 440, backgroundColor: C.card, borderRadius: 28, overflow: 'hidden' },
  head: { padding: 20, paddingBottom: 18, gap: 4, overflow: 'hidden' },
  ring: { position: 'absolute', width: 180, height: 180, borderRadius: 90, borderWidth: 22, borderColor: 'rgba(255,255,255,0.07)', left: -50, top: -60 },
  kicker: { fontFamily: FONT.medium, color: '#c7d2fe', fontSize: 13, textAlign: 'right' },
  title: { fontFamily: FONT.bold, color: '#ffffff', fontSize: 21, textAlign: 'right' },
  body: { padding: 14, gap: 8 },
  sec: { fontFamily: FONT.bold, color: C.sub, fontSize: 12, textAlign: 'right', marginBottom: -2 },
  item: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, padding: 10, borderRadius: 18, backgroundColor: C.rowBg },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  itTitle: { fontFamily: FONT.bold, color: C.text, fontSize: 14.5, textAlign: 'right' },
  itText: { fontFamily: FONT.regular, color: '#6b7796', fontSize: 12, lineHeight: 18, textAlign: 'right' },
  try: { fontFamily: FONT.bold, color: tFg('#2563eb'), fontSize: 12.5, backgroundColor: tBg('#e8efff'), paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: 'hidden' },

  rCard: { borderRadius: 18, padding: 12, paddingTop: 10, gap: 4, backgroundColor: tBg('#eef2ff'), borderWidth: 1, borderColor: tBg('#c7d2fe'), marginTop: 4 },
  rHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginBottom: 2 },
  rIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: tBg('#e0e7ff') },
  rKicker: { fontFamily: FONT.medium, color: tFg('#4f46e5'), fontSize: 11, textAlign: 'right' },
  rName: { fontFamily: FONT.bold, color: C.text, fontSize: 14.5, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 7 },
  dot: { fontFamily: FONT.bold, color: tFg('#16a34a'), fontSize: 13, lineHeight: 20 },
  rowTxt: { flex: 1, fontFamily: FONT.regular, color: C.text, fontSize: 13, lineHeight: 20, textAlign: 'right' },

  ok: { margin: 14, marginTop: 4, backgroundColor: tBg('#2f6bff'), borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  okTxt: { fontFamily: FONT.bold, color: tFg('#ffffff'), fontSize: 16 },
});
