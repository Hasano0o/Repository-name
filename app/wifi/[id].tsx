/**
 * مشاركة الواي فاي: رمز QR يصوّره الضيف ويتصل مباشرة، أو نص يرسله واتساب.
 * نشارك كلمة سر الواي فاي بس — كلمة مرور الإدارة أبداً.
 */
import { useCallback, useState } from 'react';
import { Alert, Platform, Share, } from 'react-native';
import { Pressable, Text, View } from '../../src/i18n/rn';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { getWifi, setWifi, SavedWifi } from '../../src/store/routers';
import { wifiQrText } from '../../src/utils/routerLabel';
import { copyText } from '../../src/utils/clipboard';
import { LabelScannerHost, ensureScanner } from '../../src/ui/scanner';
import { Icon } from '../../src/ui/Icon';
import { isDark } from '../../src/ui/theme';
import { Field, Glow, Head, Hint, K, MainBtn, PG, SoftBtn, WarnBar, WavePage } from '../../src/ui/PageKit';
import { ltr } from '../../src/ui/deck';

import { sheet } from '../../src/i18n';
export default function WifiShare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [wifi, setW] = useState<SavedWifi | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [ssid, setSsid] = useState('');
  const [pass, setPass] = useState('');
  /** الرمز بالحجم الكبير عشان الضيف يصوّره من بعيد */
  const [big, setBig] = useState(false);
  const [scanning, setScanning] = useState(false);

  useFocusEffect(useCallback(() => {
    let alive = true;
    getWifi(String(id)).then(w => {
      if (!alive) return;
      setW(w);
      setSsid(w?.ssid ?? '');
      setPass(w?.password ?? '');
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [id]));

  const save = async (next?: SavedWifi) => {
    const w = next ?? { ssid: ssid.trim(), password: pass.trim() };
    if (!w.ssid) { Alert.alert('اسم الشبكة مطلوب', 'اكتب اسم الواي فاي (SSID) أو امسح الملصق.'); return; }
    await setWifi(String(id), w);
    setW(w); setSsid(w.ssid); setPass(w.password);
  };

  const shareText = () => {
    if (!wifi) return;
    Share.share({
      message: `📶 شبكة الواي فاي: ${wifi.ssid}\n🔑 كلمة السر: ${wifi.password || '(بدون كلمة سر)'}`,
    }).catch(() => {});
  };

  const remove = () => Alert.alert('حذف بيانات الواي فاي', 'بنحذف اسم الشبكة وكلمة السر المحفوظة من التطبيق (الراوتر نفسه ما يتغير).', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: async () => { await setWifi(String(id), null); setW(null); setSsid(''); setPass(''); } },
  ]);

  const dirty = !wifi || ssid.trim() !== wifi.ssid || pass.trim() !== wifi.password;

  return (
    <WavePage title="مشاركة الواي فاي" sub="رمز يصوّره ضيفك ويتصل على طول" art="wifi">
      {loaded && (
        <Glow>
          <Head icon={<Icon name="wifi" size={19} color="#fff" stroke={2.4} />} tile={['#1fb45c', '#0a7a3c']} title="بيانات الواي فاي" />
          <Hint>اكتبها أو امسح الملصق اللي تحت الراوتر. تنحفظ مشفّرة على جوالك.</Hint>
          {Platform.OS !== 'web' && (
            <Pressable onPress={() => ensureScanner() && setScanning(true)} accessibilityRole="button" accessibilityLabel="امسح الملصق" style={({ pressed }) => [s.scan, pressed && { opacity: 0.75 }]}>
              <Icon name="camera" size={21} color={isDark ? '#9bffc6' : '#0a7a3c'} />
              <Text style={s.scanT}>امسح الملصق</Text>
            </Pressable>
          )}
          <Field label="اسم الشبكة (SSID)" value={ssid} onChange={setSsid} placeholder="مثال: ZTE_5G_A1B2" icon={<Icon name="wifi" size={19} color={K.blue} />} />
          <Field label="كلمة السر" value={pass} onChange={setPass} placeholder="كلمة سر الواي فاي" secret />
          <MainBtn text={wifi && !dirty ? 'الرمز جاهز تحت' : 'حفظ وإنشاء الرمز'} icon={<PG n="qr" size={21} color="#fff" />} onPress={() => save()} off={!dirty} />
        </Glow>
      )}

      {!!wifi && (
        <Glow>
          <Pressable onPress={() => setBig(v => !v)} accessibilityRole="button" accessibilityLabel={big ? 'صغّر الرمز' : 'كبّر الرمز'}
            style={big ? { alignItems: 'center', gap: 10 } : { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
            <View style={big ? { alignItems: 'center' } : { flex: 1, minWidth: 0, alignItems: 'center', gap: 3 }}>
              {!big && <Icon name="wifi" size={34} color={K.blue} stroke={2.6} />}
              <Text style={s.qrT}>امسح للاتصال</Text>
              <Text style={s.qrN} numberOfLines={2}>{ltr(wifi.ssid)}</Text>
              <Text style={s.qrS}>{big ? 'اضغط الرمز تصغّره' : 'اضغط الرمز تكبّره'}</Text>
            </View>
            <View style={s.qrBox}><QRCode value={wifiQrText(wifi)} size={big ? 230 : 124} color="#0b1020" backgroundColor="#ffffff" /></View>
          </Pressable>
          <SoftBtn flex={false} text="أرسلها كنص (واتساب وغيره)" icon={<Icon name="share" size={18} color={K.blue} />} onPress={shareText} />
          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            <SoftBtn text="نسخ كلمة السر" off={!wifi.password} icon={<PG n="copy" size={17} color={K.violet} />} onPress={async () => { if (wifi.password && await copyText(wifi.password)) Alert.alert('✓ تم النسخ', 'نسخنا كلمة سر الواي فاي'); }} />
            <SoftBtn text="حذف" color={K.red} icon={<Icon name="trash" size={17} color={K.red} />} onPress={remove} />
          </View>
        </Glow>
      )}

      <WarnBar icon={<Icon name="lock" size={21} color={K.gold} stroke={2.3} />}>نشارك كلمة سر الواي فاي بس. كلمة مرور الإدارة لا تعطيها لأحد — اللي معه يتحكم بالراوتر كامل.</WarnBar>

      <LabelScannerHost
        visible={scanning}
        mode="wifi"
        onClose={() => setScanning(false)}
        onResult={d => { if (d.wifi?.ssid) save({ ssid: d.wifi.ssid, password: d.wifi.password ?? '' }); }}
      />
    </WavePage>
  );
}

const s = sheet({
  scan: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 47, borderRadius: 16, borderWidth: 1.4, borderColor: isDark ? '#1fd07a' : '#8fe0b0', backgroundColor: isDark ? '#07452c' : '#cdf7dc' },
  scanT: { color: isDark ? '#c4ffde' : '#0a6a34', fontSize: 15, lineHeight: 23, fontWeight: '800' },
  qrBox: { backgroundColor: '#ffffff', padding: 10, borderRadius: 16, borderWidth: isDark ? 0 : 1, borderColor: '#d5e0f6' },
  qrT: { color: K.text, fontSize: 16, lineHeight: 25, fontWeight: '800' },
  qrN: { color: K.text, fontSize: 15, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
  qrS: { color: K.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600' },
});
