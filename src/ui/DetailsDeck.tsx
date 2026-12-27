/**
 * «التفاصيل التقنية» — تصميم حسن ٢٧ ديسمبر ٢٠٢٦ (صورتين: ليلي ونهاري).
 * الترويسة كحلية في الوضعين · بطاقة الراوتر والعدّاد · مربعات القياس · الخانات · الحركة. رسمة الراوتر بدون شعار شركة.
 */
import { ReactNode, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgGrad, Path, Polygon, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { LEVEL_LABEL, Level } from '../utils/signal';
import { ART } from './HomeDeck';
import { routerArtKind } from './RouterArt';
import { TowerIcon } from './ReadingsHero';
import { Bars4, D, DeckCard, G2, ltr } from './deck';
import { Icon, IconName } from './Icon';
import { isDark } from './theme';
import { FONT } from './fonts';

const TOWER = isDark ? require('../../assets/images/details-tower-dark.webp') : require('../../assets/images/details-tower-light.webp');
const LV: Record<Level, string> = isDark
  ? { excellent: '#22e06a', good: '#22e06a', fair: '#ffa01f', poor: '#ff3b45', unknown: '#8493bb' }
  : { excellent: '#0e9a45', good: '#0e9a45', fair: '#e07800', poor: '#e01e3c', unknown: '#66719b' };
const BLUE = isDark ? '#35a6ff' : '#1a5ef0', VIO = isDark ? '#b06bff' : '#6a3be0';
const PULSE = 'M2 12h3l2-5 3 11 3-15 3 13 2-4h4';
const Glyph = ({ d, color, size = 18, w = 2.3 }: { d: string; color: string; size?: number; w?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={d} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
);
const Down = ({ open, color }: { open?: boolean; color: string }) => <Glyph d={open ? 'M5 15l7-7 7 7' : 'M5 9l7 7 7-7'} color={color} size={16} w={3} />;

// ═══ ١) الترويسة ═══
export function DetailsHead({ top, onBack, onCarriers, onReport }: { top: number; onBack: () => void; onCarriers: () => void; onReport: () => void }) {
  const { width } = useWindowDimensions();
  const tw = Math.min(170, width * 0.38), th = tw * (isDark ? 298 / 539 : 205 / 443);
  return (
    <LinearGradient colors={isDark ? ['#030a26', '#081440', '#050c28'] : ['#122a80', '#4a6fd8', '#c3d2fa']} locations={[0, 0.55, 1]} style={{ paddingTop: top + 8, paddingBottom: 12, gap: 14, paddingHorizontal: 14 }}>
      <Image source={TOWER} resizeMode="stretch" style={[{ position: 'absolute', top: top - 6, width: tw, height: th }, EN_MODE ? { left: -14, transform: [{ scaleX: -1 }] } : { right: -14 }]} />
      <RNView style={{ minHeight: 62, justifyContent: 'center' }}>
        <View style={{ alignItems: 'center', paddingLeft: 52, paddingRight: 84 }}>
          <Text style={s.hTitle} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">التفاصيل التقنية</Text>
          <Text style={s.hSub} numberOfLines={2}>معلومات تفصيلية عن الراوتر والشبكة</Text>
        </View>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="رجوع" hitSlop={8} style={({ pressed }) => [s.back, pressed && s.press]}>
          <Glyph d={EN_MODE ? 'M9 4l8 8-8 8' : 'M15 4l-8 8 8 8'} color="#fff" size={20} w={3.2} />
        </Pressable>
      </RNView>
      <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
        <HeadLink icon="layers" title="النطاقات النشطة" sub="الدمج الحين" onPress={onCarriers} />
        <HeadLink icon="share" title="مشاركة التقرير" sub="صورة لقراءاتك" onPress={onReport} />
      </View>
    </LinearGradient>
  );
}
function HeadLink({ icon, title, sub, onPress }: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.link, pressed && s.press]}>
      <LinearGradient colors={isDark ? ['#0e2766', '#0a1740'] : ['#ffffff', '#f0f3ff']} style={[s.fill, { borderRadius: 16 }]} />
      <View style={s.linkIc}><Icon name={icon} size={22} color={isDark ? '#35c0ff' : icon === 'share' ? '#4a45e8' : '#1a7bf0'} stroke={2.1} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.linkT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
        <Text style={s.linkS} numberOfLines={1}>{sub}</Text>
      </View>
    </Pressable>
  );
}

// ═══ ٢) بطاقة الراوتر — كحلية في الوضعين ═══
function Arc({ w, v }: { w: number; v: number }) {
  const sw = w * 0.085, r = w / 2 - sw / 2 - 3, c = w / 2, A0 = 200, A1 = -20;
  const pt = (deg: number) => { const a = (deg * Math.PI) / 180; return [c + r * Math.cos(a), c - r * Math.sin(a)]; };
  const arc = (a: number, b: number) => `M ${pt(a).join(' ')} A ${r} ${r} 0 ${a - b > 180 ? 1 : 0} 1 ${pt(b).join(' ')}`;
  const at = A0 - (A0 - A1) * Math.max(0, Math.min(1, v)), [x, y] = pt(at);
  return (
    <Svg width={w} height={w * 0.74}>
      <Defs>
        <SvgGrad id="dtA" x1="0" y1="1" x2="1" y2="0"><Stop offset="0" stopColor="#b14bff" /><Stop offset="1" stopColor="#f0b4ff" /></SvgGrad>
      </Defs>
      <Path d={arc(A0, A1)} stroke="#1c66d8" strokeWidth={sw} strokeLinecap="round" fill="none" />
      {v > 0.01 && <Path d={arc(A0, at)} stroke="url(#dtA)" strokeWidth={sw} strokeLinecap="round" fill="none" />}
      <Circle cx={x} cy={y} r={sw * 0.62} fill="#1b3fb0" stroke="#fff" strokeWidth={sw * 0.38} />
    </Svg>
  );
}
export function DetailsHero({ name, host, driverId, score, level, rsrp, sinr, bands, busy, onRefresh }: {
  name: string; host: string; driverId: string; score: number; level: Level; rsrp?: number; sinr?: number; bands: string[]; busy: boolean; onRefresh: () => void;
}) {
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 560) - 28, aw = Math.min(118, inner * 0.33), rw = Math.min(92, inner * 0.245), art = ART[routerArtKind(driverId)];
  const stat = (icon: ReactNode, l: string, v: string) => (
    <View style={s.stat}>
      {width >= 370 && <View>{icon}</View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.statL} numberOfLines={1} adjustsFontSizeToFit>{l}</Text>
        <Text style={s.statV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1}>{v}</Text>
      </View>
    </View>
  );
  return (
    <LinearGradient colors={isDark ? ['#0a1c5c', '#050d30'] : ['#152c8c', '#0f1a5c']} style={s.hero}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={[StyleSheet.absoluteFill, EN_MODE && { transform: [{ scaleX: -1 }] }]}>
        <Defs>
          <SvgGrad id="dtP" x1="0" y1="0" x2="1" y2="0.6"><Stop offset="0" stopColor="#6a28d8" stopOpacity={isDark ? 0.75 : 0.95} /><Stop offset="1" stopColor="#2a4fe0" stopOpacity={0.35} /></SvgGrad>
        </Defs>
        <Polygon points="0,0 48,0 12,100 0,100" fill="url(#dtP)" />
        {[0, 1, 2, 3, 4].map(i => (
          <Path key={i} d={`M0 ${86 + i * 2.6} C10 ${76 + i * 3} 20 ${84 + i * 3} 32 ${97 + i} M100 ${86 + i * 2.6} C90 ${76 + i * 3} 80 ${84 + i * 3} 68 ${97 + i}`}
            stroke={i % 2 ? '#7f6bff' : '#4f8dff'} strokeOpacity={0.55} strokeWidth={0.35} fill="none" />
        ))}
      </Svg>
      <View style={s.heroTop}>
        <View style={s.live} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.kick}>كل الأرقام التقنية</Text>
          <Text style={s.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{name}</Text>
          <Text style={s.host} numberOfLines={1}>{/^[\d.:]+$/.test(host) ? ltr(host) : host}</Text>
        </View>
        <Pressable onPress={onRefresh} disabled={busy} accessibilityRole="button" accessibilityLabel="تحديث" hitSlop={8} style={({ pressed }) => [s.refresh, pressed && s.press]}>
          {busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="refresh" size={20} color="#fff" stroke={2.4} />}
        </Pressable>
      </View>
      <View style={s.heroMid}>
        <View style={{ width: aw, alignItems: 'center' }}>
          <Arc w={aw} v={score} />
          <View style={[s.arcTxt, { top: aw * 0.27 }]}>
            <Text style={s.score} maxFontSizeMultiplier={1.1}>{Math.round(score * 100)}</Text>
            <Text style={s.word} maxFontSizeMultiplier={1.1}>{LEVEL_LABEL[level]}</Text>
          </View>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          {stat(<Bars4 color="#c58bff" size={20} />, 'قوة الإشارة', rsrp !== undefined ? ltr(`${rsrp} dBm`) : '—')}
          <View style={{ height: 1, backgroundColor: '#6f7de0', opacity: 0.6 }} />
          {stat(<Glyph d={PULSE} color="#c58bff" size={20} />, 'جودة الإشارة', sinr !== undefined ? ltr(`${sinr} dB`) : '—')}
        </View>
        <View style={{ width: rw, alignItems: 'center' }}>
          <Svg width={rw * 1.12} height={24} viewBox="0 0 100 24" preserveAspectRatio="none" style={{ position: 'absolute', bottom: -8 }}>
            <Ellipse cx={50} cy={12} rx={49} ry={11} fill="#8a4bff" opacity={0.35} />
            <Ellipse cx={50} cy={12} rx={46} ry={9} fill="#2a1a80" stroke="#7fb4ff" strokeWidth={1.4} />
          </Svg>
          <Image source={art.src} style={{ width: rw * 0.84, height: rw * 0.84 * art.r }} resizeMode="contain" />
        </View>
      </View>
      {bands.length > 0 && (
        <View style={s.heroBands}>
          {bands.map(b => (
            <View key={b} style={s.bandPill}>
              <TowerIcon color="#e2b8ff" size={18} />
              <Text style={s.bandTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{ltr(b)}</Text>
            </View>
          ))}
        </View>
      )}
    </LinearGradient>
  );
}

// ═══ ٣) القياسات ═══
export function DetailsCard({ title, tag, tone, icon, children }: { title: string; tag?: string; tone: 'blue' | 'violet'; icon?: ReactNode; children: ReactNode }) {
  const c = tone === 'violet' ? VIO : BLUE;
  return (
    <DeckCard line={tone === 'violet' ? D.lineV : D.line} style={{ gap: 9 }}>
      <View style={s.cHead}>
        <View>{icon ?? <Bars4 color={c} size={21} />}</View>
        <Text style={s.cTitle} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        {!!tag && <View style={[s.cTag, { backgroundColor: c + (isDark ? '38' : '22'), borderColor: c + '66' }]}><Text style={[s.cTagTxt, { color: isDark ? '#dff0ff' : c }]}>{tag}</Text></View>}
      </View>
      {children}
    </DeckCard>
  );
}
export interface MeterRow { k: 'RSRP' | 'SINR' | 'RSRQ' | 'RSSI'; v?: number; unit: string; level: Level; ratio: number }
const METER: Record<MeterRow['k'], { g: G2; line: string; ic: string }> = isDark
  ? { RSRP: { g: ['#0c2f63', '#0a1e45'], line: '#1f5fae', ic: '#35a6ff' }, SINR: { g: ['#2a1a5c', '#1a1040'], line: '#5a3bb0', ic: '#b06bff' }, RSRQ: { g: ['#33231f', '#1f1626'], line: '#8a5a2a', ic: '#ff8a5a' }, RSSI: { g: ['#0d3a4a', '#0a2036'], line: '#1f7a86', ic: '#4fd0ff' } }
  : { RSRP: { g: ['#f3f8ff', '#e3eeff'], line: '#c0d6f8', ic: '#1a6bf0' }, SINR: { g: ['#fbf7ff', '#eee6ff'], line: '#d6c6f8', ic: '#7a35ea' }, RSRQ: { g: ['#fafaff', '#eceefe'], line: '#cdd0f5', ic: '#4a3be0' }, RSSI: { g: ['#f1faff', '#dff1fc'], line: '#b8dcf2', ic: '#1a7bf0' } };
export function Meters({ rows }: { rows: MeterRow[] }) {
  return (
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
      {rows.map(m => {
        const t = METER[m.k], c = LV[m.level];
        return (
          <LinearGradient key={m.k} colors={t.g} style={[s.meter, { borderColor: t.line }]}>
            {/* الاسم يسار والتقييم يمين مثل التصميم */}
            <View style={s.mTop}>
              <Text style={[s.mLv, { color: c }]} numberOfLines={1}>{m.v === undefined ? '' : LEVEL_LABEL[m.level]}</Text>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                <Text style={s.mK}>{m.k}</Text>
                <View>{m.k === 'RSRQ' ? <Icon name="layers" size={16} color={t.ic} stroke={2.3} /> : m.k === 'RSSI' ? <Glyph d={PULSE} color={t.ic} size={17} /> : <Bars4 color={t.ic} size={16} />}</View>
              </View>
            </View>
            <Text style={s.mV} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>{'\u2066' + (m.v ?? '—')}{m.v !== undefined && <Text style={s.mU}>{' ' + m.unit}</Text>}{'\u2069'}</Text>
            <RNView style={[s.track, { flexDirection: 'row' }]}><RNView style={{ width: `${Math.round(Math.max(m.v === undefined ? 0 : 0.04, Math.min(1, m.ratio)) * 100)}%`, backgroundColor: c, borderRadius: 9 }} /></RNView>
          </LinearGradient>
        );
      })}
    </View>
  );
}
export interface Fact { label: string; value?: string; icon?: 'mast' | 'pin' | 'grid' }
/** ٣ خانات بارزة + سطر الباند + الباقي خلف «عرض التفاصيل المتقدمة» */
export function Facts({ top, band, more, tone }: { top: Fact[]; band?: string; more: Fact[]; tone: 'blue' | 'violet' }) {
  const [open, setOpen] = useState(false);
  const has = (r: Fact) => r.value !== undefined && r.value !== '';
  const t = top.filter(has), m = more.filter(has), miss = more.length - m.length, c = tone === 'violet' ? VIO : BLUE;
  return (
    <>
      {t.length > 0 && (
        <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
          {t.map(r => (
            <View key={r.label} style={s.fact}>
              <View style={s.factTop}>
                <View>{r.icon === 'mast' ? <TowerIcon color={VIO} size={16} /> : <Icon name={r.icon ?? 'grid'} size={15} color={VIO} stroke={2.3} />}</View>
                <Text style={s.factL} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{r.label}</Text>
              </View>
              <Text style={s.factV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} selectable>{r.value}</Text>
            </View>
          ))}
        </View>
      )}
      {!!band && (
        <View style={[s.bar, { backgroundColor: c + (isDark ? '26' : '1f'), borderColor: c + (isDark ? '88' : '22') }]}>
          <TowerIcon color={c} size={21} />
          <Text style={s.barL}>الباند</Text>
          <Text style={[s.barV, { color: isDark ? '#4fb4ff' : c }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{ltr(band)}</Text>
        </View>
      )}
      {m.length > 0 && (
        <Pressable onPress={() => setOpen(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={({ pressed }) => [s.bar, s.adv, pressed && s.press]}>
          <Icon name="layers" size={19} color={isDark ? '#c9a6ff' : '#2a3fd0'} stroke={2.2} />
          <Text style={s.advT}>{open ? 'إخفاء التفاصيل المتقدمة' : `عرض التفاصيل المتقدمة (${m.length})`}</Text>
          <View style={s.advGo}><Down open={open} color={isDark ? '#c9a6ff' : '#2a3fd0'} /></View>
        </Pressable>
      )}
      {open && (
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 }}>
          {m.map(r => (
            <View key={r.label} style={[s.fact, { flexBasis: '46%' }]}>
              <Text style={s.factL} numberOfLines={1} adjustsFontSizeToFit>{r.label}</Text>
              <Text style={s.factV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} selectable>{r.value}</Text>
            </View>
          ))}
        </View>
      )}
      {open && miss > 0 && <Text style={s.miss}>{miss === 1 ? 'خانة واحدة' : `${miss} خانات`} ما يوفرها هذا الراوتر</Text>}
    </>
  );
}

// ═══ ٤) الحركة ═══
function Flow({ label, value, up }: { label: string; value: string; up?: boolean }) {
  const [num, unit] = value.split(' '), c = up ? (isDark ? '#1f6bff' : '#1557f0') : (isDark ? '#12b84e' : '#0aa045');
  const g: G2 = isDark ? (up ? ['#0c2a66', '#0a1c48'] : ['#0b3d24', '#08281c']) : (up ? ['#d9e6ff', '#c3d8fd'] : ['#dcf8e4', '#c2f0d0']);
  return (
    <LinearGradient colors={g} style={[s.flow, { borderColor: c + (isDark ? '99' : '33') }]}>
      <Svg width="100%" height={26} viewBox="0 0 100 26" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <Path d="M0 16 C12 14 16 3 28 6 S46 20 58 12 78 4 86 12 S96 18 100 17 V26 H0Z" fill={c} opacity={isDark ? 0.45 : 0.32} />
      </Svg>
      <View style={[s.flowIc, { backgroundColor: c }]}><Glyph d={up ? 'M12 20V4M5 11l7-7 7 7' : 'M12 4v16M5 13l7 7 7-7'} color="#fff" size={18} w={2.8} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.flowL}>{label}</Text>
        <Text style={[s.flowV, { color: isDark ? '#fff' : c }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.15}>{'\u2066' + num}<Text style={s.mU}>{' ' + (unit ?? '')}</Text>{'\u2069'}</Text>
      </View>
    </LinearGradient>
  );
}
export function DetailsTraffic({ down, up }: { down: string; up: string }) {
  return (
    <DeckCard line={D.lineV} style={{ gap: 9 }}>
      <View style={s.cHead}>
        <View><Icon name="clock" size={24} color={BLUE} stroke={2.2} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.cTitle}>الحركة الحالية</Text>
          <Text style={s.cSub}>السرعة اللحظية على الراوتر</Text>
        </View>
        <Icon name="speed" size={30} color={VIO} stroke={2.1} />
      </View>
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        <Flow label="تنزيل" value={down} />
        <Flow label="رفع" value={up} up />
      </View>
    </DeckCard>
  );
}

const s = sheet({
  press: { opacity: 0.8 },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  hTitle: { color: '#fff', fontSize: 21, lineHeight: 31, fontWeight: '800', textAlign: 'center' },
  hSub: { color: '#d3dcff', fontSize: 12, lineHeight: 18, fontWeight: '500', textAlign: 'center' },
  back: { position: 'absolute', left: 0, top: 8, width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#0f1a48cc' : '#1b3796cc', borderWidth: 1.2, borderColor: isDark ? '#4a3f9c' : '#5f7fe0' },
  link: { flex: 1, minWidth: 0, minHeight: 58, borderRadius: 16, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: 9, borderWidth: 1.2, borderColor: isDark ? '#2a6fd8' : '#ffffff', backgroundColor: isDark ? '#0a1740' : '#fff', shadowColor: '#1b3fa0', shadowOpacity: 0.16, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: isDark ? 0 : 3 },
  linkIc: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#0c1f52' : '#e2edff' },
  linkT: { color: D.text, fontSize: 13.5, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  linkS: { color: D.sub, fontSize: 11, lineHeight: 16, textAlign: 'right' },

  hero: { borderRadius: 22, overflow: 'hidden', padding: 13, gap: 8, borderWidth: 1.3, borderColor: isDark ? '#4a5fe0' : '#5a6ee8' },
  heroTop: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 9 },
  live: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#1fe07a', marginTop: 25 },
  kick: { color: '#d3dcff', fontSize: 11.5, lineHeight: 17, fontWeight: '600', textAlign: 'right' },
  name: { color: '#fff', fontSize: 20, lineHeight: 27, fontWeight: '800', textAlign: 'right' },
  host: { color: '#c3cdf5', fontSize: 11.5, lineHeight: 16, fontFamily: FONT.numSemi, textAlign: 'right' },
  refresh: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#5a2ab8', borderWidth: 1.2, borderColor: '#a060ff' },
  heroMid: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  arcTxt: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  score: { color: '#fff', fontSize: 31, lineHeight: 36, fontFamily: FONT.num },
  word: { color: '#fff', fontSize: 12.5, lineHeight: 18, fontWeight: '700' },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statL: { color: '#d3dcff', fontSize: 11, lineHeight: 16, textAlign: 'right' },
  statV: { color: '#fff', fontSize: 15.5, lineHeight: 21, fontFamily: FONT.num, textAlign: 'right' },
  heroBands: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 7, marginTop: 6 },
  bandPill: { maxWidth: '100%', flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 99, paddingHorizontal: 14, minHeight: 32, backgroundColor: '#4a24a8', borderWidth: 1.2, borderColor: '#9a5fff' },
  bandTxt: { color: '#fff', fontSize: 13, lineHeight: 19, fontFamily: FONT.numSemi, flexShrink: 1 },

  cHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: 3 },
  cTitle: { flex: 1, color: D.text, fontSize: 15.5, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  cSub: { color: D.sub, fontSize: 11, lineHeight: 16, textAlign: 'right' },
  cTag: { borderRadius: 99, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 2 },
  cTagTxt: { fontSize: 12.5, lineHeight: 18, fontFamily: FONT.num },
  meter: { flexGrow: 1, flexBasis: '46%', borderRadius: 14, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, gap: 3 },
  mTop: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  mK: { color: D.text, fontSize: 13, lineHeight: 18, fontFamily: FONT.num },
  mLv: { fontSize: 12, lineHeight: 18, fontWeight: '800' },
  mV: { color: D.text, fontSize: 21, lineHeight: 27, fontFamily: FONT.num, textAlign: 'center' },
  mU: { color: D.sub, fontSize: 12, fontFamily: FONT.numSemi },
  track: { height: 6, borderRadius: 9, overflow: 'hidden', backgroundColor: isDark ? '#3b4a86' : '#c3cbea' },

  fact: { flex: 1, flexGrow: 1, minWidth: 0, minHeight: 52, borderRadius: 13, borderWidth: 1, borderColor: isDark ? '#45459a' : '#ccd4f2', backgroundColor: isDark ? '#111a45' : '#f5f7ff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, paddingVertical: 5 },
  factTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, maxWidth: '100%' },
  factL: { color: D.sub, fontSize: 11, lineHeight: 16, fontWeight: '600', flexShrink: 1 },
  factV: { color: D.text, fontSize: 14, lineHeight: 20, fontFamily: FONT.num, textAlign: 'center' },
  bar: { minHeight: 42, borderRadius: 13, borderWidth: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  barL: { color: D.text, fontSize: 13.5, lineHeight: 20, fontWeight: '800' },
  barV: { flex: 1, fontSize: 14, lineHeight: 20, fontFamily: FONT.num, textAlign: 'center' },
  adv: { justifyContent: 'center', backgroundColor: isDark ? '#1a1650' : '#dfe6fc', borderColor: isDark ? '#6a49c8' : '#dfe6fc' },
  advT: { color: isDark ? '#e3d9ff' : '#2a3fd0', fontSize: 13, lineHeight: 19, fontWeight: '800' },
  advGo: { position: 'absolute', left: 13 },
  miss: { color: D.muted, fontSize: 11, lineHeight: 16, textAlign: 'center' },

  flow: { flex: 1, minWidth: 0, minHeight: 84, borderRadius: 15, borderWidth: 1, overflow: 'hidden', flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8, padding: 10 },
  flowIc: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  flowL: { color: D.text, fontSize: 12.5, lineHeight: 18, fontWeight: '700', textAlign: 'right' },
  flowV: { fontSize: 22, lineHeight: 28, fontFamily: FONT.num, textAlign: 'right' },
});
