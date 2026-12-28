/** «أفضل إعداد» — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (ليلي ونهاري): وش تبي تسوي؟ · تلقائي · يدوي · الدمج */
import { useEffect, useState } from 'react';
import { Image, useWindowDimensions, View as RNView } from 'react-native';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { View, Text } from '../../src/i18n/rn';
import { bandsAvailable } from '../../src/store/bandsAvail';
import { Icon, IconName } from '../../src/ui/Icon';
import { isDark } from '../../src/ui/theme';
import { Glyph, L, Panel } from '../../src/ui/LockDeck';
import { ScenePage, VIOLET } from '../../src/ui/SceneKit';
import { Hue, InfoCard, MergeHead, MergeRow, MT, Tag } from '../../src/ui/MergeKit';
import { sheet } from '../../src/i18n';

const HERO = isDark ? require('../../assets/images/best-hero-dark.webp') : require('../../assets/images/best-hero-light.webp');
const TARGET = isDark ? require('../../assets/images/lock-target-dark.webp') : require('../../assets/images/lock-target-light.webp');

interface Item { key: string; icon: IconName; hue: Hue; title: string; sub: string; tag?: string; path: string; /** باراميتر إضافي للشاشة (مثل ?t=lte) */ query?: string }
interface Section { key: string; icon?: string; title: string; subtitle: string; items: Item[] }

const SECTIONS: Section[] = [
  {
    key: 'auto', icon: '🚀', title: 'أفضل إعداد', subtitle: 'وش يهمك أكثر؟ التطبيق يجرّب ويقيس ويثبّت الأفضل لحاله',
    items: [
      { key: 'speed', icon: 'speed', hue: 'violet', title: 'أسرع إنترنت', sub: 'يجرّب الترددات ويقيس السرعة والثبات، ويثبّت الأفضل', tag: 'موصى به', path: 'optimize' },
      { key: 'game', icon: 'game', hue: 'pink', title: 'أقل بنق للألعاب', sub: 'يقيس البنق لسيرفر لعبتك في كل تردد، ويثبّت الأقل', path: 'ping' },
      { key: 'advisor', icon: 'antenna', hue: 'green', title: 'أقوى برج وأثبت اتصال', sub: 'يقارن برجك بالأبراج حولك ويجرّبها فعلياً — ما يغيّر شي بدون إذنك', path: 'advisor' },
    ],
  },
  {
    key: 'manual', icon: '🎯', title: 'تحكم يدوي', subtitle: 'اختر الترددات وقفلها بنفسك',
    items: [{ key: 'bands', icon: 'sliders', hue: 'blue', title: 'تثبيت الترددات', sub: 'اختيار يدوي كامل + وضع الشبكة', path: 'bands' }],
  },
  {
    key: 'ca', title: 'الدمج (متقدّم)', subtitle: 'تجمع أكثر من تردد مع بعض لسرعة أعلى — لو برجك يدعمه',
    items: [
      { key: 'ca', icon: 'layers', hue: 'blue', title: 'دمج 4G + 4G', sub: 'جرب تركيبات مثل B1+B3 و B3+B20', path: 'calab' },
      { key: 'nsa', icon: 'layers', hue: 'amber', title: 'دمج 4G + 5G (NSA)', sub: 'تركيبات مثل B20+n78 و B1+n41', path: 'nsacombo' },
      { key: 'nrdual', icon: 'layers', hue: 'violet', title: 'دمج 5G المزدوج', sub: 'قناتين 5G من نفس التردد مثل n77+n77 أو n78+n78', path: 'nrdual' },
      { key: 'nrprimary', icon: 'layers', hue: 'teal', title: 'دمج 5G الأساسي', sub: 'خلّ n77 (أو أي تردد) أساسي — الرفع يمشي عليه', tag: 'جديد', path: 'nrprimary' },
      { key: 'ltedual', icon: 'layers', hue: 'green', title: 'دمج 4G المزدوج', sub: 'قناتين 4G من نفس التردد مثل B3+B3 أو B1+B1', tag: 'جديد', path: 'nrdual', query: '?t=lte' },
    ],
  },
];

/** الأدوات اللي تثبّت ترددات — تنخفي لو الراوتر ما يسمح */
const BAND_PATHS = ['optimize', 'ping', 'bands', 'calab', 'nsacombo', 'nrdual', 'nrprimary'];

export default function Finder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const small = useWindowDimensions().width < 370;
  // راوتر صفحته ما فيها تثبيت ترددات (نوكيا 3.1 / 5G-24W-A…) ← نخفي الأدوات اللي تحتاجه بدل ما تفتح وتطلّع خطأ
  const [noBands, setNoBands] = useState(false);
  useEffect(() => { bandsAvailable(String(id)).then(v => setNoBands(v === false)).catch(() => {}); }, [id]);
  const sections = noBands
    ? SECTIONS.map(sec => ({ ...sec, items: sec.items.filter(it => !BAND_PATHS.includes(it.path)) })).filter(sec => sec.items.length)
    : SECTIONS;
  return (
    <ScenePage art="best" title="أفضل إعداد" sub="استخدم الإعدادات المناسبة لشبكتك" icon={<Icon name="settings" size={23} color={VIOLET} stroke={2.2} />}>
      <Panel line={isDark ? '#6a7cff' : '#fff'} colors={isDark ? ['#2a1280', '#0a1a60'] : ['#eef4ff', '#d6e8ff']} style={F.hero}>
        <Image source={HERO} resizeMode="stretch" style={F.img} />
        <RNView style={{ width: small ? '36%' : '39%' }} />
        <RNView style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
            {!small && <Image source={TARGET} resizeMode="contain" style={{ width: 44, height: 41 }} />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.lead}>وش تبي تسوي؟</Text>
              <Text style={MT.body}>اختر هدفك والتطبيق يكمّل، أو تحكّم بنفسك من تحت</Text>
            </View>
          </View>
        </RNView>
      </Panel>

      {noBands && <Text style={MT.warn}>راوترك ما يسمح بتثبيت الترددات من صفحته، فأخفينا الأدوات اللي تحتاجه.</Text>}
      {sections.map(sec => (
        <Panel key={sec.key} line={isDark ? '#2f56c0' : '#fff'} style={{ gap: 7 }}>
          <MergeHead emoji={sec.icon} icon={sec.icon ? undefined : <Icon name="layers" size={27} color={VIOLET} stroke={2} />} title={sec.title} sub={sec.subtitle} />
          {sec.items.map(it => (
            <MergeRow key={it.key} hue={it.hue} icon={it.icon} tint hot={it.key === 'speed'} title={it.title} sub={it.sub}
              badge={it.tag === 'جديد' ? it.tag : undefined} tag={it.tag && it.tag !== 'جديد' ? <Tag text={it.tag} tone="violet" star /> : undefined}
              onPress={() => router.push(`/${it.path}/${id}${it.query ?? ''}` as Href)} />
          ))}
        </Panel>
      ))}
      <InfoCard icon={<Glyph n="shield" size={33} color={VIOLET} w={1.9} />} text="كل أداة تمر على «القفل الآمن»: نقيس قبل وبعد، ولو صار الاتصال أسوأ نرجع إعدادك تلقائياً." />
    </ScenePage>
  );
}

/** الرسمة يسار دايماً */
const F = {
  hero: { padding: 0, paddingVertical: 10, paddingRight: 11, flexDirection: 'row' as const, alignItems: 'center' as const, overflow: 'hidden' as const, borderRadius: 18, minHeight: 74 },
  img: { position: 'absolute' as const, left: 0, top: 0, bottom: 0, width: '42%' as const, height: '100%' as const },
};
const s = sheet({ lead: { color: L.text, fontSize: 16.5, lineHeight: 27, fontWeight: '800', textAlign: 'right' } });
