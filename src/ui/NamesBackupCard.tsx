/**
 * «نسخة احتياطية للأسماء» — حفظ أسماء الأجهزة في ملف واستعادتها (اقتراح عضو ٢٨ ديسمبر).
 * بدون مكتبة جديدة: اختيار الملف/المجلد من expo-file-system الموجودة في النسخة المثبّتة.
 */
import { useState } from 'react';
import { Alert, Platform } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { File, Directory, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { GlassCard } from './GlassCard';
import { C } from './theme';
import { sheet, tr } from '../i18n';
import { loadNicks, saveAllNicks, useDevNicks } from '../store/devNames';
import { exportNames, importNames, mergeNames, namesFileName, NAMES_FILE_MAX } from '../utils/devNames';
import { diag } from '../services/diag';

const cancelled = (e: any) => /cancel/i.test(`${e?.code ?? ''} ${e?.message ?? e}`);

export function NamesBackupCard({ devices }: { devices: { mac?: string; ip?: string }[] }) {
  const count = Object.keys(useDevNicks()).length;
  const [busy, setBusy] = useState(false);
  if (Platform.OS === 'web') return null;

  const run = (fn: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  const share = run(async () => {
    try {
      if (!(await Sharing.isAvailableAsync())) { Alert.alert('ما انحفظت النسخة', 'المشاركة مو متاحة على جهازك'); return; }
      const now = new Date();
      const f = new File(Paths.cache, namesFileName(now));
      if (f.exists) f.delete();
      f.create();
      f.write(exportNames(await loadNicks(), devices, now));
      await Sharing.shareAsync(f.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: tr('نسخة احتياطية للأسماء') });
    } catch (e: any) {
      diag(`[names] share ✗ ${String(e?.message ?? e).slice(0, 100)}`);
      Alert.alert('ما انحفظت النسخة', String(e?.message ?? e));
    }
  });

  /** أندرويد: يختار المجلد بنفسه (قائمة المشاركة هناك ما فيها دايماً «حفظ في الملفات») */
  const saveToFolder = run(async () => {
    try {
      const dir = await Directory.pickDirectoryAsync();
      const now = new Date();
      const body = exportNames(await loadNicks(), devices, now);
      const f = dir.createFile(namesFileName(now), 'application/json');
      f.write(body);
      if (!importNames(await f.text())) throw new Error('incomplete write');
      Alert.alert('انحفظت النسخة ✓', 'تلقاها في المجلد اللي اخترته، ولاستعادتها اضغط «استعادة نسخة».');
    } catch (e: any) {
      if (cancelled(e)) return;
      diag(`[names] save ✗ ${String(e?.message ?? e).slice(0, 100)}`);
      Alert.alert('ما انحفظت النسخة', 'ما قدرنا نكتب الملف — جرّب «شارك الملف».');
    }
  });

  const restore = run(async () => {
    try {
      const p = await File.pickFileAsync({ mimeTypes: ['*/*'] });
      if (p.canceled) return;
      if ((p.result.size ?? 0) > NAMES_FILE_MAX) { Alert.alert('الملف مو نسخة أسماء', 'اختر ملف Bandly-names اللي حفظته من هنا.'); return; }
      const got = importNames(await p.result.text());
      if (!got) { Alert.alert('الملف مو نسخة أسماء', 'اختر ملف Bandly-names اللي حفظته من هنا.'); return; }
      if (!Object.keys(got).length) { Alert.alert('النسخة فاضية', 'ما فيها ولا اسم جهاز.'); return; }
      const m = mergeNames(await loadNicks(), got);
      if (!m.added && !m.changed) { Alert.alert('أسماؤك مطابقة للنسخة', 'ما فيه شي يتغيّر.'); return; }
      Alert.alert('نستعيد الأسماء؟', `أسماء جديدة: ${m.added} · أسماء تتبدّل: ${m.changed}. الباقي ما يتغيّر.`, [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'استعد', onPress: async () => {
          try {
            await saveAllNicks(mergeNames(await loadNicks(), got).next);
            Alert.alert('تم ✓', 'رجعت أسماء أجهزتك.');
          } catch (e: any) { Alert.alert('ما انحفظت الأسماء', String(e?.message ?? e)); }
        } },
      ]);
    } catch (e: any) {
      diag(`[names] restore ✗ ${String(e?.message ?? e).slice(0, 100)}`);
      Alert.alert('ما قدرنا نقرا الملف', String(e?.message ?? e));
    }
  });

  const Btn = ({ label, onPress, main, off }: { label: string; onPress: () => void; main?: boolean; off?: boolean }) => (
    <Pressable onPress={onPress} disabled={busy || off} accessibilityRole="button" accessibilityState={{ disabled: busy || !!off }}
      style={({ pressed }) => [s.btn, main && s.main, (off || busy) && { opacity: 0.45 }, pressed && { opacity: 0.75 }]}>
      <Text style={[s.txt, main && { color: C.onAccent }]}>{label}</Text>
    </Pressable>
  );

  return (
    <GlassCard title="نسخة احتياطية للأسماء" icon="💾" tint={C.blueSoft} collapsible={false}>
      <Text style={s.sub}>احفظ أسماء أجهزتك وأيقوناتها في ملف، واسترجعها في جوال ثاني أو بعد ما تحذف التطبيق.</Text>
      <View style={s.row}>
        {Platform.OS === 'android' && <Btn main label="احفظ في مجلد" onPress={saveToFolder} off={!count} />}
        <Btn main={Platform.OS !== 'android'} label={Platform.OS === 'android' ? 'شارك الملف' : 'احفظ نسخة'} onPress={share} off={!count} />
        <Btn label="استعادة نسخة" onPress={restore} />
      </View>
      {!count && <Text style={s.note}>ما سمّيت أي جهاز للحين. اضغط أي جهاز فوق وسمّه، وبعدها احفظ نسخة.</Text>}
      <Text style={s.note}>الجوالات اللي تستخدم «عنوان واي فاي خاص» يتغيّر عنوانها مع كل شبكة، فممكن ما يطلع اسمها على راوتر ثاني.</Text>
    </GlassCard>
  );
}

const s = sheet({
  sub: { color: C.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  btn: { flexGrow: 1, flexBasis: '45%', minHeight: 46, borderRadius: 14, borderWidth: 1.5, borderColor: C.cardBorder, backgroundColor: C.rowBg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  main: { backgroundColor: C.blue, borderColor: C.blue },
  txt: { color: C.text, fontSize: 13.5, fontWeight: '800', textAlign: 'center' },
  note: { color: C.muted, fontSize: 11, lineHeight: 17, textAlign: 'right', marginTop: 8 },
});
