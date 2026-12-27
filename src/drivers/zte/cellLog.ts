/**
 * سجل تثبيت/فك الخلية على ZTE (حسن ٢٧ ديسمبر) — سطر واحد فيه القصة كاملة: الموديل · الفيرموير · القفل قبل ·
 * الأمر ورد الراوتر · القراءة بعده · إعادة التشغيل · رجعت الخدمة؟ · وين وقف.
 * الدرايفر ما يعرف الشبكة ولا الواجهة — app/_layout يركّب المرسل (setCellReporter).
 */
export type CellStage = 'ok' | 'refused' | 'readback' | 'no-service' | 'no-answer' | 'home';
export interface CellEvent {
  op: 'lock' | 'unlock';
  tech: string;
  ok: boolean;
  stage: CellStage;
  model: string;
  fw: string;
  secs: number;
  trace: string;
}
let send: ((e: CellEvent) => void) | null = null;
export function setCellReporter(f: ((e: CellEvent) => void) | null) { send = f; }

export class CellTrace {
  private lines: string[] = [];
  private t0 = Date.now();
  private ended = false;
  constructor(private op: 'lock' | 'unlock', private tech: string, private model: string, private fw: string) {}
  note(s: string) { this.lines.push(s.replace(/\s+/g, ' ').slice(0, 90)); }
  end(stage: CellStage) {
    if (this.ended) return;
    this.ended = true;
    try {
      send?.({ op: this.op, tech: this.tech, ok: stage === 'ok', stage, model: this.model, fw: this.fw, secs: Math.round((Date.now() - this.t0) / 1000), trace: this.lines.join(' › ') });
    } catch {}
  }
}
/** سطر التقرير (errors.jsonl يقص عند ٣٠٠) */
export const cellLine = (e: CellEvent) => `${e.tech} ${e.stage} · ${e.model} · ${e.fw} · ${e.secs}ث · ${e.trace}`;
