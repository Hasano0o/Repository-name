/**
 * «✋ اختار بنفسي» — بطاقة مشتركة لشاشات الفحص التلقائي للترددات (دمج 4G+5G، مختبر الدمج، المُحسّن).
 * العضو يختار ترددات 4G و5G (ترددات شركته اللي يدعمها راوتره + «اعرض كل الترددات»)،
 * وبعدها «جرّب اختياري» (الشاشة تبني التركيبات منها) أو «ثبّت على طول» (safeApply في الشاشة).
 */
import { useState } from 'react';
import { Text, Pressable } from '../i18n/rn';
import type { BandConfig } from '../drivers/types';
import { useOperatorBands } from '../store/operator';
import { freqLabel } from '../utils/bands';
import { L, Panel } from './LockDeck';
import { BandPick, MergeHead, MT, PickGrid, StartBtn } from './MergeKit';

export interface ManualPickProps {
  routerId: string;
  cfg: BandConfig;
  /** ترددات الشاشة اختارتها تلقائياً — تطلع دايم حتى لو مو من ترددات الشركة */
  lteTop: number[];
  nrTop: number[];
  pickLte: number[];
  pickNr: number[];
  setPickLte: (v: number[]) => void;
  setPickNr: (v: number[]) => void;
  running: boolean;
  intro: string;
  /** سطر يوضح وش بنجرب (أو null لو الاختيار ناقص) */
  preview: string | null;
  /** لو الاختيار ناقص */
  needHint: string;
  onTry?: () => void;
  onApply?: () => void;
  /** تطلع مفتوحة */
  defaultOpen?: boolean;
  /** رسمة البرج جنب العنوان */
  tower?: boolean;
  /** يطلع قسم 5G؟ (المُحسّن يقدر يجرّب 4G بس) */
  showNr?: boolean;
}

export function ManualPickCard(p: ManualPickProps) {
  const op = useOperatorBands(p.routerId);
  const [open, setOpen] = useState(!!p.defaultOpen);
  const [allBands, setAllBands] = useState(false);
  const nrPool = p.cfg.nrPreferred?.length ? p.cfg.nrPreferred : p.cfg.nrSupported;
  const keepLte = (b: number) => allBands || !op || op.bands.lte.includes(b) || p.lteTop.includes(b) || p.pickLte.includes(b);
  const keepNr = (b: number) => allBands || !op || op.bands.nr.includes(b) || p.nrTop.includes(b) || p.pickNr.includes(b);
  const lteChoices = [...p.cfg.supported].sort((a, b) => a - b).filter(keepLte);
  const nrChoices = (p.showNr === false ? [] : [...nrPool].sort((a, b) => a - b)).filter(keepNr);
  const hidden = op && !allBands
    ? (p.cfg.supported.length - lteChoices.length) + (p.showNr === false ? 0 : nrPool.length - nrChoices.length)
    : 0;
  const toggle = (list: number[], set: (v: number[]) => void, b: number) =>
    set(list.includes(b) ? list.filter(x => x !== b) : [...list, b]);

  return (
    <Panel style={{ gap: 8 }}>
      <MergeHead emoji="✋" title="اختار بنفسي" sub={p.intro} tower={p.tower} right={(
        <Pressable onPress={() => setOpen(v => !v)} hitSlop={6} accessibilityRole="button" accessibilityState={{ expanded: open }} style={[MT.ghost, p.tower && { paddingHorizontal: 12 }]}><Text style={MT.ghostT}>{open ? 'اخفِ' : 'افتح'}</Text></Pressable>
      )} />
      {open && (
        <>
          <Text style={MT.strong}>4G</Text>
          <PickGrid>
            {lteChoices.map(b => <BandPick key={'l' + b} code={'B' + b} sub={freqLabel('LTE', b) || ''} on={p.pickLte.includes(b)} disabled={p.running} onPress={() => toggle(p.pickLte, p.setPickLte, b)} />)}
          </PickGrid>
          {nrChoices.length > 0 && (
            <>
              <Text style={MT.strong}>5G</Text>
              <PickGrid>
                {nrChoices.map(b => <BandPick key={'n' + b} nr code={'n' + b} sub={freqLabel('NR', b) || ''} on={p.pickNr.includes(b)} disabled={p.running} onPress={() => toggle(p.pickNr, p.setPickNr, b)} />)}
              </PickGrid>
            </>
          )}
          {!!op && (hidden > 0 || allBands) && (
            <Pressable onPress={() => setAllBands(v => !v)} hitSlop={6}>
              <Text style={MT.link}>{allBands ? `اعرض ترددات ${op.name} بس` : `معروض ترددات ${op.name} بس · اعرض كل ترددات الراوتر (+${hidden})`}</Text>
            </Pressable>
          )}
          {p.preview ? (
            <>
              <Text style={[MT.body, { color: L.text }]}>{p.preview}</Text>
              {!!p.onTry && <StartBtn off={p.running} text="جرّب اختياري" onPress={p.onTry} />}
              {!!p.onApply && <Pressable style={[MT.ghost, p.running && { opacity: 0.5 }]} disabled={p.running} onPress={p.onApply} accessibilityRole="button"><Text style={MT.ghostT}>ثبّت على طول</Text></Pressable>}
            </>
          ) : (
            <Text style={MT.body}>{p.needHint}</Text>
          )}
        </>
      )}
    </Panel>
  );
}
