/**
 * صفحة الراوتر (4G/5G) — تصميم حسن ٢٧ ديسمبر ٢٠٢٦ (صورتين: نهاري وليلي).
 * الترويسة · بطاقتا الإشارة · دمج الترددات · اتصال الإنترنت · وضع الألعاب · الدليل · الأدوات · الإعلان · التقييم.
 * «تردداتك الحين» في ComboCard.tsx بنفس ألوان D. كل رقم هنا قراءة حقيقية — اللي ما يعطيه الراوتر «—».
 */
import { toolRows } from '../utils/homeLayoutCore';
import { ReactNode, useCallback, useState } from 'react';
import { ActivityIndicator, AppState, Image, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg';
import type { Signal } from '../drivers/types';
import type { SavedRouter } from '../store/routers';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, L, sheet } from '../i18n';
import { LEVEL_LABEL, Level, rsrpLevel, rsrqLevel } from '../utils/signal';
import { bandMhz } from '../utils/bands';
import { arfcnMhz } from '../utils/arfcn';
import { measureLatency, measureUrl } from '../utils/latency';
import { fetchActiveStore, StoreAd as StoreAdType } from '../services/stores';
import { rateSeen } from '../store/rateAsk';
import { StoreAdCard } from './StoreAdCard';
import { openWay, REVIEW_URL, WAYS } from './HomeFooter';
import { techRows, rsrpPos } from './TechCards';
import { LinkIcon, TowerIcon } from './ReadingsHero';
import { BoxArt, CpeArt, RouterArtKind } from './RouterArt';
import { useCaActivate } from './useCaActivate';
import { Icon, IconName } from './Icon';
import { isDark } from './theme';
import { FONT } from './fonts';
import { Bars4, D, DeckCard, G2, ltr, TECH_G } from './deck';
export { Bars4, D, DeckCard, TECH_G } from './deck';

const lvCol = (l: Level) => (l === 'excellent' || l === 'good' ? D.good : l === 'fair' ? D.orange : l === 'poor' ? D.red : D.muted);
const lvBg = (l: Level): G2 => (l === 'excellent' || l === 'good' ? D.goodBg
  : l === 'fair' ? (isDark ? ['#6b3d08', '#432605'] : ['#e58a12', '#c46f04']) : l === 'poor' ? (isDark ? ['#6d1a26', '#451019'] : ['#e5484d', '#c92f38']) : (isDark ? ['#2b3558', '#1c2440'] : ['#7d88ab', '#66719b']));
const nf = (v?: number, d = 0) => (v === undefined ? '—' : String(Math.round(v * 10 ** d) / 10 ** d));

// ═══ ١) الترويسة ═══
const MIFI = require('../../assets/images/router-mifi.png');
export function DeckHead({ name, ok, status, art, extra, onSettings, onBack }: {
  name: string; ok: boolean; status: string; art: RouterArtKind; extra?: ReactNode; onSettings: () => void; onBack: () => void;
}) {
  const tight = useWindowDimensions().width < 370;
  return (
    <DeckCard line={isDark ? '#4a3a94' : D.line} style={s.head}>
      <Svg width={190} height="100%" viewBox="0 0 190 70" preserveAspectRatio="none" style={[s.swoosh, EN_MODE && { transform: [{ scaleX: -1 }] }]}>
        <Defs><SvgGrad id="dkSw" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={isDark ? '#4a2bff' : '#7db8ff'} stopOpacity={0.15} /><Stop offset="0.45" stopColor={isDark ? '#a24bff' : '#5aa2ff'} stopOpacity={isDark ? 0.85 : 0.5} /><Stop offset="1" stopColor={isDark ? '#a24bff' : '#9ccaff'} stopOpacity={0} />
        </SvgGrad></Defs>
        <Path d="M0 46 C30 22 60 30 95 46 S160 66 190 68 L190 70 L20 70 C6 64 0 56 0 46Z" fill="url(#dkSw)" />
        <Path d="M4 52 C30 74 90 66 190 69" stroke={isDark ? '#b07bff' : '#ffffff'} strokeWidth={1.4} strokeOpacity={0.8} fill="none" />
      </Svg>
      <Pressable onPress={onSettings} accessibilityRole="button" accessibilityLabel="تعديل الراوتر" hitSlop={6} style={({ pressed }) => [s.hBtn, pressed && s.press]}>
        <Icon name="settings" size={22} color={isDark ? '#fff' : D.blue} stroke={2.2} />
      </Pressable>
      <View style={s.hTxt}>
        <View style={s.hName}>
          {ok && (
            <Svg width={19} height={19} viewBox="0 0 20 20"><Path d="M10 0a10 10 0 1 0 0 20 10 10 0 0 0 0-20z" fill="#12b14b" /><Path d="M5.6 10.3l2.9 2.9 5.9-6" stroke="#fff" strokeWidth={2.3} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
          )}
          <Text style={s.hNameTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{name}</Text>
        </View>
        <View style={s.hName}>
          <Text style={[s.hSub, !ok && { color: D.red, fontWeight: '700' }]} numberOfLines={1}>{status}</Text>
          {extra}
        </View>
      </View>
      <View style={[s.hArt, tight && { width: 54, marginHorizontal: -2 }]}>
        {art === 'mifi' ? <Image source={MIFI} style={s.hImg} resizeMode="contain" /> : art === 'cpe' ? <CpeArt width={tight ? 54 : 70} height={tight ? 42 : 54} /> : <BoxArt width={tight ? 54 : 70} height={tight ? 42 : 54} />}
      </View>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="رجوع" hitSlop={6} style={({ pressed }) => [s.hBtn, pressed && s.press]}>
        <Svg width={20} height={20} viewBox="0 0 24 24"><Path d={EN_MODE ? 'M9 4l8 8-8 8' : 'M15 4l-8 8 8 8'} stroke={isDark ? '#fff' : D.text} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
      </Pressable>
    </DeckCard>
  );
}

// ═══ ٢) بطاقات الإشارة ═══
const SEG = ['#f43f5e', '#f4524d', '#f97316', '#fb8c1e', '#f7b500', '#dccb12', '#a9cc17', '#7cc420', '#46bb33', '#1fae48', '#12a05a', '#0f9a74', '#0d8f88'];
function Gauge({ w, pos }: { w: number; pos: number }) {
  const sw = w * 0.085, r = w / 2 - sw / 2 - 1, cx = w / 2, cy = w / 2;
  const A0 = 188, A1 = -8, n = SEG.length, gap = 2.6; // أوسع شوي من نص دائرة مثل التصميم
  const at = (deg: number) => { const a = (deg * Math.PI) / 180; return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy - r * Math.sin(a)).toFixed(1)}`; };
  const st = (A0 - A1) / n;
  return (
    <Svg width={w} height={w * 0.6}>
      {SEG.map((c, i) => (
        <Path key={i} d={`M ${at(A0 - i * st - gap / 2)} A ${r} ${r} 0 0 1 ${at(A0 - (i + 1) * st + gap / 2)}`} stroke={c} strokeWidth={sw} fill="none"
          opacity={pos > 0 && (i + 0.5) / n <= Math.max(pos, 0.5 / n) ? 1 : 0.22} />
      ))}
    </Svg>
  );
}
/** اللوح الملوّن المايل */
function TechPanel({ tech, code, mhz, on, w }: { tech: 'LTE' | 'NR'; code: string; mhz?: number; on: number; w: number }) {
  const h = 96, g = TECH_G[tech], k = w * 0.17;
  return (
    <View style={{ width: w, height: h }}>
      <Svg width={w} height={h} style={[{ position: 'absolute' }, EN_MODE && { transform: [{ scaleX: -1 }] }]}>
        <Defs><SvgGrad id={'dkP' + tech} x1="0" y1="0" x2="0.4" y2="1"><Stop offset="0" stopColor={g[0]} /><Stop offset="1" stopColor={g[1]} /></SvgGrad></Defs>
        <Path d={`M12 1 H${w - 13} Q${w - 1} 1 ${w - 1} 13 V${h - 13} Q${w - 1} ${h - 1} ${w - 13} ${h - 1} H${k + 12} Q${k + 3} ${h - 1} ${k} ${h - 10} L1.5 13 Q-1 1 12 1Z`}
          fill={`url(#dkP${tech})`} stroke={isDark ? (tech === 'NR' ? '#c08bff' : '#6fb0ff') : '#ffffff66'} strokeWidth={1} />
      </Svg>
      <View style={[s.pBody, { paddingLeft: k * 0.7 }]}>
        <View style={s.pTop}>
          <View><Bars4 color="#fff" size={18} on={on} /></View>
          <View style={s.pPill}><Text style={s.pPillTxt} maxFontSizeMultiplier={1.1}>{tech === 'NR' ? '5G' : '4G'}</Text></View>
        </View>
        <Text style={s.pBand} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{code}</Text>
        {!!mhz && <Text style={s.pMhz} numberOfLines={1} maxFontSizeMultiplier={1.1}>{ltr(`${mhz} MHz`)}</Text>}
      </View>
    </View>
  );
}
/** أربع خانات للجودة (تتعبّى حسب التقييم) */
function QBars({ level, color }: { level: Level; color: string }) {
  const n = level === 'excellent' ? 4 : level === 'good' ? 3 : level === 'fair' ? 2 : level === 'poor' ? 1 : 0;
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 3 }}>
      {[4, 3, 2, 1].map(i => <View key={i} style={{ width: 12, height: 11, borderRadius: 3, backgroundColor: color, opacity: i <= n ? 1 : 0.22 }} />)}
    </View>
  );
}
function Cell({ icon, label, value, vStyle }: { icon?: ReactNode; label: string; value: string; vStyle?: any }) {
  return (
    <View style={s.cell}>
      {!!icon && <View>{icon}</View>}
      <View style={{ alignItems: 'center', flexShrink: 1 }}>
        <Text style={s.cLbl} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
        <Text style={[s.cVal, vStyle]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
      </View>
    </View>
  );
}
const Div = () => <View style={s.div} />;
function Glyph({ d, color, size = 17 }: { d: string; color: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={d} stroke={color} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}
const PULSE = 'M2 12h3l2-5 3 11 3-15 3 13 2-4h4', WIDTH = 'M3 8h18M6 5L3 8l3 3M21 16H3M18 13l3 3-3 3';

/** lteMhz: مجموع عرض ترددات 4G المدموجة (لو نعرفه) */
export function DeckSignal({ signal, lteMhz, onDetails }: { signal: Signal | null; lteMhz?: number; onDetails: () => void }) {
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 560) - 26 - 22;
  const pw = Math.min(104, inner * 0.27), sw = Math.min(110, inner * 0.27), gw = Math.min(160, inner - pw - sw - 14);
  return (
    <>
      {techRows(signal).map(r => {
        const nr = r.tech === 'NR', b = parseInt((r.band ?? '').replace(/\D/g, ''), 10) || undefined;
        const code = b ? (nr ? 'n' : 'B') + b : nr ? '5G' : '4G';
        const lv = rsrpLevel(r.rsrp), q = rsrqLevel(r.rsrq);
        const acc = nr ? D.violet : D.blue, bw = parseFloat((r.bw ?? '').replace(/[^\d.]/g, '')) || undefined;
        const f = arfcnMhz(r.tech, r.arfcn);
        // 4G و5G نفس الترتيب: «جودة الإشارة» = RSRQ، والمربع الكبير = SNR (النقاء) — ملاحظة عضو ٢٨ ديسمبر
        const big = { t: 'SNR (النقاء)', v: r.sinr };
        const top = { t: 'RSRQ', v: r.rsrq, l: q };
        const box = isDark
          ? (nr ? ['#143a20', '#3c9d4a'] : ['#3b2206', '#c97a1c']) : (nr ? ['#d5f3d2', '#bfe8bb'] : ['#ffe3ae', '#ffd68c']);
        const boxFg = isDark ? (nr ? '#8dee5c' : '#ffc14d') : (nr ? '#0a6b20' : '#b04a00');
        return (
          <DeckCard key={r.tech} line={nr ? D.lineV : D.line}>
            <Pressable onPress={onDetails} accessibilityRole="button" accessibilityLabel="تفاصيل الإشارة" style={s.sigRow}>
              <TechPanel tech={r.tech} code={code} mhz={b ? bandMhz(r.tech, b) || undefined : undefined} w={pw}
                on={lv === 'excellent' ? 4 : lv === 'good' ? 3 : lv === 'fair' ? 2 : 1} />
              <View style={{ width: gw, alignItems: 'center' }}>
                <Gauge w={gw} pos={rsrpPos(r.rsrp)} />
                <View style={[s.gTxt, { marginTop: -gw * 0.36 }]}>
                  <Text style={s.gLbl} maxFontSizeMultiplier={1.1}>قوة الإشارة</Text>
                  <Text style={[s.gNum, { color: lvCol(lv) }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
                    {'\u2066' + nf(r.rsrp)}<Text style={s.gUnit}>{' dBm\u2069'}</Text>
                  </Text>
                  <LinearGradient colors={lvBg(lv)} style={[s.gPill, isDark && { borderColor: lvCol(lv), borderWidth: 1 }]}>
                    {(lv === 'excellent' || lv === 'good') && <View><Icon name="check" size={13} color="#fff" stroke={3} /></View>}
                    <Text style={s.gPillTxt} numberOfLines={1}>{lv === 'unknown' ? 'بدون قراءة' : LEVEL_LABEL[lv]}</Text>
                  </LinearGradient>
                </View>
              </View>
              <View style={{ width: sw, gap: 6 }}>
                <View style={[s.qBox, nr && { backgroundColor: isDark ? '#1d1446' : '#efe8ff', borderColor: isDark ? '#5a3fb0' : '#e0d2fb' }]}>
                  <Text style={s.qLbl} numberOfLines={1} adjustsFontSizeToFit>جودة الإشارة</Text>
                  <QBars level={top.l} color={acc} />
                  <Text style={[s.qSmall, { color: D.sub }]} numberOfLines={1} adjustsFontSizeToFit>{ltr(`${top.t} ${nf(top.v, 1)}`)}</Text>
                </View>
                <View style={[s.qBox, { backgroundColor: box[0], borderColor: box[1] }]}>
                  <Text style={s.qLbl} numberOfLines={1} adjustsFontSizeToFit>{big.t}</Text>
                  <Text style={[s.qNum, { color: boxFg }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
                    {'\u2066' + ((big.v ?? 0) > 0 ? '+' : '') + nf(big.v, 1)}<Text style={s.qUnit}>{' dB\u2069'}</Text>
                  </Text>
                </View>
              </View>
            </Pressable>
            <View style={s.strip}>
              {nr
                ? <Cell icon={<TowerIcon color={acc} size={17} />} label="النطاق" value={ltr(`${code} (5G)`)} />
                : <Cell icon={<Icon name="layers" size={17} color={acc} stroke={2.2} />} label="عرض الحزمة" value={lteMhz || bw ? ltr(`${lteMhz || bw} MHz`) : '—'} />}
              <Div />
              <Cell icon={<Glyph d={PULSE} color={D.blue} />} label="التردد المركزي" value={f ? ltr(`${Math.round(f)} MHz`) : '—'} />
              <Div />
              <Cell icon={<Glyph d={WIDTH} color={acc} />} label="عرض النطاق" value={bw ? ltr(`${bw} MHz`) : '—'} />
            </View>
          </DeckCard>
        );
      })}
    </>
  );
}

/**
 * خليتك الحين + زر تغييرها — كانت في مربع «الخلية · الدمج · الترددات» وانشالت مع تصميم ٢٧ ديسمبر (رجعت ٣٠ ديسمبر).
 * canLock = الدرايفر يثبّت الخلية بأمان؛ غيره نفتح له الأبراج بدون ما نوعده بالتغيير.
 */
export function DeckCell({ pci, nrPci, rsrp, nrRsrp, site, locked, canLock, onPress }: {
  pci?: string; nrPci?: string; rsrp?: number; nrRsrp?: number; site?: string; locked?: boolean; canLock?: boolean; onPress: () => void;
}) {
  const w = useWindowDimensions().width, tight = w < (EN_MODE ? 425 : 385), one1 = !(pci && nrPci);
  /** الأعمدة = قوة الخلية الفعلية؛ على الجوال الضيّق (وخليتين) نشيلها عشان الرقم يبان */
  const one = (tech: 'LTE' | 'NR', v: string, p?: number) => {
    const nr = tech === 'NR', lv = rsrpLevel(p), on = lv === 'excellent' ? 4 : lv === 'good' ? 3 : lv === 'fair' ? 2 : lv === 'poor' ? 1 : 0;
    return (
      <View style={[s.clOne, { backgroundColor: isDark ? (nr ? '#2a1c5c' : '#14295c') : nr ? '#e2daf9' : '#d3e2fa' }]}>
        <View style={s.clTech}>
          <LinearGradient colors={TECH_G[tech]} style={s.fill} />
          {(!tight || one1) && <View style={s.clBars}><Bars4 color="#fff" size={11} on={on} /></View>}
          <Text style={s.clTechT} maxFontSizeMultiplier={1.05}>{nr ? '5G' : '4G'}</Text>
        </View>
        <Text style={[s.clNum, tight && { fontSize: 17 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.05}>{v}</Text>
      </View>
    );
  };
  const btn = canLock ? 'غيّر الخلية' : 'شوف الأبراج';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={btn} style={({ pressed }) => [s.clShadow, pressed && s.press]}>
      <LinearGradient colors={isDark ? ['#2fb4ff', '#8a4bff', '#4a86ff', '#8f5bff'] : ['#5cc8ff', '#b07bff', '#6ba4ff', '#9a78ff']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0.6 }} style={s.clEdge}>
        <LinearGradient colors={isDark ? ['#12305e', '#101840', '#0c1333'] : ['#d6f1ff', '#f3f1ff', '#ffffff']} start={{ x: 0, y: 0 }} end={{ x: 0.75, y: 0.5 }} style={[s.clRow, tight && { gap: 5, paddingHorizontal: 8 }]}>
          <LinearGradient colors={isDark ? ['#2f7bff', '#9a3bff'] : ['#1f78f0', '#a435f5']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={[s.clTile, tight && { width: 38, height: 44 }]}>
            <Mast size={tight ? 25 : 28} />
          </LinearGradient>
          <View style={s.clMid}>
            <View style={s.clTop}>
              <Text style={s.clLbl} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1}>{`${locked ? 'الخلية المثبّتة' : 'الخلية'}${site ? ' · البرج' : ''}`}</Text>
              {!!site && <View style={s.clSite}><Text style={s.clSiteT} numberOfLines={1} maxFontSizeMultiplier={1.05}>{site}</Text></View>}
            </View>
            <View style={s.clNums}>
              {!!pci && one('LTE', pci, rsrp)}
              {!!pci && !!nrPci && !tight && <View style={s.clBar} />}
              {!!nrPci && one('NR', nrPci, nrRsrp)}
              {!pci && !nrPci && <Text style={s.clNum}>—</Text>}
            </View>
          </View>
          <View style={s.clRing}>
            <LinearGradient colors={isDark ? ['#1f9bff', '#1d3fc4'] : ['#0a94ff', '#17279f']} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={[s.clBtn, tight && { paddingHorizontal: 8, gap: 3 }]}>
              <Text style={[s.clBtnT, tight && { fontSize: 12 }]} numberOfLines={1} maxFontSizeMultiplier={1.05}>{btn}</Text>
              {!(tight && EN_MODE) && <Mast size={tight ? 15 : 17} off={canLock} />}
            </LinearGradient>
          </View>
        </LinearGradient>
      </LinearGradient>
    </Pressable>
  );
}
/** البرج بموجاته — off: خط مايل عليه مثل زر التصميم */
function Mast({ size, off }: { size: number; off?: boolean }) {
  const p = { stroke: '#fff', strokeWidth: 2.3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28">
      <Path d="M14 9.5L8.5 25M14 9.5L19.5 25M10.8 18.5h6.4" {...p} />
      <Path d="M14 6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z" fill="#fff" />
      <Path d="M9.6 12.2a6 6 0 0 1 0-7.6M6 14.6a10.4 10.4 0 0 1 0-12.4" {...p} />
      {off ? <Path d="M4 25L24 4" {...p} /> : <Path d="M18.4 12.2a6 6 0 0 0 0-7.6M22 14.6a10.4 10.4 0 0 0 0-12.4" {...p} />}
    </Svg>
  );
}

// ═══ ٣) دمج الترددات ═══
const noop = () => {};
export function DeckCa({ r, hasCa }: { r: SavedRouter; hasCa: boolean }) {
  const { act, msg, activate, label } = useCaActivate(r, noop); // البطاقة تحت تسمع للنتيجة لحالها (onWoke)
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      <Pressable onPress={() => activate(hasCa)} disabled={!!act} accessibilityRole="button" accessibilityLabel="نشّط الدمج" style={({ pressed }) => [s.ca, pressed && s.press]}>
        <LinearGradient colors={isDark ? ['#9b35ff', '#5a1cc4'] : ['#b04dff', '#7a2ee8']} style={s.fill} />
        <View>{act ? <ActivityIndicator size="small" color="#fff" /> : <LinkIcon color="#fff" size={18} />}</View>
        <Text style={s.caTxt} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
      </Pressable>
      {!!msg && !act && <Text style={[s.caMsg, { color: msg.ok ? D.good : D.sub }]}>{msg.text}</Text>}
    </View>
  );
}

// ═══ ٤) الإنترنت والبنق ═══
/** مدة قصيرة تكفيها خانة صغيرة: «6 يوم 14 س» */
export function shortDur(secs: number): string {
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60);
  return d ? L(`${d} يوم ${h} س`, `${d}d ${h}h`) : h ? L(`${h} س ${m} د`, `${h}h ${m}m`) : L(`${m} دقيقة`, `${m} min`);
}
/** استجابة الإنترنت + بنق سيرفر اللعبة المختار: قياس خفيف كل دقيقة والصفحة قدام العضو بس */
export function useDeckPing(on: boolean) {
  const [v, setV] = useState<{ net?: number; game?: number; done?: boolean }>({});
  useFocusEffect(useCallback(() => {
    if (!on) return;
    let alive = true, busy = false;
    const go = async () => {
      if (busy || AppState.currentState === 'background') return;
      busy = true;
      try {
        const a = await measureUrl('https://connectivitycheck.gstatic.com/generate_204', 4, 2500).catch(() => null);
        if (!alive) return;
        const g = await measureLatency(4, 2500).catch(() => null);
        if (alive) setV({ done: true, net: a?.samples ? Math.round(a.median) : undefined, game: g?.samples ? Math.round(g.median) : undefined });
      } finally { busy = false; }
    };
    const t = setTimeout(go, 3000), i = setInterval(go, 60_000);
    return () => { alive = false; clearTimeout(t); clearInterval(i); };
  }, [on]));
  return v;
}
function Mini({ icon, label, value, ar, onPress }: { icon: ReactNode; label: string; value: string; ar?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.mini, pressed && s.press]}>
      <View style={s.miniTop}>
        <View>{icon}</View>
        <Text style={s.miniLbl} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{label}</Text>
      </View>
      <Text style={[s.miniVal, ar && { fontFamily: FONT.bold, writingDirection: EN_MODE ? 'ltr' : 'rtl' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
    </Pressable>
  );
}
export function DeckNet({ ping, tried, ok, lte, nr, level, up, down, used, since, onSpeed, onPlan }: {
  ping?: number; tried?: boolean; ok: boolean; lte: boolean; nr: boolean; level: Level; up?: string; down?: string; used?: string; since?: string; onSpeed: () => void; onPlan?: () => void;
}) {
  const col = ok ? D.good : D.red;
  return (
    <DeckCard line={D.lineV}>
      <View style={s.title}>
        <View><Icon name="globe" size={19} color={isDark ? '#f3c65a' : D.blue} stroke={2.1} /></View>
        <Text style={s.titleTxt}>اتصال الإنترنت</Text>
      </View>
      <View style={[s.strip, { minHeight: 50 }]}>
        <Cell icon={<Icon name="refresh" size={17} color={isDark ? '#c9d6ff' : D.blue} stroke={2.2} />} label="زمن الاستجابة" value={ping !== undefined ? ltr(`${ping} ms`) : tried ? '—' : '…'} vStyle={s.big} />
        <Div />
        <Cell icon={ok ? <Icon name="check" size={17} color={col} stroke={3} /> : undefined} label="الحالة" value={ok ? 'متصل' : 'بدون إنترنت'} vStyle={[s.big, { color: col, fontFamily: FONT.bold }]} />
        <Div />
        <View style={[s.cell, { gap: 5 }]}>
          <View><Bars4 color={isDark ? '#8ea6e8' : D.blue} size={17} on={level === 'excellent' ? 4 : level === 'good' ? 3 : level === 'fair' ? 2 : 1} /></View>
          {lte && <LinearGradient colors={TECH_G.LTE} style={s.tag}><Text style={s.tagTxt}>4G</Text></LinearGradient>}
          {nr && <LinearGradient colors={TECH_G.NR} style={s.tag}><Text style={s.tagTxt}>5G</Text></LinearGradient>}
        </View>
      </View>
      <View style={{ flexDirection: 'row-reverse', gap: 6 }}>
        <Mini icon={<Glyph size={13} d="M12 20V4M6 10l6-6 6 6" color={isDark ? '#4fd6a0' : D.blue} />} label="رفع الحين" value={up ? ltr(up) : '—'} onPress={onSpeed} />
        <Mini icon={<Glyph size={13} d="M12 4v16M6 14l6 6 6-6" color={isDark ? '#a78bff' : D.blue} />} label="تحميل الحين" value={down ? ltr(down) : '—'} onPress={onSpeed} />
        <Mini icon={<Glyph size={13} d="M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4" color={isDark ? '#4fd6a0' : D.blue} />} label="الاستهلاك" value={used ? ltr(used) : '—'} onPress={onPlan} />
        <Mini icon={<Icon name="clock" size={13} color={isDark ? '#4fd6a0' : D.blue} stroke={2.3} />} label="مدة الاتصال" value={since ?? '—'} ar />
      </View>
    </DeckCard>
  );
}
export const Chev = ({ color, left = true }: { color: string; left?: boolean }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24"><Path d={left !== EN_MODE ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} stroke={color} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
);
export function DeckGames({ ping, tried, onPress }: { ping?: number; tried?: boolean; onPress: () => void }) {
  const c = ping === undefined ? D.muted : ping <= 70 ? (isDark ? '#22d36b' : '#12a150') : ping <= 110 ? D.orange : D.red;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="وضع الألعاب" style={({ pressed }) => pressed && s.press}>
      <DeckCard line={D.lineV} style={s.games}>
        <Bars4 color={c} size={26} on={ping === undefined ? 0 : ping <= 70 ? 4 : ping <= 110 ? 3 : 2} />
        <View style={{ alignItems: 'center' }}>
          <Text style={s.cLbl}>البنق</Text>
          <Text style={[s.cVal, s.big]}>{ping !== undefined ? ltr(`${ping} ms`) : tried ? '—' : '…'}</Text>
        </View>
        <View style={s.gamesMid}>
          <Svg width={34} height={24} viewBox="0 0 34 24">
            <Path d="M9 2h16c4 0 6 4 7.5 11 1 5-.3 9-3.6 9-3 0-4.4-5-7.4-5h-9c-3 0-4.4 5-7.4 5C1.8 22 .5 18 1.5 13 3 6 5 2 9 2z" fill={isDark ? '#8d9df0' : '#1b6bf2'} />
            <Path d="M10.5 6v6M7.5 9h6M22 7.200v.1M25.5 10.500v.1" stroke="#fff" strokeWidth={2.3} strokeLinecap="round" />
          </Svg>
          <Text style={s.gamesTxt} numberOfLines={1} adjustsFontSizeToFit>وضع الألعاب</Text>
        </View>
        <Chev color={D.text} />
      </DeckCard>
    </Pressable>
  );
}
export function DeckGuide({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.guide, pressed && s.press]}>
      <LinearGradient colors={isDark ? ['#1a86ff', '#0a45c8'] : ['#1f8bff', '#0757dd']} style={s.fill} />
      <View><Chev color="#fff" left={false} /></View>
      <View style={s.guideMid}>
        <Text style={s.guideTxt} numberOfLines={1} adjustsFontSizeToFit>دليل تحسين الإشارة</Text>
        <TowerIcon color="#fff" size={24} />
      </View>
      <View style={{ width: 18 }} />
    </Pressable>
  );
}

// ═══ ٥) الأدوات ═══
export type ToolTone = 'blue' | 'pink' | 'violet' | 'sky' | 'green' | 'orange' | 'teal';
const TOOL: Record<ToolTone, { g: G2; fg: string; ic: G2; line: string }> = isDark
  ? {
      blue: { g: ['#1656d8', '#0b2f8c'], fg: '#fff', ic: ['#2f7bff', '#1650d0'], line: '#4a8bff' }, sky: { g: ['#1656d8', '#0b2f8c'], fg: '#fff', ic: ['#2f7bff', '#1650d0'], line: '#4a8bff' },
      pink: { g: ['#a81f6a', '#6d1145'], fg: '#fff', ic: ['#d23a8a', '#9c1c60'], line: '#e0569f' }, violet: { g: ['#6a2fd0', '#3d1788'], fg: '#fff', ic: ['#8f4bff', '#5a22b8'], line: '#9a63ff' },
      green: { g: ['#0f8038', '#084d20'], fg: '#fff', ic: ['#1aa64c', '#0c6b2e'], line: '#2fc463' }, orange: { g: ['#b85a10', '#743305'], fg: '#fff', ic: ['#f08a24', '#b85a10'], line: '#ff9d3c' },
      teal: { g: ['#0f8577', '#084f48'], fg: '#fff', ic: ['#17ab99', '#0b6b60'], line: '#2fcfba' },
    }
  : {
      blue: { g: ['#c9e3ff', '#a3ccfd'], fg: '#0a3a8c', ic: ['#3a9bff', '#0b62e8'], line: '#b5d6fd' }, sky: { g: ['#c9e3ff', '#a3ccfd'], fg: '#0a3a8c', ic: ['#4aa8ff', '#0b62e8'], line: '#8fc0fb' },
      pink: { g: ['#ffd9e8', '#ffc0d8'], fg: '#a3094f', ic: ['#ee5c93', '#c81e62'], line: '#ffc9dd' }, violet: { g: ['#ead6ff', '#d6b8fd'], fg: '#4b12a0', ic: ['#a765ff', '#6f2de0'], line: '#dcc4fd' },
      green: { g: ['#a9efb2', '#7fe08e'], fg: '#06561c', ic: ['#3cc65c', '#12963a'], line: '#97e7a3' }, orange: { g: ['#ffc36b', '#fba53a'], fg: '#5a2600', ic: ['#ffa63d', '#ec7a06'], line: '#ffb956' },
      teal: { g: ['#bff0e4', '#96e3d1'], fg: '#05594b', ic: ['#2fc3a8', '#0a8f79'], line: '#aeeadb' },
    };
export interface DeckTool { key: string; a: string; b: string; icon: IconName | 'mast' | 'pulse'; tone: ToolTone; /** لون العضو من «رتّب صفحتي» */ tint?: string; onPress: () => void }
function ToolBtn({ t, small }: { t: DeckTool; small?: boolean }) {
  const c = t.tint ? { g: [t.tint, t.tint] as G2, fg: '#ffffff', ic: ['#ffffff3d', '#ffffff1f'] as G2, line: '#ffffff40' } : TOOL[t.tone], z = small ? 30 : 27;
  return (
    <Pressable onPress={t.onPress} accessibilityRole="button" accessibilityLabel={`${t.a} ${t.b}`} style={({ pressed }) => [s.tool, small && s.toolS, { borderColor: c.line }, pressed && s.press]}>
      <LinearGradient colors={c.g} style={s.fill} />
      <View style={[s.toolIc, { width: z, height: z }]}>
        <LinearGradient colors={c.ic} style={[s.fill, { borderRadius: 99 }]} />
        <View>
          {t.icon === 'mast' ? <TowerIcon color="#fff" size={z * 0.58} /> : t.icon === 'pulse' ? <Glyph d={PULSE} color="#fff" size={z * 0.6} /> : <Icon name={t.icon} size={z * 0.55} color="#fff" stroke={2.3} />}
        </View>
      </View>
      <View style={small ? { alignSelf: 'stretch' } : { flex: 1, minWidth: 0 }}>
        <Text style={[s.toolA, { color: c.fg }, small && { fontSize: 10.5, lineHeight: 16, textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t.a}</Text>
        <Text style={[s.toolA, { color: c.fg }, small && s.toolB]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t.b}</Text>
      </View>
    </Pressable>
  );
}
export function DeckTools({ title, icon, items, small }: { title: string; icon: 'tools' | 'crown'; items: DeckTool[]; small?: boolean }) {
  const { width } = useWindowDimensions();
  // الصغيرة: الأيقونة فوق النص عشان الاسم ينقرى كامل على الجوال
  const cols = small ? 4 : width < 350 ? 2 : 3;
  if (!items.length) return null;
  const rows = toolRows(items, cols);
  return (
    <DeckCard line={D.lineV}>
      <View style={[s.title, { justifyContent: 'flex-start' }]}>
        <View>
          {icon === 'crown'
            ? <Svg width={20} height={18} viewBox="0 0 24 20"><Path d="M2 4l5.5 5L12 1.5 16.5 9 22 4l-2 14H4z" fill="#f7a81b" stroke="#f7a81b" strokeWidth={1.5} strokeLinejoin="round" /></Svg>
            : <Icon name="sliders" size={18} color={D.violet} stroke={2.4} />}
        </View>
        <Text style={s.titleTxt}>{title}</Text>
      </View>
      {rows.map((r, i) => (
        <View key={i} style={s.toolRow}>{r.map(t => <ToolBtn key={t.key} t={t} small={small} />)}</View>
      ))}
    </DeckCard>
  );
}

// ═══ ٦) الإعلان · التقييم ═══
const HOUSE = isDark ? require('../../assets/images/ad-house-dark.webp') : require('../../assets/images/ad-house-light.webp');
/** فيه معلن ← إعلانه وعدّاد زياراته. ما فيه ← «إعلانك هنا» */
export function DeckAd() {
  const [ad, setAd] = useState<StoreAdType | null | undefined>();
  useFocusEffect(useCallback(() => {
    let on = true;
    fetchActiveStore().then(x => { if (on) setAd(x); }).catch(() => { if (on) setAd(a => a ?? null); });
    return () => { on = false; };
  }, []));
  if (ad === undefined) return null;
  if (ad) return <StoreAdCard store={ad} />;
  return (
    <Pressable onPress={() => openWay(WAYS[0].url)} accessibilityRole="link" accessibilityLabel="أعلن في Bandly" style={({ pressed }) => [s.ad, pressed && s.press]}>
      <View style={s.adImg}>
        <Image source={HOUSE} resizeMode="stretch" style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <Text maxFontSizeMultiplier={1} style={s.adA} numberOfLines={1} adjustsFontSizeToFit>إعلانك <Text maxFontSizeMultiplier={1} style={{ color: '#ffe11a' }}>هنا</Text></Text>
        <Text maxFontSizeMultiplier={1} style={s.adB} numberOfLines={1} adjustsFontSizeToFit>يوصل لمستخدمي Bandly كل يوم</Text>
        <View style={s.adBtn}><Text maxFontSizeMultiplier={1} style={s.adBtnTxt} numberOfLines={1}>تواصل معنا الآن</Text></View>
      </View>
    </Pressable>
  );
}
export function DeckRate() {
  return (
    <Pressable onPress={() => { rateSeen(true).catch(() => {}); openWay(REVIEW_URL); }} accessibilityRole="button" style={({ pressed }) => pressed && s.press}>
      <DeckCard line={D.lineO} style={s.rate}>
        <LinearGradient colors={['#ffb52e', '#f08a0c']} style={s.rateIc}><Icon name="star" size={24} color="#fff" stroke={2.6} /></LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={[s.titleTxt, { textAlign: 'right' }]}>قسم التقييم</Text>
          <Text style={s.rateSub}>شاركنا رأيك حول أداء الراوتر وجودة الاتصال.</Text>
        </View>
        <Chev color={isDark ? '#ffb24d' : D.text} />
      </DeckCard>
    </Pressable>
  );
}

const s = sheet({
  clShadow: { borderRadius: 36, shadowColor: isDark ? '#6a5cff' : '#5b6bff', shadowOpacity: isDark ? 0.45 : 0.32, shadowRadius: 12, shadowOffset: { width: 0, height: isDark ? 0 : 6 }, elevation: isDark ? 0 : 5, backgroundColor: isDark ? '#0c1333' : '#f3f1ff' },
  clEdge: { borderRadius: 36, padding: 2 },
  clRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 34, paddingVertical: 10, paddingHorizontal: 9 },
  clTile: { width: 41, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: isDark ? '#ffffff33' : '#ffffff' },
  clMid: { flex: 1, minWidth: 0, gap: 6 },
  clTop: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5 },
  clLbl: { color: D.sub, fontSize: 12.5, fontWeight: '800', flexShrink: 1 },
  clSite: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1, backgroundColor: isDark ? '#26356e' : '#dfe4f8' },
  clSiteT: { color: D.text, fontSize: 12.5, fontWeight: '900' },
  clNums: { flexDirection: 'row-reverse', gap: 3, alignItems: 'center', justifyContent: 'center' },
  clOne: { flexDirection: 'row-reverse', gap: 3, alignItems: 'center', justifyContent: 'center', flexShrink: 1, borderRadius: 12, paddingHorizontal: 4, paddingVertical: 5 },
  clTech: { flexDirection: 'row-reverse', alignItems: 'center', borderRadius: 8, overflow: 'hidden' },
  clBars: { backgroundColor: '#00000038', paddingHorizontal: 3, alignSelf: 'stretch', justifyContent: 'center' },
  clTechT: { color: '#fff', fontSize: 11, fontWeight: '900', paddingHorizontal: 4, paddingVertical: 3 },
  clNum: { color: D.text, fontSize: 17, fontWeight: '900', flexShrink: 1 },
  clBar: { width: 1.5, height: 20, borderRadius: 1, backgroundColor: isDark ? '#3a4a86' : '#cdd2ee' },
  clRing: { borderRadius: 26, padding: 2, backgroundColor: isDark ? '#ffffff22' : '#ffffffcc' },
  clBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 24, paddingHorizontal: 9, minHeight: 50 },
  clBtnT: { color: '#fff', fontSize: 12.5, fontWeight: '900' },
  press: { opacity: 0.8 },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },

  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 8 },
  swoosh: { position: 'absolute', left: 44, top: 0, bottom: 0 },
  hBtn: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1.2, borderColor: isDark ? '#3a4f94' : '#bcd4f8', backgroundColor: isDark ? '#141f49' : '#f4f8ff' },
  hTxt: { flex: 1, minWidth: 0, gap: 2 },
  hName: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  hNameTxt: { color: D.text, fontSize: 18, lineHeight: 25, fontWeight: '800', flexShrink: 1 },
  hSub: { color: D.sub, fontSize: 12.5, lineHeight: 19, fontWeight: '500' },
  hArt: { width: 72, height: 58, alignItems: 'center', justifyContent: 'center' },
  hImg: { width: 66, height: 60, transform: [{ rotate: '-6deg' }] },

  sigRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', justifyContent: 'space-between' },
  pBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingRight: 4 },
  pTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  pPill: { borderRadius: 99, borderWidth: 1.2, borderColor: '#ffffffcc', paddingHorizontal: 9, backgroundColor: '#ffffff2e' },
  pPillTxt: { color: '#fff', fontSize: 13, lineHeight: 19, fontFamily: FONT.num },
  pBand: { color: '#fff', fontSize: 27, lineHeight: 34, fontFamily: FONT.num, textAlign: 'center' },
  pMhz: { color: '#fff', fontSize: 11.5, lineHeight: 16, fontFamily: FONT.numSemi },
  gTxt: { alignItems: 'center', alignSelf: 'stretch' },
  gLbl: { color: D.text, fontSize: 11, lineHeight: 16, fontWeight: '700' },
  gNum: { fontSize: 25, lineHeight: 31, fontFamily: FONT.num, textAlign: 'center' },
  gUnit: { fontSize: 11.5, fontFamily: FONT.numSemi },
  gPill: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 99, minWidth: 84, paddingHorizontal: 12, height: 23, marginTop: 1 },
  gPillTxt: { color: '#fff', fontSize: 12, lineHeight: 18, fontWeight: '700' },
  qBox: { height: 45, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: isDark ? '#10204f' : '#e4eeff', borderColor: isDark ? '#2f57a8' : '#cfe0fb' },
  qLbl: { color: D.text, fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'center' },
  qSmall: { fontSize: 9.5, lineHeight: 13, fontFamily: FONT.numSemi },
  qNum: { fontSize: 18, lineHeight: 23, fontFamily: FONT.num, textAlign: 'center' },
  qUnit: { fontSize: 11, fontFamily: FONT.numSemi },

  strip: { flexDirection: 'row-reverse', alignItems: 'center', borderRadius: 13, borderWidth: 1, borderColor: D.innerLine, backgroundColor: D.inner, minHeight: 44, paddingVertical: 4 },
  cell: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 4, minWidth: 0 },
  div: { width: 1, height: 24, backgroundColor: D.div },
  cLbl: { color: D.sub, fontSize: 10.5, lineHeight: 15, fontWeight: '500' },
  cVal: { color: D.text, fontSize: 13, lineHeight: 18, fontWeight: '700', fontFamily: FONT.num },
  big: { fontSize: 15, lineHeight: 21 },

  ca: { alignSelf: 'center', minWidth: 176, minHeight: 38, borderRadius: 99, overflow: 'hidden', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20, borderWidth: isDark ? 1 : 0, borderColor: '#c07bff' },
  caTxt: { color: '#fff', fontSize: 14, lineHeight: 21, fontWeight: '700' },
  caMsg: { fontSize: 11.5, lineHeight: 17, fontWeight: '600', textAlign: 'center' },

  title: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 4 },
  titleTxt: { color: D.text, fontSize: 15, lineHeight: 23, fontWeight: '800' },
  tag: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 },
  tagTxt: { color: '#fff', fontSize: 12, lineHeight: 18, fontFamily: FONT.num },
  mini: { flex: 1, minWidth: 0, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: D.innerLine, backgroundColor: isDark ? D.inner : '#f7faff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  miniTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3, maxWidth: '100%' },
  miniLbl: { color: D.sub, fontSize: 9.5, lineHeight: 15, fontWeight: '500', flexShrink: 1 },
  miniVal: { color: D.text, fontSize: 12.5, lineHeight: 18, fontWeight: '700', fontFamily: FONT.num, textAlign: 'center' },
  games: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8 },
  gamesMid: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10 },
  gamesTxt: { color: D.text, fontSize: 16, lineHeight: 24, fontWeight: '800' },
  guide: { minHeight: 48, borderRadius: 99, overflow: 'hidden', flexDirection: 'row-reverse', alignItems: 'center', paddingHorizontal: 16, borderWidth: 1, borderColor: isDark ? '#58a6ff' : '#5fadff' },
  guideMid: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 12 },
  guideTxt: { color: '#fff', fontSize: 16, lineHeight: 24, fontWeight: '800' },

  toolRow: { flexDirection: 'row-reverse', gap: 7 },
  tool: { flex: 1, minWidth: 0, minHeight: 54, borderRadius: 14, borderWidth: 1, overflow: 'hidden', flexDirection: 'row-reverse', alignItems: 'center', gap: 4, paddingHorizontal: 5 },
  toolS: { minHeight: 76, flexDirection: 'column', justifyContent: 'center', gap: 3, paddingHorizontal: 3, paddingVertical: 6 },
  toolIc: { borderRadius: 99, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#ffffff66' },
  toolA: { fontSize: 11, lineHeight: 17, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  toolB: { fontSize: 9.5, lineHeight: 14, fontWeight: '600', textAlign: 'center' },

  ad: { borderRadius: 20, overflow: 'hidden', borderWidth: isDark ? 1 : 0, borderColor: '#5a3fb0' },
  adImg: { width: '100%', aspectRatio: 5.1, minHeight: 84, alignItems: 'center', justifyContent: 'center', paddingHorizontal: '25%' },
  adA: { color: '#fff', fontSize: 23, lineHeight: 33, fontWeight: '800', textAlign: 'center' },
  adB: { color: '#fff', fontSize: 11, lineHeight: 16, fontWeight: '700', textAlign: 'center' },
  adBtn: { backgroundColor: '#ffcf1a', borderRadius: 99, paddingHorizontal: 18, paddingVertical: 1, marginTop: 3 },
  adBtnTxt: { color: '#1a1240', fontSize: 11.5, lineHeight: 18, fontWeight: '800' },

  rate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  rateIc: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rateSub: { color: D.sub, fontSize: 12, lineHeight: 18, textAlign: 'right' },
});
