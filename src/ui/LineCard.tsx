/**
 * «خط الإنترنت» لراوتر واي فاي يعطي حالة منفذ WAN (زيكسل EX — ٢٦ ديسمبر، حسن: «اظهر الإشارة الخاصة بالفايبر»).
 * هالراوترات ما فيها منفذ ضوئي: قوة الضوء (dBm) في جهاز الفايبر اللي قبلها، فنعرض حالة الخط ونقولها بصراحة.
 */
import { useEffect, useState } from 'react';
import { router, Href } from 'expo-router';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet } from '../i18n';
import { P } from './Pro';
import { Icon } from './Icon';
import { tBd } from './theme';
import type { LineInfo, Uplink } from '../drivers/types';
import { listRouters, SavedRouter } from '../store/routers';
import { findUpstream } from '../utils/uplinkSummary';
import { lineUpText, lineVerdict } from '../utils/lineInfo';

export function LineCard({ selfId, uplink, line }: { selfId: string; uplink: Uplink; line: LineInfo }) {
  const [up, setUp] = useState<SavedRouter | null>(null);
  useEffect(() => {
    let alive = true;
    listRouters().then(l => { if (alive) setUp(findUpstream(l, uplink.upstream, selfId) ?? null); }).catch(() => {});
    return () => { alive = false; };
  }, [uplink.upstream, selfId]);
  const v = lineVerdict(line, uplink.connected);
  const col = v.level === 'good' ? P.green : v.level === 'ok' ? P.amber : P.red;
  const box = (lbl: string, val: string) => (
    <View style={c.box}>
      <Text style={c.lbl}>{lbl}</Text>
      <Text style={c.big} numberOfLines={1} adjustsFontSizeToFit>{val}</Text>
    </View>
  );
  return (
    <View style={[c.card, { borderColor: tBd('#dbe5f3') }]}>
      <View style={c.row}>
        <View style={[c.icon, { backgroundColor: col }]}><Icon name="globe" size={18} color="#ffffff" stroke={2.2} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={c.title}>خط الإنترنت</Text>
          <Text style={c.sub}>{uplink.connected ? 'متصل' : 'مقطوع'}</Text>
        </View>
        {!!uplink.wanIp && <Text style={c.ip}>{uplink.wanIp}</Text>}
      </View>
      {(line.mbps !== undefined || line.upSecs !== undefined) && (
        <View style={c.row}>
          {line.mbps !== undefined && box('سرعة الكيبل (ميقا)', String(line.mbps))}
          {line.upSecs !== undefined && box('النت شغّال من', lineUpText(line.upSecs))}
        </View>
      )}
      <Text style={[c.body, { color: col, fontWeight: '800' }]}>{v.text}</Text>
      {line.kind === 'eth' && (
        <>
          <Text style={c.body}>اشتراكك فايبر؟ راوترك ما فيه منفذ ضوئي، فقوة الضوء ما تطلع منه — تطلع من جهاز الفايبر الصغير اللي قبله.</Text>
          <Pressable onPress={() => router.push((up ? `/router/${up.id}` : uplink.upstream ? `/add-router?host=${uplink.upstream}` : '/add-router') as Href)} hitSlop={8}>
            <Text style={c.link}>{up ? 'افتح صفحة جهاز الفايبر ‹' : 'أضف جهاز الفايبر ‹'}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const c = sheet({
  card: { backgroundColor: P.card, borderRadius: 20, borderWidth: 1, padding: 14, gap: 10 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  title: { color: P.text, fontSize: 15, fontWeight: '900', textAlign: 'right' },
  sub: { color: P.sub, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  ip: { color: P.sub, fontSize: 12.5, fontWeight: '800', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  box: { flex: 1, backgroundColor: P.bg, borderRadius: 14, padding: 10, gap: 2 },
  lbl: { color: P.sub, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  big: { color: P.text, fontSize: 22, fontWeight: '900', textAlign: 'right', fontVariant: ['tabular-nums'] },
  body: { color: P.sub, fontSize: 13, lineHeight: 20, textAlign: 'right' },
  link: { color: P.blue, fontSize: 13, fontWeight: '800', textAlign: 'right' },
});
