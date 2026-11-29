/* ═══ التجوال المحلي ═══
 * في القرى اللي ما تغطيها شركة الشريحة، الشريحة تشتغل على برج شركة ثانية (اتفاقية التجوال المحلي —
 * هيئة الاتصالات ٢٠٢١، مجاناً وبسعر شركتك). الأبراج والترددات اللي يشوفها الراوتر وقتها تتبع
 * الشبكة اللي هو عليها، مو شركة الشريحة.
 * نقرر من: علامة التجوال من الراوتر + رمز شبكة الشريحة (أول ٥ أرقام من IMSI) + رمز الشبكة الحالية. */

export type SaOp = 'zain' | 'mobily' | 'stc';

const PLMN: Record<string, SaOp> = { '42001': 'stc', '42003': 'mobily', '42004': 'zain' };
export const SA_OP_NAME: Record<SaOp, string> = { zain: 'زين', mobily: 'موبايلي', stc: 'stc' };

/** MCC + MNC (السعودي خانتين) ← «42004» */
export function plmnOf(mcc?: string | number, mnc?: string | number): string | undefined {
  const a = String(mcc ?? '').trim();
  const b = String(mnc ?? '').trim();
  if (!/^\d{3}$/.test(a) || !/^\d{1,3}$/.test(b)) return undefined;
  return a + (b.length === 1 ? '0' + b : b);
}

/** رمز PLMN أو اسم الشبكة ← الشركة */
export function opOf(v?: string | null): SaOp | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const digits = s.replace(/\D/g, '');
  if (digits.length >= 5 && PLMN[digits.slice(0, 5)]) return PLMN[digits.slice(0, 5)];
  const n = s.toLowerCase();
  if (/zain|زين/.test(n)) return 'zain';
  if (/mobily|موبايلي|etihad|etisalat/.test(n)) return 'mobily';
  if (/\bstc\b|sawa|al ?jawal|الاتصالات السعودية|سوا/.test(n)) return 'stc';
  return null;
}

export interface RoamingInput {
  /** علامة الراوتر: true تجوال · false شبكتك · undefined ما يعطيها */
  flag?: boolean;
  /** مدى التجوال لو الراوتر يقوله (ZTE: Internal = محلي · International = دولي) */
  scope?: 'national' | 'international';
  /** IMSI أو أول ٥ أرقام منه */
  home?: string;
  /** رمز الشبكة الحالية أو اسمها */
  serving?: string;
}

export interface RoamingInfo {
  roaming: boolean;
  scope?: 'national' | 'international';
  homeOp?: SaOp;
  servingOp?: SaOp;
}

/** null = ما نقدر نحكم */
export function decideRoaming(i: RoamingInput): RoamingInfo | null {
  const homeOp = opOf(i.home?.replace(/\D/g, '').slice(0, 5)) ?? undefined;
  const servingOp = opOf(i.serving) ?? undefined;
  // الشركتين معروفة ← المقارنة أصدق من العلامة (بعض الفيرموير يعلّم التجوال غلط)
  if (homeOp && servingOp) {
    return homeOp === servingOp
      ? { roaming: false, homeOp, servingOp }
      : { roaming: true, scope: 'national', homeOp, servingOp };
  }
  if (i.flag === undefined) return null;
  if (!i.flag) return { roaming: false, homeOp, servingOp };
  // شبكة سعودية حالية ← محلي
  const scope = i.scope ?? (servingOp ? 'national' : undefined);
  return { roaming: true, scope, homeOp, servingOp };
}

/** جملة البانر — null لو مو تجوال محلي */
export function roamingLine(r: RoamingInfo | null | undefined): { title: string; sub: string } | null {
  if (!r?.roaming) return null;
  if (r.scope === 'international') {
    return { title: 'شريحتك على تجوال دولي', sub: 'الأبراج اللي تشوفها لشبكة برا السعودية — انتبه لتكلفة البيانات.' };
  }
  const on = r.servingOp ? SA_OP_NAME[r.servingOp] : 'شبكة ثانية';
  const sim = r.homeOp ? `شريحتك ${SA_OP_NAME[r.homeOp]} ` : 'شريحتك ';
  return {
    title: `تجوال محلي: ${sim}شغالة على أبراج ${on}`,
    sub: `شركتك ما تغطي هنا، فالراوتر متصل على أبراج ${on} مجاناً وبسعر شركتك. الأبراج والترددات تحت تبع ${on}، والتثبيت ممكن يرجّعك لشبكة شركتك لو ظهرت.`,
  };
}
