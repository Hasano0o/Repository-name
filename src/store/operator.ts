import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { foreignPlmn, OP_DEFAULT, OP_NAME, OpBands, OpKey, opKey } from '../utils/operatorCore';

/* ═══ ترددات كل شبكة (السعودية والكويت) ═══
 * نعرض للمستخدم ترددات شبكته أول (زين/موبايلي/stc) بدل كل اللي يدعمها الراوتر.
 * القوائم «سخية» عمداً — الشركات تضيف ترددات وتختلف بين المناطق، فإخفاء تردد شغال أسوأ
 * من عرض تردد زيادة. وأي تردد نشوفه شغال فعلاً على أبراج الشبكة نتعلّمه ونضيفه لها.
 * ولا نخفي أبداً تردد فيه برج أو مختار أو شغال الحين — ودايم فيه «اعرض كل الترددات». */

export type { OpBands, OpKey };

const phoneTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };
/** يعرف الشبكة من الاسم اللي يرجعه الراوتر (Zain KSA / STC / Mobily) أو رمزها (42004 السعودية · 41902 الكويت) */
export const opKeyOf = (name?: string, plmn?: string): OpKey | null => opKey(name, plmn, phoneTz());

export const opName = (k: OpKey | null) => (k ? OP_NAME[k] : '');

const routerKey = (id: string) => `bandly.op.${id}`;
const learnKey = (k: OpKey) => `bandly.opBands.${k}`;

/** نحفظ شبكة كل راوتر لما نعرفها (من الشاشة الرئيسية للراوتر) */
export async function rememberOperator(routerId: string, name?: string, plmn?: string): Promise<void> {
  const k = opKeyOf(name, plmn);
  if (!k) {
    if (foreignPlmn(plmn)) { try { await AsyncStorage.removeItem(routerKey(routerId)); } catch {} }
    return;
  }
  try { await AsyncStorage.setItem(routerKey(routerId), k); } catch {}
}

async function getLearned(k: OpKey): Promise<OpBands> {
  try {
    const raw = await AsyncStorage.getItem(learnKey(k));
    const v = raw ? JSON.parse(raw) : null;
    return { lte: Array.isArray(v?.lte) ? v.lte : [], nr: Array.isArray(v?.nr) ? v.nr : [] };
  } catch {
    return { lte: [], nr: [] };
  }
}

/** تردد شفناه شغال (أساسي أو مدموج) على هالشبكة — نضيفه لقائمتها */
export async function learnOperatorBands(routerId: string, lte: number[], nr: number[]): Promise<void> {
  try {
    const k = (await AsyncStorage.getItem(routerKey(routerId))) as OpKey | null;
    if (!k || !OP_DEFAULT[k]) return;
    const cur = await getLearned(k);
    const add = (have: number[], base: number[], xs: number[]) =>
      xs.filter(b => Number.isFinite(b) && b > 0 && !have.includes(b));
    // ٢١ نوفمبر: نحفظ كل اللي شفناه (حتى اللي في القائمة الثابتة) — المُحسّن يجرّب بس اللي انشاف فعلاً
    const nl = add(cur.lte, [], lte);
    const nn = add(cur.nr, [], nr);
    if (!nl.length && !nn.length) return;
    await AsyncStorage.setItem(learnKey(k), JSON.stringify({ lte: [...cur.lte, ...nl], nr: [...cur.nr, ...nn] }));
  } catch {}
}

/** الترددات اللي شفناها فعلاً شغالة على شبكة هالراوتر (بدون القائمة الثابتة) — للمُحسّن والتحسين التلقائي */
export async function seenOperatorBands(routerId: string): Promise<OpBands> {
  try {
    const k = (await AsyncStorage.getItem(routerKey(routerId))) as OpKey | null;
    if (!k || !OP_DEFAULT[k]) return { lte: [], nr: [] };
    return await getLearned(k);
  } catch { return { lte: [], nr: [] }; }
}

/** نفس useOperatorBands بدون React (للمحركات) — null = ما نعرف الشبكة */
export async function operatorBands(routerId: string): Promise<OpBands | null> {
  try {
    const k = (await AsyncStorage.getItem(routerKey(routerId))) as OpKey | null;
    if (!k || !OP_DEFAULT[k]) return null;
    const l = await getLearned(k);
    const uniq = (xs: number[]) => [...new Set(xs)];
    return { lte: uniq([...OP_DEFAULT[k].lte, ...l.lte]), nr: uniq([...OP_DEFAULT[k].nr, ...l.nr]) };
  } catch { return null; }
}

/** شبكة الراوتر وتردداتها (الافتراضية + اللي تعلمناها). null = ما نعرف الشبكة → نعرض الكل */
export function useOperatorBands(routerId?: string): { key: OpKey; name: string; bands: OpBands } | null {
  const [v, setV] = useState<{ key: OpKey; name: string; bands: OpBands } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!routerId) return;
      try {
        const k = (await AsyncStorage.getItem(routerKey(routerId))) as OpKey | null;
        if (!k || !OP_DEFAULT[k]) return;
        const l = await getLearned(k);
        const uniq = (xs: number[]) => [...new Set(xs)];
        if (alive) setV({ key: k, name: OP_NAME[k], bands: { lte: uniq([...OP_DEFAULT[k].lte, ...l.lte]), nr: uniq([...OP_DEFAULT[k].nr, ...l.nr]) } });
      } catch {}
    })();
    return () => { alive = false; };
  }, [routerId]);
  return v;
}
