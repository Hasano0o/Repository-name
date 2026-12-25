/**
 * وش المفتوح في صفحة المطوّر (developer/developermode-featureswitch) — سطر إحصائي بدون أي رقم تعريف.
 * أسماء المفاتيح من صفحة هواوي نفسها؛ القيمة '1' = مفتوح.
 */
export function hwDevKeys(xml: string): string[] {
  const out: string[] = [];
  for (const m of String(xml ?? '').matchAll(/<(\w+)>\s*1\s*<\/\1>/g)) if (/_enable$/.test(m[1])) out.push(m[1].replace(/_enable$/, ''));
  return [...new Set(out)].sort();
}

/** «H155-383 · 11.0.5.1 · 42001 · مفتوح: lockband,net_mode · الدخول: open» */
export function hwDevLine(model: string, sw: string | undefined, plmn: string, keys: string[], login: string): string {
  // المشغّل = MCC+MNC بس (٥–٦ أرقام). أي شي أطول ما ينكتب
  const op = /^\d{5,6}$/.test(plmn) ? plmn : '؟';
  return `${model.slice(0, 30)} · ${(sw || '؟').slice(0, 40)} · ${op} · مفتوح: ${keys.join(',') || 'ولا شي'}${login ? ` · الدخول: ${login}` : ''}`;
}
