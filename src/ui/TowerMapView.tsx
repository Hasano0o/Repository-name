/**
 * خريطة الأبراج الحقيقية (البناء ١.١.٣ — react-native-maps): موقعك + أبراج شركتك + خط لبرجك اللي يوصل راوترك.
 * آيفون: خرائط آبل (بدون مفتاح) · أندرويد: خرائط جوجل (المفتاح من plugins/withGoogleMapsKey.js).
 * النسخ القديمة (بدون المكتبة الأصلية): mapsAvailable()=false ← بطاقة الأبراج تبقى على الرادار.
 */
import { TurboModuleRegistry, Platform } from 'react-native';
import Constants from 'expo-constants';
import { View, Text } from '../i18n/rn';
import type { CellTower } from '../drivers/types';
import type { SaCarrier } from '../utils/towerMap';
import { BRAND_COLOR, brandOf } from '../utils/operatorBrand';
import { RealTower, heardCell, isOtherOp, fmtKm, dirOf } from '../utils/towerDbCore';
import { HP } from './TowersHero';
import { C } from './theme';
import { sheet } from '../i18n';

let Maps: any;
function maps(): any {
  if (Maps !== undefined) return Maps;
  Maps = null;
  try {
    if (!TurboModuleRegistry.get('RNMapsAirModule')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Maps = require('react-native-maps');
  } catch { Maps = null; }
  return Maps;
}
/** الأندرويد: بس لو البناء فيه مفتاح Google Maps (extra.androidMaps من app.config.js) — غيره الخريطة تطلع فاضية */
export const mapsAvailable = () =>
  Platform.OS === 'ios' ? !!maps() : Platform.OS === 'android' ? !!Constants.expoConfig?.extra?.androidMaps && !!maps() : false;

/** المنطقة اللي تغطي المدى المختار (كم ← درجات تقريبية) */
export function regionFor(me: { lat: number; lon: number }, rangeKm: number) {
  const dLat = (rangeKm * 2.2) / 111;
  const dLon = dLat / Math.max(0.2, Math.cos((me.lat * Math.PI) / 180));
  return { latitude: me.lat, longitude: me.lon, latitudeDelta: dLat, longitudeDelta: dLon };
}

export function TowerMapView({ me, towers, cells, rangeKm, carrier, multi }: {
  me: { lat: number; lon: number }; towers: RealTower[]; cells: CellTower[]; rangeKm: number; carrier: SaCarrier | null; multi?: boolean;
}) {
  const M = maps();
  if (!M) return null;
  const MapView = M.default;
  const { Marker, Polyline, Circle } = M;
  const located = towers.filter(t => t.located);
  const hitOf = (t: RealTower) => (isOtherOp(t, carrier) ? undefined : heardCell(t, cells));
  const serving = located.find(t => !!hitOf(t));
  return (
    <View style={s.wrap}>
      <MapView
        style={s.map}
        initialRegion={regionFor(me, rangeKm)}
        key={`${rangeKm}`}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsCompass
      >
        <Circle center={{ latitude: me.lat, longitude: me.lon }} radius={rangeKm * 1000} strokeColor="rgba(98,141,254,0.6)" fillColor="rgba(98,141,254,0.06)" />
        {serving && (
          <Polyline coordinates={[{ latitude: me.lat, longitude: me.lon }, { latitude: serving.lat, longitude: serving.lon }]} strokeColor={HP.cyan} strokeWidth={3} lineDashPattern={[8, 6]} />
        )}
        {located.map((t, i) => {
          const hit = hitOf(t);
          return (
            <Marker
              key={`${t.enb ?? 'c'}-${i}`}
              coordinate={{ latitude: t.lat, longitude: t.lon }}
              pinColor={multi && t.op ? BRAND_COLOR[t.op] : hit ? '#22d3ee' : t.src === 'ocid' ? '#94a3b8' : '#ffb648'}
              title={`${t.op ? `${brandOf(t.op).label} · ` : ''}${t.enb ? `البرج ${t.enb}` : `خلية ${t.cells[0]?.pci ?? '?'}`}`}
              description={`${fmtKm(t.km)} · ${dirOf(t.bearing)} · ${!carrier ? '' : isOtherOp(t, carrier) ? 'شركة ثانية' : hit ? 'يوصل راوترك' : 'ما يوصل للحين'}`}
            />
          );
        })}
        <Marker coordinate={{ latitude: me.lat, longitude: me.lon }} pinColor="#2f6bff" title="أنت هنا" />
      </MapView>
      {serving && <Text style={s.cap}>{`الخط المنقّط = برجك الحالي (${fmtKm(serving.km)} جهة ${dirOf(serving.bearing)})`}</Text>}
    </View>
  );
}

const s = sheet({
  wrap: { gap: 6 },
  map: { width: '100%', height: 320, borderRadius: 18, overflow: 'hidden' },
  cap: { color: C.sub, fontSize: 12, textAlign: 'right' },
});
