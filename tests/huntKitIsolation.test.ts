/**
 * عزل Bandly UI Kit (الصيد) — طلب حسن ١٢ ديسمبر: «لا تدمج في شاشات الإنتاج إلا بعد موافقتي»،
 * و«لا تستبدل الوظائف الحقيقية ببيانات وهمية».
 *  • src/ui/hunt/demo.ts ما يستورده إلا المعرض app/hunt-kit.tsx.
 *  • المكتبة src/ui/hunt ما تنستورد في أي شاشة غير المعرض — لما يوافق حسن على تركيبها في شاشة،
 *    تنضاف للقائمة APPROVED بنفس الـ commit.
 *  • المكتبة نفسها ما تقرأ راوتر/حساس/تخزين (عرض بس).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: (m: string) => any;
declare const process: { cwd(): string };
const fs = require('fs');
const path = require('path');
const ROOT = process.cwd();
const APPROVED: string[] = ['app/hunt-kit.tsx'];

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }) as { name: string; isDirectory(): boolean }[]) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(tsx?|jsx?)$/.test(e.name)) out.push(rel.split(path.sep).join('/'));
  }
  return out;
}
const files = [...walk('app'), ...walk('src')].filter(f => !f.startsWith('src/ui/hunt/'));
const importsOf = (f: string): string[] => [...(fs.readFileSync(path.join(ROOT, f), 'utf8') as string).matchAll(/from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1] ?? m[2]);

test('بيانات العرض (demo.ts) ما تنستورد إلا في المعرض', () => {
  const bad = files.filter(f => f !== 'app/hunt-kit.tsx' && importsOf(f).some(i => /ui\/hunt\/demo$/.test(i)));
  assert.deepEqual(bad, []);
});

test('المكتبة ما انركّبت في شاشات الإنتاج بدون موافقة', () => {
  const bad = files.filter(f => !APPROVED.includes(f) && importsOf(f).some(i => /(^|\/)ui\/hunt(\/|$)/.test(i)));
  assert.deepEqual(bad, []);
});

test('المكتبة عرض بس: ما تستورد درايفرات/جلسات/تخزين/حساسات/خدمات', () => {
  const lib = walk('src/ui/hunt');
  const bad: string[] = [];
  for (const f of lib) for (const i of importsOf(f)) {
    if (/drivers\/|store\/|services\/|expo-sensors|expo-location|async-storage|\/tasks\//.test(i)) bad.push(`${f} ← ${i}`);
  }
  assert.deepEqual(bad, []);
});
