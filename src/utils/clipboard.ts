import { Clipboard, Platform } from 'react-native';

/** ينسخ نص للحافظة — على الجوال من RN نفسه (موجود بالنسخ القديمة)، وعلى الويندوز من المتصفح */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    } else {
      Clipboard.setString(text);
    }
    return true;
  } catch {
    return false;
  }
}

/** يقرأ نص من الحافظة (٦ ديسمبر — زر «الصق» لمفتاح الفني). فشل/ما فيه = '' */
export async function pasteText(): Promise<string> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) return (await navigator.clipboard.readText()) || '';
    return (await Clipboard.getString()) || '';
  } catch {
    return '';
  }
}

/** مفتاح الفني من أي نص («مفتاح الفني في Bandly: T1A2B3C4D») */
export function techKeyIn(text: string): string | null {
  const m = String(text || '').toUpperCase().match(/\bT[0-9A-F]{8}\b/);
  return m ? m[0] : null;
}
