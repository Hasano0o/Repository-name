/**
 * «استهلاك كل جهاز» — اليوم · الأسبوع · الشهر · الكل، للراوترات اللي عدّادها بالبايت مؤكد (rep.exact: هواوي واي فاي).
 * الحساب من فرق عدّاد الراوتر بين القراءات (src/utils/devUsage.ts) ← يبدأ من أول قراءة، ما نقدر نرجع لورا.
 */
import { useState } from 'react';
import { Share } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { GlassCard } from './GlassCard';
import { C } from './theme';
import { FONT } from './fonts';
import { sheet, tr, LOCALE } from '../i18n';
import { fmtBytes } from '../utils/format';
import { DevUsageLog, UsagePeriod, devReport } from '../utils/devUsage';
import type { DeviceUsageReport } from '../drivers/types';
import { useDevNicks } from '../store/devNames';
import { shownName } from '../utils/devNames';

type Tab = UsagePeriod | 'all';
const TABS: { k: Tab; t: string }[] = [{ k: 'day', t: 'اليوم' }, { k: 'week', t: '٧ أيام' }, { k: 'month', t: '٣٠ يوم' }, { k: 'all', t: 'الكل' }];

export function DevUsageReportCard({ rep, log, routerName }: { rep: DeviceUsageReport; log: DevUsageLog; routerName: string }) {
  const nicks = useDevNicks();
  const [tab, setTab] = useState<Tab>('day');
  const [more, setMore] = useState(false);
  const r = tab === 'all' ? null : devReport(log, tab, Date.now());
  const rows = r ? r.rows : rep.list.filter(x => x.total > 0).map(x => ({ mac: x.mac, name: x.name, bytes: x.total }));
  const sum = rows.reduce((a, x) => a + x.bytes, 0);
  const shown = more ? rows : rows.slice(0, 6);
  const since = log.since ? new Date(log.since).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' }) : '';

  const share = () => {
    const head = `${tr('استهلاك كل جهاز')} — ${routerName} (${tr(TABS.find(x => x.k === tab)!.t)})`;
    const lines = rows.slice(0, 20).map((x, i) => `${i + 1}. ${shownName(nicks, x, tr('جهاز'))}: ${fmtBytes(x.bytes)}`);
    Share.share({ message: [head, ...lines, `${tr('المجموع')}: ${fmtBytes(sum)}`, 'Bandly'].join('\n') }).catch(() => {});
  };

  return (
    <GlassCard title="استهلاك كل جهاز" icon="📈" tint={C.violetSoft} collapsible={false}>
      <View style={s.tabs}>
        {TABS.map(t => (
          <Pressable key={t.k} onPress={() => setTab(t.k)} style={[s.tab, tab === t.k && s.tabOn]} accessibilityRole="button">
            <Text style={[s.tabTxt, tab === t.k && { color: C.onAccent }]} numberOfLines={1} adjustsFontSizeToFit>{t.t}</Text>
          </Pressable>
        ))}
      </View>
      {rows.length > 0 && <Text style={s.sum}>{r?.est ? '≈ ' : ''}{fmtBytes(sum)}</Text>}
      {rows.length === 0 && (
        <Text style={s.hint}>{tab === 'all' ? 'الراوتر ما حسب استهلاك لأي جهاز للحين.' : 'بدأنا نحسب من الحين — افتح التطبيق بعد شوي وتطلع الأرقام. «الكل» يعرض عدّاد الراوتر من قبل.'}</Text>
      )}
      {shown.map((x, i) => {
        const pct = sum > 0 ? Math.round((x.bytes / sum) * 100) : 0;
        return (
          <View key={x.mac} style={s.row}>
            <View style={s.head}>
              <Text style={s.rank}>{i + 1}</Text>
              <Text style={s.name} numberOfLines={1}>{shownName(nicks, x, 'جهاز')}</Text>
              <Text style={s.val}>{fmtBytes(x.bytes)}</Text>
            </View>
            <View style={s.track}><View style={[s.fill, { width: `${Math.max(2, pct)}%` }]} /></View>
          </View>
        );
      })}
      {rows.length > 6 && (
        <Pressable onPress={() => setMore(v => !v)} style={s.link}><Text style={s.linkTxt}>{more ? 'أقل' : `كل الأجهزة (${rows.length})`}</Text></Pressable>
      )}
      {rows.length > 0 && <Pressable onPress={share} style={s.btn}><Text style={s.btnTxt}>شارك التقرير</Text></Pressable>}
      {tab === 'all'
        ? <Text style={s.hint}>عدّاد الراوتر نفسه، وممكن يبدأ من جديد بعد إعادة التشغيل.</Text>
        : (
          <>
            {!!r?.short && !!since && <Text style={s.hint}>الحساب بدأ من {since}.</Text>}
            <Text style={s.hint}>افتح التطبيق مرة باليوم على واي فاي الراوتر، أو شغّل «المراقبة بالخلفية»، عشان الأرقام تكون دقيقة.</Text>
          </>
        )}
    </GlassCard>
  );
}

const s = sheet({
  tabs: { flexDirection: 'row-reverse', gap: 6, marginBottom: 10 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4, borderRadius: 11, backgroundColor: C.rowBg },
  tabOn: { backgroundColor: C.blue },
  tabTxt: { color: C.text, fontSize: 12.5, fontWeight: '800' },
  sum: { color: C.text, fontSize: 22, fontFamily: FONT.numHeavy, textAlign: 'center', marginBottom: 8, includeFontPadding: false },
  hint: { color: C.sub, fontSize: 11.5, lineHeight: 18, textAlign: 'right', marginTop: 4 },
  row: { gap: 4, marginBottom: 8 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  rank: { color: C.sub, fontSize: 12, fontFamily: FONT.numHeavy, width: 16, textAlign: 'center' },
  name: { flex: 1, color: C.text, fontSize: 13, fontWeight: '800', textAlign: 'right' },
  val: { color: C.text, fontSize: 13, fontFamily: FONT.numHeavy },
  track: { height: 7, borderRadius: 4, backgroundColor: C.cardBorder + '55', overflow: 'hidden', flexDirection: 'row-reverse' },
  fill: { height: 7, borderRadius: 4, backgroundColor: '#8b5cf6' },
  link: { alignItems: 'center', paddingVertical: 8 },
  linkTxt: { color: C.blue, fontSize: 12.5, fontWeight: '800' },
  btn: { marginTop: 4, marginBottom: 6, borderWidth: 1, borderColor: C.blue + '66', borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  btnTxt: { color: C.blue, fontSize: 13, fontWeight: '900' },
});
