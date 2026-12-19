/**
 * «حجب التطبيقات» (قسم العائلة، ١٩ ديسمبر ٢٠٢٦) — منطق صافي (tests/appBlock.test.ts).
 * الحجب = نطاقات التطبيق في «فلتر المواقع» حق الراوتر نفسه (setUrlBlocks — هواوي security/url-filter · ZTE websURLFilters).
 * - هواوي: لكل جهاز (macs) أو الكل (macs فاضية — نص صفحته: «When disabled, domain filter applies to all devices»).
 * - هواوي القديم (url_devmac_enable مو 1 في security/feature-switch) وباقي العوائل (drivers/urlFilter.ts): على البيت كله.
 * - ZTE: على البيت كله، و١٠ خانات بالكثير (urlFilterMax في config.js) ← ناخذ أهم نطاقين لكل تطبيق.
 * المواقع اللي أضافها العضو بيده (مركز التحكم) ما نلمسها.
 * ⚠️ ما نضيف نطاق قصير مثل x.com أو t.me: لو الراوتر يطابق جزء من الاسم ينحجب netflix.com وغيره.
 */
export interface UrlBlock { url: string; macs: string[] }
export interface BlockApp { id: string; name: string; color: string; icon: string; domains: string[]; weak?: boolean }

/** أول نطاق = الأساسي: منه نعرف هل التطبيق محجوب */
export const APPS: BlockApp[] = [
  { id: 'whatsapp', name: 'واتساب', color: '#16a34a', icon: 'call', domains: ['whatsapp.net', 'whatsapp.com'] },
  { id: 'snapchat', name: 'سناب شات', color: '#eab308', icon: 'camera', domains: ['snapchat.com', 'sc-gw.com', 'sc-cdn.net'] },
  { id: 'tiktok', name: 'تيك توك', color: '#111827', icon: 'video', domains: ['tiktokv.com', 'tiktok.com', 'tiktokcdn.com', 'byteoversea.com'] },
  // تيليجرام يتصل بأرقام آي بي مباشرة ← حجب الاسم غالباً ما يكفي
  { id: 'telegram', name: 'تيليجرام', color: '#0ea5e9', icon: 'send', domains: ['telegram.org', 'telegram.me'], weak: true },
  { id: 'discord', name: 'ديسكورد', color: '#4f46e5', icon: 'game', domains: ['discord.com', 'discord.gg', 'discordapp.com'] },
  { id: 'x', name: 'إكس', color: '#334155', icon: 'globe', domains: ['twitter.com', 'api.x.com', 'twimg.com'] },
  { id: 'youtube', name: 'يوتيوب', color: '#dc2626', icon: 'tv', domains: ['googlevideo.com', 'youtube.com', 'youtubei.googleapis.com', 'ytimg.com'] },
  { id: 'instagram', name: 'انستقرام', color: '#db2777', icon: 'star', domains: ['instagram.com', 'cdninstagram.com'] },
  { id: 'facebook', name: 'فيسبوك', color: '#2563eb', icon: 'user', domains: ['facebook.com', 'messenger.com'] },
];

/** '' = كل الأجهزة */
export type Scope = string;
const up = (m: string) => m.trim().toUpperCase();
const low = (u: string) => u.trim().toLowerCase();
const find = (list: UrlBlock[], d: string) => list.find(x => low(x.url) === d);

/** خانات قليلة ← أهم نطاقين بس */
export const domainsFor = (a: BlockApp, max?: number, noDash?: boolean) => {
  const l = noDash ? a.domains.filter(d => !d.includes('-')) : a.domains;
  return max !== undefined && max <= 16 ? l.slice(0, 2) : l;
};

/** off · on (على هالجهاز، أو على الكل لو scope فاضي) · all = محجوب على كل الأجهزة والعضو مختار جهاز */
export function appState(list: UrlBlock[], a: BlockApp, scope: Scope): 'off' | 'on' | 'all' {
  const e = find(list, a.domains[0]);
  if (!e) return 'off';
  if (!e.macs.length) return scope ? 'all' : 'on';
  return scope && e.macs.some(m => up(m) === up(scope)) ? 'on' : 'off';
}

/** القائمة الجديدة بعد تغيير تطبيقات (id ← احجب؟) لنطاق واحد. اللي ما تغيّر يبقى حرف بحرف */
export function applyApps(list: UrlBlock[], changes: Record<string, boolean>, scope: Scope, max?: number, noDash?: boolean): UrlBlock[] {
  let out = list.map(x => ({ url: x.url, macs: [...x.macs] }));
  for (const a of APPS) {
    const want = changes[a.id];
    if (want === undefined) continue;
    if (want) {
      for (const d of domainsFor(a, max, noDash)) {
        const e = find(out, d);
        if (!e) out.push({ url: d, macs: scope ? [up(scope)] : [] });
        else if (!scope) e.macs = [];
        else if (e.macs.length && !e.macs.some(m => up(m) === up(scope))) e.macs.push(up(scope));
      }
    } else {
      out = out.flatMap(e => {
        if (!a.domains.includes(low(e.url))) return [e];
        if (!scope) return e.macs.length ? [e] : [];
        // محجوب على الكل: ما ينشال عن جهاز لحاله
        if (!e.macs.length) return [e];
        const macs = e.macs.filter(m => up(m) !== up(scope));
        return macs.length ? [{ ...e, macs }] : [];
      });
    }
  }
  return out;
}

/** أسماء المحجوب على نطاق واحد (للجدول) */
export const blockedApps = (list: UrlBlock[], scope: Scope) => APPS.filter(a => appState(list, a, scope) === 'on');
/** شيل كل تطبيقات هالنطاق */
export const clearScope = (list: UrlBlock[], scope: Scope) => applyApps(list, Object.fromEntries(APPS.map(a => [a.id, false])), scope);

/** كل جهاز له حجب خاص (حتى لو مو متصل الحين) */
export function blockedMacs(list: UrlBlock[]): string[] {
  const ours = new Set(APPS.flatMap(a => a.domains));
  return [...new Set(list.filter(x => ours.has(low(x.url))).flatMap(x => x.macs.map(up)))];
}

export type Verdict = 'ok' | 'missing' | 'scope';
/** هل الراوتر حفظ اللي طلبناه؟ scope = حفظ الموقع بس على أجهزة غير المطلوبة (مثلاً على الكل) */
export function verify(want: UrlBlock[], got: UrlBlock[]): Verdict {
  if (got.length !== want.length) return 'missing';
  for (const w of want) {
    const g = find(got, low(w.url));
    if (!g) return 'missing';
    if ([...w.macs].map(up).sort().join() !== [...g.macs].map(up).sort().join()) return 'scope';
  }
  return 'ok';
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * حفظ بأمان: نقرأ القائمة الحالية ← نطبّق ← نقرأ ونتأكد ← لو ما انحفظ صح نرجّع القائمة القديمة.
 */
export async function saveBlocks<E extends { urlBlocks?: UrlBlock[]; urlBlockMax?: number }>(
  d: { getExtras?: () => Promise<E>; setUrlBlocks?: (l: UrlBlock[]) => Promise<void> },
  make: (cur: UrlBlock[], ex: E) => UrlBlock[], settleMs = 1200,
): Promise<UrlBlock[]> {
  if (!d.getExtras || !d.setUrlBlocks) throw new Error('راوترك ما يسمح بحجب المواقع من التطبيق.');
  const ex = await d.getExtras();
  const before = ex.urlBlocks;
  // ما انقرت القائمة ← ما نكتب: هواوي يستبدل القائمة كاملة ونمسح مواقع العضو
  if (!before) throw new Error('ما قدرنا نقرأ قائمة الحجب من الراوتر، فما غيّرنا شي. جرّب مرة ثانية.');
  const next = make(before, ex);
  if (verify(next, before) === 'ok') return before;
  if (ex.urlBlockMax !== undefined && next.length > ex.urlBlockMax) {
    throw new Error(`راوترك يسمح بـ ${ex.urlBlockMax} مواقع محجوبة بس، واختيارك يحتاج ${next.length}. شيل تطبيق أو موقع وجرّب. ما غيّرنا شي.`);
  }
  let why: string;
  try {
    await d.setUrlBlocks(next);
    await wait(settleMs);
    const got = (await d.getExtras()).urlBlocks ?? [];
    const v = verify(next, got);
    if (v === 'ok') return got;
    why = v === 'scope' ? 'راوترك ما طبّق الحجب على الأجهزة المختارة.' : 'الراوتر ما حفظ القائمة كاملة — ممكن وصلت الحد المسموح.';
  } catch (e: any) {
    // الدرايفر متأكد إنه ما أرسل شي ← رسالته تكفي
    if (e?.noChange && verify(before, (await d.getExtras().catch(() => null))?.urlBlocks ?? []) === 'ok') throw e;
    why = String(e?.message ?? e);
  }
  try {
    await d.setUrlBlocks(before);
    await wait(settleMs);
    if (verify(before, (await d.getExtras()).urlBlocks ?? []) === 'ok') throw Object.assign(new Error(`${why}\nرجّعنا القائمة القديمة.`), { restored: true });
  } catch (e: any) {
    if (e?.restored) throw e;
  }
  throw new Error(`${why}\nوما قدرنا نتأكد إن القائمة القديمة رجعت — شيّك على المحجوب تحت.`);
}

/** تشغيل فلتر المواقع، ونتأكد إنه اشتغل */
export async function enableFilter<E extends { urlFilterOff?: boolean }>(d: { getExtras?: () => Promise<E>; enableUrlFilter?: () => Promise<void> }, settleMs = 1200): Promise<void> {
  if (!d.getExtras || !d.enableUrlFilter) throw new Error('شغّل فلتر المواقع من صفحة الراوتر.');
  await d.enableUrlFilter();
  await wait(settleMs);
  if ((await d.getExtras()).urlFilterOff) throw new Error('الراوتر استقبل الأمر بس الفلتر باقي طافي. شغّله من صفحة الراوتر.');
}
