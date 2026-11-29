/**
 * زيكسل NR5103EV2 (فيديو عضو ١٥ نوفمبر): INTF_Current_Band و INTF_RFCN (وأحياناً PCI) تجي **قائمة** للدمج كله
 * — مثلاً RFCN "1850,40590,40392,647424" = B3 + B41 + B41 + n78. كنا ناخذ آخر رقم في النص ← «B78» بدل B3،
 * والقناة تطلع القائمة كاملة. هنا: أول عنصر = الأساسي، والباقي نواقل ثانوية (التردد من الاسم، وإلا من رقم القناة).
 * بدون react-native — ينختبر في node.
 */
import { bandOfArfcn } from '../../utils/arfcn';

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
export const zxList = (v: unknown) => str(v).split(/[,;]/).map(x => x.trim()).filter(Boolean);
const isNr = (tok: string) => /NR|^n\d/i.test(tok);
const bandNum = (tok: string) => { const m = tok.match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : undefined; };

export interface ZxCell { tech: 'LTE' | 'NR'; band?: number; arfcn?: string; pci?: string }

/** كل النواقل من القوائم (أول واحد = الأساسي) */
export function zxCells(c: Record<string, any>): ZxCell[] {
  const bands = zxList(c.INTF_Current_Band), rfcns = zxList(c.INTF_RFCN), pcis = zxList(c.INTF_PhyCell_ID);
  const n = Math.max(bands.length, rfcns.length);
  const out: ZxCell[] = [];
  for (let i = 0; i < n; i++) {
    const tok = bands[i] ?? '';
    const ar = rfcns[i];
    const arN = ar !== undefined ? Number(ar) : NaN;
    // بدون اسم تردد: القناة الكبيرة (أكبر من 100000) = 5G
    const tech: 'LTE' | 'NR' = tok ? (isNr(tok) ? 'NR' : 'LTE') : arN > 100000 ? 'NR' : 'LTE';
    const band = (tok ? bandNum(tok) : undefined) ?? (Number.isFinite(arN) ? bandOfArfcn(tech, arN) : undefined);
    out.push({ tech, band, arfcn: ar, pci: pcis.length > 1 ? pcis[i] : i === 0 ? pcis[0] : undefined });
  }
  return out;
}

/** الأساسي: أول خلية 4G (لو الأول 5G وما فيه 4G = SA) */
export function zxPcc(c: Record<string, any>): ZxCell | null {
  const cells = zxCells(c);
  return cells[0] ?? null;
}

/**
 * NR5103EV2 في NSA (عضو ٢٨ نوفمبر: الأساسي 5G عنده n78 والثانوي n41، والتطبيق يعرض n41 أساسي ويخفي n78):
 * صفحة الراوتر نفسها ما تعرض NSA_Band — تعرض قائمة INTF_Current_Band وتحتها «RSRP-NSA» بدون تردد.
 * يعني ترتيب القائمة هو المرجع: أول 5G فيها = الأساسي 5G (ومعه قراءات NSA)، والباقي ثانوي.
 * يرجع null لو القائمة ما فيها 5G والأساسي 4G (NR5103E العادي / FWA505 — ما يتغيّر شي عندهم).
 */
export function zxNrMain(c: Record<string, any>): ZxCell | null {
  const cells = zxCells(c);
  if (!cells.length || cells[0].tech !== 'LTE') return null;
  return cells.slice(1).find(x => x.tech === 'NR' && x.band) ?? null;
}

/** TAC من cellwan_status (INTF_TAC — 0 = فاضي) — للمسافة الحقيقية لبرجك (٢٩ نوفمبر، عضو NR5103EV2) */
export const zxTac = (c: any): string | undefined => {
  const t = Number(c?.INTF_TAC);
  return Number.isFinite(t) && t > 0 ? String(Math.round(t)) : undefined;
};


/** cellwan_mapn ← قائمة APN (٢٩ نوفمبر) — Index من الراوتر أو ترتيبه +١ */
export function zxApns(list: any[]): { index: string; name: string; apn: string; username?: string; authMode?: string; ipType?: string; current: boolean; readOnly?: boolean }[] {
  return (Array.isArray(list) ? list : []).map((o, i) => ({
    index: String(o?.Index ?? i + 1),
    name: `APN ${o?.Index ?? i + 1}${o?.AP_ManualAPN ? '' : ' (تلقائي)'}`,
    apn: String(o?.AP_APN ?? ''),
    username: o?.AP_Username ? String(o.AP_Username) : undefined,
    authMode: o?.AP_Auth_Type ? String(o.AP_Auth_Type) : undefined,
    ipType: o?.AP_PDP_Type ? String(o.AP_PDP_Type) : undefined,
    current: !!o?.AP_Enable,
  }));
}
const AUTHS = ['None', 'PAP', 'CHAP', 'Auto'];
/** جسم PUT لـ APN واحد — نفس الصفحة: الكائن كامل + يدوي (AP_ManualAPN) */
export function zxApnPayload(list: any[], p: { index: string; apn: string; username?: string; password?: string; authMode?: string }): Record<string, unknown> | null {
  const arr = Array.isArray(list) ? list : [];
  const i = arr.findIndex((o, k) => String(o?.Index ?? k + 1) === String(p.index));
  if (i < 0) return null;
  const o = arr[i];
  const auth = AUTHS.find(a => a.toLowerCase() === String(p.authMode ?? '').toLowerCase()) ?? o.AP_Auth_Type ?? 'None';
  return {
    ...o, Index: o.Index ?? i + 1, AP_ManualAPN: true, AP_APN: p.apn.trim(),
    AP_Username: p.username ?? o.AP_Username ?? '', ...(p.password !== undefined ? { AP_Password: p.password } : {}), AP_Auth_Type: auth,
  };
}
