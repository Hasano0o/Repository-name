/**
 * «جديد لراوترك ✨» في صفحة الراوتر (٥ ديسمبر) — المزايا اللي انضافت لدرايفر هالراوتر (ROUTER_NEWS في routerNewsCore).
 * تطلع لين يقفلها العضو بـ ✕، وترجع لما ينضاف شي أحدث.
 */
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { View, Text, Pressable } from '../i18n/rn';
import type { SavedRouter } from '../store/routers';
import { newsFor, hasOwnNews, latestAt, RouterNews } from '../utils/routerNewsCore';
import { C, tBg } from './theme';

const key = (id: string) => `bandly.routerNews.${id}`;

export function RouterNewsCard({ r }: { r: SavedRouter }) {
  const [list, setList] = useState<RouterNews[]>([]);
  useFocusEffect(useCallback(() => {
    let alive = true;
    AsyncStorage.getItem(key(r.id)).then(seen => {
      const l = newsFor(r.driverId, seen, Date.now());
      if (alive) setList(hasOwnNews(r.driverId, l) ? l : []);
    }).catch(() => {});
    return () => { alive = false; };
  }, [r]));
  if (!list.length) return null;
  const close = () => { AsyncStorage.setItem(key(r.id), latestAt(list)).catch(() => {}); setList([]); };
  return (
    <View style={[s.card, { backgroundColor: tBg('#eef2ff') }]}>
      <View style={s.head}>
        <Text style={s.title}>جديد لراوترك ✨</Text>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="إخفاء" hitSlop={10} style={s.x}>
          <Text style={s.xTxt}>✕</Text>
        </Pressable>
      </View>
      {list.map((n, i) => (
        <View key={i} style={s.row}>
          <Text style={s.dot}>•</Text>
          <Text style={s.item}>{n.text}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16, padding: 14, paddingTop: 6, marginBottom: 12, borderWidth: 1, borderColor: '#c7d2fe' },
  head: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 15, fontWeight: '800', color: C.text, textAlign: 'right' },
  x: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  xTxt: { fontSize: 16, color: C.sub },
  row: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 6, marginTop: 4 },
  dot: { fontSize: 13, color: '#6366f1', lineHeight: 20 },
  item: { flex: 1, fontSize: 13, color: C.text, textAlign: 'right', lineHeight: 20 },
});
