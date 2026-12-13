/**
 * بوابة Bandly Pro (١٣ ديسمبر ٢٠٢٦) — كل الشاشات والمهام تسأل هنا.
 * الاشتراكات طافية (bandly-pro.json on=false / بناء قديم بدون المكتبة) ← كل شي يمر مثل قبل.
 */
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { current, onPro, proNow } from '../services/pro';
import type { ProFeature, ProState } from '../utils/proCore';

export class ProRequired extends Error {
  feature: ProFeature;
  constructor(f: ProFeature) {
    super('هذي من مزايا Bandly Pro — اشترك عشان تفتحها');
    this.name = 'ProRequired';
    this.feature = f;
  }
}

/** يقدر يستخدم الميزة؟ (بدون شاشة) — للمهام بالخلفية */
export const hasPro = (): boolean => current().pro;

/** للمهام بالخلفية (يحمّل المحفوظ أول) */
export const hasProAsync = async (): Promise<boolean> => (await proNow()).pro;

let lastOpen = 0;
/** يفتح شاشة الاشتراك (مرة كل ثانيتين بالكثير — ما تتكرر لو كذا زر انضغط) */
export function openPaywall(f: ProFeature) {
  if (Date.now() - lastOpen < 2000) return;
  lastOpen = Date.now();
  try { router.push(`/pro?f=${f}` as any); } catch {}
}

/** للأزرار: true = كمّل · false = فتحنا شاشة الاشتراك */
export function requirePro(f: ProFeature): boolean {
  if (current().pro) return true;
  openPaywall(f);
  return false;
}

/** لداخل الخدمات: يرمي ProRequired ويفتح شاشة الاشتراك */
export function assertPro(f: ProFeature) {
  if (current().pro) return;
  openPaywall(f);
  throw new ProRequired(f);
}

export function usePro(): ProState {
  const [s, set] = useState<ProState>(current);
  useEffect(() => onPro(set), []);
  return s;
}
