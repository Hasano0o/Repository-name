/**
 * مودم DSL/VDSL (ZTE H188A — فودافون/WE مصر، ١٢ ديسمبر): حالة الخط مكان بطاقة الضوء في FiberHero.
 * السرعة المتزامنة مع السنترال + أقصى ما يتحمله الخط + الهامش والتوهين + تنبيه وضع الواي فاي (قراءة بس).
 */
import { View, Text } from '../i18n/rn';
import { sheet } from '../i18n';
import { P } from './Pro';
import { Icon } from './Icon';
import { tBd } from './theme';
import type { DslStatus } from '../drivers/types';
import { dslVerdict } from '../drivers/ztlua/parse';

const mbps = (k?: number) => (k == null ? '—' : (k / 1000).toFixed(k >= 10000 ? 0 : 1));
const fmt = (v?: number, u = '') => (v == null ? '—' : `${v}${u}`);

export function DslCard({ dsl }: { dsl: DslStatus }) {
  const l = dsl.line;
  const v = dslVerdict(l);
  const col = v.level === 'good' ? P.green : v.level === 'ok' ? P.amber : P.red;
  return (
    <View style={[d.card, { borderColor: tBd('#dbe5f3') }]}>
      <View style={d.row}>
        <View style={[d.icon, { backgroundColor: col }]}><Icon name="globe" size={18} color="#ffffff" stroke={2.2} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={d.title}>{`خط الإنترنت${l.type ? ` · ${l.type}` : ''}`}</Text>
          <Text style={d.sub}>{l.up ? 'متزامن مع السنترال' : 'مفصول'}{l.profile ? ` · ${l.profile}` : ''}</Text>
        </View>
      </View>
      {l.up && (
        <View style={d.row}>
          <View style={d.box}>
            <Text style={d.lbl}>التحميل (ميقا)</Text>
            <Text style={d.big}>{mbps(l.downRate)}</Text>
            <Text style={d.small}>{`الخط يتحمل ${mbps(l.downMax)}`}</Text>
          </View>
          <View style={d.box}>
            <Text style={d.lbl}>الرفع (ميقا)</Text>
            <Text style={d.big}>{mbps(l.upRate)}</Text>
            <Text style={d.small}>{`الخط يتحمل ${mbps(l.upMax)}`}</Text>
          </View>
        </View>
      )}
      {l.up && (
        <Text style={d.nums}>{`هامش الضوضاء ${fmt(l.downMargin, ' dB')} · التوهين ${fmt(l.downAtt, ' dB')}`}</Text>
      )}
      <Text style={[d.body, { color: col }]}>{v.text}</Text>
      {dsl.wifiWarn.map(w => (
        <View key={w} style={[d.warn, { backgroundColor: P.amberSoft }]}>
          <Icon name="wifi" size={15} color={P.amber} stroke={2.4} />
          <Text style={d.warnText}>{w}</Text>
        </View>
      ))}
    </View>
  );
}

const d = sheet({
  card: { backgroundColor: P.card, borderRadius: 20, borderWidth: 1, padding: 14, gap: 10 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  title: { color: P.text, fontSize: 15, fontWeight: '900', textAlign: 'right' },
  sub: { color: P.sub, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  box: { flex: 1, backgroundColor: P.bg, borderRadius: 14, padding: 10, gap: 2 },
  lbl: { color: P.sub, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  big: { color: P.text, fontSize: 24, fontWeight: '900', textAlign: 'right', fontVariant: ['tabular-nums'] },
  small: { color: P.sub, fontSize: 11.5, fontWeight: '700', textAlign: 'right' },
  nums: { color: P.text, fontSize: 13, fontWeight: '800', textAlign: 'right' },
  body: { fontSize: 13, fontWeight: '800', lineHeight: 20, textAlign: 'right' },
  warn: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8, borderRadius: 12, padding: 10 },
  warnText: { flex: 1, color: P.text, fontSize: 12.5, fontWeight: '700', lineHeight: 19, textAlign: 'right' },
});
