/**
 * يفحص الراوتر مرة كل أسبوع: معدّل أو لا، ووش فيه من برامج تفيدنا (drivers/mods.ts). قراءة بس.
 * النتيجة تنحفظ على الجوال (تطلع في «مزايا تجريبية») وسطر إحصائي للرسيفر (mod:<النوع>) بدون أي رقم تعريف.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SavedRouter } from '../store/routers';
import type { RouterDriver } from '../drivers/types';
import { ModInfo, isLuciLogin, modLine } from '../drivers/mods';
import { http } from '../drivers/http';
import { isLanHost } from '../utils/host';
import { reportStat } from './errors';
import { diag } from './diag';

const WEEK = 7 * 86_400_000;
const key = (id: string) => `bandly.mods.${id}`;
/** هواوي: صفحة المطوّر لها فحصها (hw-dev)، والجلسة حساسة لأي طلب زايد · الباقي مو راوتر حقيقي أو OpenWrt أصلاً */
const NO_PROBE = ['huawei-lte', 'luci', 'demo', 'device', 'unknown', 'tplink-deco', 'tplink-ax', 'zlt', 'zlt-vue', 'hgont', 'ztont', 'ztlua', 'mikrotik', 'miwifi'];

export async function savedMods(id: string): Promise<ModInfo | null> {
  try { return (JSON.parse((await AsyncStorage.getItem(key(id))) || 'null'))?.info ?? null; } catch { return null; }
}

/** صفحة OpenWrt مخفية ورا واجهة الشركة؟ */
async function hiddenLuci(host: string): Promise<ModInfo | null> {
  const h = host.replace(/^https?:\/\//i, '').replace(/[/:].*$/, '');
  if (!isLanHost(h)) return null;
  for (const port of ['', ':8080']) {
    try {
      const r = await http(`http://${h}${port}/cgi-bin/luci`, { credentials: 'omit' } as any, 3000);
      if (isLuciLogin(await r.text())) return { kind: 'hidden-luci', tools: [], other: port ? ['8080'] : [] };
    } catch {}
  }
  return null;
}

const running = new Set<string>();
export async function scanMods(r: SavedRouter, d: RouterDriver): Promise<void> {
  if (running.has(r.id)) return;
  running.add(r.id);
  try {
    const old = JSON.parse((await AsyncStorage.getItem(key(r.id))) || 'null');
    if (old && Date.now() - old.at < WEEK) return;
    const info = d.getMods ? await d.getMods() : NO_PROBE.includes(d.id) ? null : await hiddenLuci(r.host);
    await AsyncStorage.setItem(key(r.id), JSON.stringify({ at: Date.now(), info }));
    if (!info) return;
    diag(`[mods] ${info.kind}: ${modLine(info)}`);
    await reportStat(`mod:${info.kind}`, modLine(info), r.driverName);
  } catch {} finally { running.delete(r.id); }
}
