import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, } from 'react-native';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { BandConfig, Carrier, CellTower } from '../../src/drivers/types';
import { safeApply, trialMessage, lastTrial, Trial } from '../../src/utils/safeLock';
import { NetStandard, NET_STANDARDS, STANDARD_LABEL } from '../../src/drivers/huawei/netStandard';
import { trafficBurst } from '../../src/utils/nrprobe';
import { bandLabel, freqLabel } from '../../src/utils/bands';
import { saveProfile } from '../../src/store/profiles';
import { useOperatorBands } from '../../src/store/operator';
import { C } from '../../src/ui/theme';
import {
  F, FreqApply, FreqFilterPill, FreqGrid, FreqHero, FreqReset, FreqSection, FreqTab, FreqTabs, FreqTile, useNarrow,
} from '../../src/ui/FreqDeck';

import { L, sheet } from '../../src/i18n';
import { modeWaitMs } from '../../src/utils/netMode';
import { saFailText } from '../../src/utils/saTrial';
import { comboPlan } from '../../src/utils/comboPlan';
const LTE_ONLY = '03';
/** 'any' = البرج يختار · 'none' = 4G فقط · قائمة = نسمح بهالترددات بس (وحدة أو أكثر) */
type NrPick = 'any' | 'none' | number[];
const nrHas = (p: NrPick, b: number) => Array.isArray(p) && p.includes(b);

/** أقوى قراءة لكل تردد من الأبراج المرصودة */
function bestBySeen(cells: CellTower[], tech: 'LTE' | 'NR') {
  const m = new Map<number, number>();
  for (const c of cells) {
    if (c.tech !== tech || !c.band || c.rsrp === undefined) continue;
    m.set(c.band, Math.max(c.rsrp, m.get(c.band) ?? -999));
  }
  return m;
}

export default function ComboScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  const op = useOperatorBands(id);
  const [allBands, setAllBands] = useState(false);
  /** فلتر العرض فوق (كل/4G/5G) — ما يغيّر الاختيار ولا الراوتر */
  const [tab, setTab] = useState<FreqTab>('all');
  const narrow = useNarrow();
  const [cells, setCells] = useState<CellTower[]>([]);
  const [carriers, setCarriers] = useState<Carrier[] | null>(null);
  const [primary, setPrimary] = useState<number | null>(null);
  const [extra, setExtra] = useState<number[]>([]);
  /** «الثانوي: تلقائي» — الأساسي ثابت وكل باقي ترددات 4G «ثانوي بس» (الدمج مفتوح) — راوترات الأدوار بس (هواوي lock-freq) */
  const [autoSec, setAutoSec] = useState(false);
  /** أساسي 5G لما تختار أكثر من تردد 5G (الباقي «ثانوي بس») — null = البرج يختار */
  const [nrPrimary, setNrPrimary] = useState<number | null>(null);
  const [nr, setNr] = useState<NrPick>('any');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [verdict, setVerdict] = useState<{ ok: boolean; text: string } | null>(null);
  /** «وضع الشبكة» الدقيق (هواوي WebUI 4.0) — null = الراوتر ما يدعمه، نعرض الخيارين القدام */
  const [std, setStd] = useState<NetStandard | null>(null);
  /** آخر تجربة SA — لو ما اتصل نقول للمستخدم إنه غالباً مو متاح عنده بدل ما يجربه كل مرة */
  const [saTrial, setSaTrial] = useState<Trial | undefined>();
  useEffect(() => {
    if (info) lastTrial(info.id, 'mode:08').then(t => mounted.current && setSaTrial(t)).catch(() => {});
  }, [info, busy]);
  const mounted = useRef(true);

  useEffect(() => () => { mounted.current = false; }, []);

  const load = useCallback(async (r: SavedRouter) => {
    try {
      const [c, list, st] = await withSession(r, async d => [
        d.getBandConfig ? await d.getBandConfig() : null,
        d.getCells ? await d.getCells().catch(() => [] as CellTower[]) : ([] as CellTower[]),
        d.getNetStandard ? await d.getNetStandard().catch(() => null) : null,
      ] as const);
      if (!mounted.current) return;
      setStd(st);
      setCfg(c);
      setCells(list);
      // نبدأ من الإعداد الحالي
      if (c) {
        if (c.locked.length) {
          // الأساسي = أول تردد مو «ثانوي بس»
          const p0 = c.locked.find(b => !(c.lteScell ?? []).includes(b)) ?? c.locked[0];
          setPrimary(p0);
          const ex = c.locked.filter(b => b !== p0);
          // كل الباقي مسموح كثانوي = «تلقائي»
          const isAuto = !!c.bandRoles && ex.length > 0 && c.supported.every(b => b === p0 || ex.includes(b));
          setAutoSec(isAuto);
          setExtra(isAuto ? [] : ex);
        }
        // ما فيه تثبيت ← الافتراضي «أي ثانوي» (تختار الأساسي بس والدمج يبقى مفتوح — مثل صفحة الراوتر)
        if (c.bandRoles && !c.locked.length) setAutoSec(true);
        if (c.bandRoles && c.nrLocked.length > 1) {
          const np = c.nrLocked.find(b => !(c.nrScell ?? []).includes(b));
          setNrPrimary(np !== undefined && (c.nrScell ?? []).length ? np : null);
        }
        if (c.mode === LTE_ONLY) setNr('none');
        // مقفل على بعض ترددات 5G (مو كلها) ← نعرضها مختارة. كلها = عملياً «أي 5G»
        else if (c.nrLocked.length && c.nrLocked.length < (c.nrPreferred ?? c.nrSupported).length) setNr([...c.nrLocked]);
      }
    } catch (e: any) {
      if (mounted.current) setError(e?.message ?? String(e));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive) return;
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      await load(r);
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [id, load]));

  /** يشغّل تحميل قصير ويقرأ الناقلات — الدمج يشتغل بس وقت الاستخدام */
  const readCa = async (r: SavedRouter): Promise<Carrier[]> => {
    setStatus('نشغّل تحميل قصير عشان البرج يفعّل الدمج...');
    const burst = trafficBurst(9000).catch(() => 0);
    let best: Carrier[] = [];
    for (let i = 0; i < 3; i++) {
      await new Promise(x => setTimeout(x, 2600));
      const list = await withSession(r, async d => (d.getCarriers ? d.getCarriers() : [])).catch(() => [] as Carrier[]);
      if (list.length > best.length) best = list;
    }
    await burst;
    return best;
  };

  const nrModes = !!cfg?.modes.some(m => m.value === LTE_ONLY);

  const apply = () => {
    if (!info || !cfg || primary === null) return;
    const auto = autoSec && !!cfg.bandRoles;
    const nrBands = Array.isArray(nr) ? nr : [];
    // «تلقائي»: كل ترددات الراوتر الثانية تنضاف «ثانوي بس» — الأساسي ثابت والدمج مفتوح.
    // الراوترات اللي تدعم الأدوار (هواوي lock-freq): الإضافية «ثانوي بس» — ما يختارها أساسي بدل اللي اخترته
    const { lte, roles, nrPrimary: np } = comboPlan({
      primary, extra, auto, supported: cfg.supported, bandRoles: !!cfg.bandRoles, nr: nrBands, nrPrimary,
    });
    const origRoles = cfg.bandRoles ? { lteScell: cfg.lteScell ?? [], nrScell: cfg.nrScell ?? [] } : undefined;
    const lteTxt = auto ? `${bandLabel('LTE', primary)} ⭐ + أي ثانوي` : lte.map(b => bandLabel('LTE', b)).join(' + ');
    const nrTxt = nr === 'none' ? ' · بدون 5G'
      : Array.isArray(nr) ? ` + ${nr.map(b => bandLabel('NR', b) + (b === np ? ' ⭐' : '')).join(' + ')}` : ' + أي 5G';
    const label = `${lteTxt}${nrTxt}`;
    const orig = cfg;
    if (nr !== 'none' && cfg.lteLockKills5g) {
      Alert.alert('ما ينفع على راوترك', 'راوترك ما يثبّت ترددات 4G إلا وهو على «4G فقط» — يعني الـ 5G بيطفي، فدمج 4G مثبّت مع 5G مستحيل عليه.\n\nجرّب «بدون 5G»، أو خلّ 4G تلقائي والراوتر يدمج 5G لحاله.');
      return;
    }
    Alert.alert('غيّر التردد', `${label}\n\nنقيس قبل وبعد، ولو صار أسوأ أو انقطع النت نرجّع إعدادك لحاله.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'طبّق', onPress: async () => {
          setBusy(true);
          setError('');
          setVerdict(null);
          try {
            const res = await safeApply({
              r: info,
              key: `combo:${auto ? `${primary}+auto` : lte.join('+')}:${Array.isArray(nr) ? nr.join('+') + (np !== null ? `*${np}` : '') : nr}`,
              label,
              withNr: nr !== 'none',
              finishable: true,
              onStatus: t => mounted.current && setStatus(t),
              apply: async d => {
                if (nr === 'none') {
                  if (orig.mode !== LTE_ONLY && d.setNetworkMode) await d.setNetworkMode(LTE_ONLY);
                  await d.setBand!(lte, undefined, roles); // 5G «مثل ما هو»
                } else {
                  if ((orig.mode === LTE_ONLY || orig.mode === '08') && d.setNetworkMode) await d.setNetworkMode('00');
                  await d.setBand!(lte, nrBands, roles);
                }
              },
              revert: async d => {
                if (d.setNetworkMode && orig.mode) {
                  try { await d.setNetworkMode(orig.mode); } catch {}
                }
                await d.setBand!(orig.locked, orig.nrLocked, origRoles);
              },
            });
            const m = trialMessage(res, label);
            if (!res.kept) {
              Alert.alert(m.title, m.body);
              return;
            }
            if (res.userFinished) Alert.alert(m.title, m.body);
            // نتأكد: هل البرج فعلاً شغّل الأساسي والثانوي المطلوبين؟
            const list = await readCa(info);
            if (!mounted.current) return;
            setCarriers(list);
            const pcc = list.find(c => c.role === 'PCC' && c.tech === 'LTE');
            const hasNr = list.some(c => c.tech === 'NR' && (!Array.isArray(nr) || nr.includes(c.band)));
            const nrOn = [...new Set(list.filter(c => c.tech === 'NR').map(c => c.band))];
            const pOk = !pcc || pcc.band === primary;
            const nOk = nr === 'none' ? !list.some(c => c.tech === 'NR') : hasNr;
            const extraOn = list.filter(c => c.tech === 'LTE' && c.role === 'SCC').map(c => c.band);
            setVerdict({
              ok: pOk && nOk,
              text: [
                pcc ? (pOk ? `✓ الأساسي ${bandLabel('LTE', pcc.band)}` : `✗ الأساسي طلع ${bandLabel('LTE', pcc.band)} بدل ${bandLabel('LTE', primary)}`) : '• ما قدرنا نقرأ الأساسي',
                nr === 'none' ? (nOk ? '✓ بدون 5G' : '✗ الـ 5G للحين شغال')
                  : nOk ? `✓ الـ 5G مدموج: ${nrOn.map(b => bandLabel('NR', b)).join(' + ')}${Array.isArray(nr) && nr.length > 1 && nrOn.length < 2 ? ' (البرج دمج واحد بس من اللي اخترتها — عادي في NSA)' : ''}`
                  : '✗ البرج ما شغّل الـ 5G — غالباً ما يدمجه مع هالأساسي',
                auto ? (extraOn.length ? `✓ الثانوي (تلقائي): ${extraOn.map(b => bandLabel('LTE', b)).join(' + ')}` : '• الثانوي ما شبك للحين — البرج يضيفه وقت التحميل')
                  : extra.length ? (extraOn.length ? `✓ دمج 4G: ${extraOn.map(b => bandLabel('LTE', b)).join(' + ')}` : '✗ البرج ما دمج ترددات 4G الإضافية') : '',
                // ٦ ديسمبر (عضو SRT858M: «اخترت B3 أساسي وطلع B20»): الراوتر بدون أدوار ما يحدد مين الأساسي
                !pOk && !cfg.bandRoles ? `💡 راوترك ما يحدد مين الأساسي — البرج يختار من الترددات اللي سمحت فيها. تبي ${bandLabel('LTE', primary)} أساسي أكيد؟ اختره لحاله بدون دمج 4G.` : '',
                !cfg.bandRoles && cfg.supported.length > 1 && cfg.supported.every(b => lte.includes(b)) ? '💡 اخترت كل ترددات 4G — يعني 4G بدون تثبيت (الراوتر يختار).' : '',
                np !== null ? (list.some(c => c.tech === 'NR' && c.role === 'PCC' && c.band === np) || nrOn[0] === np ? `✓ أساسي 5G ${bandLabel('NR', np)}` : `• أساسي 5G ${bandLabel('NR', np)} — البرج شغّل ${nrOn.map(b => bandLabel('NR', b)).join(' + ') || 'غيره'}`) : '',
              ].filter(Boolean).join('\n'),
            });
            await saveProfile({ routerId: info.id, name: label, bands: lte, nrBands: nrBands, mode: nr === 'none' ? LTE_ONLY : orig.mode });
          } catch (e: any) {
            if (mounted.current) setError(e?.message ?? String(e));
          } finally {
            if (mounted.current) { setBusy(false); setStatus(''); await load(info); }
          }
        },
      },
    ]);
  };

  const reset = () => {
    if (!info || !cfg) return;
    Alert.alert('رجوع للتلقائي', 'نفك كل الأقفال ونخلي الراوتر يختار بنفسه.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'رجّع', onPress: async () => {
          setBusy(true);
          try {
            await routerWrite(info, async d => {
              if ((cfg.mode === LTE_ONLY || cfg.mode === '08') && d.setNetworkMode) await d.setNetworkMode('00');
              await d.setBand!([], []);
            }, { label: 'رجوع للتلقائي' });
            setPrimary(null); setExtra([]); setNr('any'); setVerdict(null); setAutoSec(!!cfg?.bandRoles); setNrPrimary(null);
            await load(info);
          } catch (e: any) {
            setError(e?.message ?? String(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const lteSeen = bestBySeen(cells, 'LTE');
  const nrSeen = bestBySeen(cells, 'NR');
  const sortBands = (list: number[], seen: Map<number, number>) =>
    [...list].sort((a, b) => (seen.has(b) ? 1 : 0) - (seen.has(a) ? 1 : 0) || (seen.get(b) ?? -999) - (seen.get(a) ?? -999) || a - b);
  // ترددات شبكة الشريحة أول (زين/موبايلي/stc) — وما نخفي أبداً تردد فيه برج أو مختار أو مقفل عليه
  const keepLte = (b: number) => !op || allBands || op.bands.lte.includes(b) || lteSeen.has(b) ||
    primary === b || extra.includes(b) || !!cfg?.locked.includes(b);
  const keepNr = (b: number) => !op || allBands || op.bands.nr.includes(b) || nrSeen.has(b) ||
    nrHas(nr, b) || !!cfg?.nrLocked.includes(b);
  const lteAll = cfg ? sortBands(cfg.supported, lteSeen) : [];
  const nrAll = cfg ? sortBands(cfg.nrSupported, nrSeen) : [];
  const lteList = lteAll.filter(keepLte);
  const nrList = nrAll.filter(keepNr);
  const hiddenCount = op && !allBands ? (lteAll.length - lteList.length) + (nrAll.length - nrList.length) : 0;

  /** الخيارات الستة من صفحة المطورين — بالقفل الآمن وترجع لو ما اتصل */
  const applyStd = (target: NetStandard) => {
    if (!info || !std || target === std) return;
    const prev = std;
    const std1 = STANDARD_LABEL[target];
    const label = `${std1.title} (${std1.sub.split(' — ')[0]})`;
    const risky = target === 'sa' || target === 'lte_tdd' || target === 'lte_fdd';
    Alert.alert(label, (risky
      ? 'إذا برجك أو شريحتك ما تدعم هالوضع بينقطع النت، ونرجّعك لوضعك خلال دقيقة تقريباً.'
      : 'نقيس قبل وبعد، ولو صار أسوأ نرجّعك لوضعك.') + '\n\nالنت بينقطع لحظات.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'جرّب', onPress: async () => {
          setBusy(true);
          setError('');
          setVerdict(null);
          try {
            const res = await safeApply({
              r: info,
              key: `std:${target}`,
              label,
              withNr: target !== 'lte' && target !== 'lte_fdd' && target !== 'lte_tdd',
              onStatus: t => mounted.current && setStatus(t),
              apply: d => d.setNetStandard!(target),
              revert: d => d.setNetStandard!(prev),
            });
            const m = trialMessage(res, label);
            Alert.alert(m.title, m.body);
            await load(info);
          } catch (e: any) {
            if (mounted.current) setError(e?.message ?? String(e));
          } finally {
            if (mounted.current) { setBusy(false); setStatus(''); }
          }
        },
      },
    ]);
  };
  const hasSa = !!cfg?.modes.some(m => m.value === '08');
  const onSa = cfg?.mode === '08';

  /** ZLT (X300A…): قائمة الأوضاع كاملة من صفحة الراوتر (تلقائي = SA+NSA) — بدل خيارين NSA/SA اللي تفترض «تلقائي = 4G + 5G» */
  const fullModes = (info?.driverId === 'zlt' || info?.driverId === 'zlt-vue') && (cfg?.modes.length ?? 0) > 2;
  const applyMode = (target: string, label: string) => {
    if (!info || !cfg || target === cfg.mode) return;
    const orig = cfg.mode;
    Alert.alert(label, 'نقيس قبل وبعد، ولو ما اتصل أو صار أسوأ نرجّعك لوضعك.' + '\n\n' + 'النت بينقطع لحظات.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'جرّب', onPress: async () => {
          setBusy(true);
          setError('');
          setVerdict(null);
          try {
            const res = await safeApply({
              r: info,
              key: `mode:${target}`,
              label,
              withNr: target !== '03',
              onStatus: t => mounted.current && setStatus(t),
              apply: d => d.setNetworkMode!(target),
              revert: d => d.setNetworkMode!(orig),
            });
            const m = trialMessage(res, label);
            Alert.alert(m.title, m.body);
          } catch (e: any) {
            if (mounted.current) setError(e?.message ?? String(e));
          } finally {
            if (mounted.current) { setBusy(false); setStatus(''); await load(info); }
          }
        },
      },
    ]);
  };

  const applySa = (toSa: boolean) => {
    if (!info || !cfg) return;
    const orig = cfg;
    const target = toSa ? '08' : (orig.modes.some(m => m.value === '0803') ? '0803' : '00');
    const label = toSa ? '5G فقط (SA)' : '4G + 5G (NSA)';
    Alert.alert(label, toSa
      ? 'بنحوّل الراوتر لـ 5G لحاله — الـ 5G يصير هو الأساسي.\n\nإذا برجك أو شريحتك ما تدعم SA بينقطع النت، ونرجّعك لحالك على إعدادك خلال دقيقتين تقريباً.'
      : 'بنرجّع الراوتر لـ 4G + 5G.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'جرّب', onPress: async () => {
          setBusy(true);
          setError('');
          setVerdict(null);
          try {
            const res = await safeApply({
              r: info,
              key: `mode:${target}`,
              label,
              withNr: true,
              onlineMs: Math.min(modeWaitMs(info.driverId), 120_000),
              onStatus: t => mounted.current && setStatus(t),
              apply: d => d.setNetworkMode!(target),
              revert: d => d.setNetworkMode!(orig.mode),
            });
            if (!res.kept) {
              const m = toSa ? saFailText(res) : trialMessage(res, label);
              Alert.alert(m.title, m.body);
              return;
            }
            const list = await readCa(info);
            if (!mounted.current) return;
            setCarriers(list);
            const pcc = list.find(c => c.role === 'PCC');
            setVerdict({
              ok: toSa ? !!pcc && pcc.tech === 'NR' : true,
              text: toSa
                ? (pcc && pcc.tech === 'NR' ? `✓ صرت على 5G SA — الأساسي ${bandLabel('NR', pcc.band)}` : '• انتقل الوضع، بس ما قدرنا نقرأ الأساسي — شوف «الدمج الحين»')
                : '✓ رجعت على 4G + 5G',
            });
          } catch (e: any) {
            if (mounted.current) setError(e?.message ?? String(e));
          } finally {
            if (mounted.current) { setBusy(false); setStatus(''); await load(info); }
          }
        },
      },
    ]);
  };

  /** الشرح الطويل كان يزحم الصفحة — صار ورا زر المعلومات */
  const showInfo = () => Alert.alert('كيف تختار؟', [
    '⭐ الأساسي: واحد بس، هو اللي يمسك الاتصال. الرقم تحت التردد = قوة أقرب برج عليه، وكل ما قرب من الصفر أقوى.',
    cfg?.bandRoles
      ? '📶 الثانوي 4G: ترددات يدمجها البرج مع الأساسي. راوترك يخليها «ثانوي بس»، فالأساسي اللي اخترته يبقى ثابت.'
      : '📶 الثانوي 4G: ترددات يدمجها البرج مع الأساسي. لو سمحت بأكثر من تردد، ممكن الراوتر يختار واحد منها أساسي بدل اللي اخترته.',
    '⚡ الثانوي 5G: ينضاف للسرعة. تقدر تختار أكثر من واحد، والبرج يقرر أي واحد يشغّل.',
    '🛡️ نقيس قبل وبعد التطبيق، ولو صار أسوأ أو انقطع النت نرجّع إعدادك لحاله.',
  ].join('\n\n'));

  /** نفس التردد مع نفسه: ما يحتاج اختيار — تثبيت B3 يسمح لحاله بـ B3 + B3 لو البرج فيه قناتين */
  const sameBand = () => {
    if (primary === null) return;
    const b = bandLabel('LTE', primary);
    Alert.alert(`${b} هو الأساسي`, 'لو البرج فيه قناتين على نفس التردد، الراوتر يدمجها لحاله وما يحتاج تختاره هنا. تبي نفحص هل برجك يدعمها؟', [
      { text: 'لا', style: 'cancel' },
      { text: 'افحص', onPress: () => router.push(`/nrdual/${id}?t=lte` as Href) },
    ]);
  };

  // راوتر 4G (ما فيه 5G أبداً): لا تبويبات ولا قسم 5G
  const has5g = !!cfg && (cfg.nrSupported.length > 0 || nrModes || cfg.nrLockable === false);
  const showLte = !has5g || tab !== 'nr';
  const showNr = has5g && tab !== 'lte';
  const manyNr = Array.isArray(nr) && nr.length > 1;

  return (
    <LinearGradient colors={F.page} style={{ flex: 1 }}>
      <FreqHero top={insets.top} onBack={() => router.back()} onInfo={cfg ? showInfo : undefined} />
      <ScrollView contentContainerStyle={[s.page, narrow && { paddingHorizontal: 10 }, { paddingBottom: insets.bottom + 40 }]}>
        {loading && <View style={s.center}><ActivityIndicator size="large" color={F.link} /></View>}
        {!!error && <View style={s.errBox}><Text style={s.err}>{error}</Text></View>}
        {!!status && (
          <View style={s.statusBox}>
            <Text style={s.statusText}>{status}</Text>
            <ActivityIndicator color={F.link} />
          </View>
        )}

        {!loading && !cfg && <Text style={s.hint}>راوترك ما يدعم قفل الترددات، فما نقدر نحدد الأساسي والثانوي.</Text>}

        {!loading && cfg && (
          <>
            {has5g && <FreqTabs value={tab} onChange={setTab} />}

            {showLte && (
              <FreqSection tone="g4" icon="star" title="1. الأساسي (4G)" sub="التردد الرئيسي للاتصال، القوة تحت كل تردد من الأبراج.">
                <FreqGrid n={lteList.length}>
                  {lteList.map(b => (
                    <FreqTile key={b} radio label={bandLabel('LTE', b)} sub={freqLabel('LTE', b) || undefined} sig={lteSeen.get(b)}
                      on={primary === b} busy={busy}
                      onPress={() => { setPrimary(b); setExtra(x => x.filter(y => y !== b)); }} />
                  ))}
                </FreqGrid>
              </FreqSection>
            )}

            {/* ١٩ ديسمبر (عضو SRT858M: «ما أقدر أختار 1 و3 و20 مع بعض»): لازم يبان إنه يقبل أكثر من تردد */}
            {showLte && (
              <FreqSection tone="g4p" icon="layers" title="2. الثانوي (4G)" sub="تقدر تختار أكثر من تردد، مثل B1 + B3 + B20 لدمج الترددات.">
                <FreqGrid n={lteList.length + (cfg.bandRoles ? 1 : 0)}>
                  {!!cfg.bandRoles && (
                    <FreqTile solid label={L('أي ثانوي', 'Any')} sub="تلقائي" on={autoSec} busy={busy}
                      onPress={() => { setAutoSec(v => !v); setExtra([]); }} />
                  )}
                  {lteList.map(b => (
                    <FreqTile key={b} label={bandLabel('LTE', b)} sub={freqLabel('LTE', b) || undefined} sig={lteSeen.get(b)}
                      on={b !== primary && extra.includes(b)} busy={busy}
                      onPress={() => {
                        if (b === primary) { sameBand(); return; }
                        setAutoSec(false); setExtra(x => (x.includes(b) ? x.filter(y => y !== b) : [...x, b]));
                      }} />
                  ))}
                </FreqGrid>
                {!!cfg.bandRoles && primary !== null && !autoSec && extra.length === 0 && (
                  <Text style={[s.hint, { color: F.warn }]}>⚠️ بدون ثانوي = {bandLabel('LTE', primary)} لحاله والدمج ينقطع. تبي الأساسي ثابت والباقي يدمج؟ اختر «أي ثانوي».</Text>
                )}
              </FreqSection>
            )}

            {showNr && (
              <FreqSection tone="g5" icon="bolt" title="3. الثانوي (5G)" sub="التردد الذي يضاف للسرعة، تقدر تختار أكثر من واحد.">
                <FreqGrid n={nrList.length + 1}>
                  <FreqTile solid label="أي 5G" sub="تلقائي" on={nr === 'any'} busy={busy} onPress={() => setNr('any')} />
                  {nrList.map(b => (
                    <FreqTile key={b} label={bandLabel('NR', b)} sub={freqLabel('NR', b) || undefined} sig={nrSeen.get(b)}
                      on={nrHas(nr, b)} busy={busy}
                      onPress={() => setNr(p => {
                        if (!Array.isArray(p)) return [b];
                        if (p.includes(b)) return p.length === 1 ? 'any' : p.filter(x => x !== b);
                        return [...p, b];
                      })} />
                  ))}
                </FreqGrid>
                {nrModes && (
                  <View style={s.row}>
                    <FreqTile wide label="بدون 5G" sub="(يعمل على 4G فقط)" on={nr === 'none'} busy={busy} onPress={() => setNr('none')} />
                  </View>
                )}
                {manyNr && (
                  <Text style={s.hint}>✓ اخترت {nr.length} ترددات 5G — الراوتر يستخدم الأقوى منها. دمجها مع بعض يعتمد على الشركة والبرج (غالباً في وضع SA)، وبعد التطبيق نقولك وش اشتغل فعلاً.</Text>
                )}
                {!!cfg.bandRoles && manyNr && (
                  <>
                    <Text style={s.hint}>⭐ أساسي 5G (اختياري) — الباقي ينضاف «ثانوي بس»:</Text>
                    <FreqGrid n={nr.length + 1}>
                      <FreqTile radio solid label="البرج يختار" sub="تلقائي" on={nrPrimary === null || !nr.includes(nrPrimary)} busy={busy} onPress={() => setNrPrimary(null)} />
                      {nr.map(b => (
                        <FreqTile key={b} radio label={bandLabel('NR', b)} sub="أساسي" on={nrPrimary === b} busy={busy} onPress={() => setNrPrimary(b)} />
                      ))}
                    </FreqGrid>
                  </>
                )}
                {cfg.nrLockable === false && (
                  <Text style={s.hint}>⚡ راوترك ما يقبل تثبيت تردد 5G معيّن — يا تخليه «أي 5G» (البرج يختار) يا «بدون 5G».</Text>
                )}
                {cfg.nrLockable === false && info?.driverId === 'huawei-lte' && (
                  <Pressable onPress={() => router.push(`/devmode/${id}` as Href)} hitSlop={8} accessibilityRole="button">
                    <Text style={s.link}>افتح تثبيت 5G من خيارات المطوّر ‹</Text>
                  </Pressable>
                )}
              </FreqSection>
            )}

            {!!op && (hiddenCount > 0 || allBands) && (
              <FreqFilterPill
                info={allBands ? 'معروض كل ترددات الراوتر' : `معروض ترددات ${op.name} فقط`}
                action={allBands ? `اعرض ترددات ${op.name} بس` : `اعرض كل ترددات الراوتر (+${hiddenCount})`}
                onPress={() => setAllBands(v => !v)}
              />
            )}

            {/* الأساسي ناقص والعضو على تبويب 5G ← نفتح له 4G بدل زر ميّت */}
            <FreqApply text={primary === null ? 'اختر الأساسي أول' : 'تطبيق الترددات'} ready={primary !== null} busy={busy}
              onPress={() => (primary === null ? setTab('all') : apply())} />

            {verdict && (
              <View style={[s.verdict, { borderColor: verdict.ok ? F.good : F.mid }]}>
                <Text style={[s.verdictTitle, { color: verdict.ok ? F.good : F.mid }]}>
                  {verdict.ok ? 'البرج طبّق اختيارك 👌' : 'انطبق جزئياً'}
                </Text>
                <Text style={s.verdictTxt}>{verdict.text}</Text>
                <Text style={s.hint}>وانحفظ في «الملفات» عشان ترجع له بضغطة</Text>
              </View>
            )}

            <FreqReset busy={busy} onPress={reset} />

            {(hasSa || !!std || fullModes) && (
              <LinearGradient colors={F.card} style={s.modeCard}>
                <Text style={s.modeTitle}>وضع الشبكة</Text>
                <Text style={s.hint}>
                  {fullModes
                    ? `أنت الحين على: ${cfg.modes.find(m => m.value === cfg.mode)?.label ?? cfg.mode}. نفس خيارات صفحة راوترك.`
                    : std
                    ? `أنت الحين على: ${STANDARD_LABEL[std].title} (${STANDARD_LABEL[std].sub}). نفس خيارات صفحة المطورين في راوترك.`
                    : onSa ? 'أنت الحين على 5G لحاله — الـ 5G هو الأساسي' : 'أنت على 4G + 5G: الأساسي 4G والـ 5G ثانوي. جرّب SA عشان يصير الـ 5G هو الأساسي'}
                </Text>
                {fullModes ? (
                  <FreqGrid n={cfg.modes.length} cols={2}>
                    {cfg.modes.map(m => (
                      <FreqTile key={m.value} cols={2} radio label={m.label} on={cfg.mode === m.value} busy={busy}
                        onPress={() => applyMode(m.value, m.label)} />
                    ))}
                  </FreqGrid>
                ) : std ? (
                  <FreqGrid n={NET_STANDARDS.length} cols={2}>
                    {NET_STANDARDS.map(x => (
                      <FreqTile key={x} cols={2} radio label={STANDARD_LABEL[x].title} sub={STANDARD_LABEL[x].sub} on={std === x} busy={busy}
                        onPress={() => applyStd(x)} />
                    ))}
                  </FreqGrid>
                ) : (
                  <FreqGrid n={2} cols={2}>
                    <FreqTile cols={2} radio label="4G + 5G" sub="NSA — الحالي عند أغلب الناس" on={!onSa} busy={busy} onPress={() => { if (onSa) applySa(false); }} />
                    <FreqTile cols={2} radio label="5G فقط" sub="SA — الـ 5G أساسي" on={onSa} busy={busy} onPress={() => { if (!onSa) applySa(true); }} />
                  </FreqGrid>
                )}
                {!fullModes && !onSa && saTrial?.verdict === 'noconn' && Date.now() - saTrial.at < 14 * 86400000 && (
                  <Text style={[s.hint, { color: F.bad }]}>
                    جرّبنا SA {Date.now() - saTrial.at < 86400000 ? 'اليوم' : 'قبل أيام'} وما اتصل — غالباً البرج عندك يدعم 5G بنظام NSA بس (فوق 4G)، أو شريحتك ما فيها SA.
                  </Text>
                )}
              </LinearGradient>
            )}
          </>
        )}
      </ScrollView>
    </LinearGradient>
  );
}

const s = sheet({
  page: { paddingHorizontal: 14, paddingTop: 8, gap: 11 },
  center: { alignItems: 'center', paddingVertical: 40 },
  row: { flexDirection: 'row-reverse' },
  hint: { color: F.sub, fontSize: 11.5, textAlign: 'right', lineHeight: 18 },
  link: { color: F.link, fontSize: 12.5, fontWeight: '700', textAlign: 'right', paddingVertical: 6 },
  errBox: { backgroundColor: C.redSoft, borderRadius: 14, padding: 12 },
  err: { color: C.red, fontWeight: '700', textAlign: 'right' },
  statusBox: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, backgroundColor: F.bar, borderWidth: 1, borderColor: F.barLine, borderRadius: 14, padding: 12 },
  statusText: { color: F.link, fontWeight: '700', textAlign: 'right', flexShrink: 1 },
  modeCard: { borderRadius: 20, borderWidth: 1.2, borderColor: F.barLine, padding: 12, gap: 8 },
  modeTitle: { color: F.text, fontWeight: '800', fontSize: 15.5, textAlign: 'right' },
  verdict: { borderWidth: 1.5, borderRadius: 18, padding: 12, gap: 6, backgroundColor: F.bar },
  verdictTitle: { fontWeight: '800', fontSize: 15, textAlign: 'right' },
  verdictTxt: { color: F.text, fontSize: 13, textAlign: 'right', lineHeight: 22 },
});
