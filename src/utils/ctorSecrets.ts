/**
 * صفحات هواوي ONT (.asp) تكتب الكلمات مواضع بدون اسم: new stPreSharedKey("…PreSharedKey.1","كلمة الواي فاي","")
 * فالإخفاء بالاسم (key=…) ما يشوفها. نعرف الموضع من تعريف الدالة في نفس الملف، أو من اسمها لو التعريف مو معها.
 * نفس المنطق في live-server/mcp/bandly_mcp.py (scrub_ctors).
 */
const ARG = /pass|pwd|psk|^kpp$|secret|(^|_|wep|wpa|radius)key$|radiuskey/i;
const NOT_ARG = /index|enable|flag|mode|level|len|policy|time/i;
const CTOR = /presharedkey|wepkey|password|passwd|psk/i;
// الفاصلة إجبارية بين القيم — وإلا الـ regex يعلّق على الأسماء الطويلة
const VAL = `"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'|[\\w.+-]+`;
const NEW = new RegExp(`\\bnew\\s+(\\w+)\\s*\\((\\s*(?:${VAL})\\s*(?:,\\s*(?:${VAL})\\s*)*)\\)`, 'g');
const MASK = '«محذوف»';

export function scrubCtors(text: string): string {
  if (!/\bnew\s+\w+\s*\(\s*["']/.test(text)) return text;
  const at = new Map<string, Set<number>>();
  for (const m of text.matchAll(/function\s+(\w+)\s*\(([^)]*)\)/g)) {
    const hit = m[2].split(',').map((a, i) => (ARG.test(a.trim()) && !NOT_ARG.test(a) ? i : -1)).filter(i => i > 0);
    if (hit.length) at.set(m[1], new Set(hit));
  }
  return text.replace(NEW, (all, name: string, args: string) => {
    const pos = at.get(name), byName = CTOR.test(name);
    if (!pos && !byName) return all;
    let i = -1;
    const out = args.replace(new RegExp(VAL, 'g'), v => {
      i++;
      const s = v.slice(1, -1);
      if (!/^["']/.test(v) || !(pos?.has(i) || (byName && i > 0)) || !s || /^\*+$/.test(s)) return v;
      return v[0] + MASK + v[0];
    });
    return all.slice(0, all.length - args.length - 1) + out + ')';
  });
}
