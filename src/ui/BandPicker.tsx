/**
 * اختيار الترددات — بأسماء مفهومة (700 · يوصل بعيد) بدل B28.
 * المستخدم يختار الترددات المسموحة لـ 4G و 5G، يشوف السرعة المتوقعة وتركيبة الدمج،
 * ويجرّب التركيبة دقيقة (الشاشة تطبّقها بأمان وترجع لو صارت أسوأ).
 * النجمة = التردد الأساسي الفعلي الحين (من النواقل) — للعرض فقط.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, useWindowDimensions } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BandConfig, BandRoles, Carrier } from '../drivers/types';
import { BandKind, bandMhz, bandKindOf } from '../utils/bands';
import { BandRoleKind, liveRoles } from '../utils/bandRole';
import { C, isDark, tBg, tBd, tFg } from './theme';
import { Icon } from './Icon';
import { BandTile, ComboPart, GroupHead, InfoPills, L, LockButton, LockHero, LockTab, LockTabs, PickBanner, Picked, TopBands } from './LockDeck';
import { ltr } from './deck';
import { EN_MODE, sheet } from '../i18n';

export type Tech = 'LTE' | 'NR';
/** أقوى قراءة شفناها لكل تردد من الأبراج المجاورة */
export interface BandSeen { rsrp?: number; sinr?: number; score: number }

type Kind = BandKind;
/** لون مميز لكل تقنية: 4G أزرق و 5G بنفسجي */
const TECH_TONE: Record<Tech, { fg: string; soft: string; line: string }> = isDark
  ? { LTE: { fg: '#8fc4ff', soft: '#0b2250', line: '#24508f' }, NR: { fg: '#d0adff', soft: '#221152', line: '#5a35a8' } }
  : { LTE: { fg: '#1a5fe0', soft: '#eef4ff', line: '#c9d8ff' }, NR: { fg: '#7030d8', soft: '#f5f0ff', line: '#dccdff' } };
const ROLE_TXT: Record<BandRoleKind, string> = EN_MODE
  ? { lteMain: 'PCC', lteSec: 'SCC', nrMain: 'PCC', nrSec: 'SCC' } // «Secondary» أطول من المربع
  : { lteMain: 'أساسي', lteSec: 'ثانوي', nrMain: 'أساسي', nrSec: 'ثانوي' };
const LAYOUT_KEY = 'bandly.bandsLayout';
const LOCK_KIND_TEXT = { none: 'تلقائي', band: 'ترددات', channel: 'قناة', cell: 'برج' } as const;
const SIG_TEXT = ['ما ظهر برج', 'ضعيفة', 'متوسطة', 'قوية', 'قوية جداً'];

const mhzOf = bandMhz;
const kindOf = bandKindOf;
const levelOf = (s?: BandSeen) => (!s ? 0 : s.score >= 0.75 ? 4 : s.score >= 0.55 ? 3 : s.score >= 0.35 ? 2 : 1);
const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every(x => b.includes(x));

/** عرض نطاق تقريبي لكل تردد عند stc/موبايلي/زين لو الراوتر ما عطانا الرقم */
const TYPICAL_BW: Record<Tech, Record<number, number>> = {
  LTE: { 28: 10, 20: 10, 8: 10, 3: 20, 1: 20, 7: 20, 38: 20, 40: 20, 41: 20, 42: 20 },
  NR: { 78: 100, 77: 100, 41: 100, 40: 50, 28: 20, 1: 20, 3: 20 },
};

/** سرعة تقديرية (ميقا) لتردد: عرض النطاق × كفاءة حسب الإشارة */
function estMbps(tech: Tech, b: number, seen?: BandSeen, bw?: number) {
  const width = bw ?? TYPICAL_BW[tech][b] ?? (tech === 'NR' ? 40 : 15);
  const s = seen ? seen.score : 0.3;
  const eff = (0.4 + 4.4 * s) * (tech === 'NR' ? 1.25 : 1); // بت/هرتز تقريباً مع MIMO
  return width * eff * 0.7;
}

export interface BandPickerProps {
  /** سطر الحالة فوق (على أي تردد الحين) */
  verdict: string;
  cfg: BandConfig;
  seen: Record<string, BandSeen>; // المفتاح "LTE:28" أو "NR:78"
  /** قراءات فحص قديم (أكثر من أسبوع) — نعرضها باهتة مع عمرها، وما نعتمدها في الترتيب والاقتراح */
  staleSeen?: Record<string, BandSeen>;
  staleDays?: number;
  carriers: Carrier[];
  activeLte: number[];
  activeNr: number[];
  busy: boolean;
  /** roles: «ثانوي بس» لكل تردد — بس للراوترات اللي cfg.bandRoles عندها */
  onTry: (lte: number[], nr: number[] | undefined, label: string, roles?: BandRoles) => void;
  onAuto: () => void;
  /** ترددات فحصناها (ثبّتنا عليها) وما مسك برج — المفتاح "LTE:7" */
  none?: string[];
  /** فحص الترددات اللي ما انقاست: يثبّت على كل واحد لحاله ويقيس */
  onScan?: (tech: Tech, bands: number[]) => void;
  scanning?: boolean;
  scanNote?: string;
  /** شبكة الشريحة وتردداتها — نعرضها أول بدل كل اللي يدعمها الراوتر */
  op?: { name: string; bands: { lte: number[]; nr: number[] } } | null;
  /** هواوي: يفتح «خيارات المطوّر» لما تثبيت 5G مقفول */
  onDevMode?: () => void;
}

export function BandPicker({ verdict, cfg, seen, staleSeen = {}, staleDays = 0, carriers, activeLte, activeNr, busy, onTry, onAuto, none = [], onScan, scanning, scanNote, op, onDevMode }: BandPickerProps) {
  const [tab, setTab] = useState<LockTab>('all');
  const [showAll, setShowAll] = useState(false);
  // ٣٠ نوفمبر (لقطة ٣٤٠): المفتاح يركب على رقم التردد، وشرائح البطاقة تنقص — في الجوال الضيق نخفي شارة «1.8G» (نفس الرقم)
  const narrow = useWindowDimensions().width < 370;
  // شكل القائمة: مربعات (الجديد) أو صفوف (القديم) — يتذكر اختيارك
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  useEffect(() => {
    AsyncStorage.getItem(LAYOUT_KEY).then(v => { if (v === 'list') setLayout('list'); }).catch(() => {});
  }, []);
  const changeLayout = (l: 'grid' | 'list') => {
    setLayout(l);
    AsyncStorage.setItem(LAYOUT_KEY, l).catch(() => {});
  };
  // فاضي = تلقائي (الراوتر يختار). ٢٨ ديسمبر: المفتاح الشغال = تردد أنت اخترته، مو «مسموح»
  const [lte, setLte] = useState<number[]>(cfg.locked);
  const [nr, setNr] = useState<number[]>(cfg.nrLocked);
  // «ثانوي بس» (Scell): يندمج مع الأساسي بس ما يصير هو الأساسي — هواوي lock-freq
  const [lteSc, setLteSc] = useState<number[]>(cfg.lteScell ?? []);
  const [nrSc, setNrSc] = useState<number[]>(cfg.nrScell ?? []);
  useEffect(() => {
    setLte(cfg.locked); setNr(cfg.nrLocked);
    setLteSc(cfg.lteScell ?? []); setNrSc(cfg.nrScell ?? []);
  }, [cfg]);
  const roles = !!cfg.bandRoles;

  const hasNr = cfg.nrSupported.length > 0;
  const supported = (t: Tech) => (t === 'LTE' ? cfg.supported : cfg.nrSupported);
  const sel = (t: Tech) => (t === 'LTE' ? lte : nr);
  /** يدخل في الحساب: مختار، أو ما فيه اختيار أصلاً (تلقائي) */
  const allowed = (t: Tech, b: number) => !norm(t).length || norm(t).includes(b);
  /** كل الترددات مختارة = نفس التلقائي */
  const norm = (t: Tech) => (sameSet(sel(t), supported(t)) ? [] : sel(t));
  const known = (t: Tech, b: number) =>
    !!seen[t + ':' + b] || (t === 'LTE' ? activeLte : activeNr).includes(b) ||
    (t === 'LTE' ? cfg.locked : cfg.nrLocked).includes(b) ||
    !!op && (t === 'LTE' ? op.bands.lte : op.bands.nr).includes(b);

  /** «ما ظهر برج» كانت مضلّلة: الراوتر ما يقيس إلا ترددات قريبة من اللي ماسكه */
  const sigText = (t: Tech, b: number, lvl: number) =>
    lvl > 0 ? SIG_TEXT[lvl] : none.includes(t + ':' + b) ? 'ما فيه برج' : 'غير مفحوص';
  /** قراءة الفحص القديم لتردد ما له قراءة حديثة */
  const oldOf = (t: Tech, b: number) => (seen[t + ':' + b] ? undefined : staleSeen[t + ':' + b]);
  const ago = staleDays === 1 ? 'أمس' : staleDays === 2 ? 'قبل يومين' : `قبل ${staleDays} أيام`;
  const unknownOf = (t: Tech) => supported(t).filter(b =>
    !seen[t + ':' + b] && !none.includes(t + ':' + b) && !(t === 'LTE' ? activeLte : activeNr).includes(b));

  const list = (t: Tech) => {
    const all = supported(t);
    const shown = showAll ? all : all.filter(b => known(t, b) || (sel(t).length > 0 && sel(t).includes(b)));
    const base = shown.length ? shown : all;
    // الأقوى فوق، وبعدها حسب التردد
    return [...base].sort((a, b) =>
      (seen[t + ':' + b]?.score ?? -1) - (seen[t + ':' + a]?.score ?? -1) || mhzOf(t, a) - mhzOf(t, b));
  };

  const scOf = (t: Tech) => (t === 'LTE' ? lteSc : nrSc).filter(b => sel(t).includes(b));
  const isSc = (t: Tech, b: number) => roles && sel(t).length > 0 && scOf(t).includes(b);
  /** يبدّل دور التردد: «أساسي + ثانوي» ⇄ «ثانوي بس» (لازم يبقى واحد أساسي على الأقل) */
  const toggleRole = (t: Tech, b: number) => {
    if (busy || !roles || !sel(t).length || !sel(t).includes(b)) return;
    const cur = scOf(t);
    const next = cur.includes(b) ? cur.filter(x => x !== b) : [...cur, b];
    if (!sel(t).some(x => !next.includes(x))) return;
    (t === 'LTE' ? setLteSc : setNrSc)(next.sort((x, y) => x - y));
  };

  const toggle = (t: Tech, b: number) => {
    if (busy) return;
    const cur = sel(t);
    const next = (cur.includes(b) ? cur.filter(x => x !== b) : [...cur, b]).sort((x, y) => x - y); // فضي = يرجع تلقائي
    (t === 'LTE' ? setLte : setNr)(next);
  };

  const pcc = carriers.find(c => c.role === 'PCC' && c.tech === 'LTE') ?? carriers.find(c => c.role === 'PCC');
  // دور كل تردد شغال الحين (أساسي/ثانوي، 4G و5G) — src/utils/bandRole.ts
  const nowRoles = liveRoles(carriers, activeLte, activeNr);
  const roleOf = (t: Tech, b: number): BandRoleKind | undefined => nowRoles[t + ':' + b];
  const bwOf = (t: Tech, b: number) => carriers.find(c => c.tech === t && c.band === b)?.bandwidth;

  // التركيبة المتوقعة: أقوى ٣ ترددات 4G مسموحة وفيها برج + أقوى 5G
  const combo = useMemo(() => {
    const pick = (t: Tech, max: number) =>
      supported(t)
        .filter(b => allowed(t, b) && (seen[t + ':' + b] || (t === 'LTE' ? activeLte : activeNr).includes(b)))
        .map(b => ({ t, b, mhz: mhzOf(t, b), v: estMbps(t, b, seen[t + ':' + b], bwOf(t, b)) }))
        .sort((x, y) => y.v - x.v)
        .slice(0, max);
    return [...pick('LTE', 3), ...(hasNr ? pick('NR', 1) : [])];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lte, nr, seen, carriers, cfg]);
  const speed = Math.round(combo.reduce((a, x) => a + x.v, 0) / 5) * 5;

  const lteScDirty = roles && !sameSet(scOf('LTE'), cfg.lteScell ?? []);
  const nrScDirty = roles && !sameSet(scOf('NR'), cfg.nrScell ?? []);
  const lteOut = norm('LTE'), nrOut = norm('NR');
  const nrDirty = !sameSet(nrOut, cfg.nrLocked) || nrScDirty;
  const dirty = !sameSet(lteOut, cfg.locked) || nrDirty || lteScDirty;
  const isAuto = !cfg.locked.length && !cfg.nrLocked.length;
  const name = (t: Tech, b: number) => (t === 'NR' ? '5G ' : '') + (mhzOf(t, b) || (t === 'NR' ? 'n' : 'B') + b);
  const withRole = (t: Tech, b: number) => name(t, b) + (isSc(t, b) ? ' (ثانوي)' : '');
  const label = [
    lteOut.length ? lteOut.map(b => withRole('LTE', b)).join(' + ') : '4G تلقائي',
    ...(nrDirty ? [nrOut.length ? nrOut.map(b => withRole('NR', b)).join(' + ') : '5G تلقائي'] : []),
  ].join(' · ');

  const techs: Tech[] = tab === 'all' ? (hasNr ? ['LTE', 'NR'] : ['LTE']) : [tab];
  const rows = techs.flatMap(t => list(t).map(b => ({ t, b })));
  const groups = (['mid', 'far', 'fast'] as Kind[])
    .map(kind => ({ kind, items: rows.filter(x => kindOf(mhzOf(x.t, x.b)) === kind) }))
    .filter(g => g.items.length);
  const tot = combo.reduce((a, x) => a + x.v, 0) || 1;
  const parts: ComboPart[] = combo.map(x => ({ tech: x.t, band: x.b, mhz: x.mhz, share: x.v / tot, main: !!pcc && pcc.tech === x.t && pcc.band === x.b }));
  const picked = [...lte.map(b => ({ t: 'LTE' as Tech, b })), ...nr.map(b => ({ t: 'NR' as Tech, b }))];
  const code = (t: Tech, b: number) => (t === 'NR' ? 'n' : 'B') + b;
  const pickedTxt = !picked.length ? 'تلقائي — الراوتر يختار'
    : picked.length === 1 ? ltr(`${code(picked[0].t, picked[0].b)} (${mhzOf(picked[0].t, picked[0].b) || '—'} MHz)`)
    : ltr(picked.map(x => code(x.t, x.b)).join(' + '));
  const five = hasNr || cfg.nrLockable === false;
  const toAuto = !lteOut.length && !nrOut.length;
  const kinds = cfg.lockKinds;
  const nrQuiet = hasNr && techs.includes('NR') && !scanning && activeNr.length === 0 && !Object.keys(nowRoles).some(k => k.startsWith('NR:'));

  return (
    <View style={{ gap: 10 }}>
      <LockHero verdict={verdict} speed={combo.length ? speed : null} mode={isAuto ? 'تلقائي' : 'مثبّت'} parts={parts} five={five} />
      <TopBands parts={parts} />
      <InfoPills text={five ? 'يدعم الراوتر شبكات 4G و5G' : 'يدعم الراوتر شبكة 4G'} ask="ما هي خدمة الترددات؟"
        onAsk={() => Alert.alert('وش يعني تثبيت الترددات؟',
          'الراوتر يختار التردد بنفسه، وأحياناً يمسك تردد زحمة أو ضعيف. لما تثبّت ترددات معيّنة ما يشتغل إلا عليها.\n\nأكثر من تردد يعطي سرعة أعلى، والترددات المنخفضة (700 · 800) توصل أبعد.\n\nنقيس قبل وبعد، ولو صار أسوأ أو ما اتصل يرجع إعدادك تلقائياً.')} />

      {/* راوتر فيه 5G بس ما يقبل تثبيت تردده — نوضّح بدل ما نخفيه بصمت */}
      {cfg.nrLockable === false && <Text style={s.tip}>⚡ راوترك يخلي 5G تلقائي — ما يقبل تثبيت تردد 5G معيّن، فتختار هنا ترددات 4G بس.</Text>}
      {cfg.nrLockable === false && !!onDevMode && (
        <Pressable onPress={onDevMode} hitSlop={8} accessibilityRole="button"><Text style={[s.tip, s.link]}>افتح تثبيت 5G من خيارات المطوّر ‹</Text></Pressable>
      )}
      {!!kinds && (kinds.lte !== 'none' || kinds.nr !== 'none') && (
        <Text style={[s.tip, { color: L.text }]}>{`🔒 مثبّت الحين — 4G: ${LOCK_KIND_TEXT[kinds.lte]} · 5G: ${LOCK_KIND_TEXT[kinds.nr]}`}</Text>
      )}

      {hasNr && <LockTabs value={tab} onChange={setTab} />}
      <PickBanner n={techs.reduce((a, t) => a + supported(t).length, 0)} />

      {!!onScan && (scanning ? (
        <View style={[s.scanBox, { borderColor: TECH_TONE.LTE.line, backgroundColor: TECH_TONE.LTE.soft }]}>
          <ActivityIndicator size="small" color={TECH_TONE.LTE.fg} />
          <Text style={[s.scanTxt, { color: TECH_TONE.LTE.fg }]} numberOfLines={2}>{scanNote || 'نفحص الترددات...'}</Text>
        </View>
      ) : (
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          {techs.filter(t => unknownOf(t).length > 0).map(t => {
            const n = unknownOf(t).length, g = t === 'NR' ? '5G' : '4G';
            return (
              <Pressable key={t} disabled={busy} onPress={() => onScan(t, unknownOf(t))} accessibilityRole="button"
                style={({ pressed }) => [s.scanBox, { flex: 1, borderColor: TECH_TONE[t].line, backgroundColor: TECH_TONE[t].soft }, (pressed || busy) && { opacity: 0.6 }]}>
                <Icon name="target" size={16} color={TECH_TONE[t].fg} stroke={2.2} />
                <Text style={[s.scanTxt, { color: TECH_TONE[t].fg }]} numberOfLines={2}>
                  {Object.keys(staleSeen).some(k => k.startsWith(t + ':')) ? `آخر فحص ${ago} — أعد فحص ${g}` : `افحص ${n} غير مفحوصة ${g}`}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      {nrQuiet && (tab === 'NR' || cfg.nrLocked.length > 0) && (
        // ما فيه 5G حي: نقول السبب بدل ما تبان الترددات كلها «غير مفحوص» بدون تفسير
        <View style={[s.scanBox, { borderColor: tBd('#f0b02066'), backgroundColor: tBg('#fff6dc') }]}>
          <Icon name="bulb" size={16} color={tFg('#9a6a00')} stroke={2.2} />
          <Text style={[s.scanTxt, { color: tFg('#9a6a00') }]}>
            {cfg.nrLocked.length
              ? `الراوتر مو ماسك 5G الحين — 5G مقفل على ${cfg.nrLocked.map(b => 'n' + b).join(' + ')}. لو ما فيه برج عليه، رجّع 5G للتلقائي.`
              : 'الراوتر مو ماسك 5G الحين — قراءات 5G تطلع من الفحص أو لما يتصل على 5G.'}
          </Text>
        </View>
      )}

      {groups.map(g => (
        <View key={g.kind} style={{ gap: 7 }}>
          <GroupHead kind={g.kind} />
          <View style={s.grid}>
            {g.items.map(({ t, b }) => {
              const old = oldOf(t, b), lvl = levelOf(seen[t + ':' + b] ?? old), role = roleOf(t, b);
              const live = !!role || (t === 'LTE' ? activeLte : activeNr).includes(b), on = sel(t).includes(b);
              return (
                <BandTile key={t + b} wide={layout === 'list'} mhz={mhzOf(t, b)} code={code(t, b)} kind={g.kind} level={lvl} faded={!!old && !live}
                  note={live ? 'متصل عليه ✓' : old ? `${sigText(t, b, lvl)} · ${ago}` : sigText(t, b, lvl)}
                  role={role ? ROLE_TXT[role] : live ? 'متصل' : undefined} main={role === 'lteMain' || role === 'nrMain'}
                  on={on} narrow={narrow && layout === 'grid'} busy={busy} onPress={() => toggle(t, b)}>
                  {roles && on && <RoleChip sc={isSc(t, b)} tone={TECH_TONE[t].fg} onPress={() => toggleRole(t, b)} />}
                </BandTile>
              );
            })}
            {layout === 'grid' && g.items.length % 2 === 1 && <View style={{ flexBasis: '46%', flexGrow: 1 }} />}
          </View>
        </View>
      ))}
      {roles && picked.length > 0 && (
        <Text style={s.tip}>💡 اضغط «أساسي + ثانوي» تحت التردد عشان تخليه «ثانوي بس» — يندمج مع الأساسي بس الراوتر ما يختاره أساسي.</Text>
      )}
      <View style={s.links}>
        <Pressable onPress={() => setShowAll(v => !v)} hitSlop={6} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4, flexShrink: 1 }}>
          <Icon name={showAll ? 'up' : 'down'} size={14} color={C.blue} />
          <Text style={[s.tip, s.link]}>{showAll ? (op ? `اعرض ترددات ${op.name} بس` : 'اعرض اللي فيها برج بس') : 'اعرض كل اللي يدعمها الراوتر'}</Text>
        </Pressable>
        <Pressable onPress={() => changeLayout(layout === 'grid' ? 'list' : 'grid')} hitSlop={6}>
          <Text style={[s.tip, s.link]}>{layout === 'grid' ? 'اعرض كقائمة' : 'اعرض كمربعات'}</Text>
        </Pressable>
      </View>

      <Picked text={pickedTxt} n={picked.length} />
      <LockButton
        text={dirty && toAuto ? 'رجوع للتلقائي' : 'تثبيت الترددات الآن'} icon={dirty && toAuto ? 'refresh' : 'lock'} off={busy || !dirty}
        onPress={() => (toAuto ? onAuto() : onTry(lteOut, nrDirty ? nrOut : undefined, label,
          roles ? { lteScell: scOf('LTE'), ...(nrDirty ? { nrScell: scOf('NR') } : {}) } : undefined))}
      />
      <Text style={[s.tip, { textAlign: 'center' }]}>
        {dirty
          ? 'نقيس قبل وبعد — لو صار أسوأ أو ما اتصل يرجع للإعدادات السابقة تلقائياً'
          : isAuto ? 'شغّل الترددات اللي تبيها، وبعدين ثبّتها' : 'هذا المثبّت الحين — غيّر اختيارك أو رجّعه للتلقائي'}
      </Text>
      {!isAuto && !(dirty && toAuto) && (
        <Pressable onPress={onAuto} disabled={busy} accessibilityRole="button" style={[s.ghost, busy && { opacity: 0.45 }]}>
          <Icon name="refresh" size={16} color={C.blue} />
          <Text style={s.ghostText}>رجّع الراوتر يختار بنفسه</Text>
        </Pressable>
      )}
      {dirty && (
        <Pressable onPress={() => { setLte(cfg.locked); setNr(cfg.nrLocked); setLteSc(cfg.lteScell ?? []); setNrSc(cfg.nrScell ?? []); }} disabled={busy} hitSlop={6}>
          <Text style={[s.tip, s.link, { textAlign: 'center' }]}>تراجع عن التغييرات</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = sheet({
  tip: { color: L.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'right', paddingHorizontal: 4, flexShrink: 1 },
  link: { color: C.blue, fontWeight: '800', paddingHorizontal: 0 },
  links: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingHorizontal: 6 },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  scanBox: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 13, borderWidth: 1.2, paddingVertical: 8, paddingHorizontal: 9 },
  scanTxt: { fontSize: 11.5, lineHeight: 17, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  ghost: { borderRadius: 15, borderWidth: 1.3, borderColor: C.blue, minHeight: 42, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7 },
  ghostText: { color: C.blue, fontSize: 13.5, fontWeight: '800' },
});

/** شارة دور التردد: «أساسي + ثانوي» أو «ثانوي بس» — تنضغط لحالها (ما تطفي التردد) */
function RoleChip({ sc, tone, onPress }: { sc: boolean; tone: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={{
        alignSelf: 'flex-end', marginTop: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10,
        borderWidth: 1.5, borderColor: sc ? '#e0a100' : tone, backgroundColor: sc ? (isDark ? '#3a3528' : '#fff6dc') : 'transparent',
      }}
    >
      <Text style={{ fontSize: 11.5, fontWeight: '800', color: sc ? '#b07d00' : tone }}>
        {sc ? 'ثانوي بس' : 'أساسي + ثانوي'}
      </Text>
    </Pressable>
  );
}
