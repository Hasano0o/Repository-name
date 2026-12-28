import { useCallback, useEffect, useState } from 'react';
import { Alert, Share } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { SavedRouter } from '../store/routers';
import { GameRegion } from '../utils/latency';
import { canPrep, getPrep, prepareForGame, restoreAfterGame, PrepResult, PrepState } from '../utils/gamePrep';
import { C } from './theme';
import { Panel } from './LockDeck';
import { sheet } from '../i18n';

/** «جهّزني للعب» = تفعيل مُحسّن الألعاب: المفتاح والزر الكبير في الصفحة يستخدمون نفس المنطق */
export function useGamePrep(info: SavedRouter | null, reg: GameRegion) {
  const [state, setState] = useState<PrepState | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [res, setRes] = useState<PrepResult | null>(null);

  const refresh = useCallback(() => { if (info) getPrep(info.id).then(setState); }, [info]);
  useEffect(refresh, [refresh]);

  const go = () => {
    if (!info || busy) return;
    Alert.alert(
      'تفعيل مُحسّن الألعاب؟',
      'بنجهّز الراوتر للعب قبل ما تبدأ: النت ممكن يفصل ثواني. لا تسويها وأنت داخل مباراة.\nبعد ما تخلص، اضغط «رجّع إعدادي».',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'فعّله', onPress: async () => {
            setBusy(true); setRes(null);
            try {
              const r = await prepareForGame(info, reg, setStep);
              setRes(r);
            } catch (e: any) {
              setRes({ ok: false, actions: [], tips: [], error: e?.message ?? String(e) });
            } finally {
              setBusy(false); setStep(''); refresh();
            }
          },
        },
      ],
    );
  };

  const undo = async () => {
    if (!info || busy) return;
    setBusy(true);
    try {
      const r = await restoreAfterGame(info, setStep);
      setRes(null);
      Alert.alert(r.exact ? 'رجّعنا إعدادك ✓' : 'رجع أغلب إعدادك', r.exact ? 'الراوتر رجع مثل ما كان قبل التجهيز.' : `ما رجع كل شي: ${(r.items ?? []).join('، ')}`);
    } catch (e: any) {
      Alert.alert('ما تم', e?.message ?? String(e));
    } finally {
      setBusy(false); setStep(''); refresh();
    }
  };

  const share = () => {
    if (!res?.before || !res.after?.samples) return;
    Share.share({
      message: [
        '🎮 «جهّزني للعب» في Bandly',
        `قبل: بنق ${res.before.median}ms · تذبذب ${res.before.jitter}ms`,
        `بعد: بنق ${res.after.median}ms · تذبذب ${res.after.jitter}ms`,
        '',
        'أندرويد: https://play.google.com/store/apps/details?id=com.hasan.bandly',
        'آيفون: https://apps.apple.com/sa/app/id6819877993',
      ].join('\n'),
    }).catch(() => {});
  };

  return { can: !!info && canPrep(info), on: !!state, busy, step, res, go, undo, share };
}

/** نتيجة التجهيز: قبل وبعد + وش تغيّر */
export function PrepResultView({ res, share }: { res: PrepResult; share: () => void }) {
  return (
    <Panel>
        <View style={{ gap: 8 }}>
          {!!res.error && <Text style={s.err}>{res.error}</Text>}
          {res.ok && res.nothing && <Text style={s.ok}>إعدادك الحالي مناسب للعب — ما يحتاج نغيّر شي 👌</Text>}
          {res.ok && !!res.before && !!res.after?.samples && (
            <View style={s.cmp}>
              {([['بعد', res.after, res.aScore, true], ['قبل', res.before, res.bScore, false]] as const).map(([t, r, sc, isAfter]) => (
                <View key={t} style={[s.cmpCol, isAfter && { borderColor: C.green }]}>
                  <Text style={[s.cmpHead, isAfter && { color: C.green }]}>{t}</Text>
                  <Text style={s.cmpBig}>{r.median}<Text style={s.cmpUnit}> ms</Text></Text>
                  <Text style={s.cmpSmall}>تذبذب {r.jitter}ms{sc !== undefined ? ` · ${sc}/100` : ''}</Text>
                </View>
              ))}
            </View>
          )}
          {res.actions.map((a, i) => <Text key={'a' + i} style={s.line}>✅ {a}</Text>)}
          {res.tips.map((t, i) => <Text key={'t' + i} style={s.tip}>💡 {t}</Text>)}
          {res.ok && !!res.after?.samples && (
            <Pressable onPress={share} style={s.shareBtn}><Text style={s.shareTxt}>شارك النتيجة</Text></Pressable>
          )}
        </View>
    </Panel>
  );
}

const s = sheet({
  err: { color: C.red, fontSize: 13, fontWeight: '700', textAlign: 'right', lineHeight: 20 },
  ok: { color: C.green, fontSize: 13.5, fontWeight: '800', textAlign: 'right' },
  cmp: { flexDirection: 'row', gap: 10 },
  cmpCol: { flex: 1, borderWidth: 1.5, borderColor: C.cardBorder, borderRadius: 14, padding: 10, alignItems: 'center', gap: 3 },
  cmpHead: { color: C.sub, fontWeight: '800', fontSize: 12.5 },
  cmpBig: { color: C.text, fontWeight: '900', fontSize: 24 },
  cmpUnit: { color: C.sub, fontWeight: '700', fontSize: 12 },
  cmpSmall: { color: C.sub, fontSize: 11.5 },
  line: { color: C.text, fontSize: 13, textAlign: 'right', lineHeight: 20 },
  tip: { color: C.sub, fontSize: 12.5, textAlign: 'right', lineHeight: 19 },
  shareBtn: { backgroundColor: C.blue, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  shareTxt: { color: C.onAccent, fontWeight: '800', fontSize: 13.5 },
});
