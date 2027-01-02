/** «ولّف على كيفك» (كان «أفضل إعداد») — تصميم حسن ٢ يناير ٢٠٢٧ (صورتين ليلي ونهاري): وش أهم شي عندك؟ · تحكّم بنفسك · الدمج ينطوي في سطر */
import { useEffect, useState } from 'react';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { View, Text } from '../../src/i18n/rn';
import { bandsAvailable } from '../../src/store/bandsAvail';
import { getRouter } from '../../src/store/routers';
import { devLab, loadDevLab } from '../../src/utils/devLab';
import { homeReady } from '../../src/utils/homeTune';
import { ScenePage } from '../../src/ui/SceneKit';
import { MT } from '../../src/ui/MergeKit';
import { TuneDivider, TuneGlyph, TuneGroup, TuneHero, TuneHue, TuneRow, TuneSafe } from '../../src/ui/TuneKit';

interface Item { key: string; icon: TuneGlyph; hue: TuneHue; title: string; sub: string; isNew?: boolean; path: string; /** باراميتر إضافي للشاشة (مثل ?t=lte) */ query?: string }

const USES: Item[] = [
  { key: 'game', icon: 'pad', hue: 'pink', title: 'للعب', sub: 'أقل بينق لسيرفر لعبتك', path: 'ping' },
  { key: 'speed', icon: 'gauge', hue: 'blue', title: 'السرعة', sub: 'أعلى تحميل يقدر عليه راوترك', path: 'optimize' },
  // «التجربة الذكية» = شاشة «الضبط الشامل» نفسها (تفحص الترددات والأبراج والقناة وتثبّت الأفضل)
  { key: 'smart', icon: 'flask', hue: 'violet', title: 'التجربة الذكية', sub: 'تأخذ وقت وتختبر كل الخيارات وتثبّت لك الأفضل', path: 'autopilot' },
  { key: 'home', icon: 'play', hue: 'green', title: 'مقاطع وبيت', sub: 'نت ثابت لكل الأجهزة', path: 'optimize', query: '?use=home' },
];
const MANUAL: Item[] = [
  { key: 'bands', icon: 'sliders', hue: 'blue', title: 'تثبيت الترددات', sub: 'اختيار يدوي ووضع الشبكة', path: 'bands' },
  { key: 'advisor', icon: 'mast', hue: 'green', title: 'أقوى برج', sub: 'يقارن الأبراج حولك، وما يغيّر إلا بإذنك', path: 'advisor' },
];
const MERGE: Item[] = [
  { key: 'ca', icon: 'layers', hue: 'blue', title: 'دمج 4G + 4G', sub: 'مثل B1+B3 و B3+B20', path: 'calab' },
  { key: 'nsa', icon: 'layers', hue: 'amber', title: 'دمج 4G + 5G (NSA)', sub: 'مثل B20+n78 و B1+n41', path: 'nsacombo' },
  { key: 'nrdual', icon: 'layers', hue: 'violet', title: 'دمج 5G المزدوج', sub: 'مثل n77+n77 و n78+n78', path: 'nrdual' },
  { key: 'nrprimary', icon: 'layers', hue: 'teal', title: 'دمج 5G الأساسي', sub: 'n77 أو غيره أساسي، والرفع يمشي عليه', isNew: true, path: 'nrprimary' },
  { key: 'ltedual', icon: 'layers', hue: 'green', title: 'دمج 4G المزدوج', sub: 'مثل B3+B3 و B1+B1', isNew: true, path: 'nrdual', query: '?t=lte' },
];
/** الأدوات اللي تثبّت ترددات — تنخفي لو الراوتر ما يسمح */
const BAND_PATHS = ['autopilot', 'optimize', 'ping', 'bands', 'calab', 'nsacombo', 'nrdual', 'nrprimary'];

export default function Finder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [merge, setMerge] = useState(false);
  // راوتر صفحته ما فيها تثبيت ترددات (نوكيا 3.1 / 5G-24W-A…) ← نخفي الأدوات اللي تحتاجه بدل ما تفتح وتطلّع خطأ
  const [noBands, setNoBands] = useState(false);
  /** «مقاطع وبيت» تحت التجربة (utils/homeTune) */
  const [home, setHome] = useState(false);
  useEffect(() => {
    bandsAvailable(String(id)).then(v => setNoBands(v === false)).catch(() => {});
    (async () => {
      const r = await getRouter(String(id));
      await loadDevLab();
      setHome(homeReady(r?.driverId, devLab.zteDns));
    })().catch(() => {});
  }, [id]);
  const can = (it: Item) => !(noBands && BAND_PATHS.includes(it.path)) && (it.key !== 'home' || home);
  const uses = USES.filter(can), manual = MANUAL.filter(can), merges = MERGE.filter(can);
  const row = (it: Item, big?: boolean) => (
    <TuneRow key={it.key} id={it.key} hue={it.hue} icon={it.icon} title={it.title} sub={it.sub} isNew={it.isNew} big={big}
      onPress={() => router.push(`/${it.path}/${id}${it.query ?? ''}` as Href)} />
  );
  return (
    <ScenePage art="tune" title="ولّف على كيفك" sub="أفضل إعداد لاستخدامك" icon={null}>
      <View style={{ gap: 12 }}>
        {noBands && <Text style={MT.warn}>راوترك ما يسمح بتثبيت الترددات من صفحته، فأخفينا الأدوات اللي تحتاجه.</Text>}
        {uses.length > 0 && <>
          <TuneHero title="وش أهم شي عندك؟" text="اختر ما يهمك، والتطبيق يجرّب ويقيس ويثبّت لك الأفضل" />
          <TuneGroup>{uses.map(it => row(it, true))}</TuneGroup>
        </>}
        <TuneDivider text="تحكّم بنفسك" />
        <TuneGroup>
          {manual.map(it => row(it))}
          {merges.length > 0 && (
            <TuneRow id="merge" hue="violet" icon="layers" title="الدمج (متقدّم)" sub="5 أنواع · لسرعة أعلى لو برجك يدعمه" open={merge} onPress={() => setMerge(v => !v)} />
          )}
          {merge && merges.map(it => row(it))}
        </TuneGroup>
        <TuneSafe text="«القفل الآمن»: نقيس قبل وبعد، ولو صار أسوأ نرجّع وضعك تلقائياً." />
      </View>
    </ScenePage>
  );
}
