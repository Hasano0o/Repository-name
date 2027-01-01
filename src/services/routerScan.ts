/**
 * يدوّر على الراوتر اللي الجوال متصل فيه (بدون دخول ولا كلمة) — المنطق في src/utils/routerScanCore.ts.
 * التطبيق ما يعرف بوابة الشبكة من الجوال بدون مكتبة أصلية، فنسأل العناوين الشائعة (ROUTER_HOSTS).
 */
import { ROUTER_HOSTS } from '../utils/routerHosts';
import { orderHits, sameHost, scanPasses } from '../utils/routerScanCore';
import { detectDriver } from '../drivers/registry';
import { isAtsError } from '../drivers/http';
import { dropBody } from '../utils/drain';

async function probePath(h: string, path: string, ms: number, scheme: 'http' | 'https' = 'http'): Promise<string | null> {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(`${scheme}://${h}${path}`, { signal: c.signal });
    let to = h;
    try { to = new URL(r.url).hostname || h; } catch {}
    dropBody(r);
    return to.toLowerCase();
  } catch (e) { return isAtsError(e) ? h.toLowerCase() : null; } finally { clearTimeout(t); }
}

/** «/» و صفحة هواوي (H112 ما يرد على «/») و https (ZLT نسخة du) — أول واحد يرد يكفي */
async function answers(h: string, ms: number): Promise<boolean> {
  const a = probePath(h, '/', ms);
  const b = probePath(h, '/html/home.html', ms);
  const c = probePath(h, '/', ms, 'https');
  const first = (await Promise.race([a, b])) ?? (await a) ?? (await b) ?? (await c);
  return sameHost(h, first);
}

/** كل اللي يرد، بالأولوية. prefer = عنوان معروف من قبل (يتجرّب أول) */
export async function scanRouters(prefer?: string, ms = 1800): Promise<string[]> {
  const [first, rest] = scanPasses(ROUTER_HOSTS, prefer);
  const run = async (list: string[]) => orderHits(list, await Promise.all(list.map(async h => ((await answers(h, ms)) ? h : null))));
  const hits = await run(first);
  return hits.length ? hits : run(rest);
}

/** اسم الموديل من الراوتر نفسه (بدون دخول) — null لو ما عرفناه */
export async function guessModel(host: string, ms = 8000): Promise<string | null> {
  const job = (async () => {
    const d = await detectDriver(host).catch(() => null);
    if (!d || (d as any).id === 'unknown') return null;
    let name: string | null = (d as any).name ?? null;
    if (d.identify) {
      try { (d as any).host = (d as any).host ?? host; const m = await d.identify(); if (m?.label) name = m.label; } catch {}
    }
    return name;
  })();
  return Promise.race([job.catch(() => null), new Promise<null>(r => setTimeout(() => r(null), ms))]);
}
