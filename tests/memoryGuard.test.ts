/**
 * حارس الذاكرة (طلب حسن ٢ يناير ٢٠٢٧: «ما نبي المشكلة تتكرر») — يفحص المصدر نفسه ويفشّل الاختبار لو رجع
 * نمط يملى ذاكرة أندرويد (OutOfMemoryError في 1.1.6). الحل الجاهز دايماً في src/utils/drain.ts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: (m: string) => any;
declare const process: { cwd(): string };
const fs = require('fs');
const path = require('path');
const ROOT = process.cwd();

function files(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e: any) => {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) return files(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

interface Rule { why: string; re: RegExp; allow: RegExp }
const RULES: Rule[] = [
  {
    why: 'تنزيل كامل في الذاكرة — استخدم drainGet',
    re: /\.(blob|arrayBuffer)\(\)|responseType\s*=\s*['"](blob|arraybuffer)['"]/,
    // desktop = ويندوز · speedLive يحرر بـ releaseBlob · nrprobe فرع الآيفون بس
    allow: /^src\/(desktop\/|utils\/(drain|speedLive|nrprobe)\.ts$)/,
  },
  { why: 'رفع قياس بـ fetch يبقى محجوز — استخدم pushUp', re: /(?<!\w)fetch\([^\n]*__up/, allow: /^src\/utils\/drain\.ts$/ },
  { why: 'رد الراوتر متروك بدون قراءة — لفّه بـ dropBody(await fetch(…))', re: /(^|[{;])\s*await fetch\(\s*`https?:\/\/\$\{/, allow: /^$/ },
];

export function scanSource(file: string, src: string): string[] {
  return src.split('\n').flatMap((line, i) => (/^\s*(\*|\/\/|\/\*)/.test(line) ? [] : RULES
    .filter(r => !r.allow.test(file) && r.re.test(line))
    .map(r => `${file}:${i + 1} ← ${r.why}`)));
}

test('الحارس نفسه يلقط الأنماط الممنوعة ويسكت عن السليمة', () => {
  const bad = ['const b = await r.blob();', 'const b = await r.arrayBuffer();', "x.responseType = 'blob';",
    "const r = await fetch(`${CF}/__up?x`, { method: 'POST', body });",
    '    await fetch(`http://${host}/favicon.ico`, { signal });', '  try { await fetch(`https://${x}/`); return true; }'];
  for (const l of bad) assert.equal(scanSource('src/x.ts', l).length, 1, l);
  const ok = ['const r = await fetch(`http://${host}/`);', 'dropBody(await fetch(`http://${h}/`));', 'await pushUp(`${CF}/__up?x`, body);', '// await r.blob()',
    'await fetch(`${LIVE_BASE}/live-api/x`, {'];
  for (const l of ok) assert.deepEqual(scanSource('src/x.ts', l), [], l);
});

test('ما فيه نمط يملى ذاكرة أندرويد في كود التطبيق', () => {
  const all = [...files('src'), ...files('app')];
  assert.ok(all.length > 200, `ملفات: ${all.length}`);
  const hits = all.flatMap(f => scanSource(f, fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(hits, []);
});
