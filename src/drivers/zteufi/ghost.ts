/**
 * «جلسة وهمية» — نفس اللي انحلت في zte/index.ts (٢٦ ديسمبر): loginfo = "ok" والقراءات كلها فاضية بعد قفل التطبيق
 * (الكوكيز راحت والراوتر لسا يعرف الجوال) ← لازم دخول حقيقي بدل ما نتخطاه.
 */
import { diag } from '../../services/diag';

const at = new Map<string, number>();
const blind = new Set<string>();
export const GHOST_KEYS = ['nv_rsrp', 'lte_rsrp', 'nv_pci', 'nv_arfcn', 'lte_band', 'rssi', 'nv_cellid', 'cell_id', 'network_provider'];
type Get = (f: string[]) => Promise<Record<string, string>>;

async function empty(get: Get): Promise<boolean> {
  try {
    const r = await get([...GHOST_KEYS, 'modem_main_state']);
    if (r.modem_main_state && r.modem_main_state !== 'modem_init_complete') return false;   // لسا يقلع / شريحة
    return GHOST_KEYS.every(k => !r[k]);
  } catch { return false; }
}
/** loginfo=ok — نصدّقه؟ (دخول بسببها مرة بالدقيقة بالكثير) */
export async function ghostSession(host: string, get: Get): Promise<boolean> {
  if (blind.has(host) || Date.now() - (at.get(host) ?? 0) < 60_000 || !(await empty(get))) return false;
  at.set(host, Date.now());
  diag('[zte-ufi] loginfo=ok بس القراءات فاضية ← دخول من جديد');
  return true;
}
/** بعد دخول ناجح: لسا فاضية = الراوتر كذا (بدون شريحة مثلاً) ← ما نعيد الدخول بسببها */
export async function ghostSettled(host: string, get: Get): Promise<void> {
  if (await empty(get)) blind.add(host);
}
