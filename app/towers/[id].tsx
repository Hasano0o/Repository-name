import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, LayoutChangeEvent, RefreshControl, Modal, ScrollView, Switch, useWindowDimensions, View as RNView } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { useAutoStart } from '../../src/assistant/auto';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { CellTower, CellLockState, BandConfig, Signal } from '../../src/drivers/types';
import { LEVEL_COLOR, LEVEL_LABEL, LEVEL_SOFT, overallLevel } from '../../src/utils/signal';
import { towerKey, towerTitle } from '../../src/utils/cells';
import {
  TowerGroup, groupTowers, loadConfirmed, rememberActive, rankScore, cellGrade, cellQuality,
  GRADE_LABEL, GRADE_COLOR, BADGE_LABEL, isLowBand, bandName, freqName,
} from '../../src/utils/towers';
import { C, tBd, tBg, tFg, isDark } from '../../src/ui/theme';
import { Glow, Head, Hint, K, MainBtn, PG, pageHead, WarnBar, WavePage } from '../../src/ui/PageKit';
import { TowerScene } from '../../src/ui/TowerArt';
import { TowerIcon } from '../../src/ui/ReadingsHero';
import { SigBars } from '../../src/ui/LockDeck';
import { Icon } from '../../src/ui/Icon';
import { Skeleton, ErrorCard } from '../../src/ui/States';
import { FONT } from '../../src/ui/fonts';
import { ltr } from '../../src/ui/deck';
import { CongestionCard } from '../../src/ui/Congestion';
import { TowerMapLink } from '../../src/ui/TowerMapLink';
import { TowerMembersCard } from '../../src/ui/TowerMembers';
import { trafficBurst, collectNr, mb } from '../../src/utils/nrprobe';
import { safeApply, lastTrial, trialNote, trialMessage, loadTrials, Trial } from '../../src/utils/safeLock';
import { driverById } from '../../src/drivers/registry';
import { SeenCell, rememberSeen, seenKey, listSeen } from '../../src/store/seenCells';
import { cellTargets } from '../../src/utils/cellTargets';
import { ManualLock, ManualTarget } from '../../src/ui/ManualLock';
import { bandLabel } from '../../src/utils/bands';
import { TowerPing, loadTowerPings, saveTowerPing, towerPingKey, pingAgo } from '../../src/store/towerPing';
import { measureUrl, regionUrls, selectedRegion, gameScore } from '../../src/utils/latency';
import { quickDecide } from '../../src/drivers/lockSnapshot';
import { DecideCountdown } from '../../src/ui/Progress';
import { runTowerTrials, TrialTarget } from '../../src/utils/towerTrial';
import { quickDownload } from '../../src/utils/speedtest';

import { sheet } from '../../src/i18n';
import { enbOf } from '../../src/utils/towerMap';
import { TowersHero, HP } from '../../src/ui/TowersHero';
import { RadarLegend, TowerRadar } from '../../src/ui/TowerRadar';
import { QuickTile, QuickGrid } from '../../src/ui/QuickTile';
import { mergeScan, fingerprint, estimateKm, fmtDistance, scanKey, ScanHit, SeenLite, servingFromSignal } from '../../src/utils/cellScan';
import { ScanBlip } from '../../src/utils/scanBlip';
import { towerDistance, dirName, WHY_TEXT } from '../../src/services/towerLoc';
import { carrierOf } from '../../src/utils/recharge';
import { SaCarrier } from '../../src/utils/towerMap';
import { OperatorBadge } from '../../src/ui/OperatorBadge';
import { TowerAdvice } from '../../src/ui/TowerAdvice';
import { towerAdvice, AdviceAction } from '../../src/utils/towerAdvice';
import { estimateLoad } from '../../src/utils/congestion';
import { RealTowers } from '../../src/ui/RealTowers';
import { contributeTowers } from '../../src/services/towerDb';
import { decideRoaming, roamingLine, RoamingInfo } from '../../src/utils/roaming';

/** رقم سريع تحت الرادار */
function Stat({ icon, v, l, mid }: { icon: ReactNode; v: string; l: string; mid?: boolean }) {
  return (
    <View style={[s.stat, mid && s.statMid]}>
      {icon}
      <Text style={s.statV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{v}</Text>
      <Text style={s.statL} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{l}</Text>
    </View>
  );
}
/** بطاقة تنفتح وتنقفل */
function Fold({ open, onToggle, icon, title, children }: { open: boolean; onToggle: () => void; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Glow>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title}>
        <Head line={open} icon={icon} title={title} right={<View style={open && { transform: [{ rotate: '180deg' }] }}><PG n="chevD" size={21} color={K.sub} w={2.4} /></View>} />
      </Pressable>
      {open && children}
    </Glow>
  );
}
const GRADE_BARS: Record<string, number> = { excellent: 4, good: 3, fair: 2, poor: 1, unknown: 0 };
const BADGE_BG: Record<TowerGroup['badge'], string> = {
  active: tBg('#e8f8f0'), confirmed: tBg('#e8f8f0'), likely: tBg('#eaf0ff'), single: tBg('#f3f4fb'),
};
const BADGE_FG: Record<TowerGroup['badge'], string> = {
  active: '#12b76a', confirmed: '#12b76a', likely: '#2f6bff', single: '#6b7291',
};
const ROLE_LABEL: Record<TowerGroup['role'], string> = {
  primary: 'الخلية الأساسية',
  helper: 'مساعد (مدموج)',
  neighbor: 'مجاور',
};

/** شريط الجودة ٠–١ */
function QualityBar({ q, color }: { q?: number; color: string }) {
  const w = q === undefined ? 0 : Math.max(0.04, Math.min(1, q));
  return (
    <View style={s.qTrack}>
      <View style={[s.qFill, { width: `${Math.round(w * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

const pingCol = (p: TowerPing) => (p.score >= 70 ? C.green : p.score >= 45 ? '#e0a100' : C.red);

function Chip({ label, value, color }: { label: string; value?: number; color?: string }) {
  return (
    <View style={s.chip}>
      <Text style={s.chipLabel}>{label}</Text>
      <Text style={[s.chipVal, color ? { color } : null]}>{value !== undefined ? value : '—'}</Text>
    </View>
  );
}

/** بطاقة برج واحد — مضغوطة: سطر العنوان + شريط الجودة + سطر القيم وزر التثبيت */
function TowerGroupCard({ g, rank, lockedHere, canPin, busy, onLock, onCopy, note, ping, fresh, op }: {
  g: TowerGroup; rank?: number; lockedHere: boolean; canPin: boolean; busy: boolean;
  onLock: (g: TowerGroup) => void; onCopy?: (g: TowerGroup) => void; note?: { text: string; ok: boolean };
  ping?: TowerPing; fresh?: boolean; op?: SaCarrier | null;
}) {
  const dist = estimateKm(g.best.rsrp, g.tech, g.best.band);
  const copyable = !!onCopy && canPin && !!g.pci && g.cells.some(c => !!c.arfcn);
  const gr = cellGrade(g.best);
  const color = GRADE_COLOR[gr];
  const freq = freqName(g.best);
  const bands = g.cells.length > 1
    ? g.cells.map(c => bandName(c)).filter((x, i, a) => a.indexOf(x) === i).join(' + ')
    : `${bandName(g.best)}${freq ? ` · ${freq}` : ''}`;

  return (
    <View style={[s.tower, g.inUse && s.towerInUse, lockedHere && s.towerLocked]}>
      <View style={s.head}>
        <View style={[s.avatar, { backgroundColor: LEVEL_SOFT[gr] }]}>
          <Text style={[s.avatarRank, { color }]}>
            {lockedHere ? '📌' : rank !== undefined ? rank : g.tech === 'NR' ? '5G' : '4G'}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.titleRow}>
            <Text style={s.towerName} numberOfLines={1}>{g.pci ? `خلية ${g.pci}` : 'خلية بدون رقم'}</Text>
            <View style={[s.techTag, g.tech === 'NR' && { backgroundColor: C.violet }]}>
              <Text style={s.techTagText}>{g.tech === 'NR' ? '5G' : '4G'}</Text>
            </View>
            {fresh && <View style={s.freshTag}><Text style={s.freshTxt}>✨ جديدة</Text></View>}
          </View>
          <View style={s.subRow}>
          <OperatorBadge name={op} small noEvent fixed />
          <Text style={[s.role, { flexShrink: 1 }]} numberOfLines={1}>
            {bands}{g.site ? ` · على البرج ${g.site}` : ''}{g.role !== 'neighbor' ? ` · ${ROLE_LABEL[g.role]}` : ''}{isLowBand(g.best) ? ' · تردد بعيد المدى' : ''}
          </Text>
          </View>
        </View>
        <SigBars on={GRADE_BARS[gr] ?? 0} size={20} color={color} />
        <View style={s.rsrpBox}>
          <Text style={[s.rsrpVal, { color }]}>{g.best.rsrp ?? '—'}</Text>
          <Text style={[s.rsrpUnit, { color }]}>{GRADE_LABEL[gr]}</Text>
        </View>
      </View>

      <QualityBar q={cellQuality(g.best)} color={color} />

      {!!note && (
        <View style={[s.pinNote, { backgroundColor: note.ok ? tBg('#e8f8f0') : tBg('#fff4e0') }]}>
          <Text style={[s.pinNoteText, { color: note.ok ? tFg('#0b7a47') : tFg('#a15c00') }]}>{note.text}</Text>
        </View>
      )}

      <View style={s.foot}>
        <View style={s.chips}>
          {!!ping && (
            <View style={[s.pingChip, { borderColor: pingCol(ping) }]}>
              <Text style={[s.pingVal, { color: pingCol(ping) }]}>⚡ {ping.ping}ms</Text>
              <Text style={s.pingAgo}>{pingAgo(ping.at)}</Text>
            </View>
          )}
          {ping?.mbps !== undefined && (
            <View style={[s.pingChip, { borderColor: C.blue }]}>
              <Text style={[s.pingVal, { color: C.blue }]}>⬇️ {Math.round(ping.mbps)} ميقا</Text>
              <Text style={s.pingAgo}>{pingAgo(ping.mbpsAt ?? ping.at)}</Text>
            </View>
          )}
          <Chip label="SINR" value={g.best.sinr} />
          <Chip label="RSRQ" value={g.best.rsrq} />
          {!!dist && (
            <View style={s.chip}>
              <Text style={s.chipLabel}>📏 تقريباً</Text>
              <Text style={s.chipVal}>{fmtDistance(dist)}</Text>
            </View>
          )}
          {(g.badge === 'active' || g.badge === 'confirmed') && (
            <View style={[s.badge, { backgroundColor: BADGE_BG[g.badge] }]}>
              <Text style={[s.badgeText, { color: BADGE_FG[g.badge] }]}>{g.badge === 'active' ? 'مدموج' : 'يدمج'}</Text>
            </View>
          )}
        </View>
        {copyable && (
          <Pressable style={({ pressed }) => [s.copyBtn, pressed && { opacity: 0.6 }]} onPress={() => onCopy!(g)} hitSlop={6}>
            <Text style={s.copyBtnText}>📋 انسخ</Text>
          </Pressable>
        )}
        {canPin && (
          <Pressable
            style={({ pressed }) => [s.pinBtn, lockedHere && s.pinBtnOn, (busy || pressed) && { opacity: 0.6 }]}
            onPress={() => onLock(g)}
            disabled={busy}
            hitSlop={6}
          >
            <Text style={[s.pinBtnText, lockedHere && { color: C.onAccent }]}>
              {lockedHere ? 'فك التثبيت' : '📌 ثبّت'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** سطر خلية تحت الرادار: الشركة والرقم والتردد والقوة + زر اختيار — الضغط يفتح التفاصيل */
function CellRow({ g, lockedHere, canPin, busy, onLock, fresh, onOpen, op }: {
  g: TowerGroup; lockedHere: boolean; canPin: boolean; busy: boolean;
  onLock: (g: TowerGroup) => void; fresh?: boolean; onOpen: () => void; op?: SaCarrier | null;
}) {
  const gr = cellGrade(g.best);
  const color = GRADE_COLOR[gr];
  const bands = g.cells.map(c => bandName(c)).filter((x, i, a) => a.indexOf(x) === i).join(' + ');
  /** الجوال الضيّق: الحافة الخضراء تكفي عن كلمة «الحالية» عشان تبان الترددات */
  const narrow = useWindowDimensions().width < 370;
  const btn = lockedHere ? 'فك' : 'اختيار';
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [s.cRow, g.inUse && s.cRowIn, lockedHere && s.cRowLock, pressed && { opacity: 0.8 }]}>
      {op ? <OperatorBadge name={op} small noEvent fixed /> : <TowerIcon size={22} color={K.blue} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={s.titleRow}>
          <Text style={s.cName} numberOfLines={1}>{g.pci ? `خلية ${g.pci}` : 'خلية بدون رقم'}</Text>
        </View>
        <View style={s.titleRow}>
          <Text style={[s.cSub, { flexShrink: 1 }]} numberOfLines={1}>{bands}</Text>
          {g.inUse && !narrow && <View style={s.cNow}><Text style={s.cNowTxt} maxFontSizeMultiplier={1}>الحالية</Text></View>}
          {fresh && !g.inUse && <View style={s.freshTag}><Text style={s.freshTxt} maxFontSizeMultiplier={1}>جديدة</Text></View>}
        </View>
      </View>
      <RNView style={{ flexDirection: 'row', alignItems: 'baseline', gap: 1 }}><Text style={[s.cRsrpVal, { color }]}>{g.best.rsrp ?? '—'}</Text><Text style={[s.cRsrpLbl, { color }]}>dBm</Text></RNView>
      <SigBars on={GRADE_BARS[gr] ?? 0} size={18} color={color} />
      {canPin && (
        <Pressable accessibilityRole="button" accessibilityLabel={btn} style={({ pressed }) => [s.cPin, lockedHere && s.cPinOn, (busy || pressed) && { opacity: 0.6 }]} onPress={() => onLock(g)} disabled={busy} hitSlop={6}>
          <Icon name={lockedHere ? 'lock' : 'check'} size={13} color={lockedHere || isDark ? '#fff' : '#5a22d0'} stroke={3} />
          <Text style={[s.cPinTxt, lockedHere && { color: '#fff' }]}>{btn}</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

type LockOpt = { key: string; title: string; desc: string; tag?: string; note?: string; run: () => void };

/** قائمة خيارات التثبيت — بدل Alert (أندرويد يعرض ٣ أزرار بس) */
function LockSheet({ sheet, onClose, bottom }: {
  sheet: { title: string; sub: string; opts: LockOpt[] } | null; onClose: () => void; bottom: number;
}) {
  return (
    <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      {sheet && (
        <View style={[s.sheet, { paddingBottom: bottom + 16 }]}>
          <View style={s.grabber} />
          <Text style={s.sheetTitle}>{sheet.title}</Text>
          <Text style={s.sheetSub}>{sheet.sub}</Text>
          {sheet.opts.map((o, i) => (
            <Pressable
              key={o.key}
              style={({ pressed }) => [s.opt, i === 0 && s.optMain, pressed && { opacity: 0.7 }]}
              onPress={() => { onClose(); o.run(); }}
            >
              <View style={s.optHead}>
                <Text style={[s.optTitle, i === 0 && { color: C.blue }]}>{o.title}</Text>
                {!!o.tag && (
                  <View style={[s.optTag, i === 0 && { backgroundColor: C.blue }]}>
                    <Text style={[s.optTagText, i === 0 && { color: C.onAccent }]}>{o.tag}</Text>
                  </View>
                )}
              </View>
              <Text style={s.optDesc}>{o.desc}</Text>
              {!!o.note && <Text style={s.optNote}>🧠 {o.note}</Text>}
            </Pressable>
          ))}
          <Pressable style={s.cancel} onPress={onClose}>
            <Text style={s.cancelText}>إلغاء</Text>
          </Pressable>
        </View>
      )}
    </Modal>
  );
}

export default function TowersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cells, setCells] = useState<CellTower[]>([]);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [nrAvail, setNrAvail] = useState<number | undefined>();
  const [sigNow, setSigNow] = useState<Signal | null>(null);
  const [downNow, setDownNow] = useState<number | undefined>();
  const [nrFound, setNrFound] = useState<CellTower[] | null>(null);
  const [nrScan, setNrScan] = useState<{ left: number } | null>(null);
  const nrStop = useRef(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [locks, setLocks] = useState<CellLockState[]>([]);
  const alive = useRef(true);
  const reloadTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { alive.current = false; reloadTimers.current.forEach(clearTimeout); }, []);
  const [canLock, setCanLock] = useState(false);
  const [canChannel, setCanChannel] = useState(false);
  const [lockRisk, setLockRisk] = useState('');
  const [bandCfg, setBandCfg] = useState<BandConfig | null>(null);
  const [trials, setTrials] = useState<Trial[]>([]);
  const trialCount = trials.length;
  const [seen, setSeen] = useState<SeenCell[]>([]);
  const [pings, setPings] = useState<Record<string, TowerPing>>({});
  const [scan, setScan] = useState<{ i: number; n: number; name: string; step: string; until?: number } | null>(null);
  const [scanDone, setScanDone] = useState<string[]>([]);
  const scanCancel = useRef(false);
  const [prefill, setPrefill] = useState<{ tech: 'LTE' | 'NR'; arfcn: string; pci: string; n: number } | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  /** أماكن البطاقات داخل الصفحة — للنزول لها من الأزرار */
  const ys = useRef<Record<string, number>>({});
  const at = (k: string) => (e: LayoutChangeEvent) => { ys.current[k] = e.nativeEvent.layout.y; };
  const headH = pageHead(insets.top, false);
  const [guide, setGuide] = useState(false);
  const [errs, setErrs] = useState(false);
  const [sheet, setSheet] = useState<{ title: string; sub: string; opts: LockOpt[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  // «امسح» جنب الرادار (٢٨ نوفمبر)
  const [cellScan, setCellScan] = useState<{ left: number } | null>(null);
  const [scanRes, setScanRes] = useState<{ total: number; fresh: Set<string>; gone: SeenLite[]; strongerKey?: string; gain?: number } | null>(null);
  /** سجل الخلايا قبل المسح — مربوط برقم الراوتر عشان ما تطلع خلايا راوتر ثاني (٢٩ نوفمبر) */
  const seenBefore = useRef<{ id: string; list: SeenCell[] } | null>(null);
  const [carrier, setCarrier] = useState<SaCarrier | null>(null);
  /** خلية مفتوحة تفاصيلها في قائمة الخلايا تحت الرادار */
  const [openCell, setOpenCell] = useState<string | null>(null);
  /** التجوال المحلي: شريحة شركة على أبراج شركة ثانية */
  const [roam, setRoam] = useState<RoamingInfo | null>(null);
  const roamLine = roamingLine(roam);
  const [realDist, setRealDist] = useState<{ km: number; dir: string; range: number } | 'busy' | null>(null);

  // تبديل الراوتر بنفس الشاشة: نصفّر كل شي يخص الراوتر السابق (نتيجة المسح، الشركة، التجوال، المسافة…)
  const shownId = useRef<string | undefined>(id);
  useEffect(() => {
    if (shownId.current === id) return;
    shownId.current = id;
    seenBefore.current = null;
    setInfo(null); setCells([]); setSeen([]); setConfirmed(new Set()); setLocks([]);
    setScanRes(null); setScanDone([]); setNrFound(null); setOpenCell(null); setPrefill(null);
    setCarrier(null); setRoam(null); setRealDist(null); setSigNow(null); setPings({}); setTrials([]);
    setStatus(''); setError(''); setLoading(true);
  }, [id]);

  const lockOf = (g: TowerGroup) => locks.find(l => !!g.pci && l.pci === g.pci && (!l.tech || l.tech === g.tech));

  const load = useCallback(async (r: SavedRouter) => {
    setError('');
    try {
      // بالتسلسل: بعض الراوترات (ZTE) ما تحب الطلبات المتوازية
      const [raw, lock, supports, sig, cfg, chan, tr, risk] = await withSession(r, async d => [
        d.getCells ? await d.getCells() : ([] as CellTower[]),
        d.getCellLocks
          ? await d.getCellLocks().catch(() => [] as CellLockState[])
          : d.getCellLock ? await d.getCellLock().then(x => (x ? [x] : [])).catch(() => [] as CellLockState[]) : [],
        typeof d.lockCell === 'function' && typeof d.unlockCell === 'function' && !d.cellLockRisk,
        d.getSignal ? await d.getSignal().catch(() => null) : null,
        d.getBandConfig && d.setBand ? await d.getBandConfig().catch(() => null) : null,
        typeof d.lockChannel === 'function' && !d.cellLockRisk,
        d.getTraffic ? await d.getTraffic().catch(() => null) : null,
        // من الجلسة نفسها (ZTE: يعتمد على الموديل — MU5001 انفتح له التثبيت الآمن)
        d.cellLockRisk ?? '',
      ] as const);
      // راوتر ما يرجّع قائمة خلايا ← خليتك من القراءة (عشان ما تطلع «الخلايا حولك 0»)
      const list = raw.length ? raw : servingFromSignal(sig);
      const known = await loadConfirmed(r.id);
      const next = await rememberActive(r.id, list, known);
      setConfirmed(next);
      setCells(list);
      setSeen(await rememberSeen(r.id, list));
      setPings(await loadTowerPings(r.id));
      setNrAvail(sig?.nrAvailable);
      setSigNow(sig);
      setDownNow(tr?.downBytesPerSec);
      setLocks(lock);
      setCanLock(supports);
      // قفل القناة: بس لو الراوتر يدعم الأدوار (lock-freq شغال) — وإلا ما نعرضه
      setCanChannel(chan && !!cfg?.bandRoles);
      setLockRisk(risk);
      setBandCfg(cfg);
      setTrials(await loadTrials(r.id));
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive) return;
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      // سجل الخلايا قبل ما نفتح الشاشة — عشان «جديدة» تعني ما شفناها قبل أبداً
      if (seenBefore.current?.id !== r.id) seenBefore.current = { id: r.id, list: await listSeen(r.id) };
      await load(r);
      if (alive) setLoading(false);
      if (alive) measureCurrent(r);
    })();
    return () => { alive = false; };
  }, [id, load]));

  const pingOf = (g: TowerGroup) => (g.pci ? pings[towerPingKey(g.tech, g.pci)] : undefined);

  /** بنق البرج الحالي — نقيسه بدون أي تغيير */
  const measureCurrent = async (r: SavedRouter) => {
    try {
      const [region, cur] = await Promise.all([
        selectedRegion(),
        withSession(r, async d => (d.getSignal ? d.getSignal() : null)).catch(() => null),
      ]);
      if (!cur) return;
      const res = await measureUrl(regionUrls(region), 8);
      if (!res.samples) return;
      const p: TowerPing = { ping: res.median, jitter: res.jitter, loss: res.lossPct, score: gameScore(res), region: region.id, at: Date.now() };
      let all = pings;
      if (cur.pci) all = await saveTowerPing(r.id, towerPingKey('LTE', String(cur.pci)), p);
      if (cur.nrPci) all = await saveTowerPing(r.id, towerPingKey('NR', String(cur.nrPci)), p);
      if (alive.current) setPings(all);
    } catch {}
  };

  /** يقفل على كل برج بالدور ويقيس البنق، وبعدها يرجّع التثبيت اللي كان (المحرك في towerTrial) */
  const scanPings = async (cands: TowerGroup[], speed = false) => {
    if (!info) return;
    const r = info;
    scanCancel.current = false;
    setTimeout(() => alive.current && scrollRef.current?.scrollTo({ y: Math.max(0, headH + (ys.current.tools ?? 0) + 260), animated: true }), 400);
    setScanDone([]);
    setBusy(true);
    setError('');
    if (speed && sigNow) {
      // البرج الحالي ينقاس بدون تثبيت — عشان نقارن الأبراج الثانية فيه
      setScan({ i: 0, n: 0, name: 'برجك الحالي', step: 'نقيس سرعة التحميل...' });
      try {
        const d = await quickDownload(5000, () => {}, () => scanCancel.current || !alive.current);
        const mbps = Math.round(d.mbps * 10) / 10;
        const cur = await loadTowerPings(r.id);
        for (const k of [sigNow.pci ? towerPingKey('LTE', String(sigNow.pci)) : '', sigNow.nrPci ? towerPingKey('NR', String(sigNow.nrPci)) : ''].filter(Boolean)) {
          const prev = cur[k];
          if (prev) await saveTowerPing(r.id, k, { ...prev, mbps, mbpsAt: Date.now() });
        }
        if (alive.current) { setScanDone([`برجك الحالي: ⬇️ ${Math.round(mbps)} ميقا`]); setPings(await loadTowerPings(r.id)); }
      } catch {}
    }
    const targets: TrialTarget[] = [];
    for (const g of cands) {
      const cell = g.cells.find(c => c === g.best && c.arfcn) ?? g.cells.find(c => c.arfcn);
      if (!cell?.arfcn || !g.pci) continue;
      targets.push({ tech: cell.tech, band: cell.band, arfcn: cell.arfcn, pci: g.pci, name: `خلية ${g.pci} · ${bandName(cell)}` });
    }
    try {
      const run = await runTowerTrials(r, targets, [...locks], {
        onStep: st => alive.current && setScan(st),
        onRow: row => {
          if (!alive.current) return;
          setScanDone(x => [...x, `${row.t.name}: ${row.note}`]);
          if (row.ping) loadTowerPings(r.id).then(p => alive.current && setPings(p)).catch(() => {});
        },
        isCancelled: () => scanCancel.current || !alive.current,
        samples: 1,
        speed,
      });
      if (run.freed && alive.current) setScanDone(x => [...x, run.restored
        ? 'وقّفنا الفحص وفكّينا التثبيتات عشان يلقط أقوى برج'
        : 'فكّينا التثبيتات والراوتر يدوّر أقرب برج. لو ما رجع النت خلال دقيقة اضغط «رجّع الإشارة» من صفحة الراوتر']);
      else if (run.notRestored?.length && alive.current) setScanDone(x => [...x, `⚠️ رجع جزء من إعدادك — هذي ما رجعت كما كانت: ${run.notRestored!.join('، ')}`]);
      else if (run.exact && alive.current) setScanDone(x => [...x, '✓ رجّعنا إعدادك السابق بالضبط (تأكدنا من قراءة الراوتر)']);
    } catch (e: any) {
      // الراوتر مشغول، أو ما قدرنا نقرأ إعدادك قبل الفحص — ما بدأنا ولا غيّرنا شي
      if (alive.current) Alert.alert('ما بدأ الفحص', e?.message ?? String(e));
    } finally {
      if (alive.current) {
        setScan(null);
        setBusy(false);
        await load(r);
        followUp(r);
      }
    }
  };

  const onRefresh = async () => {
    if (!info) return;
    setRefreshing(true);
    await load(info);
    setRefreshing(false);
  };

  /** بعد التثبيت/الفك الراوتر يحتاج وقت ينتقل — نعيد القراءة تلقائياً كم مرة */
  const followUp = (r: SavedRouter) => {
    reloadTimers.current.forEach(clearTimeout);
    reloadTimers.current = [12000, 35000, 70000].map(ms => setTimeout(() => { if (alive.current) load(r); }, ms));
  };

  /** يجرب التغيير بأمان: يقيس قبل وبعد ويرجع لو صار أسوأ */
  const runSafe = async (o: Omit<Parameters<typeof safeApply>[0], 'r' | 'onStatus'>) => {
    if (!info) return;
    setBusy(true);
    setError('');
    try {
      const res = await safeApply({ finishable: true, ...o, r: info, onStatus: setStatus });
      const m = trialMessage(res, o.label);
      Alert.alert(m.title, m.body);
      await load(info);
      followUp(info);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const onUnlock = (tech?: 'LTE' | 'NR') => {
    if (!info) return;
    const what = tech ? (tech === 'NR' ? 'تثبيت 5G' : 'تثبيت 4G') : 'كل التثبيتات';
    Alert.alert(`فك ${what}`, 'بنرجع الراوتر يختار البرج بنفسه ويرجع يدمج الترددات. ممكن النت ينقطع دقيقة.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'فك', onPress: async () => {
          setBusy(true);
          setError('');
          setStatus('نفك التثبيت...');
          try {
            await routerWrite(info, d => d.unlockCell!(tech), { label: 'فك التثبيت' });
            await load(info);
            followUp(info);
            Alert.alert('تم', 'انفك التثبيت — الراوتر رجع يختار بنفسه');
          } catch (e: any) {
            setError(e?.message ?? String(e));
          } finally {
            setBusy(false);
            setStatus('');
          }
        },
      },
    ]);
  };

  /** ينسخ أرقام البرج لبطاقة القفل اليدوي وينزل لها */
  const onCopy = (g: TowerGroup) => {
    const c = g.cells.find(x => x === g.best && x.arfcn) ?? g.cells.find(x => x.arfcn);
    if (!c?.arfcn || !g.pci) return;
    setPrefill({ tech: c.tech, arfcn: c.arfcn, pci: g.pci, n: Date.now() });
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, headH + (ys.current.manual ?? 0) - 12), animated: true }), 150);
  };

  /** القفل اليدوي — نفس الأمان: قياس قبل وبعد ورجوع تلقائي */
  const onManualLock = (t: ManualTarget) => {
    if (!info) return;
    const prevSame = locks.find(l => (l.tech ?? 'LTE') === t.tech && l.pci);
    const name = `${bandLabel(t.tech, t.band)} · خلية ${t.pci} · قناة ${t.arfcn}`;
    Alert.alert('القفل اليدوي', `بنثبّت الراوتر على ${name}.\n\nإذا الخلية مو موجودة عندك أو صارت أسوأ، نرجّع إعدادك لحاله. ممكن الراوتر يعيد التشغيل (دقيقة إلى دقيقتين).`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ثبّت', onPress: () => runSafe({
          key: `cell:${t.tech}:${t.pci}:${t.arfcn}`,
          label: `التثبيت اليدوي على ${name}`,
          withNr: t.tech === 'NR',
          apply: d => d.lockCell!({ tech: t.tech, band: t.band, arfcn: t.arfcn, pci: t.pci }),
          revert: d => (prevSame
            ? d.lockCell!({ tech: t.tech, band: prevSame.band, arfcn: prevSame.arfcn, pci: prevSame.pci! })
            : d.unlockCell!(t.tech)),
        }),
      },
    ]);
  };

  /** قفل القناة بس — نفس الأمان: قياس قبل وبعد ورجوع تلقائي */
  const onManualChannel = (t: { tech: 'LTE' | 'NR'; band: number; arfcn: string }) => {
    if (!info) return;
    const prevSame = locks.find(l => (l.tech ?? 'LTE') === t.tech && l.pci);
    const name = `${bandLabel(t.tech, t.band)} · قناة ${t.arfcn}`;
    Alert.alert('قفل القناة', `بنثبّت الراوتر على ${name}، وهو يختار أفضل برج عليها.\n\nإذا ما اتصل أو صار أسوأ، نرجّع إعدادك لحاله.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ثبّت', onPress: () => runSafe({
          key: `chan:${t.tech}:${t.arfcn}`,
          label: `قفل القناة ${name}`,
          withNr: t.tech === 'NR',
          apply: d => d.lockChannel!({ tech: t.tech, band: t.band, arfcn: t.arfcn }),
          revert: d => (prevSame
            ? d.lockCell!({ tech: t.tech, band: prevSame.band, arfcn: prevSame.arfcn, pci: prevSame.pci! })
            : d.unlockCell!(t.tech)),
        }),
      },
    ]);
  };

  const onLock = async (g: TowerGroup) => {
    if (!info) return;
    const mine = lockOf(g);
    if (mine) { onUnlock(mine.tech ?? g.tech); return; }

    // نختار الخلية اللي عندها رقم تردد (ARFCN) — التثبيت يحتاجه
    const tower = g.cells.find(c => c === g.best && c.arfcn) ?? g.cells.find(c => c.arfcn) ?? g.best;
    const isNr = tower.tech === 'NR';
    const bandTxt = bandName(tower);
    const cfg = bandCfg;
    const canBand = !!cfg && !!tower.band &&
      (isNr ? cfg.nrSupported.includes(tower.band) : cfg.supported.includes(tower.band));
    const canCell = canLock && !!tower.pci && !!tower.arfcn;

    const cellKey = `cell:${tower.tech}:${tower.pci}:${tower.arfcn ?? tower.band ?? ''}`;
    const bandKey = `band:${tower.tech}:${tower.band}`;
    const [tCell, tBand] = await Promise.all([lastTrial(info.id, cellKey), lastTrial(info.id, bandKey)]);
    // لو فيه تثبيت سابق على نفس النوع (4G/5G) نرجّعه لو التجربة طلعت أسوأ — وما نلمس تثبيت النوع الثاني
    const prevSame = locks.find(l => (l.tech ?? 'LTE') === tower.tech && l.pci);

    const opts: LockOpt[] = [];

    if (canCell) {
      opts.push({
        key: 'cell',
        title: `ثبّت على الخلية ${tower.pci} (${bandTxt})`,
        tag: 'الخلية نفسها',
        desc: 'الراوتر يبقى على هذي الخلية بالذات (جهة وحدة من البرج) حتى لو ظهر غيرها. غالباً يوقف دمج الترددات، وممكن يعيد تشغيل الراوتر عشان يطبّق (دقيقة إلى دقيقتين).',
        note: tCell ? trialNote(tCell) : undefined,
        run: () => runSafe({
          key: cellKey,
          label: `التثبيت على ${towerTitle(tower)}`,
          withNr: isNr,
          apply: d => d.lockCell!({ tech: tower.tech, band: tower.band, arfcn: tower.arfcn, pci: tower.pci! }),
          revert: d => (prevSame
            ? d.lockCell!({ tech: tower.tech, band: prevSame.band, arfcn: prevSame.arfcn, pci: prevSame.pci! })
            : d.unlockCell!(tower.tech)),
        }),
      });
    }

    // الراوتر عطانا رقم الخلية بدون قناة (E6888 · H138) ← قناة شفناها عليها قبل، أو قناة خليتك الحالية
    if (canLock && tower.pci && !tower.arfcn) {
      for (const t of cellTargets(tower, seen, cells)) {
        const on = `${bandLabel(t.tech, t.band)} · قناة ${t.arfcn}`;
        opts.push({
          key: `cell-${t.arfcn}`,
          title: `ثبّت على الخلية ${t.pci} (${on})`,
          tag: t.from === 'seen' ? 'شفناها قبل' : 'نفس قناتك',
          desc: t.from === 'seen'
            ? 'راوترك شبك على هالخلية بهالقناة من قبل. لو ما اتصل الحين نرجّع إعدادك لحاله.'
            : 'راوترك عطانا رقم الخلية بدون قناتها، والمجاورة غالباً على نفس قناتك. نجرّبها، ولو ما اتصل نرجّع إعدادك لحاله.',
          run: () => runSafe({
            key: `cell:${t.tech}:${t.pci}:${t.arfcn}`,
            label: `التثبيت على ${on} · خلية ${t.pci}`,
            withNr: isNr,
            apply: d => d.lockCell!({ tech: t.tech, band: t.band, arfcn: t.arfcn, pci: t.pci }),
            revert: d => (prevSame
              ? d.lockCell!({ tech: t.tech, band: prevSame.band, arfcn: prevSame.arfcn, pci: prevSame.pci! })
              : d.unlockCell!(t.tech)),
          }),
        });
      }
    }

    if (canBand && cfg) {
      const prevLte = cfg.locked;
      const prevNr = cfg.nrLocked;
      opts.push({
        key: 'band',
        title: `ثبّت التردد ${bandTxt} فقط`,
        tag: 'أأمن',
        desc: 'الراوتر يبقى حر يختار أقوى برج على نفس التردد — أقل خطر يوقف الدمج.',
        note: tBand ? trialNote(tBand) : undefined,
        run: () => runSafe({
          key: bandKey,
          label: `تثبيت التردد ${bandTxt}`,
          withNr: isNr,
          // التقنية الثانية «مثل ما هي» (undefined) — مو القائمة اللي قرأناها: cfg.nrLocked/locked فيها
          // أقفال الترددات بس، فلو عليها قفل برج أو قناة كانت تنرسل فاضية وينمسح القفل
          // التقنية الثانية «مثل ما هي»: 'keep' لـ 4G و undefined لـ 5G — قفل برج/قناة عليها ما ينمسح
          apply: d => (isNr ? d.setBand!('keep', [tower.band!]) : d.setBand!([tower.band!], undefined)),
          revert: d => d.setBand!(prevLte, prevNr),
        }),
      });

      // 4G + 5G معاً (NSA) لو البرج 4G والراوتر يدعم 5G
      if (!isNr && cfg.nrSupported.length > 0) {
        const nrSame = tower.pci ? cells.find(c => c.tech === 'NR' && c.pci === tower.pci && c.band) : undefined;
        const nrAny = cells
          .filter(c => c.tech === 'NR' && c.band && cfg.nrSupported.includes(c.band))
          .sort((a, b) => (b.rsrp ?? -999) - (a.rsrp ?? -999))[0];
        const prefer = [78, 41, 40, 77];
        const nrBand = (nrSame?.band && cfg.nrSupported.includes(nrSame.band) ? nrSame.band : undefined)
          ?? nrAny?.band ?? prefer.find(b => cfg.nrSupported.includes(b));
        if (nrBand) {
          const combinedKey = `band:LTE:${tower.band}+NR:${nrBand}`;
          opts.push({
            key: 'combo',
            title: `ثبّت ${bandTxt} + n${nrBand}`,
            tag: 'أسرع',
            desc: 'تثبيت تردد 4G مع 5G معاً — أعلى سرعة لو 5G قوي عندك، ويستهلك شوي باقة وقت القياس.',
            run: () => runSafe({
              key: combinedKey,
              label: `تثبيت ${bandTxt} + n${nrBand}`,
              withNr: true,
              apply: d => d.setBand!([tower.band!], [nrBand]),
              revert: d => d.setBand!(prevLte, prevNr),
            }),
          });
        }
      }
    }

    if (!opts.length) {
      Alert.alert(
        'ما نقدر نثبّت هنا',
        !tower.pci
          ? 'الراوتر ما أعطانا رقم هذا البرج، وما يدعم تثبيت التردد.'
          : canLock && !tower.arfcn
          ? 'الراوتر عطانا رقم هالخلية بدون رقم قناتها، والتثبيت يحتاجه. لو تعرف القناة اكتبها في «القفل اليدوي» تحت.'
          : 'راوترك ما يدعم التثبيت على برج أو تردد من التطبيق.',
      );
      return;
    }

    setSheet({
      title: g.pci ? `خلية ${g.pci} · ${bandTxt}` : `تردد ${bandTxt}`,
      sub: 'نجرب بأمان: نقيس قبل وبعد، ولو صار أسوأ نرجع إعدادك تلقائياً.',
      opts,
    });
  };

  const revealNr = () => {
    if (!info || nrScan) return;
    Alert.alert(
      'اكشف أبراج 5G',
      'بنحمّل ملف لمدة ١٠ ثواني تقريباً عشان نصحّي 5G ونقرأ خلاياه.\n\nيستهلك تقريباً ١٠–٤٠ ميقا من باقتك.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'ابدأ', onPress: async () => {
            nrStop.current = false;
            const found = new Map<string, CellTower>();
            const DURATION = 10000;
            const started = Date.now();
            let used = 0;
            setNrScan({ left: 10 });
            const burst = trafficBurst(DURATION, 40_000_000, () => nrStop.current).then(b => { used = b; });
            try {
              await new Promise(r => setTimeout(r, 2500));
              while (Date.now() - started < DURATION + 1500 && !nrStop.current) {
                try { await withSession(info, d => collectNr(d, found), false); } catch {}
                setNrScan({ left: Math.max(0, Math.ceil((DURATION - (Date.now() - started)) / 1000)) });
                await new Promise(r => setTimeout(r, 1800));
              }
              await burst;
              const list = [...found.values()].sort((a, b) => (b.rsrp ?? -999) - (a.rsrp ?? -999));
              setNrFound(list);
              await load(info);
              if (list.length) {
                Alert.alert('تم ✅', `ظهرت ${list.length} خلية 5G. استهلك الفحص حوالي ${mb(used)} ميقا.`);
              } else {
                Alert.alert(
                  'ما تفعّل 5G',
                  'البرج يدعم 5G، لكنه ما تفعّل لراوترك حتى تحت التحميل.\n\nالأرجح أن شريحتك أو باقتك ما تدعم 5G — جرّب شريحة ثانية أو اسأل مشغّلك.',
                );
              }
            } finally {
              setNrScan(null);
            }
          },
        },
      ],
    );
  };

  /** المسح: ١٥ ثانية، قراءة الخلايا كل ثانيتين، ونجمع كل خلية تطلع ولو لحظة */
  const runScan = async () => {
    if (!info || cellScan || busy) return;
    const DURATION = 15000;
    const acc = new Map<string, ScanHit>();
    mergeScan(acc, cells, Date.now());
    const before = seenBefore.current?.id === info.id ? seenBefore.current.list : await listSeen(info.id);
    const known = new Set(before.map(x => `${x.tech}:${x.pci}:${x.arfcn}`));
    const blip = new ScanBlip();
    await blip.start();
    setScanRes(null);
    setCellScan({ left: 15 });
    const t0 = Date.now();
    let last: CellTower[] = cells;
    try {
      while (Date.now() - t0 < DURATION && alive.current) {
        const list = await withSession(info, async d => (d.getCells ? d.getCells() : [])).catch(() => null);
        if (list && list.length) {
          last = list;
          const fresh = mergeScan(acc, list, Date.now());
          if (fresh.length) {
            blip.hit(fresh.some(k => !known.has(k)));
            setCells([...acc.values()].map(h => h.cell));
          }
        }
        setCellScan({ left: Math.max(0, Math.ceil((DURATION - (Date.now() - t0)) / 1000)) });
        await new Promise(r => setTimeout(r, 2000));
      }
    } finally {
      blip.stop();
    }
    if (!alive.current) return;
    // الخدمة حسب آخر قراءة بس — الباقي مجاور (لو الراوتر تنقّل وقت المسح ما يطلع أساسيين)
    const lastKind = new Map(last.map(c => [scanKey(c), c.kind]));
    const found = [...acc.values()].map(h => ({ ...h.cell, kind: lastKind.get(scanKey(h.cell)) ?? 'neighbor' } as CellTower));
    setCells(found);
    const fp = fingerprint(before, found, Date.now());
    setSeen(await rememberSeen(info.id, found));
    // تنبيه خلية أقوى: أعلى جودة من خليتك + أقوى بـ ٣ dB على الأقل
    const gs = groupTowers(found, confirmed, enbOf(sigNow));
    const prim = gs.find(g => g.role === 'primary');
    const cand = gs.filter(g => !g.inUse && g.pci).sort((a, b) => b.score - a.score)[0];
    const gain = prim && cand ? (cand.best.rsrp ?? -999) - (prim.best.rsrp ?? -999) : 0;
    const stronger = !!prim && !!cand && cand.score > rankScore(prim.best) + 0.08 && gain >= 3;
    if (stronger) blip.hit(true);
    // لو الراوتر ما رجّع ولا خلية مجاورة، ما نقدر نحكم إن شي «اختفى»
    const sawNeighbors = found.some(c => c.kind === 'neighbor');
    setScanRes({ total: gs.length, fresh: fp.fresh, gone: sawNeighbors ? fp.gone : [], strongerKey: stronger ? cand!.key : undefined, gain });
    setCellScan(null);
  };
  /** المسافة الحقيقية لبرجك: موقع البرج (OpenCelliD عبر الرسيفر) + GPS الجوال — الحساب بالجوال */
  const findRealDist = async () => {
    if (!info || realDist === 'busy') return;
    setRealDist('busy');
    const r = await towerDistance(sigNow, carrier);
    if (!alive.current) return;
    if (!r.ok) { setRealDist(null); Alert.alert('المسافة الحقيقية', WHY_TEXT[r.why]); return; }
    setRealDist({ km: r.km, dir: dirName(r.bearing), range: r.range });
    Alert.alert(
      `برجك على بعد ${r.km < 1 ? `${Math.round(r.km * 1000)} متر` : `${r.km.toFixed(1)} كم`}`,
      `جهة ${dirName(r.bearing)} منك (${Math.round(r.bearing)}°).\n\nموقع البرج من قاعدة OpenCelliD — يجمعها المستخدمين، فممكن يختلف${r.range ? ` بحدود ${r.range >= 1000 ? `${(r.range / 1000).toFixed(1)} كم` : `${r.range} متر`}` : ''}.${r.sector ? ' (لقيناه من خلية ثانية على نفس البرج)' : ''}\n\n💡 وجّه الأنتنا الخارجية جهة ${dirName(r.bearing)}.`,
    );
  };
  // الشركة من الراوتر (مرة) — للأبراج الحقيقية والمسافة
  useEffect(() => {
    if (!info || carrier) return;
    withSession(info, async d => {
      const n = d.getNetworkInfo ? await d.getNetworkInfo().catch(() => null) : null;
      const r = d.getRoaming ? await d.getRoaming().catch(() => null) : null;
      return { n, r: r ? decideRoaming(r) : null };
    })
      .then(({ n, r }) => {
        if (!alive.current) return;
        setRoam(r);
        // في التجوال المحلي الأبراج تبع الشبكة اللي الراوتر عليها، مو شركة الشريحة
        setCarrier(((r?.roaming && r.scope !== 'international' && r.servingOp) || carrierOf(n?.operator)) as SaCarrier | null);
      })
      .catch(() => {});
  }, [info, carrier]);
  // ساهم في خريطة الأبراج (لو العضو مفعّلها — مرة كل ٣٠ دقيقة)
  useEffect(() => {
    if (info && carrier && cells.length && !cellScan) contributeTowers(info.id, sigNow, cells, carrier).catch(() => {});
  }, [info, carrier, cells, sigNow, cellScan]);
  const lockByPci = (pci: string, tech: 'LTE' | 'NR') => {
    const g = groupTowers(cells, confirmed, enbOf(sigNow)).find(x => x.tech === tech && x.cells.some(c => c.pci === pci));
    if (g) onLock(g);
  };
  const isFresh = (g: TowerGroup) => !!scanRes && g.cells.some(c => !!c.pci && !!c.arfcn && scanRes.fresh.has(`${c.tech}:${c.pci}:${c.arfcn}`));

  const groups = groupTowers(cells, confirmed, enbOf(sigNow));
  const nrNow = cells.find(c => c.tech === 'NR' && (c.kind === 'serving' || c.kind === 'secondary'));
  const primary = groups.find(g => g.role === 'primary');
  const pinnedGroups = groups.filter(g => !!lockOf(g));
  const inUse = groups.filter(g => g.inUse && !lockOf(g));
  const others = groups.filter(g => !g.inUse && !lockOf(g));
  // تثبيت على برج ما ظهر في القراءة الحالية
  const orphanLocks = locks.filter(l => !groups.some(g => lockOf(g) === l));
  const canPin = canLock || !!bandCfg;
  const isPinned = (g: TowerGroup) => !!lockOf(g);

  // فتحها المساعد («أفضل برج») ← نفس تأكيد زر «قيس بنق الأبراج»، أو نوضح ليش ما يصير
  // الأقوى أول و٣ بس — الأبعد يضيّع وقت العضو (حسن ٢٧ ديسمبر)
  const scanCands = others.filter(g => g.pci && g.cells.some(c => c.arfcn))
    .sort((a, b) => (b.best.rsrp ?? -200) - (a.best.rsrp ?? -200)).slice(0, 3);
  const fast = !!info && quickDecide(info.driverId);
  const askScan = () => {
    if (!canLock) {
      Alert.alert('أفضل برج', lockRisk || 'راوترك ما يسمح بالتثبيت على برج من التطبيق. تقدر تشوف الأبراج وقوتها هنا، أو جرّب «أفضل إعداد».');
      return;
    }
    if (!scanCands.length) {
      Alert.alert('أفضل برج', 'ما ظهر لنا أبراج ثانية حولك نقدر نجربها — برجك الحالي هو المتاح. اسحب لتحت للتحديث بعد شوي.');
      return;
    }
    Alert.alert('أدوّر لك أفضل برج؟', fast ? `بجرّب أقوى ${scanCands.length} أبراج حولك وأقيس البنق. كل برج عنده ٢٠ ثانية يتصل، وإلا أتركه وأرجّعك. النت بينقطع أثناءها.` : `بجرّب ${scanCands.length} أبراج وأقيس البنق لكل واحد، تقريباً ${scanCands.length * 2} دقايق. النت بينقطع أثناءها، وممكن الراوتر يعيد التشغيل. وبعدها نرجّع إعدادك ونوريك الأفضل.`, [
      { text: 'لا', style: 'cancel' },
      { text: 'ابدأ', onPress: () => scanPings(scanCands) },
    ]);
  };
  useAutoStart(!loading && !busy, askScan);

  const advice = loading || error ? null : towerAdvice({
    primary, others, orphanLocks, canPin, pingOf, trials, now: Date.now(),
    canScan: canLock && scanCands.length > 0,
    canBands: !!bandCfg,
    // تحميلك أنت يرفع الرقم — ما نحكم بالزحمة وقتها (نفس بطاقة الزحمة)
    load: sigNow && (downNow ?? 0) <= 150_000 ? estimateLoad(sigNow.rsrq, sigNow.sinr) : undefined,
    nrAvailable: !!nrAvail, nrActive: !!nrNow || nrFound !== null,
  });
  const onAdvice = (a: AdviceAction) => {
    if (!info) return;
    if (a.kind === 'lock') { const g = groups.find(x => x.key === a.key); if (g) onLock(g); }
    else if (a.kind === 'unlock') onUnlock(a.tech);
    else if (a.kind === 'scan') askScan();
    else if (a.kind === 'nr') revealNr();
    else router.push(`/${a.kind}/${info.id}` as Href);
  };

  const curLocked = !!primary && isPinned(primary);
  const failed = trials.filter(x => x.verdict === 'worse' || x.verdict === 'noconn').slice(0, 6);
  const usedBands = [...new Set(groups.filter(g => g.inUse).flatMap(g => g.cells.filter(c => c.kind !== 'neighbor').map(c => bandName(c))))].join(' + ');
  const nearBest = others.filter(g => g.best.rsrp !== undefined).sort((a, b) => b.best.rsrp! - a.best.rsrp!)[0];
  const nearDist = groups.map(g => estimateKm(g.best.rsrp, g.tech, g.best.band)).filter(d => !!d).sort((a, b) => a!.min - b!.min)[0];
  const goTo = (y: number) => setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, headH + y - 12), animated: true }), 150);
  const tested = groups.filter(g => pingOf(g)).sort((a, b) => pingOf(b)!.score - pingOf(a)!.score);
  const best = tested[0];
  const bestIsCurrent = !!best && (best.inUse || !!lockOf(best));
  // أفضل للتحميل: أعلى سرعة مقاسة (لازم برجين مقاسين عشان تكون مقارنة)
  const speedTested = groups.filter(g => pingOf(g)?.mbps !== undefined).sort((a, b) => pingOf(b)!.mbps! - pingOf(a)!.mbps!);
  const bestDown = speedTested.length >= 2 ? speedTested[0] : undefined;
  const downIsCurrent = !!bestDown && (bestDown.inUse || !!lockOf(bestDown));
  const canTest = () => {
    if (!canLock) { Alert.alert('اختبار الأبراج', lockRisk || 'راوترك ما يسمح بالتثبيت على برج من التطبيق، والاختبار يحتاجه.'); return false; }
    if (!scanCands.length) { Alert.alert('اختبار الأبراج', 'ما ظهر لنا أبراج ثانية حولك نقدر نجربها. جرّب «البحث عن الأبراج» أول.'); return false; }
    return true;
  };
  const startScan = () => {
    if (!canTest()) return;
    Alert.alert('أفضل برج للألعاب وللتحميل', fast ? `بنجرب أقوى ${scanCands.length} أبراج حولك. كل برج عنده ٢٠ ثانية يتصل، وإلا نتركه ونرجّعك. النت بينقطع أثناءها.\n\n«البنق والسرعة» يقيس كمان سرعة التحميل ٥ ثواني لكل برج (يستهلك تقريباً ٢٠–٣٠٠ ميقا).` : `بنجرب ${scanCands.length} أبراج، كل برج دقيقة إلى دقيقتين. النت بينقطع أثناءها، وممكن الراوتر يعيد التشغيل. وبعدها نرجّع إعدادك.\n\n«البنق والسرعة» يقيس كمان سرعة التحميل ٥ ثواني لكل برج (يستهلك تقريباً ٢٠–٣٠٠ ميقا).`, [
            { text: 'إلغاء', style: 'cancel' },
            { text: 'البنق بس', onPress: () => scanPings(scanCands, false) },
            { text: 'البنق والسرعة', onPress: () => scanPings(scanCands, true) },
          ]);
  };
  const search = () => { goTo(ys.current.near ?? 0); runScan(); };
  const W = '#fff';

  return (
    <WavePage title="الأبراج" navy scrollRef={scrollRef} icon={<TowerIcon size={30} color="#e07bff" />} scene={<TowerScene w={128} h={88} dark />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" colors={[C.blue]} />}>
        {loading && <><Skeleton h={170} radius={22} /><Skeleton h={300} radius={22} /><Skeleton h={280} radius={22} /></>}
        {!!error && <ErrorCard message={error} onRetry={info ? () => load(info) : undefined} />}

        {busy && !!status && (
          <View style={s.lockBanner}>
            <ActivityIndicator color={K.blue} />
            <Text style={s.lockBannerText}>{status}</Text>
          </View>
        )}

        {!!advice && <TowerAdvice advice={advice} busy={busy || !!cellScan || !!nrScan} onAction={onAdvice} />}

        {!loading && primary && (
          <TowersHero
            primary={primary} op={carrier} bands={usedBands} near={nearBest}
            anchor={inUse.find(g => g.tech !== primary.tech) ?? pinnedGroups.find(g => g.inUse && g.tech !== primary.tech)}
            ping={pingOf(primary)}
          />
        )}

        {!loading && !!roamLine && (
          <WarnBar icon={<Icon name="refresh" size={21} color={K.gold} stroke={2.3} />}>{`${roamLine.title}\n${roamLine.sub}`}</WarnBar>
        )}

        {!loading && (pinnedGroups.length > 0 || orphanLocks.length > 0) && (
          <Glow>
            <Head icon={<Icon name="lock" size={18} color={W} />} tile={['#ffc53d', '#f08a10']} title={pinnedGroups.length + orphanLocks.length > 1 ? `الأبراج المثبّتة (${pinnedGroups.length + orphanLocks.length})` : 'البرج المثبّت'} />
            {pinnedGroups.map(g => (
              <TowerGroupCard key={'pin' + g.key} g={g} op={carrier} lockedHere canPin={canPin} busy={busy} onLock={onLock}
                note={g.inUse
                  ? { ok: true, text: '✓ مثبّت والراوتر متصل عليه الحين' }
                  : { ok: false, text: '⏳ مثبّت، بس الراوتر للحين ما انتقل له — ينتقل خلال دقيقة أو بعد إعادة التشغيل. نحدّث القراءة تلقائياً.' }} />
            ))}
            {orphanLocks.map(l => (
              <View key={`orph-${l.tech}-${l.pci}`} style={[s.tower, s.towerLocked]}>
                <View style={s.head}>
                  <View style={[s.avatar, { backgroundColor: C.blueSoft }]}><Text style={s.avatarRank}>📌</Text></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={s.titleRow}>
                      <Text style={s.towerName}>خلية {l.pci}</Text>
                      <View style={[s.techTag, l.tech === 'NR' && { backgroundColor: C.violet }]}>
                        <Text style={s.techTagText}>{l.tech === 'NR' ? '5G' : '4G'}</Text>
                      </View>
                    </View>
                    <Text style={s.role}>{l.band ? `${l.tech === 'NR' ? 'n' : 'B'}${l.band} · ` : ''}{l.arfcn ? `ARFCN ${l.arfcn}` : ''}</Text>
                  </View>
                </View>
                <View style={[s.pinNote, { backgroundColor: tBg('#fff4e0') }]}>
                  <Text style={[s.pinNoteText, { color: tFg('#a15c00') }]}>⏳ مثبّت، بس البرج ما ظهر في القراءة الحالية — الراوتر يحاول يتصل عليه.</Text>
                </View>
                <View style={s.foot}>
                  <View style={s.chips} />
                  <Pressable style={[s.pinBtn, s.pinBtnOn, busy && { opacity: 0.6 }]} onPress={() => onUnlock(l.tech)} disabled={busy}>
                    <Text style={[s.pinBtnText, { color: C.onAccent }]}>فك التثبيت</Text>
                  </Pressable>
                </View>
              </View>
            ))}
            {pinnedGroups.length + orphanLocks.length > 1 && (
              <Pressable style={[s.unlockAll, busy && { opacity: 0.5 }]} onPress={() => onUnlock()} disabled={busy}>
                <Text style={s.unlockAllText}>فك كل التثبيتات</Text>
              </Pressable>
            )}
          </Glow>
        )}

        {!loading && (
          <View onLayout={at('near')}>
          <Glow>
            <View style={s.nearTop}>
              <View style={{ flex: 1, minWidth: 0, gap: 9 }}>
                <Head line={false} icon={<TowerIcon size={22} color={W} />} title="الأبراج القريبة منك" />
                <Pressable onPress={runScan} disabled={busy || !!cellScan || !cells.length} accessibilityRole="button" accessibilityLabel="البحث عن الأبراج"
                  style={({ pressed }) => [s.cyanBtn, !!cellScan && s.cyanOn, (busy || !cells.length || pressed) && { opacity: 0.6 }]}>
                  <PG n="target" size={17} color={cellScan ? W : K.blue} />
                  <Text style={[s.cyanT, !!cellScan && { color: W }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{cellScan ? `يدوّر… ${cellScan.left}` : 'دوّر على الأبراج'}</Text>
                </Pressable>
                {cells.length > 0 && (
                  <Pressable onPress={() => goTo(ys.current.real ?? 0)} accessibilityRole="button" accessibilityLabel="مواقعها الحقيقية" style={({ pressed }) => [s.cyanBtn, pressed && { opacity: 0.6 }]}>
                    <Icon name="pin" size={17} color={K.blue} />
                    <Text style={s.cyanT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>مواقعها الحقيقية</Text>
                  </Pressable>
                )}
              </View>
              <View style={{ width: '46%' }}><TowerRadar current={primary} others={others} scanning={!!cellScan} isFresh={scanRes ? isFresh : undefined} /></View>
            </View>
            <RadarLegend fresh={!!scanRes} />
            <View style={{ flexDirection: 'row-reverse' }}>
              <Stat icon={<PG n="target" size={22} color={K.violet} />} v={primary?.pci ?? '—'} l="خليتك الحين" />
              <Stat mid icon={<Icon name="layers" size={22} color={K.blue} />} v={String(groups.length)} l="خلية حولك" />
              <Stat icon={<Icon name="pin" size={22} color={K.red} />} v={nearDist ? fmtDistance({ min: (nearDist.min + nearDist.max) / 2, max: 0 }).split(' – ')[0] : '—'} l="الأقرب (تقدير)" />
            </View>
            {!!scanRes && (() => {
              const st = scanRes.strongerKey ? groups.find(g => g.key === scanRes.strongerKey) : undefined;
              return (
                <View style={s.scanSum}>
                  <Text style={s.scanSumTitle}>
                    نتيجة المسح: {scanRes.total} خلية{scanRes.fresh.size ? ` · ✨ ${scanRes.fresh.size} جديدة` : ''}{scanRes.gone.length ? ` · ${new Set(scanRes.gone.map(g => g.pci)).size} اختفت` : ''}
                  </Text>
                  {scanRes.gone.length > 0 && (
                    <Text style={s.hint}>
                      اختفت (كانت تطلع دايماً): {[...new Set(scanRes.gone.map(g => g.pci))].slice(0, 4).map(p => `خلية ${p}`).join('، ')} — ممكن البرج طافي أو فيه صيانة، أو الإشارة تغيّرت.
                    </Text>
                  )}
                  {st && !isPinned(st) && (
                    <View style={s.strong}>
                      <Text style={s.strongTxt}>⚡ خلية {st.pci} أقوى من خليتك بـ {scanRes.gain} dB · {bandName(st.best)}</Text>
                      {canPin && (
                        <Pressable style={[s.scanBtn, busy && { opacity: 0.5 }]} disabled={busy} onPress={() => onLock(st)}>
                          <Text style={s.scanBtnTxt}>📌 ثبّت عليها</Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                  {!st && <Text style={s.hint}>✓ ما لقينا خلية أقوى من خليتك الحالية.</Text>}
                  <Text style={s.hint}>📏 المسافات تقديرية من قوة الإشارة — الجدران والأنتنا الخارجية تغيّرها.</Text>
                </View>
              );
            })()}
            {others.length === 0 && (
              <Text style={s.muted}>
                ما رجّع الراوتر أبراج مجاورة. بعض الإصدارات ما تدعم هذي القراءة، وبعضها ترجعها فقط وقت البحث عن شبكة.
              </Text>
            )}
            {[...inUse, ...others].map((g, i) => {
              const rank = g.inUse ? undefined : i - inUse.length + 1;
              return openCell === g.key ? (
                <View key={g.key} style={{ gap: 4 }}>
                  <TowerGroupCard g={g} op={carrier} rank={rank} lockedHere={isPinned(g)} canPin={canPin} busy={busy} onLock={onLock} onCopy={onCopy} ping={pingOf(g)} fresh={isFresh(g)} />
                  <Pressable onPress={() => setOpenCell(null)} hitSlop={8}>
                    <Text style={s.link}>إخفاء التفاصيل ▴</Text>
                  </Pressable>
                </View>
              ) : (
                <CellRow key={g.key} g={g} op={carrier} lockedHere={isPinned(g)} canPin={canPin} busy={busy} onLock={onLock}
                  fresh={isFresh(g)} onOpen={() => setOpenCell(g.key)} />
              );
            })}
            <View style={s.note}>
              <PG n="info" size={25} color={K.blue} />
              <Text style={s.noteT}>كل ما كانت القوة أقرب للصفر (مثل {ltr('-97')} أفضل من {ltr('-109')}) كانت الخلية أقوى.</Text>
            </View>
            {others.length > 0 && (
              <Text style={s.hint}>اضغط أي خلية لتفاصيلها. مرتّبة حسب الجودة الفعلية (القوة + الجودة + نوع التردد)، مو القوة لحالها. اتجاه النقاط في الرادار للتوضيح بس.</Text>
            )}
          </Glow>
          </View>
        )}

        {!loading && info && (
          <View onLayout={at('tools')} style={{ gap: 11 }}>
          <Glow>
            <Head line={false} icon={<TowerIcon size={22} color={W} />} title="أدوات الأبراج" />
            <QuickGrid>
              <QuickTile icon={<Icon name="speed" size={27} color={HP.violet} />} color={HP.violet} title="اختبار سرعة البرج" sub="قياس البنق والسرعة" disabled={busy} onPress={startScan} />
              <QuickTile icon={<PG n="binoc" size={27} color={K.blue} />} color={K.blue} title="النواقل المدموجة" sub="كل ناقل وجودته" onPress={() => router.push(`/carriers/${info.id}` as Href)} />
              <QuickTile icon={<TowerIcon size={27} color={K.blue} />} color={K.blue} title="البحث عن الأبراج" sub="في محيطك" disabled={busy || !!cellScan || !cells.length} onPress={search} />
              {!!bandCfg && <QuickTile icon={<Icon name="layers" size={27} color={HP.violet} />} color={HP.violet} title="إدارة النطاقات" sub="تفعيل/تعطيل الترددات" onPress={() => router.push(`/bands/${info.id}` as Href)} />}
              <QuickTile icon={<PG n="star" size={27} color="#ffb01f" fill="#ffc53d" />} color={K.gold} title="أفضل برج تلقائي" sub="اختيار الأنسب لك" disabled={busy} onPress={askScan} />
              <QuickTile icon={<PG n="clip" size={27} color={HP.violet} />} color={HP.violet} title="سجل التجارب" sub="عمليات سابقة" value={trialCount || undefined} onPress={() => router.push(`/trials/${info.id}` as Href)} />
              {!!sigNow?.cellId && (
                <QuickTile icon={<Icon name="pin" size={27} color={HP.green} />} color={HP.green} title="المسافة الحقيقية"
                  sub={realDist === 'busy' ? 'نحسب…' : realDist ? `جهة ${realDist.dir}` : 'لبرجك، اضغط واحسب'}
                  value={realDist && realDist !== 'busy' ? (realDist.km < 1 ? `${Math.round(realDist.km * 1000)}م` : `${realDist.km.toFixed(1)}كم`) : undefined}
                  onPress={findRealDist} />
              )}
              {!!sigNow && <TowerMapLink router={info} signal={sigNow} tile />}
              {!!sigNow && <TowerMembersCard router={info} signal={sigNow} tile />}
            </QuickGrid>
          </Glow>

          {canLock && (!!scan || scanDone.length > 0 || !!best) && (
            <Glow>
              <Head icon={<Icon name="speed" size={19} color={W} />} title="أفضل برج للألعاب وللتحميل" />
              {scan ? (
                <>
                  <View style={s.scanRow}>
                    <ActivityIndicator color={C.blue} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.scanTitle}>{scan.n ? `${scan.i}/${scan.n} — ${scan.name}` : scan.name}</Text>
                      <Text style={s.muted}>{scan.step}</Text>
                    </View>
                  </View>
                  {!!scan.until && <DecideCountdown until={scan.until} />}
                  <Pressable style={s.scanStop} onPress={() => { scanCancel.current = true; }}>
                    <Text style={s.scanStopTxt}>إيقاف ورجّع إعدادي</Text>
                  </Pressable>
                </>
              ) : null}
              {scanDone.map(t => <Text key={t} style={s.scanLine}>• {t}</Text>)}
              {!scan && best && pingOf(best) && (
                <View style={s.scanBest}>
                  <Text style={s.scanBestTxt}>
                    🎮 أفضل للألعاب: خلية {best.pci} · {bandName(best.best)} — {pingOf(best)!.ping}ms
                  </Text>
                  {bestIsCurrent ? (
                    <Text style={s.muted}>وهو البرج اللي أنت عليه الحين 👌</Text>
                  ) : (
                    <Pressable style={[s.scanBtn, busy && { opacity: 0.5 }]} disabled={busy} onPress={() => onLock(best)}>
                      <Text style={s.scanBtnTxt}>📌 ثبّت عليه للألعاب</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {!scan && bestDown && (
                <View style={s.scanBest}>
                  <Text style={s.scanBestTxt}>
                    ⬇️ أفضل للتحميل: خلية {bestDown.pci} · {bandName(bestDown.best)} — {Math.round(pingOf(bestDown)!.mbps!)} ميقا
                  </Text>
                  {downIsCurrent ? (
                    <Text style={s.muted}>وهو البرج اللي أنت عليه الحين 👌</Text>
                  ) : bestDown === best ? (
                    <Text style={s.muted}>نفس أفضل برج للألعاب — تثبيت واحد يكفي 👆</Text>
                  ) : (
                    <Pressable style={[s.scanBtn, busy && { opacity: 0.5 }]} disabled={busy} onPress={() => onLock(bestDown)}>
                      <Text style={s.scanBtnTxt}>📌 ثبّت عليه للتحميل</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {!scan && !!best && !bestDown && speedTested.length < 2 && (
                <Text style={s.hint}>💡 عشان نعرف أفضل برج للتحميل، اختر «البنق والسرعة» وقت الفحص.</Text>
              )}
            </Glow>
          )}
          </View>
        )}

        {!loading && !nrNow && !!nrAvail && (
          <Glow>
            <Head icon={<TowerIcon size={22} color={W} />} title="أبراج 5G" />
            {nrFound === null && (
              <Text style={s.hint}>
                البرج يدعم 5G لكنه غير نشط الحين، فالراوتر ما يقيس خلاياه. الكشف يحمّل ملف قصير عشان يصحّيه ويقرأ خلاياه.
              </Text>
            )}
            {nrFound && nrFound.length === 0 && (
              <Text style={s.lowNote}>
                آخر فحص: ما تفعّل 5G حتى تحت التحميل — الأرجح شريحتك أو باقتك ما تدعمه.
              </Text>
            )}
            {nrFound?.map((t, i) => (
              <View key={'nr' + towerKey(t, i)} style={s.nrRow}>
                <Text style={[s.freqBand, { color: C.violet }]}>{towerTitle(t)}</Text>
                <Text style={s.freqRsrp}>{t.rsrp ?? '—'} dBm · SINR {t.sinr ?? '—'}</Text>
              </View>
            ))}
            {nrScan ? (
              <View style={s.nrBusy}>
                <ActivityIndicator color={K.violet} />
                <Text style={s.nrBusyText}>نصحّي 5G ونقرأ الخلايا… {nrScan.left} ث</Text>
                <Pressable onPress={() => { nrStop.current = true; }} hitSlop={8}>
                  <Text style={s.nrStop}>إيقاف</Text>
                </Pressable>
              </View>
            ) : (
              <MainBtn text={nrFound ? 'اكشف مرة ثانية' : 'اكشف أبراج 5G'} off={busy} onPress={revealNr} />
            )}
          </Glow>
        )}

        {/* زحمة البرج الحالي + أوقات الزحمة عبر اليوم — وقت الفحص/التثبيت ما نسجّل */}
        {!loading && info && !!sigNow && (
          <CongestionCard routerId={info.id} signal={sigNow} downBps={busy ? 1e9 : downNow} router={busy ? undefined : info} />
        )}

        {!loading && (
          <Glow>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 7 }}>
                <Head line={false} icon={<PG n="book" size={20} color={W} />} tile={['#ffc53d', '#f08a10']} title="دليل الأبراج" />
                <Hint>وش معنى أرقام الإشارة، وكيف تختار أفضل برج.</Hint>
              </View>
              <TowerScene w={132} h={92} />
            </View>
            <MainBtn text="قراءة الدليل" icon={<PG n="book" size={20} color={W} />} onPress={() => { setGuide(true); goTo(ys.current.guide ?? 0); }} />
          </Glow>
        )}

        {!loading && !!primary && (
          <Glow>
            <Head line={false} icon={<Icon name="lock" size={18} color={W} />} tile={['#ffc53d', '#f08a10']} title="قفل الخلية والاتصال" />
            {!!lockRisk && <Hint>{lockRisk}</Hint>}
            {canPin ? (
              <View style={s.lockRow}>
                <Switch value={curLocked} disabled={busy} onValueChange={() => { onLock(primary); }} trackColor={{ true: isDark ? '#a04cff' : '#1565f0', false: isDark ? '#33406f' : '#c3cde4' }} thumbColor="#ffffff" accessibilityLabel="اقفل الاتصال على خليتك الحالية" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.lockT}>اقفل الاتصال على خليتك الحالية</Text>
                  <Text style={s.lockS}>{`PCI ${primary.pci ?? '—'} · ${bandName(primary.best)}`}</Text>
                </View>
              </View>
            ) : !lockRisk && <Hint>راوترك ما يدعم التثبيت على برج أو تردد من التطبيق.</Hint>}
          </Glow>
        )}

        {!loading && !!info && cells.length > 0 && (
          <View onLayout={at('real')}>
          <RealTowers
            carrier={carrier} cells={cells} canPin={canPin} busy={busy}
            onLock={lockByPci}
            onHunt={pci => router.push(`/aim/${info.id}?tpci=${pci}` as Href)}
            onShareOn={() => contributeTowers(info.id, sigNow, cells, carrier, true).catch(() => {})}
          />
          </View>
        )}

        {!loading && canLock && (
          <View onLayout={at('manual')}>
          <ManualLock
            key={prefill?.n ?? 0}
            initial={prefill ?? undefined}
            seen={seen}
            visible={new Set(cells.filter(c => c.pci && c.arfcn).map(c => seenKey({ tech: c.tech, pci: c.pci!, arfcn: c.arfcn! })))}
            busy={busy}
            onLock={onManualLock}
            onLockChannel={canChannel ? onManualChannel : undefined}
          />
          </View>
        )}

        {!loading && (
          <Fold open={errs} onToggle={() => setErrs(v => !v)} icon={<Icon name="chart" size={19} color={W} />} title="سجل الأخطاء في الاتصال">
            {failed.length === 0 && <Hint center>ما فيه تثبيت فشل أو طلع أسوأ.</Hint>}
            {failed.map(x => (
              <View key={x.key + x.at} style={s.fail}>
                <Text style={s.failT}>{x.label}</Text>
                <Text style={s.failS}>{trialNote(x)}</Text>
              </View>
            ))}
          </Fold>
        )}

        {!loading && (
          <View onLayout={at('guide')}>
          <Fold open={guide} onToggle={() => setGuide(v => !v)} icon={<PG n="help" size={20} color={W} />} title="كيف تقرأ قيم الأبراج؟">
            <Text style={s.hint}>
              البرج = العمود نفسه، ورقمه طويل (٥–٦ خانات، مثل 123456). وكل برج فيه عادة ٣ خلايا (سيكتورات) أو أكثر، كل وحدة تغطي جهة، ولها رقم قصير (PCI، مثل 214).
            </Text>
            <Text style={s.hint}>
              كل بطاقة = خلية وحدة. نجمع الترددات اللي لها نفس رقم الخلية (PCI)، ولو الراوتر يعطينا رقم البرج يطلع جنبها «على البرج …».
            </Text>
            <Text style={s.hint}>
              📌 التثبيت: اضغط «اختيار» على أي خلية — مستخدمة أو مجاورة. تقدر تثبّت الخلية نفسها، أو ترددها فقط (أأمن).
            </Text>
            <Text style={s.hint}>
              ✅ مدموج الآن: الراوتر يدمج ترددات من هذا البرج حالياً. ✅ دمج مؤكد: شفناه يدمج عليه من قبل.
              🔗 يدعم الدمج غالباً: ظهر على تردّدين أو أكثر. ◻️ تردد واحد: ما شفناه إلا على تردد واحد.
            </Text>
            <Text style={s.hint}>
              التقييم (ممتاز/جيد/مقبول/ضعيف) يجمع القوة (RSRP) والجودة (RSRQ) والتشويش (SINR) — لأن برج قوي بس مشوّش أسوأ من برج أضعف ونظيف.
            </Text>
            <Text style={s.hint}>
              الترددات المنخفضة مثل B20 (800) وB28 (700) توصل أبعد وتخترق الجدران، لكن سعتها أقل. والعالية مثل B3 (1800) وB1 (2100) أسرع لكن مداها أقصر.
            </Text>
          </Fold>
          </View>
        )}
      <LockSheet sheet={sheet} onClose={() => setSheet(null)} bottom={insets.bottom} />
    </WavePage>
  );
}

const s = sheet({
  freshTag: { backgroundColor: HP.amber + '26', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 1 },
  freshTxt: { color: HP.amber, fontWeight: '900', fontSize: 10.5 },
  scanSum: { gap: 8, borderTopWidth: 1, borderTopColor: K.innerLine, paddingTop: 10 },
  scanSumTitle: { color: K.text, fontWeight: '900', fontSize: 14, textAlign: 'right' },
  strong: { gap: 8, backgroundColor: HP.amber + '1a', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: HP.amber + '55' },
  strongTxt: { color: K.text, fontWeight: '900', fontSize: 13.5, textAlign: 'right' },
  pingChip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: C.card },
  pingVal: { fontWeight: '900', fontSize: 12 },
  pingAgo: { color: K.sub, fontSize: 9.5, fontWeight: '700' },
  scanRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, backgroundColor: K.inner, borderRadius: 14, padding: 10 },
  scanTitle: { color: K.text, fontWeight: '800', fontSize: 13, textAlign: 'right' },
  scanBtn: { backgroundColor: C.blue, borderRadius: 14, padding: 12, alignItems: 'center' },
  scanBtnTxt: { color: C.onAccent, fontWeight: '800', fontSize: 14 },
  scanStop: { borderWidth: 1, borderColor: C.red, borderRadius: 14, padding: 11, alignItems: 'center' },
  scanStopTxt: { color: C.red, fontWeight: '800', fontSize: 13 },
  scanLine: { color: K.sub, fontSize: 12, textAlign: 'right' },
  scanBest: { borderTopWidth: 1, borderTopColor: K.innerLine, paddingTop: 10, gap: 8 },
  scanBestTxt: { color: C.green, fontWeight: '900', fontSize: 14, textAlign: 'right' },
  copyBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 14, backgroundColor: C.violetSoft },
  copyBtnText: { color: C.violet, fontWeight: '800', fontSize: 12 },
  muted: { color: K.sub, textAlign: 'center', lineHeight: 22 },
  hint: { color: K.muted, fontSize: 12, textAlign: 'right', lineHeight: 19 },
  lowNote: { color: tFg('#b76e00'), fontSize: 12, textAlign: 'right', lineHeight: 19, fontWeight: '700' },
  link: { color: C.blue, fontSize: 12.5, textAlign: 'center', fontWeight: '700', marginTop: 2 },

  cRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, borderRadius: 16, paddingVertical: 7, paddingHorizontal: 9, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner },
  cRowIn: { borderColor: isDark ? '#1fd07a' : '#22b866', borderWidth: 1.6, backgroundColor: isDark ? '#07352f' : '#e6fbef' },
  cRowLock: { borderColor: K.pickLine, borderWidth: 1.6 },
  cName: { color: K.text, fontWeight: '800', fontSize: 14, lineHeight: 21, textAlign: 'right', flexShrink: 1 },
  subRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, marginTop: 2 },
  cSub: { color: K.sub, fontSize: 11.5, lineHeight: 17, textAlign: 'right', fontFamily: FONT.numSemi },
  cNow: { backgroundColor: isDark ? '#0a6a48' : '#c9f5d9', borderRadius: 999, paddingHorizontal: 7 },
  cNowTxt: { color: isDark ? '#a8ffcf' : '#0a6a30', fontWeight: '800', fontSize: 10.5, lineHeight: 17 },
  cRsrpVal: { fontSize: 18, lineHeight: 25, fontFamily: FONT.numHeavy },
  cRsrpLbl: { fontSize: 9.5, fontFamily: FONT.numSemi },
  cPin: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, minHeight: 32, borderRadius: 999, borderWidth: 1.2, borderColor: isDark ? '#a35cff' : '#c9b4f8', backgroundColor: isDark ? '#2a1470' : '#ebe1ff', paddingHorizontal: 10 },
  cPinTxt: { color: isDark ? '#ffffff' : '#5a22d0', fontWeight: '800', fontSize: 12, lineHeight: 19 },
  pinNote: { borderRadius: 12, paddingVertical: 7, paddingHorizontal: 10 },
  pinNoteText: { fontSize: 12, fontWeight: '700', textAlign: 'right', lineHeight: 18 },
  unlockAll: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 },
  unlockAllText: { color: C.red, fontWeight: '800', fontSize: 13 },
  tower: { borderRadius: 18, padding: 11, gap: 9, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner },
  towerInUse: { borderColor: C.green, borderWidth: 1.5 },
  towerLocked: { borderColor: K.pickLine, borderWidth: 1.6 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  avatar: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  avatarRank: { fontWeight: '900', fontSize: 13 },
  titleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  towerName: { color: K.text, fontWeight: '800', fontSize: 16.5, textAlign: 'right', flexShrink: 1 },
  techTag: { backgroundColor: C.blue, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 1 },
  techTagText: { color: tFg('#fff'), fontWeight: '800', fontSize: 10.5 },
  role: { color: K.sub, fontSize: 12, textAlign: 'right', marginTop: 3 },
  rsrpBox: { alignItems: 'center', minWidth: 54 },
  rsrpVal: { fontWeight: '900', fontSize: 20, lineHeight: 24 },
  rsrpUnit: { fontSize: 10.5, fontWeight: '800' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pinBtn: {
    borderRadius: 999, borderWidth: 1.5, borderColor: C.blue, backgroundColor: tBg('#f5f8ff'),
    paddingHorizontal: 14, paddingVertical: 6,
  },
  pinBtnOn: { backgroundColor: C.blue },
  pinBtnText: { color: C.blue, fontWeight: '800', fontSize: 12.5 },
  qTrack: { height: 6, borderRadius: 3, backgroundColor: K.track, overflow: 'hidden', flexDirection: 'row-reverse' },
  qFill: { height: 6, borderRadius: 3 },
  chips: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  chip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, borderWidth: 1, borderColor: K.innerLine, backgroundColor: isDark ? '#07123a' : '#ffffff' },
  chipLabel: { color: K.muted, fontSize: 10.5, fontWeight: '700' },
  chipVal: { color: K.text, fontSize: 12, fontWeight: '800' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontWeight: '800', fontSize: 11 },
  freqBand: { color: K.text, fontWeight: '800', fontSize: 12.5 },
  freqRsrp: { color: K.sub, fontSize: 10.5, fontWeight: '700' },


  cPinOn: { backgroundColor: isDark ? '#7a35f0' : '#5a22d0' },
  nearTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  cyanBtn: { minHeight: 38, borderRadius: 999, borderWidth: 1.4, borderColor: K.blue, backgroundColor: K.blue + '1c', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 9 },
  cyanOn: { backgroundColor: isDark ? '#0a86d8' : '#1565f0' },
  cyanT: { color: K.text, fontSize: 12.5, lineHeight: 20, fontWeight: '800', flexShrink: 1 },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', gap: 1, paddingHorizontal: 4 },
  statMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: K.div },
  statV: { color: K.text, fontSize: 15.5, lineHeight: 23, fontWeight: '800' },
  statL: { color: K.sub, fontSize: 11, lineHeight: 17, fontWeight: '600' },
  note: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, borderRadius: 14, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 11, paddingVertical: 8 },
  noteT: { flex: 1, minWidth: 0, color: K.text, fontSize: 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  lockRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 12, paddingVertical: 9 },
  lockT: { color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  lockS: { color: K.sub, fontSize: 12, lineHeight: 18, fontFamily: FONT.numSemi, textAlign: 'right' },
  fail: { borderRadius: 13, borderWidth: 1.2, borderColor: isDark ? '#7a2a48' : '#f5b5c0', backgroundColor: isDark ? '#2a0f2c' : '#fff3f5', paddingHorizontal: 11, paddingVertical: 7 },
  failT: { color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  failS: { color: K.sub, fontSize: 12, lineHeight: 19, textAlign: 'right' },

  backdrop: { flex: 1, backgroundColor: tBg('rgba(13,35,80,0.35)') },
  sheet: {
    backgroundColor: isDark ? '#081440' : '#ffffff', borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 16, paddingTop: 10, gap: 10,
  },
  grabber: { alignSelf: 'center', width: 42, height: 5, borderRadius: 3, backgroundColor: tBg('#d9e1ef'), marginBottom: 4 },
  sheetTitle: { color: K.text, fontWeight: '900', fontSize: 18, textAlign: 'right' },
  sheetSub: { color: K.sub, fontSize: 12.5, textAlign: 'right', lineHeight: 19, marginBottom: 2 },
  opt: { borderRadius: 16, borderWidth: 1, borderColor: tBd('#e7eefb'), backgroundColor: K.inner, padding: 12, gap: 4 },
  optMain: { borderColor: C.blue, borderWidth: 1.5, backgroundColor: tBg('#f5f8ff') },
  optHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  optTitle: { flex: 1, color: K.text, fontWeight: '800', fontSize: 15, textAlign: 'right' },
  optTag: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: tBg('#e7eefb') },
  optTagText: { color: K.sub, fontWeight: '800', fontSize: 10.5 },
  optDesc: { color: K.sub, fontSize: 12, textAlign: 'right', lineHeight: 18 },
  optNote: { color: C.violet, fontSize: 11.5, textAlign: 'right', fontWeight: '700' },
  cancel: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: C.red, fontWeight: '800', fontSize: 14 },


  nrRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', borderRadius: 13, padding: 10, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner },
  nrBusy: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 10,
    backgroundColor: C.violetSoft, borderRadius: 14, padding: 12,
  },
  nrBusyText: { flex: 1, color: C.violet, fontWeight: '700', textAlign: 'right' },
  nrStop: { color: C.red, fontWeight: '800' },

  lockBanner: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 16, padding: 12, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner },
  lockBannerText: { flex: 1, color: K.text, fontWeight: '700', textAlign: 'right', fontSize: 13 },
});
