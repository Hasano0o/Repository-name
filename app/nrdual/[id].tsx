import { runRouterOp } from '../../src/utils/routerOp';
import { useLeaveGuard } from '../../src/ui/useLeaveGuard';
/**
 * الدمج المزدوج — نفس التردد مرتين:
 *   5G: n77+n77 / n78+n78 (الافتراضي)
 *   4G: B3+B3 / B1+B1 / B40+B40 … (?t=lte) — شفناه شغّال حي على ZTE MU5001 (B3 ‎15+20 ميقا)
 * نقفل الـ 5G على باند واحد، ونحمّل شوي عشان البرج يشغّل الدمج، ونعدّ قنوات 5G الشغالة.
 * قناتين من نفس الباند = برجك يدعم الدمج المزدوج (تقريباً ضعف عرض نطاق 5G).
 * بالآخر نرجّع إعدادك مثل ما كان، والتثبيت يصير بأمان (قياس قبل وبعد + رجوع لو أسوأ).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { reportError } from '../../src/services/errors';
import { withSession } from '../../src/store/sessions';
import { BandConfig, Carrier } from '../../src/drivers/types';
import { snapshot, waitOnline, trialMessage, Snapshot, safeApply, freeRelease } from '../../src/utils/safeLock';
import { trafficBurst } from '../../src/utils/nrprobe';
import { quickDown, pingMs } from '../../src/utils/speedLive';
import { dualPlan, dualSeen, dualVerdict } from '../../src/utils/dualCombo';
import { saveProfile } from '../../src/store/profiles';
import { Icon } from '../../src/ui/Icon';
import { L, Panel } from '../../src/ui/LockDeck';
import { ScenePage, VIOLET } from '../../src/ui/SceneKit';
import { EN_MODE } from '../../src/i18n';
import { BandPick, Facts, hueAt, MergeHead, MergeHero, MergeRow, MT, NowBar, PickGrid, StartBtn, Tag } from '../../src/ui/MergeKit';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** الباندات اللي يصير فيها الدمج المزدوج غالباً (عرض نطاق كبير) */
const CANDIDATES = [77, 78, 41];
/** 4G: الترددات اللي المشغّلين بالسعودية عندهم فيها أكثر من قناة غالباً */
const LTE_CANDIDATES = [3, 1, 40, 41, 7, 38, 8, 20, 28];

interface Row {
  band: number;
  status: 'pending' | 'testing' | 'done' | 'failed';
  note?: string;
  /** كم قناة 5G شفنا على هالباند (أقصى قراءة) */
  nrCount?: number;
  bw?: number;
  snap?: Snapshot | null;
  /** سرعة وبنق حقيقية (4G بس) — نقارن فيها الترددين مع بعض مقابل كل واحد لحاله */
  mbps?: number;
  ping?: number;
}

/** نتيجة تجربة الترددين المزدوجين مع بعض (B3+B3+B40+B40) */
interface Combo {
  bands: number[];
  want: number;
  roles?: { lteScell: number[] };
  status: 'testing' | 'done' | 'failed';
  note?: string;
  seen?: ReturnType<typeof dualSeen>;
  mbps?: number;
  ping?: number;
}

/** تنزيل قصير + بنق. فشل القياس ما يفشّل التجربة */
async function measure(isCancelled: () => boolean): Promise<{ mbps?: number; ping?: number }> {
  if (isCancelled()) return {};
  // مهلة: لو النت معلّق ما نخلي الراوتر مثبّت على تردد التجربة ننتظر البنق
  const ping = await Promise.race([
    pingMs().then(Math.round).catch(() => undefined),
    sleep(5000).then(() => undefined),
  ]);
  if (isCancelled()) return { ping };
  const mbps = await quickDown(4000, 25_000_000, isCancelled).then(x => x.mbps || undefined).catch(() => undefined);
  return { ping, mbps: isCancelled() ? undefined : mbps };
}
const speedTxt = (x: { mbps?: number; ping?: number }) =>
  `${x.mbps ? ` · ${Math.round(x.mbps)} Mbps` : ''}${x.ping ? ` · ${x.ping} ms` : ''}`;

const MHZ: Record<number, string> = { 77: '3.7 جيجا', 78: '3.5 جيجا', 41: '2.5 جيجا' };
const LTE_MHZ: Record<number, string> = { 3: '1800', 1: '2100', 40: '2300', 41: '2500', 7: '2600', 38: '2600', 8: '900', 20: '800', 28: '700' };

/** نحمّل ونقرأ النواقل كم مرة — الدمج ما يطلع إلا وقت التحميل */
async function readNr(r: SavedRouter, isCancelled: () => boolean, tech: 'NR' | 'LTE' = 'NR'): Promise<Carrier[]> {
  const burst = trafficBurst(10000, 25_000_000, isCancelled).catch(() => 0);
  let best: Carrier[] = [];
  for (let i = 0; i < 3 && !isCancelled(); i++) {
    await sleep(2600);
    const list = await withSession(r, async d => (d.getCarriers ? d.getCarriers() : [])).catch(() => [] as Carrier[]);
    const nr = list.filter(c => c.tech === tech);
    if (nr.length > best.length) best = nr;
  }
  await burst;
  return best;
}

export default function NrDual() {
  const { id, t } = useLocalSearchParams<{ id: string; t?: string }>();
  const LTE = t === 'lte';
  const TECH: 'NR' | 'LTE' = LTE ? 'LTE' : 'NR';
  const P = LTE ? 'B' : 'n';
  const NAME = LTE ? 'دمج 4G المزدوج' : 'دمج 5G المزدوج';
  const G = LTE ? '4G' : '5G';
  const freq = (b: number) => (LTE ? (LTE_MHZ[b] ? `${LTE_MHZ[b]} ${EN_MODE ? 'MHz' : 'ميقا'}` : '') : (EN_MODE ? MHZ[b]?.replace('جيجا', 'GHz') : MHZ[b]) ?? '');
  /** نقفل على تردد واحد للتقنية المختارة، ونخلي الثانية مثل ما هي */
  const lockTo = (c: BandConfig, b: number) => (d: any) => (LTE ? d.setBand!([b], undefined) : d.setBand!('keep', [b]));
  /** يرجّع إعداده ومعه أدوار «ثانوي بس» لو كانت محفوظة */
  const restore = (c: BandConfig) => (d: any) =>
    d.setBand!(c.locked, c.nrLocked, c.bandRoles ? { lteScell: c.lteScell ?? [], nrScell: c.nrScell ?? [] } : undefined);
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [combo, setCombo] = useState<Combo | null>(null);
  const [nowNr, setNowNr] = useState<Carrier[] | null>(null);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hasCarriers, setHasCarriers] = useState(true);
  const [pick, setPick] = useState<number | null>(null);
  const [manual, setManual] = useState<{ band: number; count: number; bw?: number } | null>(null);
  const cancel = useRef(false);
  // خروج وقت الفحص ← تأكيد (كان يكمل بالخلفية ويطلع «الراوتر مشغول» لو رجع)
  useLeaveGuard(running, { what: 'فحص الدمج المزدوج', onStop: () => { cancel.current = true; } });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      const r = await getRouter(id);
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      try {
        const { c, car, canCar } = await withSession(r, async d => ({
          c: d.getBandConfig ? await d.getBandConfig() : null,
          car: d.getCarriers ? await d.getCarriers().catch(() => [] as Carrier[]) : [],
          canCar: !!d.getCarriers,
        }));
        if (!c) throw new Error('راوترك ما يدعم تثبيت الترددات.');
        if (!mounted.current) return;
        setCfg(c);
        setHasCarriers(canCar);
        // راوتر ما يكشف القنوات (WIS ٤ ديسمبر) ← ما نقول «ما فيه 5G شغال» وهو شغال
        setNowNr(canCar ? car.filter(x => x.tech === TECH) : null);
        // الباند اللي شغال الحين أول، وبعدها الباقي
        const live = car.filter(x => x.tech === TECH).map(x => x.band);
        const list = (LTE ? LTE_CANDIDATES.filter(b => c.supported.includes(b)).slice(0, 4) : CANDIDATES.filter(b => c.nrSupported.includes(b)))
          .sort((a, b) => (live.includes(b) ? 1 : 0) - (live.includes(a) ? 1 : 0));
        setRows(list.map(band => ({ band, status: 'pending' })));
      } catch (e: any) {
        if (mounted.current) setError(e?.message ?? String(e));
      reportError('nrdual', e, info);
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();
    return () => { mounted.current = false; cancel.current = true; };
  }, [id]);

  const start = () => {
    if (!info || !cfg || !rows.length) return;
    Alert.alert(
      NAME,
      `بنجرب ${rows.map(r => P + r.band).join(' و ')}: نقفل الـ ${G} على كل واحد ونشوف هل برجك يشغّل قناتين منه.\n\n` +
      `⏱ ~${rows.length + (LTE ? 1 : 0)} دقيقة · 📶 ينقطع الاتصال لحظات · 📊 ~${LTE ? 60 : 30} ميقا لكل تجربة\n\n${LTE ? 'لو نجح أكثر من تردد نجرّب أفضل اثنين مع بعض.\n\n' : ''}بالآخر نرجّع إعدادك مثل ما كان.`,
      [{ text: 'إلغاء', style: 'cancel' }, { text: 'ابدأ', onPress: run }],
    );
  };

  const run = async () => {
    if (!info || !cfg) return;
    // الفحص كله عملية وحدة على الراوتر
    await runRouterOp(info, NAME, async op => {
    cancel.current = false;
    setRunning(true); setFinished(false); setError(''); setCombo(null);
    const list: Row[] = rows.map(r => ({ band: r.band, status: 'pending' }));
    setRows([...list]);
    const upd = (i: number, p: Partial<Row>) => {
      list[i] = { ...list[i], ...p };
      if (mounted.current) setRows([...list]);
    };
    try {
      for (let i = 0; i < list.length; i++) {
        if (cancel.current) break;
        const b = list[i].band;
        upd(i, { status: 'testing', note: `نقفل الـ ${G} على ${P}${b}...` });
        try {
          await withSession(info, lockTo(cfg, b), false);
          // بعض الراوترات تقبل الطلب وما تقفل الـ 5G فعلاً — نتأكد
          const after = await withSession(info, d => (d.getBandConfig ? d.getBandConfig() : Promise.resolve(null)), false).catch(() => null);
          if (after && !(LTE ? after.locked : after.nrLocked).includes(b)) {
            upd(i, { status: 'failed', note: `راوترك ما يسمح بقفل ${G} على تردد معيّن` });
            break;
          }
          upd(i, { note: 'ننتظر الاتصال...' });
          const ok = await waitOnline(info, 40000, () => cancel.current);
          if (cancel.current) { upd(i, { status: 'pending', note: undefined }); break; }
          if (!ok) { upd(i, { status: 'failed', note: 'ما اتصل على هالتردد' }); continue; }
          upd(i, { note: 'نحمّل شوي عشان البرج يشغّل الدمج...' });
          const nr = await readNr(info, () => cancel.current, TECH);
          const same = nr.filter(c => c.band === b);
          const bw = same.reduce((a, c) => a + (c.bandwidth ?? 0), 0);
          const snap = await snapshot(info, !LTE, 2);
          if (LTE && same.length >= 2) upd(i, { note: 'نقيس السرعة...' });
          const sp = LTE && same.length >= 2 ? await measure(() => cancel.current) : {};
          upd(i, {
            status: 'done', nrCount: same.length, bw: bw || undefined, snap, ...sp,
            note: same.length >= 2 ? undefined : same.length === 1 ? 'قناة وحدة بس' : `ما مسك ${G} على هالتردد`,
          });
        } catch (e: any) {
          upd(i, { status: 'failed', note: e?.message ?? 'خطأ' });
        }
      }
      // ترددين نجحوا ← نجرّبهم مع بعض: البرج هو اللي يقرر كم قناة يدمج
      const plan = LTE && !cancel.current
        ? dualPlan(list.filter(r => r.status === 'done').map(r => ({ band: r.band, count: r.nrCount ?? 0, bw: r.bw, sinr: r.snap?.sinr })), !!cfg.bandRoles)
        : null;
      if (plan) {
        let cur: Combo = { ...plan, status: 'testing', note: 'نفتح الترددين مع بعض...' };
        const put = (p: Partial<Combo>) => { cur = { ...cur, ...p }; if (mounted.current) setCombo(cur); };
        put({});
        try {
          await withSession(info, d => d.setBand!(plan.bands, undefined, plan.roles), false);
          const after = await withSession(info, d => (d.getBandConfig ? d.getBandConfig() : Promise.resolve(null)), false).catch(() => null);
          if (after && !plan.bands.every(b => after.locked.includes(b))) throw new Error('راوترك ما قبل الترددين مع بعض');
          put({ note: 'ننتظر الاتصال...' });
          if (!(await waitOnline(info, 40000, () => cancel.current))) {
            if (!cancel.current) put({ status: 'failed', note: 'ما اتصل والترددين مع بعض' });
          } else {
            put({ note: 'نحمّل شوي عشان البرج يشغّل الدمج...' });
            const seen = dualSeen(await readNr(info, () => cancel.current, 'LTE'), plan.bands);
            put({ seen, note: 'نقيس السرعة...' });
            const sp = seen.merged ? await measure(() => cancel.current) : {};
            put({ status: 'done', note: undefined, ...sp });
          }
        } catch (e: any) {
          put({ status: 'failed', note: e?.message ?? 'خطأ' });
        }
        if (cancel.current && mounted.current) setCombo(null);
      }
    } finally {
      setStatus('نرجّع إعدادك...');
      try { await withSession(info, restore(cfg), false); } catch {}
      // لو ما رجع (بعض راوترات ZTE تعلق بعد القفل) نفك كل شي عشان يلقط أقوى برج
      const back = await waitOnline(info, 45000, () => false);
      if (!back) await freeRelease(info, st => { if (mounted.current) setStatus(st); }, undefined, op).catch(() => false);
      if (mounted.current) { setRunning(false); setFinished(true); setStatus(''); }
    }
    });
  };

  const dual = rows.filter(r => r.status === 'done' && (r.nrCount ?? 0) >= 2)
    .sort((a, b) => (b.bw ?? 0) - (a.bw ?? 0) || (b.snap?.cap ?? 0) - (a.snap?.cap ?? 0));
  const best = dual[0];
  const comboOk = combo?.status === 'done' && !!combo.seen?.merged;
  const comboName = combo ? combo.bands.map(b => `B${b}+B${b}`).join(' + ') : '';
  const verdict = comboOk ? dualVerdict(combo!.mbps, dual.filter(d => combo!.bands.includes(d.band)).map(d => d.mbps)) : 'unknown';
  // مزدوج = نفس التردد مرتين (B3+B3) — مو أي ناقلين مختلفين
  const dupBand = (nowNr ?? []).map(c => c.band).find((b, i, arr) => arr.indexOf(b) !== i);
  const nowDual = dupBand !== undefined;

  /** يثبّت الخيار اللي اختاره المستخدم (افتراضياً الأوسع) — كل خيار مدعوم له زر */
  const apply = (pickRow: typeof best = best) => {
    const best = pickRow;
    if (!info || !cfg || !best) return;
    const label = `دمج ${G} مزدوج ${P}${best.band}+${P}${best.band}`;
    Alert.alert('ثبّت ' + label, 'نثبّته بأمان: نقيس قبل وبعد، ولو ما صار أفضل نرجّع إعدادك.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ثبّت', onPress: async () => {
          setRunning(true);
          try {
            const res = await safeApply({
              r: info,
              key: `${LTE ? 'ltedual' : 'nrdual'}:${best.band}`,
              label,
              withNr: !LTE,
              apply: lockTo(cfg, best.band),
              revert: restore(cfg),
              onStatus: st => { if (mounted.current) setStatus(st); },
            });
            if (res.kept) {
              await saveProfile({ routerId: info.id, name: label, bands: LTE ? [best.band] : cfg.locked, nrBands: LTE ? cfg.nrLocked : [best.band], mode: cfg.mode }).catch(() => {});
            }
            const m = trialMessage(res, label);
            Alert.alert(m.title, m.body);
          } catch (e: any) {
            setError(e?.message ?? String(e));
            reportError('nrdual', e, info);
          } finally {
            if (mounted.current) { setRunning(false); setStatus(''); }
          }
        },
      },
    ]);
  };

  /** يثبّت الترددين مع بعض — نفس الأمان: قياس قبل وبعد ورجوع لو أسوأ */
  const applyCombo = () => {
    if (!info || !cfg || !combo || !comboOk) return;
    const { bands, roles } = combo;
    const label = `دمج 4G ${bands.map(b => 'B' + b).join('+')} مع بعض`;
    Alert.alert('ثبّت ' + label, 'نثبّته بأمان: نقيس قبل وبعد، ولو ما صار أفضل نرجّع إعدادك.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ثبّت', onPress: async () => {
          setRunning(true);
          try {
            const res = await safeApply({
              r: info,
              key: `ltedual:${bands.join('+')}`,
              label,
              withNr: false,
              apply: d => d.setBand!(bands, undefined, roles),
              revert: restore(cfg),
              onStatus: st => { if (mounted.current) setStatus(st); },
            });
            if (res.kept) {
              await saveProfile({ routerId: info.id, name: label, bands, nrBands: cfg.nrLocked, mode: cfg.mode }).catch(() => {});
            }
            const m = trialMessage(res, label);
            Alert.alert(m.title, m.body);
          } catch (e: any) {
            setError(e?.message ?? String(e));
            reportError('nrdual', e, info);
          } finally {
            if (mounted.current) { setRunning(false); setStatus(''); }
          }
        },
      },
    ]);
  };

  /** يدوي: المستخدم يختار التردد ونقفل عليه ونخليه (بدون رجوع تلقائي) */
  const manualLock = () => {
    if (!info || !cfg || pick === null) return;
    const b = pick;
    Alert.alert(
      `قفل الـ ${G} على ${P}${b}`,
      `نقفل الـ ${G} على هالتردد ونخليه مثبّت — ينقطع الاتصال لحظات.\nتقدر ترجع لإعدادك القديم بزر «رجّع إعدادي».`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'ثبّت', onPress: async () => {
            await runRouterOp(info, `قفل ${G} على ${P}${b}`, async () => {
            cancel.current = false;
            setRunning(true); setError(''); setManual(null);
            try {
              setStatus(`نقفل الـ ${G} على ${P}${b}...`);
              await withSession(info, lockTo(cfg, b), false);
              const after = await withSession(info, d => (d.getBandConfig ? d.getBandConfig() : Promise.resolve(null)), false).catch(() => null);
              if (after && !(LTE ? after.locked : after.nrLocked).includes(b)) throw new Error(`راوترك ما يسمح بقفل ${G} على تردد معيّن`);
              setStatus('ننتظر الاتصال...');
              const ok = await waitOnline(info, 40000, () => cancel.current);
              if (!ok) throw new Error('ما اتصل على هالتردد — اضغط «رجّع إعدادي»');
              setStatus('نحمّل شوي ونشوف هل البرج شغّل الدمج...');
              const nr = (await readNr(info, () => cancel.current, TECH)).filter(c => c.band === b);
              const bw = nr.reduce((a, c) => a + (c.bandwidth ?? 0), 0);
              if (mounted.current) setManual({ band: b, count: nr.length, bw: bw || undefined });
              await saveProfile({ routerId: info.id, name: `${G} مقفل ${P}${b}`, bands: LTE ? [b] : cfg.locked, nrBands: LTE ? cfg.nrLocked : [b], mode: cfg.mode }).catch(() => {});
            } catch (e: any) {
              if (mounted.current) setError(e?.message ?? String(e));
              reportError('nrdual', e, info);
            } finally {
              if (mounted.current) { setRunning(false); setStatus(''); }
            }
            });
          },
        },
      ],
    );
  };

  const manualRevert = async () => {
    if (!info || !cfg) return;
    await runRouterOp(info, 'رجّع إعدادي', async op => {
    setRunning(true); setError('');
    try {
      setStatus('نرجّع إعدادك...');
      await withSession(info, restore(cfg), false);
      const back = await waitOnline(info, 45000, () => false);
      if (!back) await freeRelease(info, st => { if (mounted.current) setStatus(st); }, undefined, op).catch(() => false);
      if (mounted.current) setManual(null);
    } catch (e: any) {
      if (mounted.current) setError(e?.message ?? String(e));
      reportError('nrdual', e, info);
    } finally {
      if (mounted.current) { setRunning(false); setStatus(''); }
    }
    });
  };

  const nowTxt = !nowNr ? '' : nowDual
    ? `شغال الحين: ${P}${dupBand}+${P}${dupBand}`
    : nowNr.length > 1
      ? `الحين: ${nowNr.map(c => P + c.band).join(' + ')} — دمج عادي، مو مزدوج`
      : nowNr.length === 1
        ? `الحين: قناة ${G} وحدة (${P}${nowNr[0].band})`
        : `الحين ما فيه ${G} شغال — التجربة تصحّيه بتحميل قصير`;
  const ready = !loading && rows.length > 0 && hasCarriers;

  return (
    <ScenePage art="merge" title={NAME} sub={LTE ? 'دمج قناتين 4G لسرعة أعلى واستقرار أفضل' : 'دمج قناتين 5G لسرعة أعلى واستقرار أفضل'} icon={<Icon name="layers" size={23} color={VIOLET} stroke={2.1} />}>
      <MergeHero art={LTE ? 'r4' : 'g5'} emoji="⚡" title={NAME} text={LTE
        ? 'قناتين 4G على نفس التردد (مثل B3+B3) تزيد عرض النطاق والسرعة. نجرب كل تردد لحاله ونقول لك وين برجك يشغّل الدمج.'
        : 'قناتين 5G على نفس التردد (مثل n78+n78) تقريباً تضاعف سرعة الـ 5G. نجرب ونقول لك هل برجك يدعمه.'}>
        {loading && <ActivityIndicator color={VIOLET} />}
        {!loading && !!nowTxt && <NowBar text={nowTxt} ok={nowDual} />}
        {!loading && !hasCarriers && <Text style={MT.warn}>راوترك ما يكشف تفاصيل القنوات، فما نقدر نتأكد من الدمج المزدوج.</Text>}
        {!loading && !rows.length && hasCarriers && (
          <Text style={MT.warn}>{LTE ? 'راوترك ما يدعم ترددات 4G اللي يصير فيها الدمج المزدوج عادةً.' : 'راوترك ما يدعم n77 ولا n78 ولا n41 — الدمج المزدوج يحتاج واحد منها.'}</Text>
        )}
        {ready && <Facts items={[{ icon: 'pulse', a: 'نجرب كل تردد', b: 'لحاله' }, { icon: 'bars', a: 'ينقطع الاتصال', b: 'لحظات' }, { icon: 'time', a: 'حوالي دقيقة', b: 'لكل تجربة' }]} />}
        {ready && <StartBtn stop={running} text={running ? 'إيقاف (ونرجّع إعدادك)' : finished ? 'أعد التجربة' : 'ابدأ التجربة'} onPress={running ? () => { cancel.current = true; } : start} />}
        {!!status && <Text style={MT.status}>{status}</Text>}
        {!!error && <Text style={MT.err}>{error}</Text>}
      </MergeHero>

      {finished && (
        <Panel line={best ? L.on : undefined} style={{ gap: 8 }}>
          {best ? (
            <>
              <Text style={MT.strong}>
                {dual.length > 1
                  ? `🎉 برجك يدعم ${dual.length} خيارات — اختر اللي تبيه:`
                  : `🎉 برجك يدعم ${P}${best.band}+${P}${best.band}${best.bw ? ` (${Math.round(best.bw)} MHz)` : ''}`}
              </Text>
              {comboOk && verdict === 'better' && <StartBtn off={running} text={`ثبّت الاثنين مع بعض · ${Math.round(combo!.mbps!)} Mbps`} onPress={applyCombo} />}
              {dual.map((d, i) => (
                <StartBtn key={d.band} icon="lock" off={running} onPress={() => apply(d)}
                  text={`${i === 0 && dual.length > 1 ? '⭐ ' : ''}ثبّت ${P}${d.band}+${P}${d.band}${d.bw ? ` · ${Math.round(d.bw)} MHz` : ''}${d.snap?.sinr !== undefined ? ` · SINR ${Math.round(d.snap.sinr)}` : ''}`} />
              ))}
              {dual.length > 1 && (
                <Text style={MT.body}>⭐ = الأوسع (سرعة أعلى غالباً). الأعلى SINR أثبت وأقل تقطيع. كل تثبيت نقيس قبل وبعد، ولو ما صار أفضل نرجّع إعدادك — فتقدر تجرّب الاثنين وتقارن.</Text>
              )}
              <Text style={MT.body}>ينحفظ في «الملفات» عشان ترجع له بضغطة.</Text>
            </>
          ) : (
            <>
              <Text style={MT.strong}>برجك ما شغّل الدمج المزدوج حالياً.</Text>
              <Text style={MT.body}>
                هذا يعتمد على البرج نفسه وكم قناة {G} مشغّلة فيه — مو على راوترك. جرّب في وقت ثاني، أو بعد ما توجّه الراوتر لبرج ثاني.
              </Text>
            </>
          )}
          <Text style={MT.body}>رجّعنا إعدادك مثل ما كان.</Text>
        </Panel>
      )}

      {ready && (
        <Panel style={{ gap: 8 }}>
          <MergeHead emoji="✋" title="يدوي — اختر بنفسك" tower={LTE} sub={`تعرف تردد برجك؟ اختره ونقفل الـ ${G} عليه ونخليه مثبّت، ونقول لك هل شغّل الدمج.`} />
          <PickGrid>
            {rows.map(r => <BandPick key={r.band} code={P + r.band} sub={freq(r.band)} nr={!LTE} on={pick === r.band} disabled={running} onPress={() => setPick(p => (p === r.band ? null : r.band))} />)}
          </PickGrid>
          <StartBtn icon={pick === null ? 'down' : 'lock'} off={pick === null || running} text={pick === null ? 'اختر التردد أول' : `ثبّت على ${P}${pick}`} onPress={manualLock} />
          {manual && (
            <>
              <NowBar ok={manual.count >= 2} text={manual.count >= 2
                ? `الدمج شغال: ${P}${manual.band}+${P}${manual.band}${manual.bw ? ` (${Math.round(manual.bw)} MHz)` : ''}`
                : manual.count === 1
                  ? `مقفل على ${P}${manual.band} — قناة وحدة بس حالياً`
                  : `مقفل على ${P}${manual.band} — ما مسك ${G} عليه`} />
              <Text style={MT.body}>انحفظ في «الملفات». لو ما عجبك:</Text>
              <Pressable style={[MT.ghost, running && { opacity: 0.5 }]} disabled={running} onPress={manualRevert} accessibilityRole="button"><Text style={MT.ghostT}>رجّع إعدادي</Text></Pressable>
            </>
          )}
        </Panel>
      )}

      {rows.length > 0 && (
        <Panel style={{ gap: 7 }}>
          <MergeHead icon={<Icon name="layers" size={27} color={VIOLET} stroke={2} />} title="تركيبات جاهزة للدمج" sub="اضغط أي تركيبة ونثبّتها بأمان: نقيس قبل وبعد" />
          {rows.map((r, i) => {
            const ok = r.status === 'done' && (r.nrCount ?? 0) >= 2;
            const first = !finished && !running && i === 0 && r.status === 'pending';
            return (
              <MergeRow key={r.band} combo hue={hueAt(i)} hot={first || (finished && best?.band === r.band)} title={`${P}${r.band} + ${P}${r.band}`} sub={freq(r.band)}
                disabled={running} onPress={hasCarriers && (r.status === 'pending' || ok) ? () => apply(r) : undefined}
                tag={r.status === 'testing' ? <ActivityIndicator size="small" color={VIOLET} />
                  : r.status === 'done' ? <Tag text={ok ? '✓ مدعوم' : '✗ مو مدعوم'} tone={ok ? 'green' : 'amber'} />
                  : r.status === 'failed' ? <Tag text="ما ضبطت" tone="red" />
                  : first ? <Tag text="موصى به" star /> : undefined}>
                {r.status === 'done' && (
                  <Text style={MT.nums}>
                    {(r.nrCount ?? 0)} {(r.nrCount ?? 0) === 1 ? 'قناة' : 'قنوات'} {G}
                    {r.bw ? ` · ${Math.round(r.bw)} MHz` : ''}
                    {r.snap?.sinr !== undefined ? ` · SINR ${Math.round(r.snap.sinr)}` : ''}
                    {speedTxt(r)}
                  </Text>
                )}
                {!!r.note && <Text style={MT.body}>{r.note}</Text>}
              </MergeRow>
            );
          })}
          {combo && (
            <MergeRow combo hue="violet" hot={comboOk && verdict === 'better'} title={comboName} sub="الاثنين مع بعض" disabled={running} onPress={comboOk && finished ? applyCombo : undefined}
              tag={combo.status === 'testing' ? <ActivityIndicator size="small" color={VIOLET} /> : <Tag text={comboOk ? '✓ اندمجوا' : '✗ ما اندمجوا'} tone={comboOk ? 'green' : 'amber'} />}>
              {combo.status === 'done' && combo.seen && (
                <Text style={MT.nums}>
                  {`اندمج ${combo.seen.count} من ${combo.want} قنوات`}
                  {combo.seen.bw ? ` · ${Math.round(combo.seen.bw)} MHz` : ''}
                  {speedTxt(combo)}
                </Text>
              )}
              {combo.status === 'done' && !!combo.seen?.names && (
                <Text style={MT.body}>{combo.seen.primary ? `${combo.seen.names} — الأساسي B${combo.seen.primary}` : combo.seen.names}</Text>
              )}
              {!!combo.note && <Text style={MT.body}>{combo.note}</Text>}
              {combo.status === 'done' && !comboOk && <Text style={MT.body}>البرج ما شغّل الترددين مع بعض — ثبّت واحد منهم.</Text>}
              {comboOk && finished && (
                <Text style={MT.body}>
                  {verdict === 'better' ? '⭐ أسرع من كل تردد لحاله.'
                    : verdict === 'worse' ? '⚠️ أبطأ من تردد واحد لحاله — ما ننصح فيه.'
                    : verdict === 'same' ? 'قريب من سرعة التردد الواحد — ما فرق كثير.'
                    : 'ما قدرنا نقارن السرعة — جرّبه وشف.'}
                </Text>
              )}
            </MergeRow>
          )}
        </Panel>
      )}
    </ScenePage>
  );
}
