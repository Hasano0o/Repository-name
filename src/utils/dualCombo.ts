/**
 * «الاثنين مع بعض» في دمج 4G المزدوج: B3+B3+B40+B40 بدل تردد واحد (طلب حسن ٢٢ ديسمبر).
 * التثبيت يحدد الترددات المسموحة بس — البرج هو اللي يقرر كم قناة يدمج. عشان كذا نجرّب ونقيس، ما نفترض.
 * بدون react-native (tests/dualCombo.test.ts).
 */
export interface DualRow { band: number; count: number; bw?: number; sinr?: number; mbps?: number }
export interface DualPlan {
  bands: number[];
  /** كم قناة نتوقع لو اندمج كل شي */
  want: number;
  /** «ثانوي بس» للأضعف نقاءً — بس لراوترات bandRoles، عشان الأساسي يكون على الأنقى */
  roles?: { lteScell: number[] };
}

/** أوسع ترددين نجح دمجهم؛ أقل من اثنين = ما فيه شي نجمعه */
export function dualPlan(rows: DualRow[], bandRoles: boolean): DualPlan | null {
  const ok = rows.filter(r => r.count >= 2).sort((a, b) => (b.bw ?? 0) - (a.bw ?? 0)).slice(0, 2);
  if (ok.length < 2) return null;
  const [p, s] = [...ok].sort((a, b) => (b.sinr ?? -99) - (a.sinr ?? -99));
  const known = p.sinr !== undefined && s.sinr !== undefined;
  return {
    bands: [p.band, s.band],
    want: ok.reduce((n, r) => n + r.count, 0),
    ...(bandRoles && known ? { roles: { lteScell: [s.band] } } : {}),
  };
}

/** النواقل اللي مسكها فعلاً من الترددين. merged = الترددين الاثنين شغالين مع بعض */
export function dualSeen(carriers: { band: number; bandwidth?: number; role: string }[], bands: number[]) {
  const list = carriers.filter(c => bands.includes(c.band));
  const bw = list.reduce((n, c) => n + (c.bandwidth ?? 0), 0);
  return {
    count: list.length,
    bw: bw || undefined,
    merged: bands.every(b => list.some(c => c.band === b)),
    primary: list.find(c => c.role === 'PCC')?.band,
    names: list.map(c => `B${c.band}`).join('+'),
  };
}

/** أسرع من أفضل تردد لحاله؟ لازم فرق ١٠٪ (القياس يتذبذب). unknown = ما انقاس، فما ننصح */
export function dualVerdict(combo: number | undefined, solo: (number | undefined)[]): 'better' | 'same' | 'worse' | 'unknown' {
  if (!combo || !solo.length || solo.some(x => !x)) return 'unknown';
  const best = Math.max(...(solo as number[]));
  return combo >= best * 1.1 ? 'better' : combo <= best * 0.9 ? 'worse' : 'same';
}
