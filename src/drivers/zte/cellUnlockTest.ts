/**
 * تجربة أمر الفك الرسمي على MU5001 (حسن ٢٧ ديسمبر) — على جوال المطوّر بس (utils/devLab).
 *
 * الأمر من زر «unlockCell» في صفحة ZTE المخفية js/hide/network_debug.js (MC801A وMC888):
 *   LTE_LOCK_CELL_SET بـ lte_pci_lock=1 و lte_earfcn_lock=1، وبعده إعادة تشغيل.
 * MU5001 عنده نفس الأمر بس الصفحة مو في ملفاته، فما نعتمده للأعضاء لين ينجح هنا.
 *
 * الأمان: التثبيت على الخلية اللي هو عليها الحين (حقيقية). لو 1/1 طيّح الخدمة نرجّع نثبّته عليها ونعيد التشغيل
 * قبل ما نقول «ضبط مصنع». ولو الجوال ما يوصل الراوتر نوقف وما نرسل شي.
 * الإثبات: القراءة لحالها ما تكفي (MC801A عند مستخدمين يقرا 0/0 وهو لسا مثبّت) ← نطفي تردد الخلية ونشوف ينتقل لغيرها.
 */
import { lteCell, type ZteLockData } from './lockState';

export interface UnlockIo {
  get(f: string[]): Promise<Record<string, string>>;
  act(b: Record<string, string>): Promise<string>;
  /** يعيد التشغيل وينتظره يرجع */
  reboot(): Promise<void>;
  /** الخلية الحالية وهل فيه خدمة — يرمي لو الجوال ما يوصل الراوتر */
  now(): Promise<{ up: boolean; pci: string; earfcn: string; band?: number }>;
  bandsOf(mask: string): number[];
  maskOf(bands: number[]): string;
  bandOfEarfcn(e: string): number | undefined;
  /** ترددات 4G المعروفة للراوتر — للإثبات لو العضو مثبّت على تردد واحد */
  allBands(): number[];
  sleep(ms: number): Promise<void>;
  clock(): number;
  log(s: string): void;
}
export type UnlockVerdict = 'proven' | 'likely' | 'still-locked' | 'refused' | 'recovered' | 'stuck' | 'lost';
export interface UnlockResult { verdict: UnlockVerdict; msg: string; trace: string }

export const UNLOCK_STEPS = ['نتأكد من وضع الراوتر', 'نثبّت على خليتك الحالية ونعيد التشغيل', 'نرسل أمر الفك ونعيد التشغيل', 'نثبت إنه انفك', 'نرجّع ترددات 4G مثل ما كانت'];
export const UNLOCK_NOTES = {
  reboot: 'الراوتر يعيد التشغيل. ياخذ من دقيقة إلى ٣ دقايق...',
  net: 'الراوتر رجع. ننتظر يتصل بالشبكة...',
  locked: 'الراوتر قفل الدخول مؤقتاً بعد إعادة التشغيل. ننتظره يفتح (لين ٦ دقايق)، وما فيه شي معلّق.',
  rescue: 'ما فيه خدمة بعد أمر الفك. نرجّعك على خليتك الأصلية...',
};
const ok = (s: string) => /success/i.test(s);
const stop = (m: string) => Object.assign(new Error(m + ' ما غيّرنا أي شي.'), { noChange: true });

export async function runUnlockTest(io: UnlockIo, step: (i: number) => void, note: (msg: string, extraSecs?: number) => void = () => {}): Promise<UnlockResult> {
  // النافذة كانت ساكتة دقايق وكأنها علّقت (حسن ٢٧ ديسمبر ١١:١٣ م) ← نقول وش ننتظر
  const reboot = () => { note(UNLOCK_NOTES.reboot); return io.reboot(); };
  const trace: string[] = [];
  const t = (s: string) => { trace.push(s); io.log(`[unlock-test] ${s}`); };
  const done = (verdict: UnlockVerdict, msg: string): UnlockResult => { t(verdict); return { verdict, msg, trace: trace.join(' › ') }; };
  const LTE = (pci: string, ear: string) => io.act({ goformId: 'LTE_LOCK_CELL_SET', lte_pci_lock: pci, lte_earfcn_lock: ear });
  const lock = async () => {
    const r = await io.get(['lte_pci_lock', 'lte_earfcn_lock']);
    if (r.lte_earfcn_lock === undefined) throw new Error('القراءة ناقصة');
    return `${(r.lte_pci_lock ?? '').trim()}/${(r.lte_earfcn_lock ?? '').trim()}`;
  };
  /** true = فيه خدمة · false = الراوتر يرد وبدون خدمة · null = ما نوصله */
  const up = async (ms: number): Promise<boolean | null> => {
    note(UNLOCK_NOTES.net);
    let talked = false, waited = false, end = io.clock() + ms;
    while (io.clock() < end) {
      try { const s = await io.now(); talked = true; if (s.up) return true; } catch (e) {
        // تجربة ٢٧ ديسمبر ٠٢:٣٦: بعد إعادة التشغيل LOGIN رد 5 (قفل دخول مؤقت) وحسبناه «ما نوصل الراوتر»
        if (!waited && /قفل تسجيل الدخول|محاولات كثيرة/.test(String((e as any)?.message ?? e))) { waited = true; end = Math.max(end, io.clock() + 360_000); note(UNLOCK_NOTES.locked, 300); t('الراوتر قافل الدخول مؤقتاً — ننتظره'); }
      }
      await io.sleep(3000);
    }
    return talked ? false : null;
  };
  const LOST = 'جوالك ما يوصل الراوتر، فوقفنا وما كمّلنا. ارجع لواي فاي الراوتر وشغّل التجربة مرة ثانية.';

  // ١. الوضع الحالي
  step(0);
  const r0 = await io.get(['lte_pci_lock', 'lte_earfcn_lock', 'lte_band_lock']);
  const s0 = await io.now().catch(() => null);
  if (r0.lte_earfcn_lock === undefined || !r0.lte_band_lock) throw stop('ما قدرنا نقرأ وضع الراوتر كامل.');
  if (!s0?.up || !s0.pci || !Number(s0.earfcn)) throw stop('لازم الراوتر يكون متصل على 4G قبل التجربة.');
  const bands0 = io.bandsOf(r0.lte_band_lock);
  const was = lteCell(r0 as ZteLockData);
  const [hp, he] = was !== 'off' ? was.split('/') : [s0.pci, s0.earfcn];
  t(`قبل: قفل ${was} · خلية ${s0.pci}/${s0.earfcn} · ${bands0.map(b => 'B' + b).join('+')}`);

  // ٢. نثبّت (لو مو مثبّت أصلاً)
  step(1);
  let held = was !== 'off';   // الراوتر نفسه يقول إنه مثبّت بعد إعادة التشغيل
  if (was === 'off') {
    const out = await LTE(hp, he);
    if (!ok(out)) return done('refused', `الراوتر ما قبل التثبيت نفسه (${out.slice(0, 60)})، فما قدرنا نجرّب الفك.`);
    let l = await lock();
    for (let i = 0; i < 5 && l !== `${hp}/${he}`; i++) { await io.sleep(2000); l = await lock(); }
    t(`تثبيت ${hp}/${he} ← يقرا ${l}`);
    await reboot();
    const u = await up(60_000);
    t(`بعد التشغيل: ${u === null ? 'ما نوصله' : u ? 'متصل' : 'بدون خدمة'}`);
    if (u === null) return done('lost', `${LOST} الراوتر الحين مثبّت على خليتك ${hp}.`);
    const l2 = await lock().catch(() => '؟');
    held = l2 === `${hp}/${he}`;
    t(`القفل بعد التشغيل: ${l2}`);
  }

  // ٣. الفك
  step(2);
  const out = await LTE('1', '1');
  if (!ok(out)) return done('refused', `الراوتر رفض أمر الفك 1/1 (${out.slice(0, 60)}). هو الحين مثبّت على خليته ${hp}، وما يفكه إلا ضبط المصنع.`);
  t(`1/1 ← يقرا ${await lock().catch(() => '؟')}`);
  await reboot();
  const u1 = await up(90_000);
  const l1 = await lock().catch(() => '؟');
  t(`بعد الفك والتشغيل: ${u1 === null ? 'ما نوصله' : u1 ? 'متصل' : 'بدون خدمة'} · يقرا ${l1}`);
  if (u1 === null) return done('lost', LOST);
  if (!u1) {
    note(UNLOCK_NOTES.rescue, 180);
    // الراوتر حسبها خلية حقيقية ← نرجّعه على خليته بدل ما يعلق
    const back = await LTE(hp, he).catch(() => '');
    t(`إنقاذ ${hp}/${he}: ${ok(back) ? 'انقبل' : 'انرفض'}`);
    if (ok(back)) {
      await io.reboot();
      if (await up(90_000)) return done('recovered', `أمر الفك 1/1 ما نفع: راحت الخدمة، ورجّعناك مثبّت على خليتك ${hp} والنت شغال. ما يفكه إلا ضبط المصنع.`);
    }
    return done('stuck', 'أمر الفك 1/1 ما نفع والراوتر بدون خدمة. يحتاج ضبط مصنع.');
  }

  // ٤. الإثبات: نطفي تردد الخلية ← لو انتقل لخلية ثانية فهو انفك فعلاً
  const hb = io.bandOfEarfcn(he);
  const own = bands0.filter(b => b !== hb);
  const others = own.length ? own : io.allBands().filter(b => b !== hb);
  if (!hb || !others.length) return done('likely', 'الخدمة رجعت بعد أمر الفك، بس ما فيه تردد ثاني نتأكد فيه إنه انفك فعلاً.');
  step(3);
  let moved = '';
  const cut = await io.act({ goformId: 'BAND_SELECT', is_gw_band: '0', gw_band_mask: '0', is_lte_band: '1', lte_band_mask: io.maskOf(others) }).catch(() => '');
  if (ok(cut)) {
    for (const end = io.clock() + 60_000; io.clock() < end && !moved;) {
      await io.sleep(3000);
      const s = await io.now().catch(() => null);
      if (s?.up && s.earfcn && s.earfcn !== he && io.bandOfEarfcn(s.earfcn) !== hb) moved = `${s.pci}/${s.earfcn}`;
    }
  }
  t(`بدون B${hb}: ${ok(cut) ? moved || 'ما لقى خلية ثانية' : 'ما قبل تغيير الترددات'}`);
  // ٥. نرجّع الترددات — مهما صار
  step(4);
  let restored = !ok(cut);
  for (let i = 0; i < 4 && !restored; i++) {
    if (i) await io.sleep(4000);
    const b = await io.act({ goformId: 'BAND_SELECT', is_gw_band: '0', gw_band_mask: '0', is_lte_band: '1', lte_band_mask: io.maskOf(bands0) }).catch(() => '');
    if (!ok(b)) continue;
    await io.sleep(1500);
    const now = await io.get(['lte_band_lock']).catch(() => ({} as Record<string, string>));
    restored = io.bandsOf(now.lte_band_lock ?? '').join() === bands0.join();
  }
  const u2 = await up(60_000);
  t(`الترددات ${restored ? 'رجعت' : 'ما رجعت'} · ${u2 ? 'متصل' : 'لسا ما اتصل'}`);
  const tail = (restored ? '' : ' ⚠️ ترددات 4G ما رجعت كاملة، رجّعها من شاشة «تثبيت الترددات».') + (u2 ? '' : ' النت لسا ما رجع، انتظر دقيقة.');
  if (moved && !held) return done('likely', `الراوتر انتقل لخلية ${moved.split('/')[0]} بعد أمر الفك، بس ما شفنا القفل محفوظ قبله، فما نقدر نحسمها.${tail}`);
  if (moved) return done('proven', `✅ نجح أمر الفك: الراوتر ترك خليته ${hp} وانتقل لخلية ${moved.split('/')[0]}.${tail}`);
  if (!ok(cut)) return done('likely', `الخدمة رجعت بعد أمر الفك، بس الراوتر ما قبل تغيير الترددات عشان نتأكد.${tail}`);
  return done('still-locked', `الخدمة شغالة بعد أمر الفك، بس الراوتر ما انتقل لخلية ثانية. يا إنه لسا مثبّت على ${hp}، أو ما فيه غير B${hb} حولك.${tail}`);
}
