/**
 * راوتر واي فاي بدون شريحة (هواوي BE3 — ٤ ديسمبر): «النت جاي من الأنتينا» بدل بطاقة الضوء.
 * الأنتينا محفوظة ← إشارتها (قراءة بس) + فتح صفحتها · مو محفوظة ← «أضفها» والعنوان معبّى.
 */
import { useEffect, useState } from 'react';
import { router, Href } from 'expo-router';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet } from '../i18n';
import { P } from './Pro';
import { Icon } from './Icon';
import { tBd } from './theme';
import type { Uplink } from '../drivers/types';
import { listRouters, SavedRouter } from '../store/routers';
import { withSession } from '../store/sessions';
import { uplinkLines, findUpstream } from '../utils/uplinkSummary';

export function UplinkCard({ selfId, uplink }: { selfId: string; uplink: Uplink }) {
  const [up, setUp] = useState<SavedRouter | null | undefined>(undefined);
  const [lines, setLines] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    listRouters().then(list => {
      const r = findUpstream(list, uplink.upstream, selfId) ?? null;
      if (!alive) return;
      setUp(r);
      if (r) withSession(r, async d => (d.getSignal ? d.getSignal() : null))
        .then(s => { if (alive) setLines(uplinkLines(s)); })
        .catch(() => { if (alive) setLines([]); });
    }).catch(() => { if (alive) setUp(null); });
    return () => { alive = false; };
  }, [uplink.upstream, selfId]);

  const ip = uplink.upstream;
  return (
    <Pressable
      onPress={() => {
        if (up) router.push(`/router/${up.id}` as Href);
        else if (ip) router.push(`/add-router?host=${ip}` as Href);
      }}
      style={[u.card, { borderColor: tBd('#dbe5f3') }]}
    >
      <View style={u.row}>
        <View style={[u.icon, { backgroundColor: P.blue }]}><Icon name="antenna" size={18} color="#ffffff" stroke={2.2} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={u.title}>{up ? `النت جاي من ${up.name}` : 'النت جاي بكيبل من جهاز ثاني'}</Text>
          <Text style={u.sub}>{uplink.connected ? 'متصل' : 'مقطوع'}{ip ? ` · ${ip}` : ''}</Text>
        </View>
      </View>
      {up ? (
        <>
          {lines === null && <Text style={u.body}>نقرأ إشارة الأنتينا…</Text>}
          {lines !== null && !lines.length && <Text style={u.body}>ما قدرنا نقرأ إشارتها الحين — افتح صفحتها.</Text>}
          {!!lines?.length && lines.map(l => <Text key={l} style={u.sig}>{l}</Text>)}
          <Text style={u.link}>افتح صفحة الأنتينا ‹</Text>
        </>
      ) : up === null ? (
        <>
          <Text style={u.body}>
            {ip
              ? `راوترك ما فيه شريحة — النت داخل له من جهاز على ${ip} (أنتينا أو راوتر شريحة). الإشارة والترددات هناك، أضفه عشان تشوفها.`
              : 'راوترك ما فيه شريحة — النت داخل له بكيبل. لو قبله أنتينا شريحة، أضفها من «إضافة راوتر» عشان تشوف إشارتها.'}
          </Text>
          {!!ip && <Text style={u.link}>{`أضف ${ip} ‹`}</Text>}
        </>
      ) : null}
    </Pressable>
  );
}

const u = sheet({
  card: { backgroundColor: P.card, borderRadius: 20, borderWidth: 1, padding: 14, gap: 8 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  title: { color: P.text, fontSize: 15, fontWeight: '900', textAlign: 'right' },
  sub: { color: P.sub, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  body: { color: P.sub, fontSize: 13, lineHeight: 20, textAlign: 'right' },
  sig: { color: P.text, fontSize: 17, fontWeight: '900', textAlign: 'right', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  link: { color: P.blue, fontSize: 13, fontWeight: '800', textAlign: 'right' },
});
