/**
 * حالة الشريحة من modem_main_state (ملف صافي — tests/zteSimState.test.ts).
 * القيم من service.js في ملفات أعضاء ZTE: H() تستثني modem_sim_undetected/modem_waitpin/modem_waitpuk من «متصل»،
 * وفك القفل (UNLOCK_NETWORK) ينتظر لين تطلع من modem_imsi_waitnck.
 */
export type SimState = 'absent' | 'pin' | 'puk' | 'nck';

export function zteSimState(v: unknown): SimState | undefined {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'modem_sim_undetected' || s === 'modem_undetected' || s === 'modem_sim_destroy') return 'absent';
  if (s === 'modem_waitpin') return 'pin';
  if (s === 'modem_waitpuk') return 'puk';
  if (s === 'modem_imsi_waitnck') return 'nck';
  return undefined;
}
